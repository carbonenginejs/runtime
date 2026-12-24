import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
// Source: trinity/trinity/TriPoolAllocator.h
// Source: trinity/trinity/TriPoolAllocator.cpp
// Factory + arena for RawData constant-data payloads.
//
// Carbon TriPoolAllocator (TriPoolAllocator.h/.cpp): the same names, job,
// lifetime and per-frame Clear. Carbon bump-allocates with placement new and
// wholesale Clear()s at EndRenderContext (Tr2Renderer.cpp:1072-1081) - Clear
// carries the adaptive halve/grow footprint policy, ported exactly. The
// struct-layout registry stands in for what C++ gets free from the type
// system via Allocate<T>().
//
// A pool is PER-ENGINE (one CjsLibrary = one live backend). Structs are
// REGISTERED on the instance - registration resolves each struct's layout right
// then, so a struct that cannot be laid out fails loud at registration, naming
// it.
//
// Trinity computes the offsets because the shader backends address these buffers as
// a flat array of vec4 - WGSL `array<vec4<f32>, N>`, GLSL `vec4 cbN[N]`, or a
// std140 block wrapping `vec4 data[N]` - and std140's stride for an array of
// vec4 is 16 bytes, identical to tight C++ packing. The std140 rules that DO
// diverge (vec3 padded to 16, scalar array stride) never engage, because there
// are no struct members to pad: the translated shader indexes the flat array
// and reassembles fields itself.
//
// Layouts resolve from two sources, in order:
//
//   1. CjsPerObjectLayouts, when the struct name is a Carbon struct. Those
//      offsets are declared, not derived, because Carbon memcpy's the C++
//      struct (EveSpaceObject2.cpp:1469-1483) and its members sit on float4
//      boundaries - tight-packing a FLOAT member would drift from it.
//   2. tight packing of the supplied def, for an ad-hoc struct the catalog
//      does not carry.
//
// Offsets are FLOAT offsets relative to one instance's slot (the same offset
// indexes the Float32 and Uint32 views).
//
// Allocation is an ARENA (bump), not a free-list:
//   - Allocate(name) bumps the current chunk's offset and returns a view ("snip
//     off what you need") into it, adding a chunk when it does not fit.
//   - Clear() frees every slot at once and adapts the pool's footprint to the
//     frame that just ended (Carbon cpp:93-137).
//   - There is no Unalloc: transient slots live until their batch dispatches,
//     so Clear is the only free. Permanent per-object data is not Allocate'd -
//     a static placeable constructs its own RawData and owns it across frames.
//
// No clear-on-Allocate, so an unwritten field can show the previous tenant's
// bytes - Carbon's "unwritten slots = allocator garbage" (declared defaults
// are re-applied on Allocate; everything else is write-what-you-rely-on).
import { RawData, RawDataType } from "./RawData.js";
import { CjsPerObjectLayouts } from "./CjsPerObjectLayouts.js";


/** Declared catalog type -> the encoder kind that writes its bytes. */
const CATALOG_ENCODINGS = {
  [CjsPerObjectLayouts.Types.MATRIX4]: RawDataType.MATRIX,
  [CjsPerObjectLayouts.Types.UINT32]: RawDataType.UINT,
  [CjsPerObjectLayouts.Types.INT32]: RawDataType.INT
};


/**
 * A catalog layout as a store field-def array.
 *
 * A default on an array field is repeated across every element: the store
 * applies each default at a single offset, and Carbon's neutral for a slot
 * (identity for an unused custom mask) applies to every slot, not just the
 * first.
 */
function catalogDef(layout)
{
  const def = [];

  for (const field of layout.fields.values())
  {
    let value = null;

    if (field.default)
    {
      value = field.count > 1
        ? Array.from({ length: field.count }, () => [ ...field.default ]).flat()
        : [ ...field.default ];
    }

    def.push({
      name: field.name,
      size: field.size,
      elements: field.count,
      encoding: CATALOG_ENCODINGS[field.type] ?? RawDataType.VECTOR,
      default: value
    });
  }

  return def;
}


