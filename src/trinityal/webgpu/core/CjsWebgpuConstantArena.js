// Source: trinity/trinityal/metal/MetalUtils.h
//   trinity/trinityal/metal/MetalUtils.mm:375-440
//
// Carbon's per-frame constant arena. Metal's `SetConstants` does not write into
// a buffer the constant buffer owns; it copies the bytes into a page of this
// allocator and binds `(page, offset)` (`MetalWorkQueue.mm:2396-2440`), and the
// allocator is reset at the start of every frame (`MetalContext.mm:473`). That
// is what gives each draw its own snapshot: a buffer locked three times and
// drawn three times lands in three regions, and the three draws read three
// different offsets.
//
// WHY THIS IS NOT OPTIONAL HERE. `queue.writeBuffer` into one GPUBuffer per
// constant buffer executes before the frame's command buffer is submitted, so
// every draw recorded in the frame would read the LAST write - every object
// drawn with the last object's transform. The arena is the fix Carbon already
// has, and the bind is a dynamic offset, which is WebGPU's spelling of Metal's
// `setVertexBufferOffset:` (`MetalWorkQueue.mm:2656-2659`).
//
// Pages are 2 MiB, as Carbon's are, and allocations are aligned to the larger
// of Carbon's 256 and the device's `minUniformBufferOffsetAlignment`, which a
// dynamic offset must be a multiple of.
//
// STAGED, AS METAL'S PAGES ARE MAPPED. Metal memcpys each region into the
// page's shared memory (`MetalUtils.mm:375-440`). Here each region is copied
// into a CPU copy of its page, and `Flush` writes each page's written range
// with one `queue.writeBuffer` before the frame is submitted, rather than one
// write per region: a write is a queue call with its own cost, and a frame
// makes hundreds. The GPU reads the same bytes at the same offsets.


import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
import { g_ccpStatistics_bufferBytesWritten } from "../CjsWebgpuDevice.js";
function fail(message)
{
  const error = new Error(`CjsWebgpuConstantArena: ${message}`);
  error.code = "CJS_WEBGPU_CONSTANT_ARENA_INVALID";
  throw error;
}


/** `CONST_PAGE_SIZE` */
export const CONST_PAGE_SIZE = 2 * 1024 * 1024;

/** `CONST_ALIGNMENT` */
export const CONST_ALIGNMENT = 256;


/**
 * A per-frame arena of `GPUBuffer` pages that constant buffers are suballocated
 * into when they are bound.
 *
 * Carbon: ConstantBufferAllocator (trinity/trinityal/metal/MetalUtils.h:77)
 */
export class CjsWebgpuConstantArena
{
  /** m_pages: one `GPUBuffer` per page, created on first use. */
  _pages = [];

  /** Each page's CPU copy, the regions are staged in until `Flush` writes them. */
  _staging = [];

  /** Per page, the start and end of the range written since the last `Flush`; the start is -1 when none was. */
  _dirtyStart = [];
  _dirtyEnd = [];

  /** The current page index and the offset the next allocation takes. */
  _page = 0;

  /** The next free byte in the current constant page. */
  _offset = 0;

  /** m_totalUploadedSize, for a stats line. */
  _totalUploadedSize = 0;

  /** The WebGPU device holder the pages are written through. */
  _webgpu = null;

  /** The offset alignment of each block: the device's minimum uniform-buffer offset alignment, or the default. */
  _alignment = CONST_ALIGNMENT;

  /**
   * @param {object} webgpu The `CjsWebgpuDevice`.
   */
  constructor(webgpu)
  {
    if (!webgpu) fail("a device is required");

    this._webgpu = webgpu;

    const limit = webgpu.GetDevice().limits.minUniformBufferOffsetAlignment;

    if (limit > CONST_ALIGNMENT) this._alignment = limit;
  }

  /**
   * Carbon's `Reset`: the next frame starts at page zero, offset zero.
   *
   * @adapted also forgets the staged ranges: the previous frame's were flushed before it was submitted.
   */
  Reset()
  {
    this._page = 0;
    this._offset = 0;
    this._totalUploadedSize = 0;
    this._dirtyStart.fill(-1);
  }

