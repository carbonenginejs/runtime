import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveCustomMask.h
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveCustomMask.cpp
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveCustomMask_Blue.cpp
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";


/**
 * One oriented box projected onto a hull that replaces a source material with a
 * chosen blend of target materials inside it.
 */
@be.define({
  name: "EveCustomMask",
  // EveCustomMask.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveCustomMask_Blue.cpp:9-19, in Carbon's order.
  members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "materialIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "targetMaterials", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isMirrored", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "clampU", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "clampV", be.READWRITE | be.PERSIST ]
  ]
})

export class EveCustomMask extends IRoot
{
  static CUSTOM_MASK_COUNT = 2;

  /** m_clampU (bool) [READWRITE, PERSIST] */
  @type.boolean
  clampU = false;

  /** m_clampV (bool) [READWRITE, PERSIST] */
  @type.boolean
  clampV = false;

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_materialIndex (uint8_t) [READWRITE, PERSIST] */
  @type.uint8
  materialIndex = 0;

  /** m_isMirrored (bool) [READWRITE, PERSIST] */
  @type.boolean
  isMirrored = false;

  /** m_targetMaterials (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  targetMaterials = vec4.fromValues(1, 1, 1, 1);

  /**
   * Assigns the mask's placement, mirroring, UV clamping, source material index
   * and target material weights in one call.
   *
   * @adapted
   * @carbon
   * @param {vec3} position The mask position.
   * @param {vec3} scaling The mask scaling.
   * @param {quat} rotation The mask rotation.
   * @param {boolean} isMirrored Whether the mask is mirrored.
   * @param {boolean} clampU Whether the mask clamps U.
   * @param {boolean} clampV Whether the mask clamps V.
   * @param {number} sourceMaterialID The source material index; only the low eight bits are kept.
   * @param {vec4} targets The target material weights.
   * @returns {boolean} Always true.
   */
  Setup(position, scaling, rotation, isMirrored, clampU, clampV, sourceMaterialID, targets)
  {
    vec3.copy(this.position, position);
    vec3.copy(this.scaling, scaling);
    quat.copy(this.rotation, rotation);
    this.isMirrored = !!isMirrored;
    this.clampU = !!clampU;
    this.clampV = !!clampV;
    this.materialIndex = Number(sourceMaterialID) & 0xff;
    vec4.copy(this.targetMaterials, targets);
    return true;
  }

  /**
   * Builds the box to draw when visualising this mask: the mask placement with its extents scaled by the owner's radius and flattened along X.
   *
   * @adapted
   * @param {Array} out - caller-owned mat4
   * @param {number} objectRadius The owner's radius.
   * @returns {Array} out
   * @carbon
   */
  GetDebugDrawMatrix(out, objectRadius)
  {
    const radius = Number(objectRadius);
    const scale = vec3.fromValues(0.1 * radius, this.scaling[1] * radius, this.scaling[2] * radius);
    return mat4.fromRotationTranslationScale(out, this.rotation, this.position, scale);
  }

  /**
   * Writes this mask into one of the two custom-mask slots of the per-object value structs: the transposed inverse placement plus the enable and mirror flags for the vertex stage, and the source material ID, target weights and UV clamps for the pixel stage. These are CPU-side value records; nothing is uploaded here.
   *
   * @adapted
   * @param {number} index - custom-mask slot, 0 or 1
   * @param {RawData} vsData The vertex-stage per-object values.
   * @param {RawData} psData The pixel-stage per-object values.
   * @returns {boolean} Always true.
   * @carbon
   */
  FillPerObjectData(index, vsData, psData)
  {
    // Carbon TransformationMatrix(scaling, rotation, position); gl takes
    // (rotation, translation, scale) - the same matrix, different argument order.
    const transform = mat4.fromRotationTranslationScale(EveCustomMask._transformScratch, this.rotation, this.position, this.scaling);
    const inverse = mat4.inverseCarbon(EveCustomMask._inverseScratch, transform);
    // Carbon stores Transpose(invCustomMaskTransform); SetAndTranspose performs
    // that, so the LOGICAL inverse is what gets passed.
    vsData.SetAndTransposeIndex("customMaskMatrix", index, inverse);
    vsData.SetIndex("customMaskData", index, vec4.set(EveCustomMask._vector4Scratch, 1, this.isMirrored ? 1 : 0, 0, 0));
    psData.SetIndex("customMaskMaterialIDs", index, vec4.set(EveCustomMask._vector4Scratch, this.materialIndex, 0, 0, 0));
    psData.SetIndex("customMaskTargets", index, this.targetMaterials);

    // customMaskClamps is ONE vec4 shared by both slots: slot n owns lanes
    // 2n and 2n+1 (EveCustomMask.cpp:80-81).
    const clamps = psData.Copy("customMaskClamps", EveCustomMask._vector4Scratch);
    clamps[index * 2] = this.clampU ? 1 : 0;
    clamps[index * 2 + 1] = this.clampV ? 1 : 0;
    psData.Set("customMaskClamps", clamps);
    return true;
  }

  /**
   * Clears a custom-mask slot in the per-object value structs so the slot contributes nothing; the UV clamp values are left as they were.
   *
   * @adapted
   * @param {number} index - custom-mask slot, 0 or 1
   * @param {RawData} vsData The vertex-stage per-object values.
   * @param {RawData} psData The pixel-stage per-object values.
   * @returns {boolean} Always true.
   * @carbon
   */
  static ZeroPerObjectData(index, vsData, psData)
  {
    // Carbon quirk (EveCustomMask.cpp:88-93): the zeroing path clears the
    // matrix, data, material IDs and targets but NOT customMaskClamps, so a
    // slot that stops being filled keeps its last clamp lanes. Reproduced.
    vsData.SetAndTransposeIndex("customMaskMatrix", index, EveCustomMask._identity);
    vsData.SetIndex("customMaskData", index, EveCustomMask._zero4);
    psData.SetIndex("customMaskMaterialIDs", index, EveCustomMask._zero4);
    psData.SetIndex("customMaskTargets", index, EveCustomMask._zero4);
    return true;
  }

  /** A zeroed vec4, for the slot-clearing writes. */
  static _zero4 = vec4.create();

  /** Identity, for the cleared custom-mask matrix slot. */
  static _identity = mat4.create();

  /** FillPerObjectData's transform and its inverse, made once. */
  static _transformScratch = mat4.create();

  /** @type {mat4} */
  static _inverseScratch = mat4.create();

  /** FillPerObjectData's Vector4 temporaries, each consumed by the write that receives it. */
  static _vector4Scratch = vec4.create();
}
