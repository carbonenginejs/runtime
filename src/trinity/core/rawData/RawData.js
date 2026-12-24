import { meta } from "#schema";
import { CjsConstantPayload } from "./CjsConstantPayload.js";
import { CjsPerFrameLayouts } from "./CjsPerFrameLayouts.js";
import { CjsPerObjectLayouts } from "./CjsPerObjectLayouts.js";


// GPU-free per-object / per-frame constant data.
//
// A RawData is a thin, write-mostly view over a slice of a packed constant
// buffer: name -> encoded bytes. This GPU staging view has no persistence or
// reactivity. Most records are leased per frame from the
// arena and consumed by the engine's uploader; a few are PERSISTENT, owned by
// an object across frames via RawData.create and marked with Invalidate.
//
// Why matrices are stored transposed: Carbon normally transposes per-object matrices
// on its way to the GPU (`m_vsData.worldTransform = Transpose( m_worldTransform )`
// and other PopulatePerObjectData fills), because HLSL constant buffers pack
// column_major by default while Carbon's Matrix is row-major. The requirement is
// the shader's, not a math-library artifact, so the port pays it identically.
//
// Verbs (name ALWAYS first - a keyed store, not a math op):
//   SetAndTranspose(name, value)   a MATRIX4 field; PERFORMS the transpose
//   SetWithoutTransposing(name, value)   a matrix field; copies WITHOUT transposing
//   Set(name, value)               everything else; throws on a matrix
//   Get(name)                      any field; returns what is stored, undecoded
//   Copy(name, out)                bytes OUT into a caller-owned buffer
//   ...Index(name, index, ...)     one element of an array field
//
// Set refuses matrix fields: the caller must state the packing operation. Get
// cannot know a stored matrix's orientation, so it returns the stored values.
// SetAndTranspose packs a logical matrix; SetWithoutTransposing copies values already
// prepared for the shader without changing their orientation. Carbon's
// EveChildParticleSphere.cpp writes Inverse(world) directly, and
// EveChildInstancedMeshes.cpp copies previously packed matrix fields directly.
// Both require a copy, not another transpose.
//
// The indexed forms exist because Carbon fills arrays PARTIALLY - it writes
// m_turretTranslation[i] for VISIBLE turrets only, and the unwritten tail keeps
// whatever the arena held. A whole-array write would destroy that parity.
//
// Get returns a LIVE reference into the buffer, so writing through it is a
// zero-copy write. That is deliberate: Carbon hands out a raw pointer into
// m_psData for exactly this (EveSpaceObject2.cpp:1877-1883).
//
// MULTI-PAYLOAD RENDERABLES: Carbon's dominant composite shape is a distinct
// VS struct + PS struct uploaded as TWO constant buffers (turret, decal,
// booster, the Tr2PerObjectDataWithPersistentBuffers family). That is TWO
// Allocs here, returned from GetPerObjectData as a plain record:
//   { vs: store.Allocate("DecalVSPerObjectData"), ps: store.Allocate("DecalPSPerObjectData") }
// The batch pipeline threads the record through untouched. A payload bound to
// more than one stage from the SAME bytes (sphere pin, lensflare) stays ONE
// RawData whose struct is registered with stages: ["vs", "ps"] - the engine
// reads the binding from GetLayout().stages.

/**
 * The encoding KIND of a struct field - a packing directive, not a math type.
 * Selects which encoder writes the bytes. Constants (not bare strings) so a
 * typo throws at the lookup instead of silently packing wrong.
 */
export const RawDataType = Object.freeze({
  /** Square matrix. SetAndTranspose encodes it; SetWithoutTransposing copies prepared values. */
  MATRIX: "matrix",

  /** Straight copy - float / vec2 / vec3 / vec4. */
  VECTOR: "vector",

  /** Integer bit-cast into the float buffer's Uint32 lanes (e.g. bone offsets). */
  UINT: "uint",

  /**
   * SIGNED integer bit-cast (two's complement) - e.g. the interior lightCount.
   * Same bytes as UINT for non-negatives; kept distinct so a reflection-based
   * packer can type the lane i32 vs u32.
   */
  INT: "int",

  /**
   * Packs a mat4 into Carbon's 12-float Float4x3 layout with column stride.
   * The catalogued per-object structs store bone ring offsets, so they do
   * not use this encoder for the animation palette.
   */
  MATRIX_3X4: "matrix3x4"
});

