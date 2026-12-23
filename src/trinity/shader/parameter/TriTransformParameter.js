// Source: trinity/trinity/Shader/Parameter/TriTransformParameter.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { hashFnv1Floats, hashFnv1String } from "#utils/hash";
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
  transformBase = TRITRANSFORMBASE.TRITB_FIXED;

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
   * Content hash: the transform state, from the base to the world transform, then the name
   * (TriTransformParameter.cpp:18-22).
   *
   * @adapted no struct memory or name pointer to hash, so the members, in Carbon's order, and the name's characters are
   *   hashed, transformBase as a float where Carbon's bytes hold an int; hashFnv1Floats reads NaN and -0 as 0 where
   *   Carbon hashes the raw bytes.
   * @param {number} startingHash The hash to continue from.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash)
  {
    startingHash = hashFnv1Floats([this.transformBase], startingHash);
    startingHash = hashFnv1Floats(this.scaling, startingHash);
    startingHash = hashFnv1Floats(this.rotationCenter, startingHash);
    startingHash = hashFnv1Floats(this.rotation, startingHash);
    startingHash = hashFnv1Floats(this.translation, startingHash);
    startingHash = hashFnv1Floats(this.worldTransform, startingHash);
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
   * T(rc + t) * R * T(-rc) * S. Under TRITB_FIXED that is the whole transform; any other base applies the inverse view's
   * rotation first, and TRITB_OBJECT the inverse of the object world's rotation after it (cpp:38-74).
   * Carbon declaration: TriTransformParameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/TriTransformParameter.h:28).
   *
   * @adapted a Float32Array view replaces the byte pointer, so whole floats are written.
   * @param {number} _inputType The shader stage; unused.
   * @param {Float32Array} dest Receives the transposed matrix.
   * @param {number} size The destination's size in bytes; at most 16 floats are written (TriTransformParameter.cpp:79).
   * @param {object} context The render context; unused.
   * @carbon
   */
  CopyValueToEffect(_inputType, dest, size, context)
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
    if (this.transformBase !== TRITRANSFORMBASE.TRITB_FIXED)
    {
      // TriTransformParameter.cpp:42-45: every base but TRITB_FIXED starts from the inverse view's rotation.
      const baseTransform = mat4.clone(Tr2Renderer.GetInverseViewTransform());
      baseTransform[12] = 0;
      baseTransform[13] = 0;
      baseTransform[14] = 0;

      if (this.transformBase === TRITRANSFORMBASE.TRITB_OBJECT)
      {
        // cpp:47-66: the inverse of the object world's rotation, the identity when the world does not invert.
        const { mat4_0 } = TriTransformParameter.scratch;
        if (!mat4.invert(mat4_0, this.worldTransform))
        {
          mat4.identity(mat4_0);
        }
        mat4_0[12] = 0;
        mat4_0[13] = 0;
        mat4_0[14] = 0;
        // Carbon (row-vector): texTransform = texTransform * mat - the view rotation first, then mat.
        mat4.multiply(baseTransform, mat4_0, baseTransform);
      }

      // Carbon (row-vector): texTransform *= original - the base transform
      // applies first, the authored SRT last.
      mat4.multiply(transform, transform, baseTransform);
    }
    const out = mat4.create();
    mat4.transpose(out, transform);
    const count = Math.min(16, Math.floor(Number(size) / 4));
    for (let i = 0; i < count; i++)
    {
      dest[i] = out[i];
    }
  }

  static TRITRANSFORMBASE = TRITRANSFORMBASE;

  /** CopyValueToEffect's inverse object world. */
  static scratch = { mat4_0: mat4.create() };

}

// Exact identities from TriTransformParameter_Blue.cpp; no exposure chain.