/**
 * Carbon's declared layout for a struct, or null when the catalog omits it.
 */
function catalogLayout(structName)
{
  const layout = CjsPerObjectLayouts.Get(structName);

  if (!layout)
  {
    return null;
  }

  const fields = {};

  for (const field of layout.fields.values())
  {
    fields[field.name] = {
      offset: field.offset,
      size: field.size,
      elements: field.count,
      encoding: CATALOG_ENCODINGS[field.type] ?? RawDataType.VECTOR
    };
  }

  return { fields, stride: layout.stride };
}


/**
 * Tight layout for an ad-hoc struct the catalog does not carry: fields in
 * declared order, no padding.
 */
function tightLayout(normalized)
{
  const fields = {};
  let offset = 0;

  for (const field of normalized)
  {
    fields[field.name] = {
      offset,
      size: field.size,
      elements: field.elements,
      encoding: field.encoding
    };
    offset += field.size * field.elements;
  }

  return { fields, stride: offset };
}


/**
 * Carbon TriPoolAllocator::Chunk (TriPoolAllocator.h:43-49): its memory, and where the free part begins and ends, as
 * byte offsets into it.
 *
 * @typedef {object} TriPoolAllocatorChunk
 * @property {Float32Array} memory The chunk's memory.
 * @property {Uint32Array} uints The same memory as raw bits.
 * @property {number} end The byte offset of the memory's end.
 * @property {number} size The chunk's bytes.
 * @property {number} current The byte offset of the next allocation.
 */

/** Registers constant-data struct shapes and leases packed payloads from a per-engine arena. */
export class TriPoolAllocator
{
  /** Registered layouts: name -> { fields, stride, defaults }. */
  _layouts = new Map();

  // Carbon's pool shape (TriPoolAllocator.h:43-62): the chunks of the frame, the one allocations are taken from, and an
  // adaptive chunk size, in bytes as Carbon counts them. A chunk's memory is a Float32Array with a Uint32 alias on the
  // same buffer, so payload fields can be written as floats or raw bits.

  /** m_totalSystemMemoryAllocated: the bytes of every chunk held (cpp:18). */
  _totalSystemMemoryAllocated = 0;

  /** m_chunkSize: the bytes a new chunk asks for, adapted by Clear (cpp:19). */
  _chunkSize = 256 * 1024;

  /** m_chunk: the chunk allocations are taken from, or null (cpp:20). */
  _chunk = null;

  /** m_chunks: every chunk of the frame, in the order they were added. */
  _chunks = [];

  /**
   * The records Allocate leased since the pool was last freed, in lease order. A lease at the same place in the same
   * pool, for the same struct, takes its record back rather than a new record and two new views.
   */
  _records = [];

  /** How many records Allocate has leased since the last Clear. */
  _leases = 0;

  /**
   * The objects Allocate__Object leased, per class, each class's in lease order with how many this frame took. They
   * are kept across Clear, as Carbon's chunks keep the memory its objects were placed in.
   * @type {Map<Function, {objects: object[], count: number}>}
   */
  _objectPools = new Map();

  /**
   * Ends this object, once: its C++ destruction, level by level.
   *
   * Thin public entry. Carbon's class is not an IRoot, so it does not take IRoot's Destruct.
   *
   * @param {*} [options] Handed to an OnDestruct, where a class below this one has one.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Carbon: ~TriPoolAllocator (trinity/trinity/TriPoolAllocator.cpp:54-62): frees every chunk.
   * @adapted Dropping a chunk releases its memory to the collector, which replaces CCP_FREE and leaves a retained view alive.
   */
  _Destructor()
  {
    this._chunks.length = 0;
    this._chunk = null;
    this._records.length = 0;
  }