/**
 * Encoders: (floats, uints, field, value, offset, elements) -> void. `field` is
 * the resolved layout entry { offset, size, elements, encoding }; `offset` is
 * where the write starts, RELATIVE to the slice start (the views are already
 * sliced to this struct's slot), and `elements` how many elements it covers -
 * the whole field, or one element of an array field. `size` is the
 * DESTINATION footprint in floats per element.
 */
// Module scratch for wrapping a scalar write. Written and consumed inside one
// synchronous encoder call, so it never outlives the statement that filled it.
const SCALAR_SCRATCH = [0];


function SCALAR_SCRATCH_SET(value)
{
  SCALAR_SCRATCH[0] = value;

  return SCALAR_SCRATCH;
}


export const RawDataEncoders = Object.freeze({
  [RawDataType.MATRIX](floats, _uints, field, value, offset, elements)
  {
    const n = Math.sqrt(field.size);

    for (let element = 0; element < elements; element++)
    {
      const source = element * field.size;
      const destination = offset + element * field.size;

      // Transpose on the shared byte layout: buffer(r,c) = value(c,r). This is
      // exactly Carbon's `= Transpose(m)` staging fill.
      for (let row = 0; row < n; row++)
      {
        for (let column = 0; column < n; column++)
        {
          floats[destination + row * n + column] = value[source + column * n + row];
        }
      }
    }
  },

  [RawDataType.VECTOR](floats, _uints, field, value, offset, elements)
  {
    const total = field.size * elements;

    // A whole value copies in one call; an element read from the many value types written here would box.
    if (value.length === total) return void floats.set(value, offset);

    for (let index = 0; index < total; index++)
    {
      floats[offset + index] = value[index];
    }
  },

  [RawDataType.UINT](_floats, uints, field, value, offset, elements)
  {
    const total = field.size * elements;

    // A Uint32Array stores ToUint32 of each value, as `>>> 0` does.
    if (value.length === total) return void uints.set(value, offset);

    for (let index = 0; index < total; index++)
    {
      uints[offset + index] = value[index] >>> 0;
    }
  },

  [RawDataType.INT](_floats, uints, field, value, offset, elements)
  {
    const total = field.size * elements;

    // Uint32 assignment stores the two's-complement bit pattern, which is
    // exactly what a signed lane needs (-1 -> 0xFFFFFFFF); ToUint32 of the value
    // and of its `| 0` are the same bits.
    if (value.length === total) return void uints.set(value, offset);

    for (let index = 0; index < total; index++)
    {
      uints[offset + index] = value[index] | 0;
    }
  },

  [RawDataType.MATRIX_3X4](floats, _uints, field, value, offset, elements)
  {
    // Column-stride pack of a 16-float mat4 into 12 floats (size must be 12):
    // rows come from (v0,v4,v8,v12) / (v1,v5,v9,v13) / (v2,v6,v10,v14).
    for (let element = 0; element < elements; element++)
    {
      const source = element * 16;
      const destination = offset + element * field.size;

      for (let row = 0; row < 3; row++)
      {
        floats[destination + row * 4 + 0] = value[source + row + 0];
        floats[destination + row * 4 + 1] = value[source + row + 4];
        floats[destination + row * 4 + 2] = value[source + row + 8];
        floats[destination + row * 4 + 3] = value[source + row + 12];
      }
    }
  }
});

/**
 * A packed constant-data slice bound to a resolved layout. Instances are
 * handed out by a TriPoolAllocator (transient, arena-backed) or constructed
 * directly by an object that owns a persistent buffer.
 */
export class RawData extends CjsConstantPayload
{
  /** Resolved layout: { fields: { name -> { offset, size, elements, encoding } }, stride }. */
  _layout = null;

