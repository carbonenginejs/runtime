// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve.h
// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve.cpp
// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve_Blue.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { BlueList, ITriFunction, ITriCurveLength, IInitialize } from "#blue";
import { meta, type } from "#schema";
import { Tr2MatrixKey } from "../key/Tr2MatrixKey.js";
import { Tr2Curve } from "./Tr2Curve.js";
import { Interpolation } from "../../generated/include/enums.js";


/**
 * Matrix function that tracks a named bone on a skinned object, returning the
 * authored transform composed with that bone's current matrix and the object's
 * world transform rather than sampling its own keys. It is
 * `Tr2Curve<Tr2MatrixKey, PTr2MatrixKeyVector, Matrix>` (Tr2BoneMatrixCurve.h:38-39).
 */
@be.define({
  notOwned: [
    "skinnedObject"
  ],
  name: "Tr2BoneMatrixCurve",
  // Tr2BoneMatrixCurve.h:38-39: the C++ base list.
  inherit: [ Tr2Curve ],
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
@meta.ui({
  deprecated: true
})
export class Tr2BoneMatrixCurve extends Tr2Curve
{
  // Tr2CurveBase's members (Tr2Curve.h:52-68) that Tr2BoneMatrixCurve_Blue.cpp:29-40 maps, with the template's types
  // (KeyValue = Matrix, KeyList = PTr2MatrixKeyVector), with the values its Carbon constructor assigns (cpp:31-41).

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
   * Persisted matrix-key sequence retained for editing and endpoint rollover; bone tracking ignores the keys.
   * @type {Tr2MatrixKey[]}
   */
  @type.list("Tr2MatrixKey")
  keys = new BlueList();

  /**
   * Source of the tracked bone matrix and world transform (native Tr2SkinnedObjectPtr).
   * @type {Tr2SkinnedObject|null}
   */
  @type.object.ref("Tr2SkinnedObject")
  skinnedObject = null;

  /**
   * Additional transform applied in bone-local space before the bone and world transforms (native Matrix m_transform).
   * @type {Float32Array}
   */
  @type.mat4
  transform = mat4.create();

  /**
   * Native live bone property; setting it resets the joint cache.
   *
   * @returns {string} The bone's name.
   */
  @type.string
  get bone()
  {
    return this.GetBone();
  }
  /**
   * Sets the live bone name through SetBone.
   *
   * @param {string} value The bone's name.
   */
  set bone(value)
  {
    this.SetBone(value);
  }

  /**
   * m_bone: the name of the tracked bone.
   * @type {string}
   * @carbon
   */
  _bone = "";

  /**
   * Per-instance temporary matrix for composition and Sort's end-value swap.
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
   * Carbon's constructor (Tr2BoneMatrixCurve.cpp:26-42): the template's KeyValue is Matrix; new keys interpolate
   * spherically; the start, end and current values and the transform are identity; it cycles over a length of one
   * second, so it tracks the bone with no keys.
   *
   * @implemented
   */
  constructor()
  {
    super(mat4);
    this.interpolation = Interpolation.SPHERICAL_LINEAR;
    mat4.identity(this.startValue);
    mat4.identity(this.endValue);
    mat4.identity(this.currentValue);

    // Use settings that make it do something even if there are no keys.
    this.cycle = true;
    this.length = 1;

    mat4.identity(this.transform);
  }

  /**
   * Sorts the keys by time; when the last key is past the length, the length moves to it and its value becomes the
   * end value, and on a curve that had a length the key takes the old length and end value (Tr2BoneMatrixCurve.cpp:82-108).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Sort()
  {
    const keys = this.keys;
    if (keys.length)
    {
      if (keys.length > 1)
      {
        keys.Sort(Tr2BoneMatrixCurve.compareKeys, null);
      }
      // We might have added a key past the length of the curve.
      const back = keys[keys.length - 1];
      if (back.time > this.length)
      {
        const preLength = this.length;
        const endValue = mat4.copy(this._scratch, this.endValue);

        this.length = back.time;
        mat4.copy(this.endValue, back.value);
        if (preLength > 0)
        {
          back.time = preLength;
          mat4.copy(back.value, endValue);
        }
      }
    }
    this.lastKey = null;
    this.nextKey = null;
  }

  /**
   * Appends a matrix key at the given time, without sorting (Tr2BoneMatrixCurve.cpp:64-76): the key takes the time,
   * a copy of the matrix and the curve's interpolation.
   *
   * @implemented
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
    key.interpolation = this.interpolation;
    this.keys.Insert(-1, key);
  }

  /**
   * Carbon SetBone (Tr2BoneMatrixCurve.cpp:51-55): the bone name, and the joint caches reset.
   *
   * @implemented
   * @param {string} bone The bone name.
   * @returns {void}
   * @carbon
   */
  SetBone(bone)
  {
    this._bone = bone;
    this._cachedJoint = this._skeletonTag = Tr2BoneMatrixCurve.INVALID_JOINT;
  }

  /**
   * Gets the source bone name (Tr2BoneMatrixCurve.h:59-62).
   *
   * @implemented
   * @returns {string} The bone name.
   * @carbon
   */
  GetBone()
  {
    return this._bone;
  }

  /**
   * Carbon Interpolate (Tr2BoneMatrixCurve.cpp:123-152). It ignores both keys: without
   * a skinned object or bone name the result is identity; otherwise the joint index is
   * re-resolved whenever the skeleton tag changes, and the bone's transform is composed
   * as (m_transform * bone) * skinnedObject.GetTransform() in Carbon's row-vector order,
   * which gl-matrix writes right to left.
   *
   * @implemented
   * @param {mat4} out Receives the matrix.
   * @param {Tr2MatrixKey|null} _startKey Unused.
   * @param {Tr2MatrixKey|null} _endKey Unused.
   * @returns {mat4} out
   * @carbon
   */
  Interpolate(out, _startKey, _endKey)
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

  /**
   * Carbon's CompareKeys (Tr2BoneMatrixCurve.cpp:17-20): whether key a's time is before key b's.
   *
   * @implemented
   * @param {*} _context Unused.
   * @param {Tr2MatrixKey} a First key.
   * @param {Tr2MatrixKey} b Second key.
   * @returns {boolean} True when a is before b.
   * @carbon
   */
  static compareKeys(_context, a, b)
  {
    return a.time < b.time;
  }

  /** Carbon's ~0u: no joint resolved / no skeleton seen. */
  static INVALID_JOINT = 0xffffffff;

  static _worldScratch = mat4.create();
}