  // C++ needs no registration step: Allocate<T>() resolves the layout from the
  // type system, so every Carbon struct is allocatable the moment the pool
  // exists. The frame pool reproduces that by registering the whole catalog
  // when it is created (Tr2RenderContext, matching Carbon's pool creation in
  // Tr2Renderer::Initialize), which keeps struct registration a Trinity concern
  // rather than an engine one - Trinity owns the offsets, one layout for every
  // backend (see the header above). An ad-hoc struct outside the catalog, and a pool
  // sized too small to hold one, still registers explicitly.

  /**
   * Registers every struct in `CjsPerObjectLayouts` with its declared layout;
   * returns the store for chaining.
   *
   * @returns {TriPoolAllocator} This store.
   */
  RegisterCatalog()
  {
    for (const name of CjsPerObjectLayouts.Names())
    {
      this.RegisterStruct(name);
    }

    return this;
  }

  /**
   * Register several structs at once: { StructName: def, ... }. Each value is a
   * field-def array (see RegisterStruct) or { def, stages } when the struct
   * binds anywhere other than the default vertex-stage slot. Returns the store
   * for chaining.
   *
   * @param {Object<string, Array<object>|{def: Array<object>, stages: string[]}>} structs The structs by name.
   * @returns {TriPoolAllocator} This store.
   */
  Register(structs)
  {
    for (const name of Object.keys(structs))
    {
      const entry = structs[name];

      if (Array.isArray(entry))
      {
        this.RegisterStruct(name, entry);
      }
      else
      {
        this.RegisterStruct(name, entry.def, { stages: entry.stages });
      }
    }

    return this;
  }

  /**
   * Register one struct and RESOLVE its layout immediately. `def` is an array
   * of field defs: { name, encoding, size, elements?, default? }, where `size`
   * may instead be a defaults ARRAY whose length is the size. Omit `def`
   * entirely for a Carbon struct and the catalog supplies it. Returns the store
   * for chaining.
   *
   * `options.stages` declares which per-object constant slots the payload binds
   * (default ["vs"]). This is Carbon-SEMANTIC knowledge - which
   * FillAndSetConstants calls exist for the struct - so it travels with the def
   * rather than the layout: ["vs"] a vertex-stage payload, ["ps"] a pixel payload (one
   * half of a { vs, ps } record), ["vs", "ps"] the SAME bytes bound to both
   * slots (sphere pin, lensflare). The engine reads it from GetLayout().stages.
   *
   * @param {string} name The struct name.
   * @param {Array<object>} [def] The field defs; omitted for a catalogued Carbon struct.
   * @param {{stages: (string[]|undefined)}} [options={}] The options: `stages`, the constant slots the payload binds.
   * @returns {TriPoolAllocator} This store.
   * @throws {Error} When the struct cannot be resolved.
   */
  RegisterStruct(name, def, options = {})
  {
    if (def === undefined)
    {
      // No def supplied: take Carbon's, from the catalog.
      const layout = CjsPerObjectLayouts.Get(name);

      if (!layout)
      {
        throw new Error(
          `TriPoolAllocator: struct "${name}" is not in CjsPerObjectLayouts - add it there, or pass a def explicitly`
        );
      }

      def = catalogDef(layout);
      options = { ...options, stages: options.stages ?? layout.stages };
    }

    const normalized = TriPoolAllocator.normalizeDef(def);
    const stages = TriPoolAllocator.normalizeStages(name, options.stages);

    // Carbon's declared offsets win: its members sit on float4 boundaries, so
    // tight-packing them would drift the moment a struct carries a FLOAT.
    // No size gate here: a struct larger than the chunk is served by
    // AddChunk requesting whole chunk multiples (cpp:141-145).
    const resolved = catalogLayout(name) ?? tightLayout(normalized);

    const defaults = [];

    for (const field of normalized)
    {
      if (field.default)
      {
        const entry = resolved.fields[field.name];

        if (entry)
        {
          defaults.push({ offset: entry.offset, values: field.default });
        }
      }
    }

    this._layouts.set(name, { fields: resolved.fields, stride: resolved.stride, defaults, stages });

    return this;
  }