  /** Float32 view of this struct's slot (offsets are relative to its start). */
  _floats = null;

  /** Uint32 view over the SAME bytes, for UINT lanes. */
  _uints = null;

  /** Whether the payload has changed since an uploader last matched it. */
  _dirty = true;

  /** Catalogued struct name, when this record was built from one. */
  _struct = null;

  /**
   * @param {object} layout - resolved layout for one struct
   * @param {Float32Array} floats - the slice (start = struct slot)
   * @param {Uint32Array} uints - Uint32 view over the same slice
   * @param {string} [struct] - catalogued struct name, when there is one
   */
  constructor(layout, floats, uints, struct = null)
  {
    super();
    this._layout = layout;
    this._floats = floats;
    this._uints = uints;
    this._struct = struct;
  }

  /**
   * The catalogued struct name, or null for an ad-hoc record.
   *
   * @returns {string|null} The struct name, or null.
   */
  GetStruct()
  {
    return this._struct;
  }

  /**
   * Whether a field exists in the layout.
   *
   * @param {string} name The field name.
   * @returns {boolean} True when the layout has the field.
   */
  Has(name)
  {
    return Object.prototype.hasOwnProperty.call(this._layout.fields, name);
  }

  /**
   * Resolve a field by name.
   *
   * @param {string} name The field name.
   * @returns {object} The layout field { offset, size, elements, encoding }.
   * @throws {Error} For an unknown field.
   */
  _Field(name)
  {
    const field = this._layout.fields[name];

    if (!field)
    {
      throw new Error(`RawData: unknown field "${name}"`);
    }

    return field;
  }

  /**
   * Where a verb starts in a field: the field itself, or ONE element of an
   * array field, shifted by element * size. A narrowed verb covers exactly one
   * slot, so the unwritten tail keeps its arena bytes (Carbon's
   * visible-turrets-only fill).
   *
   * @param {object} field The resolved field.
   * @param {string} name The field name, used in error messages.
   * @param {number} [element] The array element; omitted for the whole field.
   * @returns {number} The lane offset.
   * @throws {Error} For an element out of range.
   */
  static _Offset(field, name, element)
  {
    if (element === undefined)
    {
      return field.offset;
    }

    if (!Number.isInteger(element) || element < 0 || element >= field.elements)
    {
      throw new Error(`RawData: element ${element} is out of range for field "${name}" (elements: ${field.elements})`);
    }

    return field.offset + element * field.size;
  }

  /**
   * Write a non-matrix LOGICAL value, encoded per the field's kind (UINT/INT
   * bit-cast, MATRIX_3X4 column-stride packs, VECTOR copies). Matrix fields
   * must use `SetAndTranspose*` or `SetWithoutTransposing*`. Pass `element` to write one array slot.
   *
   * @param {string} name The field name.
   * @param {number|ArrayLike<number>} value The logical value; a number only for a one-lane field.
   * @param {number} [element] The array element to write; omitted for the whole field.
   * @throws {Error} For a matrix field or an unknown field.
   */
  Set(name, value, element)
  {
    this._NotMatrix(name, "Set");
    this._Write(this._Field(name), name, value, element);
  }

  /**
   * Copy a field's packed bytes OUT into a caller-owned buffer. Never returns
   * a reference into the payload. Debug / inspection only - the render path is
   * write-only. Pass `element` to copy one slot of an array field.
   *
   * @param {string} name The field name.
   * @param {ArrayLike<number>} out Receives the field's packed floats.
   * @param {number} [element] The array element to copy; omitted for the whole field.
   * @returns {ArrayLike<number>} `out`.
   */
  Copy(name, out, element)
  {
    const field = this._Field(name);
    const offset = RawData._Offset(field, name, element);
    const total = field.size * (element === undefined ? field.elements : 1);

    for (let index = 0; index < total; index++)
    {
      out[index] = this._floats[offset + index];
    }

    return out;
  }

