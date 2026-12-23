// Source: trinity/trinity/Shader/Parameter/TriTransformParameter.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { FNV1_INITIAL, hashFnv1Floats, hashFnv1String } from "#utils/hash";
import { TRITRANSFORMBASE } from "#consts/graphics";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

/** Composes authored translation, rotation, scale, and transform-base state into the matrix uploaded to a shader constant. */
@be.define({
  name: "TriTransformParameter",
  // TriTransformParameter.h:15: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectParameter ],
  // TriTransformParameter_Blue.cpp:11-24, in Carbon's order.
  interfaces: [ ITriEffectParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationCenter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "transformBase", be.READWRITE | be.PERSIST | be.ENUM, "blue.TRITRANSFORMBASE" ]
  ]
})
export class TriTransformParameter extends ITriEffectParameter
{

  /**
   * m_transformBase (TRITRANSFORMBASE - enum TRITRANSFORMBASE) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Shader/Parameter/TriTransformParameter_Blue.cpp:24); chooser TriTransformBase (trinity/trinity/TriConstants.cpp:111).
   */
  @type.int32
  @type.enum("blue.TRITRANSFORMBASE")
  transformBase = 0;

  /** m_rotationCenter (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  rotationCenter = vec3.create();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_worldTransform (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  worldTransform = mat4.create();

  /**
   * Native legacy-scene hook is empty (TriTransformParameter.h:42).
   *
   * @implemented
   * @param {object|null} _effectRes The shader; unused.
   * @carbon
   */
  RebuildEffectHandles(_effectRes)
  {
  }

  /**
   * The shader constant name the composed transform matrix is uploaded to.
   *
   * @implemented
   * @returns {string} The parameter's name.
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: transform base + translation/scaling/rotation bytes, then
   * name (Carbon hashes the contiguous transform-state struct region).
   *
   * @adapted no struct memory or name pointer to hash, so members and name characters are hashed: transformBase as a
   *   float, then translation, scaling and rotation, where Carbon's bytes run transformBase as an int, then scaling,
   *   rotationCenter, rotation, translation and worldTransform; not yet ported: rotationCenter and the world transform.
   *   startingHash defaults to the FNV-1 initial value, where Carbon's parameter has no default.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash = FNV1_INITIAL)
  {
    startingHash = hashFnv1Floats([this.transformBase], startingHash);
    startingHash = hashFnv1Floats(this.translation, startingHash);
    startingHash = hashFnv1Floats(this.scaling, startingHash);
    startingHash = hashFnv1Floats(this.rotation, startingHash);
    return hashFnv1String(this.name, startingHash);
  }

  /**
   * Carbon TriTransformParameter::CopyValueToEffect
   * (TriTransformParameter.cpp:30-66) builds the 6-arg TransformationMatrix
   * (math Matrix.cpp:66-143, scalingCenter NULL): row-vector
   * S * T(-rotationCenter) * R * T(rotationCenter + translation) - the scale
   * is about the TRUE ORIGIN while only the rotation pivots on
   * m_rotationCenter (translation bytes: t + rc - R*rc, rc UNSCALED). NOT
   * gl-matrix's fromRotationTranslationScaleOrigin, which scales about the
   * origin point too (t + o - R*(S*o)) - the two differ whenever
   * scaling != 1 and rotationCenter != 0. gl column order:
   * T(rc + t) * R * T(-rc) * S. NOTE: Carbon's TRITB_OBJECT branch
   * (cpp:48-66) additionally multiplies in the object world matrix - an
   * unported composition (the JS treats every non-FIXED base as the zeroed
   * inverse view only); when ported it must swap per the convention.
   * Carbon declaration: TriTransformParameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/TriTransformParameter.h:28).
   *
   * @adapted not yet ported: the TRITB_OBJECT branch's inverse object world matrix; a Float32Array view replaces the
   *   byte pointer, so whole floats are written. size defaults to 64 and context to null, where Carbon's parameters
   *   have no defaults; a size under 4 or one that is not a number writes all 16 floats, where Carbon writes size
   *   bytes, and the count is clamped to the view's length.
   * @param {number} _inputType The shader stage; unused.
   * @param {Float32Array} dest Receives the transposed matrix.
   * @param {number} [size] The destination's size in bytes; at most 16 floats are written.
   * @param {object|null} [context] The render context; unused.
   * @carbon
   */
  CopyValueToEffect(_inputType, dest, size = 64, context = null)
  {
    const transform = mat4.create();
    const rotationCenter = this.rotationCenter;
    // gl column build of T(rc + t) * R * T(-rc) * S, right-to-left:
    mat4.fromQuat(transform, this.rotation);
    mat4.translate(transform, transform, [-rotationCenter[0], -rotationCenter[1], -rotationCenter[2]]);
    mat4.scale(transform, transform, this.scaling);
    transform[12] += rotationCenter[0] + this.translation[0];
    transform[13] += rotationCenter[1] + this.translation[1];
    transform[14] += rotationCenter[2] + this.translation[2];
    if (this.transformBase !== 0)
    {
      // TriTransformParameter.cpp:36-45 requires the inverse view only for non-fixed bases.
      const baseTransform = mat4.clone(Tr2Renderer.GetInverseViewTransform());
      baseTransform[12] = 0;
      baseTransform[13] = 0;
      baseTransform[14] = 0;
      // Carbon (row-vector): texTransform *= original - the base transform
      // applies first, the authored SRT last.
      mat4.multiply(transform, transform, baseTransform);
    }
    const out = mat4.create();
    mat4.transpose(out, transform);
    const count = Math.min(16, Math.floor(Number(size) / 4) || 16, dest.length);
    for (let i = 0; i < count; i++)
    {
      dest[i] = out[i];
    }
  }

  static TRITRANSFORMBASE = TRITRANSFORMBASE;

}

// Exact identities from TriTransformParameter_Blue.cpp; no exposure chain.
