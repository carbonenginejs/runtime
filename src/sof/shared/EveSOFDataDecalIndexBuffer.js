// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:101-111
import { exposure as be } from "#be";
import { type } from "#schema";
import { ICustomPersist } from "#blue";

/**
 * Stores an unsigned decal index buffer with helpers for appending indices and exposing its contents.
 * `indexBuffer` is Carbon's custom binary block: readers move its bytes, and
 * this class decodes them through its ICustomPersist methods.
 * Empty native constructor/destructor require no additional lifecycle.
 */
@be.define({
  name: "EveSOFDataDecalIndexBuffer",
  // EveSOFData.h:1300-1301: the C++ base list, in Carbon's order.
  inherit: [ ICustomPersist ],
  interfaces: [ ICustomPersist ],
  members: [
    [ be.METHOD, "GetIndices", be.WRAP ],
    [ be.METHOD, "AddIndex", be.WRAP ],
    [ be.ATTR_BINARY, "indexBuffer" ]
  ]
})
export class EveSOFDataDecalIndexBuffer extends ICustomPersist
{

  /** m_indexBuffer (std::vector<uint32_t>), persisted as the custom binary block "indexBuffer" [PERSISTONLY] */
  @type.uint32Array
  indexBuffer = new Uint32Array(0);

  /**
   * Appends one unsigned index.
   *
   * @implemented
   * @param {number} index Unsigned 32-bit index.
   * @returns {void}
   */
  AddIndex(index)
  {
    const source = this.indexBuffer;
    const next = new Uint32Array(source.length + 1);
    next.set(source);
    next[source.length] = Number(index) >>> 0;
    this.indexBuffer = next;
  }

  /**
   * Returns a copy of the unsigned indices.
   *
   * @implemented
   * @returns {number[]} Copied indices.
   */
  GetIndices()
  {
    // An indexed copy into a preallocated array: Array.from copies a typed array through its iterator, many times slower.
    const indices = this.indexBuffer;
    const result = new Array(indices.length);
    for (let index = 0; index < indices.length; index++) result[index] = indices[index];
    return result;
  }

  // ICustomPersist interface (EveSOFData.h:1314-1318, cpp:958-978):
  // allocate storage, fill it, then retain the used prefix.

  /**
   * Sizes the index storage for the requested bytes and returns it for the reader to fill.
   *
   * @adapted Carbon resizes its vector in place and returns a byte pointer
   *   (EveSOFData.cpp:980-984). A typed array cannot resize, so the existing
   *   storage is reused when it already has the requested length, and replaced
   *   only when it is null or a different length. For an empty vector, see CE-396 at the return.
   * @param {string} _memberName Ignored, as in Carbon.
   * @param {number} byteSize Nonnegative byte count; incomplete uint32 bytes are discarded.
   * @returns {Uint8Array} A byte view of the backing storage, reused or new.
   * @carbon
   */
  AllocateReadBuffer(_memberName, byteSize)
  {
    const length = Math.floor(byteSize / 4);
    if (this.indexBuffer === null || this.indexBuffer.length !== length) this.indexBuffer = new Uint32Array(length);
    // Bug (EveSOFData.cpp:983; Carbon known defect CE-396): Carbon returns &m_indexBuffer[0] of a vector that is empty
    // for a zero size, which is undefined; nothing is read through it at that size, so ours, a zero-length view, gives
    // what a reader sees there.
    return new Uint8Array(this.indexBuffer.buffer, this.indexBuffer.byteOffset, this.indexBuffer.byteLength); // alloc: byte view
  }

  /**
   * Returns a byte view of the index storage.
   *
   * @adapted Carbon writes a raw pointer and size to output parameters
   *   (EveSOFData.cpp:963-967); JavaScript returns the view. For an empty vector, see CE-396 at the return.
   * @param {string} [_propertyName] Ignored, as in Carbon.
   * @returns {Uint8Array} A byte view of the current storage.
   * @carbon
   */
  GetWriteBufferAndSize(_propertyName)
  {
    const buffer = this.indexBuffer;
    // Bug (EveSOFData.cpp:965; Carbon known defect CE-396): Carbon hands out &m_indexBuffer[0] of a vector that may be
    // empty, which is undefined; its size is then zero, so ours, a zero-length view, gives what a writer reads there.
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength); // alloc: byte view
  }

  /**
   * Completes a write without releasing the owned index storage.
   * Carbon also has an empty release body (EveSOFData.cpp:969-971).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  ReleaseWriteBuffer()
  {
  }

  /**
   * Trims the index storage to the requested byte size.
   *
   * @adapted Carbon ignores the supplied pointer and resizes its vector, expecting
   *   the result to fit in the previously allocated buffer (EveSOFData.cpp:973-978).
   *   The storage is kept as it is when it already has that length, which is the
   *   normal case after AllocateReadBuffer. Otherwise the retained prefix is copied
   *   into a shorter array: a typed array cannot shrink or grow as vector.resize can.
   * @param {string} _propertyName Ignored, as in Carbon.
   * @param {*} _buffer Ignored, as in Carbon.
   * @param {number} byteSize Nonnegative byte count; incomplete uint32 bytes are discarded.
   * @returns {void}
   * @carbon
   */
  SetBufferAndSize(_propertyName, _buffer, byteSize)
  {
    const length = Math.floor(byteSize / 4);
    const source = this.indexBuffer;
    if (source.length !== length) this.indexBuffer = source.slice(0, Math.min(length, source.length));
  }

}