  /**
   * Write a matrix, transposing it into the buffer.
   *
   * Carbon normally stores logical per-object matrices transposed (`m_vsData.worldTransform
   * = Transpose( m_worldTransform )`), so the record is GPU-form and terminal.
   * This method performs the transpose, which means a producer passes its
   * LOGICAL matrix and cannot forget the step; it also transposes straight into
   * the destination, so no scratch matrix is needed.
   *
   * Matrix fields only. See carbon-math-conventions F1/F6.
   *
   * @param {string} name The matrix field name.
   * @param {mat4|ArrayLike<number>} value The logical matrix.
   * @throws {Error} When the field is not a matrix.
   */
  SetAndTranspose(name, value)
  {
    this._AssertMatrix(name);
    this._Write(this._Field(name), name, value);
  }

  /**
   * SetAndTranspose for one element of an array field, e.g. customMaskMatrix.
   *
   * @param {string} name The matrix array field name.
   * @param {number} index The array element.
   * @param {mat4|ArrayLike<number>} value The logical matrix.
   * @throws {Error} When the field is not a matrix.
   */
  SetAndTransposeIndex(name, index, value)
  {
    this._AssertMatrix(name);
    this._Write(this._Field(name), name, value, index);
  }

  /**
   * Copy prepared matrix values WITHOUT transposing. The name describes this
   * write operation, not the mathematical meaning of the supplied matrix.
   * Source: EveChildParticleSphere.cpp::GetPerObjectData assigns Inverse(world)
   * directly; EveChildInstancedMeshes.cpp::UpdateAsyncronous copies packed fields.
   * Matrix fields only; marks the payload dirty just like SetAndTranspose.
   *
   * @param {string} name The matrix field name.
   * @param {ArrayLike<number>} value Exactly the field's lane count of prepared values.
   * @throws {Error} When the field is not a matrix or the lane count differs.
   */
  SetWithoutTransposing(name, value)
  {
    this._AssertMatrix(name);
    this._CopyMatrix(this._Field(name), name, value);
  }

  /**
   * Copy one prepared matrix array element without transposing adjacent slots.
   *
   * @param {string} name The matrix array field name.
   * @param {number} index The array element.
   * @param {ArrayLike<number>} value Exactly one element's lane count of prepared values.
   * @throws {Error} When the field is not a matrix or the lane count differs.
   */
  SetWithoutTransposingIndex(name, index, value)
  {
    this._AssertMatrix(name);
    this._CopyMatrix(this._Field(name), name, value, index);
  }

  /**
   * Copy exactly the field's lanes; typed-array set also handles overlapping views.
   *
   * @param {object} field The resolved field.
   * @param {string} name The field name, used in error messages.
   * @param {ArrayLike<number>} value The values; the length must equal the lane count written.
   * @param {number} [element] The array element; omitted for the whole field.
   * @throws {Error} When the length differs.
   */
  _CopyMatrix(field, name, value, element)
  {
    const count = field.size * (element === undefined ? field.elements : 1);
    if (!value || value.length !== count)
    {
      throw new Error(`RawData: field "${name}" requires exactly ${count} matrix lanes`);
    }
    this._floats.set(value, RawData._Offset(field, name, element));
    this._dirty = true;
  }

  /**
   * Write one element of an array field. Non-matrix fields only.
   *
   * @param {string} name The array field name.
   * @param {number} index The array element.
   * @param {number|ArrayLike<number>} value The logical value.
   * @throws {Error} For a matrix field or an unknown field.
   */
  SetIndex(name, index, value)
  {
    this._NotMatrix(name, "SetIndex");
    this._Write(this._Field(name), name, value, index);
  }