  /**
   * Whether a struct has been registered on this store.
   *
   * @param {string} name The struct name.
   * @returns {boolean} True when registered.
   */
  Has(name)
  {
    return this._layouts.has(name);
  }

  /**
   * Lease a TRANSIENT payload for a registered struct - Carbon Allocate
   * (TriPoolAllocator.cpp:64-91, plus the typed Allocate<T> wrapper at
   * h:26-36; the layout registry stands in for the C++ type system). Aligns
   * the size to 16 bytes, takes it from the current chunk, and adds a chunk
   * when it does not fit. The returned RawData view has declared defaults
   * applied and is valid until the next Clear().
   *
   * @param {string} name The registered struct name.
   * @returns {RawData} The leased record.
   * @throws {Error} When the struct is not registered.
   * @adapted one thread allocates and a JavaScript allocation cannot fail, so the compare-exchange loop and the null return go; a RawData view of the memory is returned, the same record each frame for the same slot.
   */
  Allocate(name)
  {
    const layout = this._layouts.get(name);

    if (!layout)
    {
      throw new Error(`TriPoolAllocator: struct "${name}" is not registered on this store (call Register/RegisterStruct first)`);
    }

    // CCP_ALIGN(size, 16) (cpp:68): chunks start aligned, so every allocation is.
    const size = (layout.stride * 4 + 15) & ~15;

    let chunk = this._chunk;
    if (chunk === null || chunk.end - chunk.current < size)
    {
      chunk = this._AddChunk(size);
    }

    const start = chunk.current / 4;
    chunk.current += size;

    let record = this._records[this._leases];
    if (record === undefined || record.GetLayout() !== layout || record.GetData().buffer !== chunk.memory.buffer || record.GetData().byteOffset !== start * 4)
    {
      record = new RawData(layout, chunk.memory.subarray(start, start + layout.stride), chunk.uints.subarray(start, start + layout.stride), name);
      this._records[this._leases] = record;
    }
    else
    {
      record.Invalidate();
    }
    this._leases++;

    const floats = record.GetData();
    for (let i = 0; i < layout.defaults.length; i++)
    {
      const preset = layout.defaults[i];
      const values = preset.values;

      for (let index = 0; index < values.length; index++)
      {
        floats[preset.offset + index] = values[index];
      }
    }

    return record;
  }

  /**
   * Carbon Allocate<T> (TriPoolAllocator.h:26-36): an object of a class placed on pooled memory, so each lease starts
   * at the constructor's state, valid until the next Clear.
   *
   * @adapted JavaScript cannot run a constructor on pooled storage (placement new): a class's kept object is put back with its Reconstruct, a new one made when it has none to spare
   * @param {Function} Constructor The class, whose objects have Reconstruct.
   * @returns {object} The leased object.
   */
  Allocate__Object(Constructor)
  {
    let pool = this._objectPools.get(Constructor);
    if (pool === undefined) this._objectPools.set(Constructor, pool = { objects: [], count: 0 }); // alloc: once a class

    let object = pool.objects[pool.count];
    if (object === undefined) pool.objects.push(object = new Constructor()); // alloc: a pooled object, kept
    else object.Reconstruct();
    pool.count++;
    return object;
  }

