import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.cpp:456-463
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:815-825
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";

/**
 * Stores a bone-relative scale, rotation, and translation and composes them into a transformation matrix.
 * Native IRoot-only data with a self-only Blue table. Its empty destructor and
 * constructor-owned vectors require no update or resource lifecycle.
 * GetTransform remains a JavaScript convenience; native stores these fields only.
 */
@be.define({
  name: "EveSOFDataTransform",
  // EveSOFData.h:156-157: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:817-823, in Carbon's order.
  members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataTransform extends IRoot
{
  /**
   * Locator translation in the owning hull or bone's coordinate space; native m_position (Vector3).
   * @type {Float32Array}
   */

  @type.vec3
  position = vec3.create();

  /**
   * Locator orientation quaternion (x, y, z, w); native m_rotation (Quaternion).
   * @type {Float32Array}
   */

  @type.quat
  rotation = quat.create();

  /**
   * Independent locator scale along each local axis; native m_scaling (Vector3).
   * @type {Float32Array}
   */

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /**
   * Owning bone index, or -1 for an unbound locator; native m_boneIndex (int32_t).
   * @type {number}
   */

  @meta.ui({
    widget: "boneindex"
  })
  @type.int32
  boneIndex = -1;

  /**
   * Composes rotation, position, and scale directly into the required output matrix.
   * Custom: retained JavaScript convenience for the native data-only record.
   * gl-matrix's (rotation, translation, scale) order represents Carbon's
   * TransformationMatrix(scale, rotation, translation) on the shared byte layout.
   * The bone transform is not applied here.
   * @param {Float32Array} out Destination matrix.
   * @returns {Float32Array} The destination matrix.
   */
  GetTransform(out)
  {
    return mat4.fromRotationTranslationScale(out, this.rotation, this.position, this.scaling);
  }

}

