import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/TriValueBinding.h (trinity a0d47196)
// Source: trinity/trinity/TriValueBinding.cpp (trinity a0d47196)
// Source: trinity/trinity/TriValueBinding_Blue.cpp (trinity a0d47196)
import { exposure as be } from "#be";
import { type } from "#schema";
import { VARTYPE } from "#consts/blue";
import * as CcpLog from "#logging";
import { ClassInfo } from "#exposure/ClassInfo";
import { INotify } from "#exposure/interfaces/INotify";
import { ITriReroutable } from "../ITriReroutable.js";
import { ITr2ValueBinding } from "../../curves/ITr2ValueBinding.js";
import { TriCurveSampler } from "../../curves/TriCurveSampler.js";
import { vec4 } from "#math/vec4";
/** @import { TriCurveSetTime } from "../../curves/TriCurveSetTime.js" */
/** @import { VarEntry } from "#exposure/VarEntry" */

// CopyValueAt's local `Vector4 sampled` (TriValueBinding.cpp:89), allocated once; the copy reads it before notifying.
const sampled = vec4.create();

// Carbon's empty `TriCurveSampler()` that Initialize resets m_sampler to (TriValueBinding.cpp:356). It is shared and
// never written: an empty sampler samples nothing, so only TriCurveSampler.find allocates, where Carbon builds one.
const emptySampler = new TriCurveSampler();

// The copy functions of TriValueBinding.cpp:105-306, one per Carbon function and template instance. Carbon's take two
// pointers; each here takes a holder and an index in it, which is a member's float array and an element index, or an
// object and a member key. JavaScript computes in double, and a result bound for a float is rounded to one with
// Math.fround, as Carbon's cast to the destination type rounds it, so a value already stored compares equal.

/**
 * Copies a value unchanged; the scale and offset are not applied.
 * Carbon: Copy<int64_t> (trinity/trinity/TriValueBinding.cpp:105-116)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @returns {boolean} Whether the destination changed.
 */
