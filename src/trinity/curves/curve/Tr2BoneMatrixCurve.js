// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve.h
// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve.cpp
// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve_Blue.cpp
// Source: trinity/trinity/Include/Tr2Curve.h
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { isArrayLike } from "#utils/is";
import { BlueList, ITriFunction, ITriCurveLength, IInitialize } from "#blue";
import { type } from "#schema";
import { Tr2MatrixKey } from "../key/Tr2MatrixKey.js";


const SPHERICAL_LINEAR = 4;


/**
 * Matrix function that tracks a named bone on a skinned object, returning the
 * authored transform composed with that bone's current matrix and the object's
 * world transform rather than sampling its own keys.
 */
@be.define({
  name: "Tr2BoneMatrixCurve",
  inherit: [ IInitialize, ITriCurveLength ],
  // Tr2BoneMatrixCurve_Blue.cpp:23-97, in Carbon's order.
  interfaces: [ ITriFunction, IInitialize, ITriCurveLength ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "length", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cycle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reversed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR, "endValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "skinnedObject", be.READWRITE ],
    [ be.ATTR, "keys", be.PERSISTONLY ],
    [ be.PROP, "bone" ],
    [ be.ATTR, "transform", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "AddKey", be.WRAP ],
    [ be.METHOD, "RemoveKey", be.WRAP ],
    [ be.METHOD, "GetKeyCount", be.WRAP ],
    [ be.METHOD, "GetValueAt", be.WRAP ],
    [ be.METHOD, "GetKeyValue", be.WRAP ],
    [ be.METHOD, "GetKeyTime", be.WRAP ],
    [ be.METHOD, "GetKeyInterpolation", be.WRAP ],
    [ be.METHOD, "SetKeyValue", be.WRAP ],
    [ be.METHOD, "SetKeyTime", be.WRAP ],
    [ be.METHOD, "SetKeyInterpolation", be.WRAP ],
    [ be.METHOD, "Sort", be.WRAP ]
  ]
})
export class Tr2BoneMatrixCurve extends ITriFunction
{
  /**
   * Shared identity matrix copied when AddKey receives no value; a JavaScript helper.
   * @type {Float32Array}
   */
  static _identityMatrix = mat4.create();

  /**
   * JavaScript side table retaining each matrix key's unpersisted native interpolation mode.
   * @type {WeakMap<Tr2MatrixKey, number>}
   */
  static _keyInterpolations = new WeakMap();

  /**
   * Native curve-template name identifying this bone-matrix function (std::string m_name).
   * @type {string}
   */

  @type.string
  name = "";

  /**
   * Authored duration in seconds used by endpoint sampling and key sorting (native float m_length).
   * @type {number}
   */

  @type.float32
  length = 1;

  /**
   * Native repetition flag; sampling past length continues tracking the bone when enabled.
   * @type {boolean}
   */

  @type.boolean
  cycle = true;

  /**
   * Native reverse flag; noncycling samples past length select startValue when enabled.
   * @type {boolean}
   */

  @type.boolean
  reversed = false;

  /**
   * Initial matrix returned for nonpositive sample time or duration (native Matrix m_startValue).
   * @type {Float32Array}
   */

  @type.mat4
  startValue = mat4.create();

  /**
   * Matrix cached by the last UpdateValue call (native Matrix m_currentValue).
   * @type {Float32Array}
   */
  @type.mat4
  currentValue = mat4.create();

  /**
   * Final matrix returned past the duration of a noncycling forward curve (native Matrix m_endValue).
   * @type {Float32Array}
   */

  @type.mat4
  endValue = mat4.create();

  /**
   * Source of the tracked bone matrix and world transform (native Tr2SkinnedObjectPtr).
   * @type {Tr2SkinnedObject|null}
   */
  @type.object.ref.weak("Tr2SkinnedObject")
  skinnedObject = null;

  /**
   * Persisted matrix-key sequence retained for editing and endpoint rollover; bone tracking ignores key interpolation.
   * @type {Tr2MatrixKey[]}
   */
  @type.list("Tr2MatrixKey")
  keys = new BlueList(Tr2MatrixKey, { className: "Tr2MatrixKey" });

  /**
   * Additional transform applied in bone-local space before the bone and world transforms (native Matrix m_transform).
   * @type {Float32Array}
   */

  @type.mat4
  transform = mat4.create();

  /** Native live bone property; setting it uses the retained name lookup adapter. */
  @type.string
  get bone()
  {
    return this.GetBone();
  }
  /** Sets the live bone name through the existing lookup adapter. */
  set bone(value)
  {
    this.SetBone(value);
  }

  /**
   * Backing name for the live bone property; the JavaScript adapter resolves this name on each sample.
   * @type {string}
   * @carbon
   */
  _bone = "";