  /**
   * Frame-end clear - Carbon Clear (TriPoolAllocator.cpp:93-137): every chunk but the last is freed, then the pool
   * ADAPTS to the frame's used bytes. A frame that used less than half the last chunk frees it and halves the chunk
   * size; one that used more than the chunk size frees it and grows the chunk size to the frame's total; otherwise the
   * last chunk is kept and rewound. Both resize arms round the new chunk size up past the next 256-byte multiple.
   *
   * Consequence callers rely on: only the KEEP arm preserves the backing
   * buffer (and therefore last frame's stale bytes); after a resize the next
   * Allocate sees fresh zeroed memory. Both are "allocator garbage" under
   * the write-what-you-rely-on contract - Carbon behaves identically.
   *
   * @implemented
   */
  Clear()
  {
    // Every object leased this frame is free again, as its memory is.
    this._objectPools.forEach(RewindObjectPool);

    let totalBytesAllocated = 0;
    for (let i = 0; i < this._chunks.length; i++)
    {
      const chunk = this._chunks[i];
      totalBytesAllocated += TriPoolAllocator._UsedBytes(chunk);
    }

    // FreeChunk: a chunk let go of is the collector's.
    const last = this._chunks.length === 0 ? null : this._chunks[this._chunks.length - 1];
    this._chunks.length = 0;
    this._chunk = null;
    this._totalSystemMemoryAllocated = 0;
    this._leases = 0;

    if (last === null)
    {
      return;
    }

    if (totalBytesAllocated < last.size / 2)
    {
      // Pool is too large - free it and shrink the chunk size.
      this._chunkSize = TriPoolAllocator._RoundChunkSize(Math.floor(last.size / 2));
      this._records.length = 0;
    }
    else if (totalBytesAllocated > this._chunkSize)
    {
      // Pool is too small - free it and grow the chunk size.
      this._chunkSize = TriPoolAllocator._RoundChunkSize(totalBytesAllocated);
      this._records.length = 0;
    }
    else
    {
      // Pool seems to be of the right size.
      last.current = 0;
      this._chunks.push(last);
      this._chunk = last;
      this._totalSystemMemoryAllocated = last.size;
    }
  }

  /**
   * Carbon AddChunk (TriPoolAllocator.cpp:139-161): a chunk of whole chunk-size multiples with room for size plus 16
   * bytes, made the current one.
   *
   * @param {number} size The aligned bytes that must fit.
   * @returns {TriPoolAllocatorChunk} The new chunk.
   * @adapted a JavaScript allocation cannot fail, so the null return goes; the memory is a Float32Array
   */
  _AddChunk(size)
  {
    let sizeToRequest = this._chunkSize;
    while (sizeToRequest < size + 16)
    {
      sizeToRequest += this._chunkSize;
    }

    const memory = new Float32Array(sizeToRequest / 4);
    const chunk = { memory, uints: new Uint32Array(memory.buffer), end: sizeToRequest, size: sizeToRequest, current: 0 };
    this._chunks.push(chunk);
    this._totalSystemMemoryAllocated += sizeToRequest;
    this._chunk = chunk;
    return chunk;
  }

  /**
   * Carbon UsedBytes (TriPoolAllocator.cpp:163-166): the bytes taken from a chunk.
   *
   * @param {TriPoolAllocatorChunk} chunk The chunk.
   * @returns {number} Its used bytes.
   * @implemented
   */
  static _UsedBytes(chunk)
  {
    return chunk.current;
  }

  /**
   * Carbon's RoundChunkSize (TriPoolAllocator.cpp:8-14): shift out the low eight bits, add one, shift back - always
   * rounding UP past the next 256-byte boundary.
   *
   * @param {number} size The requested size in bytes.
   * @returns {number} The rounded size in bytes.
   */
  static _RoundChunkSize(size)
  {
    return (Math.floor(size / 256) + 1) * 256;
  }

  /** The field encoding kinds (packing directives). */
  static Type = RawDataType;

  // Declared in Carbon's ShaderType order (trinityal/Tr2RenderContextEnum.h:31-43:
  // VERTEX, PIXEL, COMPUTE, GEOMETRY, HULL, DOMAIN) so the position of a stage
  // in this list is its shader-type bit. This list previously had gs and cs
  // transposed, which was inert while nothing joined a stage to a bitmask, and
  // wrong the moment something did. Bit positions are declared explicitly in
  // Tr2PerObjectData.StageBits rather than derived from this order.