function Copy__Int64(source, sourceIndex, destination, destinationIndex)
{
  const value = source[sourceIndex];
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies a float as a bool, true when it is not zero; the scale and offset are not applied.
 * Carbon: Copy<float, bool> (trinity/trinity/TriValueBinding.cpp:105-116)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @returns {boolean} Whether the destination changed.
 */
function Copy__FloatBool(source, sourceIndex, destination, destinationIndex)
{
  const value = source[sourceIndex] !== 0;
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies sixteen floats unchanged; the scale and offset are not applied.
 * Carbon: Copy<Matrix> (trinity/trinity/TriValueBinding.cpp:105-116)
 *
 * @param {ArrayLike<number>} source The source matrix.
 * @param {number} sourceIndex The source matrix's first element.
 * @param {ArrayLike<number>} destination The destination matrix.
 * @param {number} destinationIndex The destination matrix's first element.
 * @returns {boolean} Whether the destination changed.
 */
function Copy__Matrix(source, sourceIndex, destination, destinationIndex)
{
  for (let i = 0; i < 16; i++)
  {
    if (source[sourceIndex + i] !== destination[destinationIndex + i])
    {
      // The elements before i are already equal.
      for (; i < 16; i++) destination[destinationIndex + i] = source[sourceIndex + i];
      return true;
    }
  }
  return false;
}

/**
 * Copies `source * scale + offset.x`, cast to an unsigned byte.
 * Carbon: TransformAndCopy<uint8_t> (trinity/trinity/TriValueBinding.cpp:118-129)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopy__UInt8(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = (source[sourceIndex] * scale + offset[0]) & 0xff;
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies `source * scale + offset.x`, cast to a bool: true when it is not zero.
 * Carbon: TransformAndCopy<bool> (trinity/trinity/TriValueBinding.cpp:118-129)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopy__Bool(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = source[sourceIndex] * scale + offset[0] !== 0;
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies `source * scale + offset.x`, cast to a 16-bit integer.
 * Carbon: TransformAndCopy<int16_t> (trinity/trinity/TriValueBinding.cpp:118-129)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopy__Int16(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = (source[sourceIndex] * scale + offset[0]) << 16 >> 16;
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies `source * scale + offset.x`, cast to a 32-bit integer.
 * Carbon: TransformAndCopy<int32_t> (trinity/trinity/TriValueBinding.cpp:118-129)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopy__Int32(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = (source[sourceIndex] * scale + offset[0]) | 0;
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies `source * scale + offset.x`, rounded to a float.
 * Carbon: TransformAndCopy<float> and TransformAndCopy<double, float> (trinity/trinity/TriValueBinding.cpp:118-129)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopy__Float(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = Math.fround(source[sourceIndex] * scale + offset[0]);
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies `source * scale + offset.x` as a double.
 * Carbon: TransformAndCopy<double, double, double> and TransformAndCopy<float, double, double>
 * (trinity/trinity/TriValueBinding.cpp:118-129)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {object} destination The destination value's holder.
 * @param {string|number} destinationIndex The destination value's key or element index.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopy__Double(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = source[sourceIndex] * scale + offset[0];
  if (value !== destination[destinationIndex])
  {
    destination[destinationIndex] = value;
    return true;
  }
  return false;
}

/**
 * Copies a two-component vector, each component `source * scale + offset`.
 * Carbon: TransformAndCopyVector<Vector2> (trinity/trinity/TriValueBinding.cpp:131-142)
 *
 * @param {ArrayLike<number>} source The source floats.
 * @param {number} sourceIndex The source vector's first element.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopyVector__Vector2(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const x = Math.fround(source[sourceIndex] * scale + offset[0]);
  const y = Math.fround(source[sourceIndex + 1] * scale + offset[1]);
  if (x !== destination[destinationIndex] || y !== destination[destinationIndex + 1])
  {
    destination[destinationIndex] = x;
    destination[destinationIndex + 1] = y;
    return true;
  }
  return false;
}

/**
 * Copies a three-component vector, each component `source * scale + offset`.
 * Carbon: TransformAndCopyVector<Vector3> (trinity/trinity/TriValueBinding.cpp:131-142)
 *
 * @param {ArrayLike<number>} source The source floats.
 * @param {number} sourceIndex The source vector's first element.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopyVector__Vector3(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const x = Math.fround(source[sourceIndex] * scale + offset[0]);
  const y = Math.fround(source[sourceIndex + 1] * scale + offset[1]);
  const z = Math.fround(source[sourceIndex + 2] * scale + offset[2]);
  if (x !== destination[destinationIndex] || y !== destination[destinationIndex + 1] || z !== destination[destinationIndex + 2])
  {
    destination[destinationIndex] = x;
    destination[destinationIndex + 1] = y;
    destination[destinationIndex + 2] = z;
    return true;
  }
  return false;
}

/**
 * Copies a four-component vector, each component `source * scale + offset`.
 * Carbon: TransformAndCopyVector<Vector4> (trinity/trinity/TriValueBinding.cpp:131-142)
 *
 * @param {ArrayLike<number>} source The source floats.
 * @param {number} sourceIndex The source vector's first element.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function TransformAndCopyVector__Vector4(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const x = Math.fround(source[sourceIndex] * scale + offset[0]);
  const y = Math.fround(source[sourceIndex + 1] * scale + offset[1]);
  const z = Math.fround(source[sourceIndex + 2] * scale + offset[2]);
  const w = Math.fround(source[sourceIndex + 3] * scale + offset[3]);
  if (
    x !== destination[destinationIndex] || y !== destination[destinationIndex + 1] ||
    z !== destination[destinationIndex + 2] || w !== destination[destinationIndex + 3]
  )
  {
    destination[destinationIndex] = x;
    destination[destinationIndex + 1] = y;
    destination[destinationIndex + 2] = z;
    destination[destinationIndex + 3] = w;
    return true;
  }
  return false;
}

/**
 * Copies a matrix's translation, its elements 12 to 14, as a three-component vector.
 * Carbon: ExtractMatrixPos3 (trinity/trinity/TriValueBinding.cpp:144-147)
 *
 * @param {ArrayLike<number>} source The source matrix.
 * @param {number} sourceIndex The source matrix's first element.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function ExtractMatrixPos3(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  return TransformAndCopyVector__Vector3(source, sourceIndex + 12, destination, destinationIndex, scale, offset);
}

/**
 * Copies a matrix's last row, its elements 12 to 15, as a four-component vector: Carbon reads four floats from the
 * translation's address.
 * Carbon: ExtractMatrixPos4 (trinity/trinity/TriValueBinding.cpp:149-152)
 *
 * @param {ArrayLike<number>} source The source matrix.
 * @param {number} sourceIndex The source matrix's first element.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function ExtractMatrixPos4(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  return TransformAndCopyVector__Vector4(source, sourceIndex + 12, destination, destinationIndex, scale, offset);
}

/**
 * Copies one float to all three components of a vector, `source * scale + offset` each.
 * Carbon: Copy32BitFloatToVector3 (trinity/trinity/TriValueBinding.cpp:154-165)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function Copy32BitFloatToVector3(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = source[sourceIndex] * scale;
  const x = Math.fround(value + offset[0]);
  const y = Math.fround(value + offset[1]);
  const z = Math.fround(value + offset[2]);
  if (x !== destination[destinationIndex] || y !== destination[destinationIndex + 1] || z !== destination[destinationIndex + 2])
  {
    destination[destinationIndex] = x;
    destination[destinationIndex + 1] = y;
    destination[destinationIndex + 2] = z;
    return true;
  }
  return false;
}

/**
 * Copies one float to all four components of a vector, `source * scale + offset` each.
 * Carbon: Copy32BitFloatToVector4 (trinity/trinity/TriValueBinding.cpp:167-178)
 *
 * @param {object} source The source value's holder.
 * @param {string|number} sourceIndex The source value's key or element index.
 * @param {ArrayLike<number>} destination The destination floats.
 * @param {number} destinationIndex The destination vector's first element.
 * @param {number} scale The binding's scale.
 * @param {Float32Array} offset The binding's offset.
 * @returns {boolean} Whether the destination changed.
 */
function Copy32BitFloatToVector4(source, sourceIndex, destination, destinationIndex, scale, offset)
{
  const value = source[sourceIndex] * scale;
  const x = Math.fround(value + offset[0]);
  const y = Math.fround(value + offset[1]);
  const z = Math.fround(value + offset[2]);
  const w = Math.fround(value + offset[3]);
  if (
    x !== destination[destinationIndex] || y !== destination[destinationIndex + 1] ||
    z !== destination[destinationIndex + 2] || w !== destination[destinationIndex + 3]
  )
  {
    destination[destinationIndex] = x;
    destination[destinationIndex + 1] = y;
    destination[destinationIndex + 2] = z;
    destination[destinationIndex + 3] = w;
    return true;
  }
  return false;
}

/**
 * The component a `.x`, `.y`, `.z` or `.w` suffix names, or `.r`, `.g`, `.b`, `.a`.
 * Carbon: GetItemOffset (trinity/trinity/TriValueBinding.cpp:328-347)
 *
 * @param {string} item The text after the attribute's dot.
 * @returns {number} The component's element index, or -1 where Carbon returns nullopt.
 */
function GetItemOffset(item)
{
  if (item === "x" || item === "r") return 0;
  if (item === "y" || item === "g") return 1;
  if (item === "z" || item === "b") return 2;
  if (item === "w" || item === "a") return 3;
  return -1;
}

/**
 * Copies one attribute of a source object onto an attribute of a destination
 * object, applying a scale and per-component offset through the copy function
 * chosen when the endpoints resolve.
 */
@be.define({
  notOwned: [
    "_sourceObject",
    "sourceObject",
    "_destinationObject",
    "destinationObject"
  ],
  name: "TriValueBinding",
  // TriValueBinding.h:14-16: the C++ base list, in Carbon's order.
  inherit: [ INotify, ITr2ValueBinding ],
  // TriValueBinding_Blue.cpp:12-107, in Carbon's order.
  interfaces: [ ITr2ValueBinding, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "isValid" ],
    [ be.ATTR, "isWeak", be.READ ],
    [ be.ATTR, "isEnabled", be.READWRITE ],
    [ be.ATTR, "sourceObject", be.PERSISTONLY, "_sourceObject" ],
    [ be.PROP, "sourceObject" ],
    [ be.ATTR, "sourceAttribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destinationObject", be.PERSISTONLY, "_destinationObject" ],
    [ be.PROP, "destinationObject" ],
    [ be.ATTR, "destinationAttribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "timeOffset", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "copyValueCallable", be.READWRITE | be.NOTIFY ]
  ]
})
export class TriValueBinding extends INotify
{
  /**
   * Removes this binding from its current reroutable destination.
   * Carbon: ~TriValueBinding (trinity/trinity/TriValueBinding.cpp:25-32).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    const destination = BeClasses.DynamicCast(this.GetCurrentDestinationObject(), ITriReroutable);
    if (destination) destination.UnregisterBinding(this);
  }

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /**
   * Native readonly validity property.
   *
   * @implemented
   * @returns {boolean} Whether a copy function was picked.
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /** m_isWeak (bool) [READ] */
  @type.boolean
  isWeak = false;

  /** m_isEnabled (bool) [READWRITE] */
  @type.boolean
  isEnabled = true;

  /** Native persisted endpoint storage; readers bypass the live setter.
   * Carbon: TriValueBinding::m_sourceObject (trinity/trinity/TriValueBinding.h:61); MAP_ATTRIBUTE (trinity/trinity/TriValueBinding_Blue.cpp:40).
   */

  /** Carbon: m_sourceObject (trinity/trinity/TriValueBinding.h:61).
   */
  @type.object.ref("IRoot")
  _sourceObject = null;

  // Native MAP_ATTRIBUTE storage and MAP_PROPERTY access remain separate.

  /**
   * Reads the current source endpoint, resolving a weak reference when used.
   *
   * @implemented
   * @returns {object|null} Binding result.
   */
  @type.object.ref("IRoot")
  get sourceObject()
  {
    return this.GetCurrentSourceObject();
  }

  /**
   * Replaces the source endpoint through its binding setter.
   *
   * @implemented
   * @param {*} value Incoming value.
   * @returns {void} No return value.
   */
  set sourceObject(value)
  {
    this.SetSourceObject(value);
  }

  /** m_sourceAttribute (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  sourceAttribute = "";

  /** Native persisted endpoint storage; readers bypass the live setter.
   * Carbon: TriValueBinding::m_destinationObject (trinity/trinity/TriValueBinding.h:63); MAP_ATTRIBUTE (trinity/trinity/TriValueBinding_Blue.cpp:56).
   */

  /** Carbon: m_destinationObject (trinity/trinity/TriValueBinding.h:63).
   */
  @type.object.ref("IRoot")
  _destinationObject = null;

  // Native MAP_ATTRIBUTE storage and MAP_PROPERTY access remain separate.

  /**
   * Reads the current destination endpoint, resolving a weak reference when
   * used.
   *
   * @implemented
   * @returns {object|null} Binding result.
   */
  @type.object.ref("IRoot")
  get destinationObject()
  {
    return this.GetCurrentDestinationObject();
  }

  /**
   * Replaces the destination endpoint through its binding setter.
   *
   * @implemented
   * @param {*} value Incoming value.
   * @returns {void} No return value.
   */
  set destinationObject(value)
  {
    this.SetDestinationObject(value);
  }

  /** m_destinationAttribute (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  destinationAttribute = "";

  /** m_scale (float) [READWRITE, PERSIST] */
  @type.float32
  scale = 1;

  /** m_offset (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  offset = vec4.create();

  /**
   * m_timeOffset (float) [READWRITE, PERSIST, NOTIFY]: seconds the source curve is sampled behind the curve set's
   * time (ahead when negative), so several bindings can drive different targets from one curve at different times
   * without moving it. Only a curve bound through its currentValue is sampled, and only when a curve set applies the
   * binding; other bindings copy the value as it stands (TriValueBinding_Blue.cpp:82-98).
   */
  @type.float32
  timeOffset = 0;

  /** m_copyValueCallable (BlueScriptCallback) [READWRITE, NOTIFY] */
  @type.scriptCallback
  copyValueCallable = null;

  /**
   * m_source (void*, TriValueBinding.h:74): where a copy reads. It holds the source value: the source member's float
   * array, or null for any other member, which is read from the current source object by its key.
   *
   * @carbon
   */
  _source = null;

  /** Ours: the source value's key or element index in `_source`, standing for m_source's byte offset. */
  _sourceIndex = 0;

  /**
   * m_destination (void*, TriValueBinding.h:75): where a copy writes, held as `_source` is; a rerouted destination's
   * float view once one is registered.
   *
   * @carbon
   */
  _destination = null;

  /** Ours: the destination value's key or element index in `_destination`, standing for m_destination's offset. */
  _destinationIndex = 0;

  /**
   * m_sourceItemOffset (uint8_t, TriValueBinding.h:81): the component a `.x` to `.w` source suffix names, as an
   * element index where Carbon keeps a byte offset.
   *
   * @carbon
   */
  _sourceItemOffset = 0;

  /**
   * m_destItemOffset (uint8_t, TriValueBinding.h:82): the component a `.x` to `.w` destination suffix names, as an
   * element index where Carbon keeps a byte offset; a rerouted destination is written at it.
   *
   * @carbon
   */
  _destItemOffset = 0;

  /**
   * Runtime source object weak state for the portable binding adapter.
   *
   * @carbon
   */
  _sourceObjectWeak = null;

  /**
   * Runtime destination object weak state for the portable binding adapter.
   *
   * @carbon
   */
  _destinationObjectWeak = null;

  /**
   * m_copyFunc (CopyFunc, TriValueBinding.h:102-103): the copy function DetermineCopyFunc picked, or null.
   *
   * @carbon
   */
  _copyFunc = null;

  /**
   * Stands for m_notifyPtr (INotify*, TriValueBinding.h:100): the destination member's key when the destination is an
   * INotify and the member is NOTIFY, otherwise null. The destination is fetched when a copy notifies, so a weak
   * binding holds no reference to it.
   */
  _notifyMember = null;

  /** Runtime reroutable destination state for the portable binding adapter. */
  _reroutableDestination = null;

  /**
   * m_sampler (TriCurveSampler, TriValueBinding.h:97): set when the source is a curve bound through its
   * currentValue, so an offset binding can evaluate it at its own time without moving the curve.
   *
   * @carbon
   */
  _sampler = emptySampler;

  /**
   * m_sampleOffset (uint8_t, TriValueBinding.h:98): where the source sits inside the sampled value, as an element
   * index where Carbon keeps a byte offset: the bound component of a float array, 0 for a scalar.
   *
   * @carbon
   */
  _sampleOffset = 0;

  /**
   * Resolves both endpoints and picks the copy function, which sets isValid; a
   * copyValueCallable needs no attributes and no copy function, and an
   * ITriReroutable destination is registered with, and written through its
   * destination when that is large enough for the copy. A source bound through
   * a curve's currentValue also gets a sampler for time offsets. Initialize
   * warns when a source or destination attribute has no row ("Source attribute
   * '…' not valid", "Destination attribute '…' not valid"), when a rerouted
   * destination is smaller than the copy ("Rerouted destination too small!"),
   * and when a time offset has no sampler.
   * Carbon: TriValueBinding::Initialize (trinity/trinity/TriValueBinding.cpp:350-477, trinity a0d47196)
   *
   * @adapted GetDestination returns the native pointer and size as a JavaScript record.
   *   Adapted: BLUEMAPMEMBEROFFSET becomes a holder and index: a float array member's storage at element 0, or the object's other members by their key.
   * @returns {void} No return value.
   * @carbon
   */
  Initialize()
  {
    this._LeaveReroutableDestination();
    this._reroutableDestination = null;
    this._source = null;
    this._sourceIndex = 0;
    this._destination = null;
    this._destinationIndex = 0;
    this._copyFunc = null;
    this._notifyMember = null;
    this._sampler = emptySampler;
    this._sampleOffset = 0;

    const sourceObject = this.GetCurrentSourceObject();
    const destinationObject = this.GetCurrentDestinationObject();

    if (!sourceObject || !destinationObject)
    {
      // No point doing anything yet - all copy functions need a source and destination object
      return;
    }

    if (this.copyValueCallable === null && (!this.sourceAttribute || !this.destinationAttribute))
    {
      // All copy functions except the Python callback require a source and destination attribute
      return;
    }

    let dataSize = 0;

    this._sourceItemOffset = 0;
    let sourceFloatArrayAsFloat = false;
    let sourceAttr = this.sourceAttribute;
    const sourceDot = sourceAttr.indexOf(".");
    if (sourceDot !== -1)
    {
      const offset = GetItemOffset(sourceAttr.slice(sourceDot + 1));
      if (offset !== -1)
      {
        sourceFloatArrayAsFloat = true;
        this._sourceItemOffset = offset;
      }
      sourceAttr = sourceAttr.slice(0, sourceDot);
    }

    this._destItemOffset = 0;
    let destFloatArrayAsFloat = false;
    let destAttr = this.destinationAttribute;
    const destDot = destAttr.indexOf(".");
    if (destDot !== -1)
    {
      const offset = GetItemOffset(destAttr.slice(destDot + 1));
      if (offset !== -1)
      {
        destFloatArrayAsFloat = true;
        this._destItemOffset = offset;
      }
      destAttr = destAttr.slice(0, destDot);
    }

    if (this.copyValueCallable === null)
    {
      const srcEntry = TriValueBinding.findEntry(sourceAttr, TriValueBinding._classTypeOf(sourceObject));
      const dstEntry = TriValueBinding.findEntry(destAttr, TriValueBinding._classTypeOf(destinationObject));
      if (srcEntry !== null && dstEntry !== null)
      {
        if (srcEntry.type === VARTYPE.FLOATARRAY) this._source = sourceObject[srcEntry.key];
        else this._sourceIndex = srcEntry.key;
        if (dstEntry.type === VARTYPE.FLOATARRAY) this._destination = destinationObject[dstEntry.key];
        else this._destinationIndex = dstEntry.key;
        dataSize = this._DetermineCopyFunc(srcEntry, dstEntry, dataSize, sourceFloatArrayAsFloat, destFloatArrayAsFloat);

        // A time offset only means something for the value a curve produces, so
        // only a typed curve bound through its currentValue can be sampled.
        if (this._copyFunc !== null && sourceAttr === "currentValue")
        {
          this._sampler = TriCurveSampler.find(sourceObject, srcEntry);
          // The source may already be one component (currentValue.y), so copy from the same place inside the sampled
          // value.
          this._sampleOffset = this._source === null ? 0 : this._sourceIndex;
        }
      }
      else
      {
        if (srcEntry === null)
        {
          CcpLog.CCP_LOGWARN("TriValueBinding: Source attribute '%s' not valid", this.sourceAttribute);
        }
        if (dstEntry === null)
        {
          CcpLog.CCP_LOGWARN("TriValueBinding: Destination attribute '%s' not valid", this.destinationAttribute);
        }
      }

      if (dstEntry !== null && dstEntry.notify && BeClasses.DynamicCast(destinationObject, INotify) !== null)
      {
        this._notifyMember = dstEntry.key;
      }
    }

    if (this._copyFunc !== null)
    {
      const reroutable = BeClasses.DynamicCast(destinationObject, ITriReroutable);
      if (reroutable)
      {
        reroutable.RegisterBinding(this);
        this._reroutableDestination = this.isWeak ? new WeakRef(destinationObject) : destinationObject;
        const { dest, size } = reroutable.GetDestination();
        if (size >= dataSize)
        {
          this._destination = dest;
          this._destinationIndex = this._destItemOffset;
        }
        else
        {
          CcpLog.CCP_LOGWARN("TriValueBinding: Rerouted destination too small!");
        }
      }
    }

    // TriValueBinding.cpp:473-476.
    if (this.timeOffset !== 0 && !this._sampler.IsValid())
    {
      CcpLog.CCP_LOGWARN(
        "TriValueBinding \"%s\": timeOffset ignored - source '%s' is not the currentValue of a scalar, vector, quaternion or color curve",
        this.name,
        this.sourceAttribute
      );
    }
  }

  /**
   * Whether the binding copies now: it is enabled and, when weak, both
   * endpoints are still alive.
   * Carbon: TriValueBinding::CanCopy (trinity/trinity/TriValueBinding.cpp:38-45, trinity a0d47196)
   *
   * @implemented
   * @returns {boolean} Whether CopyValue and CopyValueAt copy.
   * @carbon
   */
  _CanCopy()
  {
    if (!this.isEnabled)
    {
      return false;
    }
    return !this.isWeak || Boolean(this._sourceObjectWeak.deref() && this._destinationObjectWeak.deref());
  }

  /**
   * Copies through the copy function, notifying the destination when the value
   * changed and its member is NOTIFY; with no copy function, runs the callback.
   * Carbon: TriValueBinding::CopyFrom (trinity/trinity/TriValueBinding.cpp:47-63, trinity a0d47196)
   *
   * @adapted takes the source as a holder and index where Carbon takes a pointer, and a null destination holder is the current destination object; returns whether a value changed (true after the callback) where Carbon's is void, for CopyValue's callers.
   * @param {object} source The source value's holder.
   * @param {string|number} sourceIndex The source value's key or element index in it.
   * @returns {boolean} Whether a value changed.
   * @carbon
   */
  _CopyFrom(source, sourceIndex)
  {
    if (this._copyFunc !== null)
    {
      const destination = this._destination ?? this.GetCurrentDestinationObject();
      if (this._copyFunc(source, sourceIndex, destination, this._destinationIndex, this.scale, this.offset))
      {
        if (this._notifyMember !== null)
        {
          this.GetCurrentDestinationObject().OnModified(this._notifyMember);
        }
        return true;
      }
      return false;
    }
    else if (this.copyValueCallable !== null)
    {
      this.copyValueCallable(this.GetCurrentSourceObject(), this.GetCurrentDestinationObject());
      return true;
    }
    return false;
  }

  /**
   * Copies the source value to the destination as it stands.
   * Carbon: TriValueBinding::CopyValue (trinity/trinity/TriValueBinding.cpp:65-71, trinity a0d47196)
   *
   * @adapted returns _CopyFrom's result where Carbon's is void; Tr2DynamicBinding.Update passes it on.
   * @returns {boolean} Whether a value changed.
   * @carbon
   */
  CopyValue()
  {
    if (this._CanCopy())
    {
      return this._CopyFrom(this._source ?? this.GetCurrentSourceObject(), this._sourceIndex);
    }
    return false;
  }

  /**
   * Copies the value for a curve set applying its bindings at the given time. With a time offset and a sampler, the
   * source curve is evaluated at the curve set's time shifted by the offset into a local value, rather than moving
   * the curve: its current value is shared with other bindings and readers, and stateful curves must only ever see
   * their curve set's time.
   * Carbon: TriValueBinding::CopyValueAt (trinity/trinity/TriValueBinding.cpp:73-91, trinity a0d47196)
   *
   * @implemented
   * @param {TriCurveSetTime} time The curve set's time.
   * @returns {void}
   * @carbon
   */
  CopyValueAt(time)
  {
    if (!this._CanCopy())
    {
      return;
    }

    if (this.timeOffset === 0 || !this._sampler.IsValid())
    {
      this._CopyFrom(this._source ?? this.GetCurrentSourceObject(), this._sourceIndex);
      return;
    }

    this._sampler.Sample(time.Shifted(this.timeOffset), sampled);
    this._CopyFrom(sampled, this._sampleOffset);
  }

  /**
   * Re-resolves the endpoints and copy function after any field change.
   *
   * @param {string|null} [_value] Changed member name.
   * @returns {boolean} Binding result.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    this.Initialize();
    return true;
  }

  /**
   * The destination attribute string, including any .x/.r component suffix.
   *
   * @implemented
   * @returns {string} Binding result.
   * @carbon
   */
  GetDestinationAttributeName()
  {
    return this.destinationAttribute;
  }

  /**
   * Sets the source attribute and a strongly held source object; the binding
   * uses them from the next Initialize.
   * Carbon: TriValueBinding::SetSource (trinity/trinity/TriValueBinding.cpp:807-813, trinity a0d47196)
   *
   * @implemented
   * @param {string} sourceAttribute Source member name with an optional component.
   * @param {object|null} sourceObject Source endpoint.
   * @returns {void} No return value.
   * @carbon
   */
  SetSource(sourceAttribute, sourceObject)
  {
    this.sourceAttribute = sourceAttribute;
    this._sourceObject = sourceObject;
    this._sourceObjectWeak = null;
    this.isWeak = false;
  }

  /**
   * Sets the destination attribute and a strongly held destination object; the
   * binding uses them from the next Initialize.
   * Carbon: TriValueBinding::SetDestination (trinity/trinity/TriValueBinding.cpp:815-821, trinity a0d47196)
   *
   * @implemented
   * @param {string} destinationAttribute Destination member name with an optional component.
   * @param {object|null} destinationObject Destination endpoint.
   * @returns {void} No return value.
   * @carbon
   */
  SetDestination(destinationAttribute, destinationObject)
  {
    this.destinationAttribute = destinationAttribute;
    this._destinationObject = destinationObject;
    this._destinationObjectWeak = null;
    this.isWeak = false;
  }

  /**
   * Sets the multiplier applied to the source value before the offset is added.
   *
   * @adapted Normalizes the JavaScript argument to a number before assigning the native float multiplier.
   * @param {number} scale Source multiplier.
   * @returns {void} No return value.
   * @carbon
   */
  SetScale(scale)
  {
    this.scale = Number(scale);
  }

  /**
   * Binds both endpoints through WeakRef so the binding keeps neither object
   * alive, sets the scale and four-component offset, then initializes and
   * returns whether the result is valid.
   *
   * @adapted Uses WeakRef for Carbon's BlueWeakRef endpoints and returns validity as a JavaScript convenience.
   * @param {*} source Source value or endpoint.
   * @param {string} sourceAttribute Source member name with an optional component.
   * @param {*} destination Destination storage or endpoint.
   * @param {string} destinationAttribute Destination member name with an optional component.
   * @param {number} [scale] Source multiplier.
   * @param {ArrayLike|number} [offset] Component offset or four-component value offset.
   * @returns {boolean} Binding result.
   * @carbon
   */
  CreateWeakBinding(source, sourceAttribute, destination, destinationAttribute, scale = 1, offset = [0, 0, 0, 0])
  {
    this._LeaveReroutableDestination();
    this._reroutableDestination = null;
    if (
      !TriValueBinding._isReference(source) ||
      !TriValueBinding._isReference(destination)
    )
    {
      return false;
    }
    this.isWeak = true;
    this._sourceObject = null;
    this._destinationObject = null;
    this._sourceObjectWeak = source ? new WeakRef(source) : { deref: () => source };
    this._destinationObjectWeak = destination ? new WeakRef(destination) : { deref: () => destination };
    this.sourceAttribute = String(sourceAttribute ?? "");
    this.destinationAttribute = String(destinationAttribute ?? "");
    this.scale = Number(scale);
    for (let index = 0; index < 4; index++) this.offset[index] = Number(offset[index] ?? 0);
    this.Initialize();
    return this.IsValid();
  }

  /**
   * Whether the last Initialize picked a copy function.
   * Carbon: TriValueBinding::IsValid (trinity/trinity/TriValueBinding.cpp:843-846, trinity a0d47196)
   *
   * @implemented
   * @returns {boolean} Binding result.
   * @carbon
   */
  IsValid()
  {
    return this._copyFunc !== null;
  }

  /**
   * Dereferences the source endpoint, honouring weak mode; null once a weakly
   * held source has been collected.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */
  GetCurrentSourceObject()
  {
    return this.isWeak ? (this._sourceObjectWeak ? this._sourceObjectWeak.deref() ?? null : null) : this._sourceObject;
  }

  /**
   * Dereferences the destination endpoint, honouring weak mode; null once a
   * weakly held destination has been collected.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */
  GetCurrentDestinationObject()
  {
    return this.isWeak ? (this._destinationObjectWeak ? this._destinationObjectWeak.deref() ?? null : null) : this._destinationObject;
  }

  /**
   * Carbon's second name for GetCurrentSourceObject.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */
  GetSourceObject()
  {
    return this.GetCurrentSourceObject();
  }

  /**
   * Rebinds the source object in place - weakly when the binding is weak - and
   * re-initializes, keeping the attribute names.
   *
   * @adapted Keeps the portable WeakRef or strong endpoint representation, normalizes nullish inputs, and picks the copy function again.
   * @param {object|null} sourceObject Source endpoint.
   * @returns {void} No return value.
   * @carbon
   */
  SetSourceObject(sourceObject)
  {
    if (this.isWeak)
    {
      this._sourceObjectWeak = sourceObject ? new WeakRef(sourceObject) : { deref: () => sourceObject ?? null };
    }
    else
    {
      this._sourceObject = sourceObject ?? null;
    }
    this.Initialize();
  }

  /**
   * Carbon's second name for GetCurrentDestinationObject.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */
  GetDestinationObject()
  {
    return this.GetCurrentDestinationObject();
  }

  /**
   * Rebinds the destination object in place - weakly when the binding is weak -
   * unregistering from any previous reroutable destination, and re-initializes.
   *
   * @adapted Keeps the portable WeakRef or strong endpoint representation, normalizes nullish inputs, detaches the old reroute and picks the copy function again.
   * @param {object|null} destinationObject Destination endpoint.
   * @returns {void} No return value.
   * @carbon
   */
  SetDestinationObject(destinationObject)
  {
    this._LeaveReroutableDestination();
    this._reroutableDestination = null;
    if (this.isWeak)
    {
      this._destinationObjectWeak = destinationObject ? new WeakRef(destinationObject) : { deref: () => destinationObject ?? null };
    }
    else
    {
      this._destinationObject = destinationObject ?? null;
    }
    this.Initialize();
  }

  /**
   * Writes copies into the view an ITriReroutable destination now stores its
   * value in, at the component the destination attribute names.
   * Carbon: TriValueBinding::RerouteDestination (trinity/trinity/TriValueBinding.cpp:479-482)
   *
   * @adapted takes the destination's float view where Carbon takes a pointer, and keeps the component as its element index.
   * @param {Float32Array} dest The view the destination stores its value in.
   * @returns {void} No return value.
   * @carbon
   */
  RerouteDestination(dest)
  {
    this._destination = dest;
    this._destinationIndex = this._destItemOffset;
  }

  /**
   * Picks the copy function for a source and destination member by their types,
   * moving the source or destination to the component a `.x` to `.w` suffix names
   * where the copy is of one float, and returns the byte size a rerouted
   * destination must hold. A pair it cannot copy leaves no copy function and
   * logs why.
   * Carbon: TriValueBinding::DetermineCopyFunc (trinity/trinity/TriValueBinding.cpp:484-805)
   *
   * @adapted moves `_sourceIndex` and `_destinationIndex` where Carbon moves its pointers. Of the four Blue math wrappers an IROOT member can be, ITriVector, ITriColor and ITriQuaternion are dropped (trinity/dropped/README.md), so the IROOT branches pick none of their copy functions and only warn.
   * @notImplemented CopyMatrixToTriMatrix (TriValueBinding.cpp:248-261, :746-757) for a TriMatrix destination: ITriMatrix is the character layer's, which trinity core does not import, so that pair warns as unmapped.
   * @param {VarEntry} srcEntry The source member's row.
   * @param {VarEntry} dstEntry The destination member's row.
   * @param {number} dataSize The byte size so far.
   * @param {boolean} sourceFloatArrayAsFloat Whether the source attribute names one component.
   * @param {boolean} destFloatArrayAsFloat Whether the destination attribute names one component.
   * @returns {number} The byte size a rerouted destination must hold.
   * @carbon
   */
  _DetermineCopyFunc(srcEntry, dstEntry, dataSize, sourceFloatArrayAsFloat, destFloatArrayAsFloat)
  {
    if (sourceFloatArrayAsFloat && srcEntry.type !== VARTYPE.FLOATARRAY)
    {
      CcpLog.CCP_LOGERR("TriValueBinding \"%s\": float swizzle (.xyzw) on a non-array source value \"%s\"", this.name, srcEntry.name);
      return dataSize;
    }
    if (destFloatArrayAsFloat && dstEntry.type !== VARTYPE.FLOATARRAY)
    {
      CcpLog.CCP_LOGERR("TriValueBinding \"%s\": float swizzle (.xyzw) on a non-array destination value \"%s\"", this.name, dstEntry.name);
      return dataSize;
    }

    if (srcEntry.type === dstEntry.type)
    {
      switch (srcEntry.type)
      {
        case VARTYPE.BYTE:
          this._copyFunc = TransformAndCopy__UInt8;
          dataSize = 1;
          break;

        case VARTYPE.BOOL:
          this._copyFunc = TransformAndCopy__Bool;
          dataSize = 1;
          break;

        case VARTYPE.SHORT:
          this._copyFunc = TransformAndCopy__Int16;
          dataSize = 2;
          break;

        case VARTYPE.LONG:
          this._copyFunc = TransformAndCopy__Int32;
          dataSize = 4;
          break;

        case VARTYPE.FLOAT:
          this._copyFunc = TransformAndCopy__Float;
          dataSize = 4;
          break;

        case VARTYPE.DOUBLE:
          this._copyFunc = TransformAndCopy__Double;
          dataSize = 8;
          break;

        case VARTYPE.INT64:
          this._copyFunc = Copy__Int64;
          dataSize = 8;
          break;

        case VARTYPE.FLOATARRAY:
          if (sourceFloatArrayAsFloat)
          {
            if (destFloatArrayAsFloat)
            {
              this._copyFunc = TransformAndCopy__Float;
              this._sourceIndex = this._sourceItemOffset;
              this._destinationIndex = this._destItemOffset;
              dataSize = 4;
            }
            else if (dstEntry.GetFloatArraySize() === 3)
            {
              this._sourceIndex = this._sourceItemOffset;
              this._copyFunc = Copy32BitFloatToVector3;
              dataSize = 12;
            }
            else if (dstEntry.GetFloatArraySize() === 4)
            {
              this._sourceIndex = this._sourceItemOffset;
              this._copyFunc = Copy32BitFloatToVector4;
              dataSize = 16;
            }
          }
          else
          {
            if (dstEntry.GetFloatArraySize() >= srcEntry.GetFloatArraySize())
            {
              switch (srcEntry.GetFloatArraySize())
              {
                case 2:
                  this._copyFunc = TransformAndCopyVector__Vector2;
                  // Fix (TriValueBinding.cpp:565-568; Carbon known defect CE-481): Carbon gives a two-float copy a data
                  // size of 12, so a Tr2Vector2Parameter destination, whose rerouted storage holds 8 bytes, logs
                  // "Rerouted destination too small!" and keeps writing the member while the shader reads the
                  // rerouted storage. We give it 8, the bytes the copy writes.
                  dataSize = 8;
                  break;
                case 3:
                  this._copyFunc = TransformAndCopyVector__Vector3;
                  dataSize = 12;
                  break;
                case 4:
                  this._copyFunc = TransformAndCopyVector__Vector4;
                  dataSize = 16;
                  break;
                case 16:
                  this._copyFunc = Copy__Matrix;
                  dataSize = 64;
                  break;

                default:
                  CcpLog.CCP_LOGWARN("TriValueBinding: Float array size not handled");
              }
            }
            else
            {
              if (srcEntry.GetFloatArraySize() === 16)
              {
                // if going from a full matrix to size 3 or 4, assume we're extracting position
                switch (dstEntry.GetFloatArraySize())
                {
                  case 3:
                    this._copyFunc = ExtractMatrixPos3;
                    dataSize = 12;
                    break;
                  case 4:
                    this._copyFunc = ExtractMatrixPos4;
                    dataSize = 16;
                    break;

                  default:
                    CcpLog.CCP_LOGWARN("TriValueBinding: src float array size is bigger than dst, and don't recognize dst");
                }
              }
              else
              {
                switch (dstEntry.GetFloatArraySize())
                {
                  case 2:
                    this._copyFunc = TransformAndCopyVector__Vector2;
                    dataSize = 8;
                    break;
                  case 3:
                    this._copyFunc = TransformAndCopyVector__Vector3;
                    dataSize = 12;
                    break;
                  case 4:
                    this._copyFunc = TransformAndCopyVector__Vector4;
                    dataSize = 16;
                    break;
                  default:
                    CcpLog.CCP_LOGWARN("TriValueBinding: Float array size not handled");
                }
              }
            }
          }
          break;

        case VARTYPE.IROOT:
        case VARTYPE.IROOTPTR:
        case VARTYPE.CHARARRAY:
        case VARTYPE.CSTRING:
        case VARTYPE.REFERENCE:
        case VARTYPE.WCSTRING:
        case VARTYPE.WREFERENCE:
        case VARTYPE.PYOBJECTPTR:
          // TODO: Do we want to handle those types?
          CcpLog.CCP_LOGWARN("TriValueBinding: Unsupported value type");
          break;

        default:
          CcpLog.CCP_LOGERR("TriValueBinding: Unknown blue type in member %s", srcEntry.name);
          break;
      }
    }
    else if (sourceFloatArrayAsFloat && srcEntry.type === VARTYPE.FLOATARRAY && dstEntry.type === VARTYPE.FLOAT)
    {
      this._copyFunc = TransformAndCopy__Float;
      this._sourceIndex = this._sourceItemOffset;
      dataSize = 4;
    }
    else if (sourceFloatArrayAsFloat && srcEntry.type === VARTYPE.FLOATARRAY && dstEntry.type === VARTYPE.DOUBLE)
    {
      this._copyFunc = TransformAndCopy__Double;
      this._sourceIndex = this._sourceItemOffset;
      dataSize = 8;
    }
    else if (srcEntry.type === VARTYPE.FLOAT && dstEntry.type === VARTYPE.FLOATARRAY)
    {
      if (destFloatArrayAsFloat)
      {
        this._copyFunc = TransformAndCopy__Float;
        this._destinationIndex = this._destItemOffset;
        dataSize = 4;
      }
      else if (dstEntry.GetFloatArraySize() === 3)
      {
        this._copyFunc = Copy32BitFloatToVector3;
        dataSize = 12;
      }
      else if (dstEntry.GetFloatArraySize() === 4)
      {
        this._copyFunc = Copy32BitFloatToVector4;
        dataSize = 16;
      }
    }
    else if (srcEntry.type === VARTYPE.FLOAT && dstEntry.type === VARTYPE.BOOL)
    {
      this._copyFunc = Copy__FloatBool;
      dataSize = 1;
    }
    else if (srcEntry.type === VARTYPE.FLOAT && dstEntry.type === VARTYPE.DOUBLE)
    {
      this._copyFunc = TransformAndCopy__Double;
      dataSize = 1;
    }
    else if (srcEntry.type === VARTYPE.DOUBLE && dstEntry.type === VARTYPE.FLOAT)
    {
      this._copyFunc = TransformAndCopy__Float;
      dataSize = 1;
    }
    else if (srcEntry.type === VARTYPE.IROOT)
    {
      // TriValueBinding.cpp:693-742: an ITriVector, ITriColor or ITriQuaternion source copies into a float array.
      // Those wrappers are dropped, so no source here is one.
      CcpLog.CCP_LOGWARN("TriValueBinding: No suitable mapping from '%s' to '%s'", srcEntry.name, dstEntry.name);
    }
    else if (dstEntry.type === VARTYPE.IROOT)
    {
      // TriValueBinding.cpp:744-798: a float array copies into an ITriMatrix, ITriVector, ITriColor or ITriQuaternion
      // destination. The last three are dropped and the first is not ported (see @notImplemented).
      CcpLog.CCP_LOGWARN("TriValueBinding: No suitable mapping from '%s' to '%s'", srcEntry.name, dstEntry.name);
    }
    else
    {
      CcpLog.CCP_LOGWARN("TriValueBinding: Source and destination types don't match");
    }
    return dataSize;
  }

  /**
   * Dereferences the registered reroutable destination, which is held weakly for
   * weak bindings.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @returns {object|null} Binding result.
   */
  _GetReroutableDestination()
  {
    return this._reroutableDestination instanceof WeakRef
      ? this._reroutableDestination.deref() ?? null
      : this._reroutableDestination;
  }

  /**
   * Takes this binding off the reroutable destination it registered with, if it has one.
   *
   * Calls `UnregisterBinding` on the destination from `_GetReroutableDestination`.
   */
  _LeaveReroutableDestination()
  {
    const destination = this._GetReroutableDestination();
    if (destination !== null) destination.UnregisterBinding(this);
  }

  /**
   * Finds the attribute row of a name along the class's exposure chain: its
   * own table, then each parent's, the first row with no getter and the name.
   * Carbon: TriValueBinding::FindEntry (trinity/trinity/TriValueBinding.cpp:280-296)
   *
   * @adapted No byte offset is accumulated: the row's JavaScript key locates the member. Only Carbon's rows (origin BLUE) are searched, as Carbon's table holds only its own.
   * @param {string} name The exposed member name.
   * @param {ClassInfo|null} type The class information to search from, or null.
   * @returns {VarEntry|null} The row, or null.
   */
  static findEntry(name, type)
  {
    // Loop over all entries - this double loop covers chaining
    for (; type; type = type.parentClassInfo)
    {
      const memberTable = type.memberTable;
      for (let i = 0; i < memberTable.length; i++)
      {
        const entry = memberTable[i];
        if (entry.origin === ClassInfo.Origin.BLUE && !entry.getProperty && entry.name === name)
        {
          return entry;
        }
      }
    }
    return null;
  }

  /**
   * The class information of an endpoint, or null for a JavaScript object with
   * no class record, which has no rows.
   * Custom: Carbon's endpoint is an IRoot, whose ClassType() always answers.
   * @param {object} object An endpoint.
   * @returns {ClassInfo|null} Its class information, or null.
   */
  static _classTypeOf(object)
  {
    for (let type = object.constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      const info = ClassInfo.getData(type);
      if (info !== null) return info;
    }
    return null;
  }

  /**
   * Whether a value can be held by WeakRef, i.e. an object or a function.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {*} value Incoming value.
   * @returns {boolean} Binding result.
   */
  static _isReference(value)
  {
    return value !== null && (typeof value === "object" || typeof value === "function");
  }
}

// TriValueBinding_Blue.cpp: concrete self, binding, notify; EXPOSURE_END.