  /**
   * Per-instance temporary matrix for composition and endpoint swaps in the JavaScript adapter.
   * @type {Float32Array}
   */
  _scratch = mat4.create();

  /**
   * m_cachedJoint: the resolved joint index, ~0u until resolved (cpp:28).
   *
   * @carbon
   */
  _cachedJoint = 0xffffffff;

  /**
   * m_skeletonTag: the skeleton the cached joint belongs to, ~0u initially (cpp:29).
   *
   * @carbon
   */
  _skeletonTag = 0xffffffff;

  /**
   * Gets the native curve template's name.
   *
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the native curve template's name.
   *
   * @implemented
   */
  SetName(value)
  {
    this.name = value;
  }

  /**
   * Initializes sorted keys and cached value.
   *
   * @adapted native Initialize only sorts; the existing JS adapter also samples zero.
   */
  Initialize()
  {
    this.Sort();
    this.UpdateValue(0);
    return true;
  }

  /**
   * Gets authored duration.
   *
   * @adapted retains the JS last-key fallback when authored length is zero.
   */
  Length()
  {
    const keys = this.keys;
    const length = this.length;
    return length || (keys.length ? keys[keys.length - 1].time : 0);
  }

  /**
   * Updates cached matrix value.
   *
   * @adapted
   */
  UpdateValue(time)
  {
    this.GetValueAt(time, this.currentValue);
  }

  /**
   * Gets matrix value at a time.
   *
   * @adapted the matrix is written into out rather than returned by value.
   */
  GetValueAt(time, out)
  {
    // Native Tr2CurveBase gates precede bone interpolation; its key segments
    // do not affect this subclass, whose Interpolate ignores both keys.
    if (Number.isNaN(time)) time = 0;
    if (this.length <= 0 || time <= 0) return mat4.copy(out, this.startValue);
    if (time > this.length && !this.cycle)
      return mat4.copy(out, this.reversed ? this.startValue : this.endValue);
    return this.Interpolate(out);
  }

  /**
   * Gets matrix value at a time.
   *
   * @adapted the matrix is written into out rather than returned by value.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * Sorts keys by time.
   *
   * @implemented
   */
  Sort()
  {
    const keys = this.keys;
    keys.sort((a, b) => a.time - b.time);
    const lastKey = keys.at(-1);
    const length = this.length;
    if (lastKey && lastKey.time > length)
    {
      const previousLength = this.length;
      mat4.copy(this._scratch, this.endValue);
      this.length = lastKey.time;
      mat4.copy(this.endValue, lastKey.value);
      if (previousLength > 0)
      {
        lastKey.time = previousLength;
        mat4.copy(lastKey.value, this._scratch);
      }
    }
  }

  /**
   * Adds a matrix key.
   *
   * @adapted retains the JS direct key insertion and endpoint rollover helper.
   */
  AddKey(time, value = null)
  {
    const keyValue = value ?? Tr2BoneMatrixCurve._identityMatrix;
    const keys = this.keys;
    for (let i = 0; i < this.keys.length; i++)
    {
      const key = keys[i];
      if (key.time === time)
      {
        mat4.copy(key.value, keyValue);
        return i;
      }
    }
    this._AddKey_(time, keyValue);
    const key = keys[keys.length - 1];
    this.Sort();
    return keys.indexOf(key);
  }

  /**
   * Appends a matrix key at the given time, without sorting.
   *
   * Carbon: Tr2BoneMatrixCurve::AddKey_ (trinity/trinity/Curves/Tr2BoneMatrixCurve.cpp:64-76). Creates the
   * key, copies the time and matrix, stamps the curve's m_interpolation (SPHERICAL_LINEAR from the constructor,
   * cpp:31) and appends it with Insert( -1 ).
   *
   * @adapted the key's unpersisted interpolation lives in the _keyInterpolations side table, because
   *   Tr2MatrixKey stores no interpolation field, and the curve has no m_interpolation member, so the
   *   constructor's SPHERICAL_LINEAR is stamped directly. Native returns without adding when CreateInstance
   *   fails; JavaScript construction cannot fail.
   * @param {number} time Key time in seconds.
   * @param {Float32Array} value Key matrix; copied into the new key.
   * @returns {void}
   * @carbon
   */
  _AddKey_(time, value)
  {
    const key = new Tr2MatrixKey();
    key.time = time;
    mat4.copy(key.value, value);
    Tr2BoneMatrixCurve._keyInterpolations.set(key, SPHERICAL_LINEAR);
    this.keys.push(key);
  }

  /**
   * Gets the number of matrix keys.
   *
   * @implemented
   */
  GetKeyCount()
  {
    return this.keys.length;
  }