  /**
   * Encodes one value into a resolved field.
   *
   * @param {object} field The resolved field.
   * @param {string} name The field name, used in error messages.
   * @param {number|ArrayLike<number>} value The logical value.
   * @param {number} [element] The array element to write; omitted for the whole field.
   * @throws {Error} When the field's encoding has no encoder.
   */
  _Write(field, name, value, element)
  {
    const encoder = RawDataEncoders[field.encoding];

    if (!encoder)
    {
      throw new Error(`RawData: no encoder for encoding "${field.encoding}" (field "${name}")`);
    }

    const elements = element === undefined ? field.elements : 1;
    encoder(this._floats, this._uints, field, this._Normalize(field, name, value, elements), RawData._Offset(field, name, element), elements);

    // DELIBERATE DEVIATION: a write marks the record dirty, where Carbon relies
    // on the owner calling InvalidateBufferData once per frame.
    //
    // Carbon can afford that because its flag is barely load-bearing: the
    // grouped path calls SetPerObjectDataToDevice unconditionally per batch,
    // the dirty protocol exists only on Tr2PersistentPerObjectData, and one of
    // its overloads is excluded on DX11, where the buffer is refilled every
    // time regardless. Ours IS load-bearing, because an engine uploader skips a
    // clean record.
    //
    // Thirteen sites create a persistent record here and two call Invalidate.
    // With the flag as Carbon has it, every other record would upload once and
    // then freeze at its first frame's values - including the per-frame view
    // and projection matrices - and nothing would say so.
    //
    // The failure modes are not symmetric. A missed Invalidate renders stale
    // data with no error at all; a redundant dirty costs one upload that was
    // already going to be correct. So the flag is set where the change actually
    // happens, and Invalidate remains for a caller that changed something
    // without writing through this object.
    this._dirty = true;
  }

  /**
   * Every encoder reads `value[index]`, so a bare number would write NaN into
   * each lane instead of failing. A single-lane field - a float, a uint, an
   * int - is unambiguous, so accept the scalar and wrap it; anything wider
   * must be indexable, and says so rather than silently filling with NaN.
   *
   * @param {object} field The resolved field.
   * @param {string} name The field name, used in error messages.
   * @param {number|ArrayLike<number>} value The value.
   * @param {number} elements How many elements the write covers.
   * @returns {ArrayLike<number>} An indexable value; a scalar comes back wrapped in a shared scratch array.
   * @throws {Error} When a number is given for a write wider than one lane.
   */
  _Normalize(field, name, value, elements)
  {
    if (typeof value === "number")
    {
      if (field.size * elements !== 1)
      {
        throw new Error(
          `RawData: field "${name}" is ${field.size * elements} lanes wide `
          + "and needs an indexable value, not a number"
        );
      }

      return SCALAR_SCRATCH_SET(value);
    }

    return value;
  }

  /**
   * A live reference into the buffer for one field - writing through it is a
   * zero-copy write, which is deliberate: Carbon hands out a raw pointer into
   * `m_psData` for exactly this (GetParentData, cpp:1877-1883).
   *
   * Get does no decoding. A matrix field holds whatever was written: normally
   * the shader layout SetAndTranspose produces, or the values
   * SetWithoutTransposing copied. The record cannot know which, so a matrix
   * read here is not necessarily a logical CPU transform.
   *
   * @param {string} name The field.
   * @returns {Float32Array} A view over the field's stored lanes.
   */
  Get(name)
  {
    const field = this._Field(name);

    return this._View(field.offset, field.size * field.elements);
  }

  /**
   * Get for one element of an array field; matrix elements come back as stored.
   *
   * @param {string} name The array field.
   * @param {number} index The element.
   * @returns {Float32Array} A view over that element's stored lanes.
   */
  GetIndex(name, index)
  {
    const field = this._Field(name);

    return this._View(RawData._Offset(field, name, index), field.size);
  }

  /**
   * Copy one element of an array field out into a caller-owned buffer.
   *
   * @param {string} name The array field name.
   * @param {number} index The array element.
   * @param {ArrayLike<number>} out Receives the element's packed floats.
   * @returns {ArrayLike<number>} `out`.
   */
  CopyIndex(name, index, out)
  {
    return this.Copy(name, out, index);
  }