  /**
   * Copies bytes into the arena and says where they landed.
   *
   * @adapted stages the bytes for one writeBuffer per page at Flush, where Metal copies into mapped memory.
   * @param {Uint8Array} bytes The constants; may be shorter than `size`.
   * @param {number} size Bytes to reserve, at least the bytes' length.
   * @param {{page: number, offset: number, size: number}} [out] Receives the region; a new one when omitted.
   * @returns {{page: number, offset: number, size: number}} The region.
   */
  Allocate(bytes, size = bytes.byteLength, out = { page: 0, offset: 0, size: 0 })
  {
    const reserved = Math.ceil(Math.max(size, bytes.byteLength, 1) / this._alignment) * this._alignment;

    if (reserved > CONST_PAGE_SIZE) fail(`a constant buffer of ${size} bytes does not fit a ${CONST_PAGE_SIZE}-byte page`);

    if (this._offset + reserved > CONST_PAGE_SIZE)
    {
      this._totalUploadedSize += this._offset;
      this._page += 1;
      this._offset = 0;
    }

    const page = this.GetPage(this._page);
    const offset = this._offset;

    this._offset += reserved;

    // `writeBuffer` wants a four-byte-aligned length; the reserve is. Staged
    // here and written by `Flush`.
    const length = bytes.byteLength & ~3;
    const source = bytes instanceof Uint8Array && length === bytes.byteLength
      ? bytes
      : new Uint8Array(bytes.buffer, bytes.byteOffset, length); // alloc: only for bytes that are not a whole Uint8Array
    const staging = this._staging[this._page];
    staging.set(source, offset);

    // Bytes shorter than `size` leave a tail the binding still reads; the
    // page's CPU copy holds an earlier region's bytes there. Zero it, as D3D
    // answers zero for a constant read past the bound buffer and Metal's
    // shadow is the cbuffer's full size (MetalWorkQueue.mm:2426-2437).
    const covered = Math.max(size, length);
    if (length < covered) staging.fill(0, offset + length, offset + covered);

    if (this._dirtyStart[this._page] < 0) this._dirtyStart[this._page] = offset;
    this._dirtyEnd[this._page] = offset + covered;
    g_ccpStatistics_bufferBytesWritten.Add(covered);

    out.page = this._page;
    out.offset = offset;
    out.size = reserved;
    return out;
  }

  /**
   * Writes each page's range staged since the last flush to its `GPUBuffer`,
   * one `queue.writeBuffer` per page. The context calls it before it submits
   * the frame, so the frame's draws read their regions.
   *
   * @adapted Metal's pages are shared memory and need no write (MetalUtils.mm:375-440).
   * @returns {void}
   */
  Flush()
  {
    const queue = this._webgpu.GetDevice().queue;
    for (let page = 0; page < this._pages.length; page += 1)
    {
      const start = this._dirtyStart[page];
      if (start < 0) continue;
      queue.writeBuffer(this._pages[page], start, this._staging[page], start, this._dirtyEnd[page] - start);
      this._dirtyStart[page] = -1;
    }
  }

  /**
   * The `GPUBuffer` for a page, created on first use.
   *
   * @adapted makes the page on first use, standing for Allocate's CreatePage call.
   * @param {number} page The page index.
   * @returns {object} The buffer.
   */
  GetPage(page)
  {
    if (!this._pages[page]) this._CreatePage(page);

    return this._pages[page];
  }

  /**
   * Allocates one page's `GPUBuffer`, Carbon's `CreatePage`
   * (`MetalUtils.mm:432-439`).
   *
   * Carbon calls it from `Allocate` when the offset runs past the page and the
   * next page has never been made; ours is reached through `GetPage`, which is
   * the same "make it if it is not there" with one caller instead of two.
   *
   * @adapted a GPUBuffer page, reached through GetPage.
   * @param {number} index The page index.
   * @returns {void}
   */
  _CreatePage(index)
  {
    const usage = this._webgpu.GetBufferUsage();

    this._pages[index] = this._webgpu.GetDevice().createBuffer({
      label: `Constant buffer page ${index}`,
      size: CONST_PAGE_SIZE,
      usage: usage.UNIFORM | usage.COPY_DST
    });
    this._staging[index] = new Uint8Array(CONST_PAGE_SIZE); // alloc: the page's CPU copy, made once with the page
    this._dirtyStart[index] = -1;
    this._dirtyEnd[index] = 0;
  }

  /**
   * Bytes allocated this frame so far.
   *
   * @implemented
   * @returns {number} Bytes used in the pages already left this frame, plus the current page's offset.
   */
  GetTotalUploadedSize()
  {
    return this._totalUploadedSize + this._offset;
  }

  /**
   * Ends this object, once: its OnDestruct, then its destructors.
   *
   * Thin public entry; this class does not extend the graph root.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Releases every page.
   *
   * Preserves this browser/wrapper owner's existing cleanup through graph lifetime dispatch.
   */
  OnDestruct()
  {
    for (const page of this._pages) page.destroy();

    this._pages = [];
    this._staging = [];
    this._dirtyStart = [];
    this._dirtyEnd = [];
    this.Reset();
  }
}


// DECLARED AS A CALL, NOT A DECORATOR. The abstraction layer is imported
// straight from source by its tests - `#trinityal/...` resolves to `src/` - and
// raw Node cannot parse decorator syntax, so a decorator here breaks every test
// that reaches this file without a build first. `meta.define` is the same
// metadata through the door the schema already provides for exactly this, and
// it keeps the layer free of the decorator chain it has never carried.
// Donor: metal/MetalUtils.h:77 and MetalUtils.mm (ConstantBufferAllocator). Reset and GetTotalUploadedSize are the Metal bodies (the page and offset live in two fields here, one packed word there). Allocate is adapted: one thread, no atomics, and the bytes are staged in the page's CPU copy, which Flush writes with one queue.writeBuffer per page, where Metal memcpys into mapped memory; it returns { page, offset, size }. GetPage creates the page on first use and _CreatePage makes a uniform GPUBuffer, where Metal's GetPage only reads and CreatePage makes a shared MTLBuffer.
meta.define({ name: "CjsWebgpuConstantArena" })(CjsWebgpuConstantArena);