  /** The per-object binding slots a struct may declare via options.stages. */
  static Stages = Object.freeze(["vs", "ps", "cs", "gs", "hs", "ds"]);

  /**
   * Validate a stages declaration: a non-empty array drawn from
   * TriPoolAllocator.Stages, no duplicates. Defaults to ["vs"] (Carbon's most
   * common single-payload binding). Returns a frozen copy.
   *
   * @param {string} structName The struct name, used in error messages.
   * @param {string[]|null|undefined} stages The stages declaration.
   * @returns {string[]} A copy of the stages, or the frozen default `["vs"]`.
   * @throws {Error} For an empty, unknown or duplicated stage list.
   */
  static normalizeStages(structName, stages)
  {
    if (stages === undefined || stages === null)
    {
      return TriPoolAllocator.defaultStages;
    }

    if (!Array.isArray(stages) || !stages.length)
    {
      throw new Error(`TriPoolAllocator: struct "${structName}" stages must be a non-empty array`);
    }

    for (const stage of stages)
    {
      if (!TriPoolAllocator.Stages.includes(stage))
      {
        throw new Error(`TriPoolAllocator: struct "${structName}" has unknown stage "${stage}" (expected one of: ${TriPoolAllocator.Stages.join(", ")})`);
      }
    }

    if (new Set(stages).size !== stages.length)
    {
      throw new Error(`TriPoolAllocator: struct "${structName}" declares a duplicate stage`);
    }

    return [...stages];
  }

  static defaultStages = Object.freeze(["vs"]);

  /**
   * Normalize a raw def: default elements to 1, resolve size-as-defaults-array,
   * require a name and encoding. Physical offsets are NOT computed here - they
   * are resolved at registration, from the catalog or by tight packing.
   *
   * @param {Array<object>} def The raw field defs.
   * @returns {Array<{name: string, elements: number, size: number, encoding: string, default: (Array<number>|null)}>} The normalized fields.
   * @throws {Error} When a field has no name or no encoding.
   */
  static normalizeDef(def)
  {
    return def.map(field =>
    {
      if (!field.name)
      {
        throw new Error("TriPoolAllocator: every struct field needs a name");
      }

      if (!field.encoding)
      {
        throw new Error(`TriPoolAllocator: field "${field.name}" needs an encoding (TriPoolAllocator.Type.*)`);
      }

      let size = field.size;
      let defaultValue = field.default ?? null;

      if (Array.isArray(size))
      {
        defaultValue = size;
        size = size.length;
      }

      if (!Number.isInteger(size) || size <= 0)
      {
        throw new Error(`TriPoolAllocator: field "${field.name}" needs a positive integer size`);
      }

      return {
        name: field.name,
        elements: Number.isInteger(field.elements) && field.elements > 0 ? field.elements : 1,
        size,
        encoding: field.encoding,
        default: defaultValue
      };
    });
  }

}

// States: Clear is TriPoolAllocator.cpp:93-137 statement for statement (shrink under half, grow past one chunk, else rewind), and
// frees the leased objects. Allocate is adapted: where Carbon's sizes the block from the type, this takes a registered
// struct-layout name (cpp:64-91). Allocate__Object is Allocate<T> for an object (h:26-36). _AddChunk is adapted:
// the chunk is a Float32Array, not malloc, and a failed allocation has nothing to port (cpp:139-161).
meta.define({ name: "TriPoolAllocator", carbon: "TriPoolAllocator" })(TriPoolAllocator);

/**
 * Frees a class's leased objects for the next frame's leases (TriPoolAllocator.Clear).
 * @param {{objects: object[], count: number}} pool The class's objects.
 * @returns {void}
 */
function RewindObjectPool(pool)
{
  pool.count = 0;
}