  /**
   * Zero every byte - Carbon's `memset( &data, 0, sizeof(data) )`. Declared
   * defaults are NOT re-applied: memset does not respect them either, and a
   * caller that wants them writes them back explicitly, as Carbon does.
   *
   * @returns {RawData} This record.
   */
  Zero()
  {
    this._floats.fill(0);
    this._dirty = true;

    return this;
  }

  /**
   * Copy another record's bytes into this one wholesale - Carbon's by-value
   * struct assignment (`vsData = m_vsData`, cpp:1487). Both records must carry
   * the SAME layout: the bytes are copied without re-encoding, so a mismatched
   * stride would silently reinterpret every field after the first difference.
   *
   * @param {RawData} other The record to copy; it must have the same layout.
   * @returns {RawData} This record.
   * @throws {Error} When the layouts differ.
   */
  CopyFrom(other)
  {
    const source = other.GetLayout();

    // A store-registered layout and a RawData.create layout are distinct
    // objects for the same struct, so identity cannot be the only test - but
    // the STRIDE cannot stand in for it either: EveSpaceObjectVSData and
    // EveSpaceObjectPSData are both 116 floats and share nothing else. The
    // struct name is the test; an unnamed ad-hoc record needs the same layout
    // object.
    const sameStruct = this._struct !== null && other.GetStruct() === this._struct;

    if (!source || (!sameStruct && source !== this._layout))
    {
      throw new Error(
        `RawData: CopyFrom requires a record of the same struct (this "${this._struct}", other "${other.GetStruct() ?? "unknown"}")`
      );
    }

    this._floats.set(other.GetData());
    this._dirty = true;

    return this;
  }

  /**
   * A Float32 view over lanes of the record, sharing its bytes.
   *
   * @param {number} offset The first lane.
   * @param {number} total How many lanes.
   * @returns {Float32Array} The view.
   */
  _View(offset, total)
  {
    return this._floats.subarray(offset, offset + total);
  }

  /**
   * Asserts a field IS a matrix.
   *
   * @param {string} name The field name.
   * @throws {Error} When the field is not a matrix.
   */
  _AssertMatrix(name)
  {
    const field = this._Field(name);

    if (field.encoding !== RawDataType.MATRIX)
    {
      throw new Error(
        `RawData: field "${name}" is "${field.encoding}", not a matrix - use Set/Get, not the matrix accessors`
      );
    }
  }

  /**
   * Asserts a field written through Set or SetIndex is NOT a matrix, so the writer chooses the orientation.
   *
   * @param {string} name The field name.
   * @param {string} verb The calling method's name, used in the error message.
   * @throws {Error} When the field is a matrix.
   */
  _NotMatrix(name, verb)
  {
    const field = this._Field(name);

    if (field.encoding === RawDataType.MATRIX)
    {
      throw new Error(
        `RawData: field "${name}" is a matrix. Matrices must be explicitly set with or without transposing: use SetAndTranspose or SetWithoutTransposing (indexed variants for array elements), not ${verb}.`
      );
    }
  }

  /**
   * The record's lanes as 32-bit words, for UINT and INT fields written at their offsets (RawData.FieldOffset), as
   * Carbon assigns its struct's fields. A writer calls Invalidate after.
   *
   * @returns {Uint32Array} The slot's words.
   */
  GetUints()
  {
    return this._uints;
  }

  /**
   * A struct field's lane offset, for a class that resolves it once and writes the field directly.
   *
   * @param {string} struct The catalogued struct name.
   * @param {string} name The field.
   * @returns {number} The field's first lane in the struct.
   * @throws {Error} For an unknown struct or field.
   */
  static FieldOffset(struct, name)
  {
    const layout = CjsPerObjectLayouts.ToRawLayout(struct) ?? CjsPerFrameLayouts.ToRawLayout(struct);
    if (!layout) throw new Error(`RawData: no layout for struct "${struct}"`);
    const field = layout.fields[name];
    if (!field) throw new Error(`RawData: struct "${struct}" has no field "${name}"`);
    return field.offset;
  }

