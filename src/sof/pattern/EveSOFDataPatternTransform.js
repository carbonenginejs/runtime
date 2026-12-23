import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";

/** Stores pattern position, scale, rotation, and mirror settings and composes their transformation matrix. */
@be.define({
  name: "EveSOFDataPatternTransform",
  // EveSOFData.h:389-390: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:216-222, in Carbon's order.
  members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isMirrored", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataPatternTransform extends IRoot
{

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_isMirrored (bool) [READWRITE, PERSIST] */
  @type.boolean
  isMirrored = false;

  /**
   * Clears the projection transform while retaining its value objects: position and scaling become
   * zero, rotation identity, and mirroring off.
   *
   * @returns {this} This transform.
   */
  Empty()
  {
    vec3.set(this.position, 0, 0, 0);
    vec3.set(this.scaling, 0, 0, 0);
    quat.identity(this.rotation);
    this.isMirrored = false;
    return this;
  }

  /**
   * Copies the transform state retained by a Trinity custom mask.
   *
   * @param {object|null} customMask The custom mask's `translation`, `scaling`, `rotation` and `isMirrored`; null
   *   empties the transform.
   * @returns {this} This transform.
   */
  SetFromCustomMask(customMask)
  {
    if (!customMask) return this.Empty();
    vec3.copy(this.position, customMask.translation);
    vec3.copy(this.scaling, customMask.scaling);
    quat.copy(this.rotation, customMask.rotation);
    this.isMirrored = Boolean(customMask.isMirrored);
    return this;
  }

  /**
   * Composes the Carbon position/rotation/scaling fields into a matrix.
   *
   * @param {mat4} out The matrix to write.
   * @returns {mat4} `out`, built from rotation, position and scaling.
   */
  GetTransform(out)
  {
    return mat4.fromRotationTranslationScale(out, this.rotation, this.position, this.scaling);
  }

}