  /**
   * Gets a key time, or the curve length when the index is out of range.
   *
   * @implemented
   */
  GetKeyTime(index)
  {
    return Number(this.keys[index]?.time ?? this.length);
  }

  /**
   * Sets a key time without reordering; Carbon requires an explicit Sort call.
   *
   * @implemented
   */
  SetKeyTime(index, time)
  {
    if (this.keys[index])
    {
      this.keys[index].time = Number(time);
    }
  }

  /**
   * @adapted returns a detached matrix rather than the native const reference.
   */
  GetKeyValue(index)
  {
    return mat4.clone(this.keys[index]?.value ?? this.endValue);
  }

  /**
   * @adapted validates and copies caller matrices into existing key storage.
   */
  SetKeyValue(index, value)
  {
    if (this.keys[index])
    {
      if (!isArrayLike(value, 16))
      {
        throw new TypeError("Matrix key values must contain 16 components");
      }
      mat4.copy(this.keys[index].value, value);
    }
  }

  /**
   * Gets a key interpolation, or Carbon's spherical-linear curve default.
   *
   * @implemented
   */
  GetKeyInterpolation(index)
  {
    const key = this.keys[index];
    return key
      ? Tr2BoneMatrixCurve._keyInterpolations.get(key) ?? SPHERICAL_LINEAR
      : SPHERICAL_LINEAR;
  }

  /**
   * Sets the unpersisted interpolation mode on an existing matrix key.
   *
   * @implemented
   */
  SetKeyInterpolation(index, interpolation)
  {
    const key = this.keys[index];
    if (key)
    {
      Tr2BoneMatrixCurve._keyInterpolations.set(key, Math.trunc(Number(interpolation)) >>> 0);
    }
  }

  /**
   * Removes a matrix key.
   *
   * @implemented
   */
  RemoveKey(index)
  {
    if (Number.isInteger(index) && index >= 0 && index < this.keys.length)
    {
      const [key] = this.keys.splice(index, 1);
      Tr2BoneMatrixCurve._keyInterpolations.delete(key);
      this.Sort();
    }
  }

  /**
   * Carbon SetBone (Tr2BoneMatrixCurve.cpp:51-55): the bone name, and the joint caches reset.
   *
   * @implemented
   * @carbon
   */

  SetBone(bone)
  {
    this._bone = bone;
    this._cachedJoint = this._skeletonTag = Tr2BoneMatrixCurve.INVALID_JOINT;
  }

  /**
   * Gets the source bone name.
   *
   * @implemented
   * @carbon
   */

  GetBone()
  {
    return this._bone;
  }

  /**
   * Gets the last key at or before a time, relying on the keys being sorted and
   * falling back to the first key when the time precedes all of them; returns
   * null for an empty curve.
   */
  GetKeyForTime(time)
  {
    const keys = this.keys;
    if (!this.keys.length)
    {
      return null;
    }
    let best = keys[0];
    for (const key of keys)
    {
      if (key.time <= time)
      {
        best = key;
      }
      else
      {
        break;
      }
    }
    return best;
  }

  /**
   * Carbon Interpolate (Tr2BoneMatrixCurve.cpp:123-152). It ignores both keys: without
   * a skinned object or bone name the result is identity; otherwise the joint index is
   * re-resolved whenever the skeleton tag changes, and the bone's transform is composed
   * as (m_transform * bone) * skinnedObject.GetTransform() in Carbon's row-vector order,
   * which gl-matrix writes right to left.
   *
   * @implemented
   * @param {mat4} out
   * @returns {mat4} out
   * @carbon
   */
  Interpolate(out)
  {
    const skinnedObject = this.skinnedObject;
    if (!skinnedObject || !this._bone)
    {
      return mat4.identity(out);
    }
    if (this._skeletonTag !== skinnedObject.GetSkeletonTag())
    {
      this._cachedJoint = skinnedObject.GetBoneIndex(this._bone);
      if (this._cachedJoint !== Tr2BoneMatrixCurve.INVALID_JOINT)
      {
        this._skeletonTag = skinnedObject.GetSkeletonTag();
      }
    }
    const bone = skinnedObject.GetBoneTransform(this._cachedJoint);
    if (!bone)
    {
      return mat4.identity(out);
    }
    mat4.multiply(this._scratch, bone, this.transform);
    const world = skinnedObject.GetTransform(Tr2BoneMatrixCurve._worldScratch);
    return mat4.multiply(out, world, this._scratch);
  }

  /** Carbon's ~0u: no joint resolved / no skeleton seen. */
  static INVALID_JOINT = 0xffffffff;

  static _worldScratch = mat4.create();
}

// Native table stops here; the C++ curve template is flattened above.