  /**
   * Writes a 4x4 matrix transposed at a lane offset: Carbon's `= Transpose( m )` staging fill, as SetAndTranspose
   * encodes it.
   *
   * @param {Float32Array} floats A record's floats.
   * @param {number} offset The field's first lane.
   * @param {ArrayLike<number>} m The logical matrix.
   */
  static WriteTransposed(floats, offset, m)
  {
    floats[offset] = m[0];
    floats[offset + 1] = m[4];
    floats[offset + 2] = m[8];
    floats[offset + 3] = m[12];
    floats[offset + 4] = m[1];
    floats[offset + 5] = m[5];
    floats[offset + 6] = m[9];
    floats[offset + 7] = m[13];
    floats[offset + 8] = m[2];
    floats[offset + 9] = m[6];
    floats[offset + 10] = m[10];
    floats[offset + 11] = m[14];
    floats[offset + 12] = m[3];
    floats[offset + 13] = m[7];
    floats[offset + 14] = m[11];
    floats[offset + 15] = m[15];
  }

  /**
   * Marks the payload as changed since the engine last uploaded it.
   *
   * Only meaningful for a PERSISTENT record - one owned by an object across
   * frames rather than leased from the arena. Carbon's equivalent is
   * `Tr2PersistentPerObjectData::InvalidateBufferData`, called once per frame
   * from the owner's async update (EveSpaceObject2.cpp:626-627); when the flag
   * is clear the engine rebinds the existing GPU buffer with no lock and no
   * memcpy (Tr2PersistentPerObjectData.h:118-124).
   *
   * A transient arena record needs none of this - it is filled and consumed
   * within the frame - so the flag simply stays true there.
   *
   * @returns {RawData} This record.
   */
  Invalidate()
  {
    this._dirty = true;

    return this;
  }

  /**
   * Whether the payload has changed since ClearDirty.
   *
   * @returns {boolean} The dirty flag.
   */
  IsDirty()
  {
    return this._dirty;
  }

  /**
   * Called by an uploader once the GPU buffer matches this payload.
   *
   * @returns {RawData} This record.
   */
  ClearDirty()
  {
    this._dirty = false;

    return this;
  }

  /**
   * A PERSISTENT record: one this object owns across frames, with its own
   * buffer, outside the arena.
   *
   * This is Carbon's second per-object shape. Most payloads are leased from the
   * frame pool and die at Reset, but five types keep theirs as members because
   * the values are stable across a frame AND are read back - EveSpaceObject2
   * reads its own stored matrices (cpp:3747) and hands shLighting to
   * attachments as a live pointer (cpp:1877-1883). Those are the records that
   * want Get.
   *
   * Defaults are applied once here rather than per allocation.
   *
   * Both catalogs are consulted. Per-frame buffers are only ever persistent -
   * the scene owns them across the frame and reads them back - so they have no
   * transient counterpart and never appear in an arena lease.
   *
   * @param {string} struct The catalogued struct name.
   * @returns {RawData} A new record with its own buffer and the layout's defaults applied.
   * @throws {Error} When neither catalog has the struct.
   */
  static create(struct)
  {
    const layout = CjsPerObjectLayouts.ToRawLayout(struct)
      ?? CjsPerFrameLayouts.ToRawLayout(struct);

    if (!layout)
    {
      throw new Error(`RawData: struct "${struct}" is in neither CjsPerObjectLayouts nor CjsPerFrameLayouts`);
    }

    const floats = new Float32Array(layout.stride);
    const uints = new Uint32Array(floats.buffer);

    for (const preset of layout.defaults)
    {
      floats.set(preset.values, preset.offset);
    }

    return new RawData(layout, floats, uints, struct);
  }

  /**
   * The packed Float32 slice - what the engine uploader memcpys/binds.
   *
   * @returns {Float32Array} The record's floats.
   */
  GetData()
  {
    return this._floats;
  }

  /**
   * The resolved layout (offsets/sizes/encodings) - the engine's bind map.
   *
   * @returns {object} The layout.
   */
  GetLayout()
  {
    return this._layout;
  }
}

meta.define({
  name: "RawData",
  chainTo: CjsConstantPayload
})(RawData);
