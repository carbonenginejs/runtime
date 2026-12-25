import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSetItem.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSetItem.cpp
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";


/**
 * One authored plane: its bone attachment, placement, colour, two independently
 * transformed and scrolling texture layers, mask atlas slot and blink data.
 */
@be.define({
  name: "EvePlaneSetItem",
  // EvePlaneSetItem.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EvePlaneSetItem_Blue.cpp:10-23, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer1Transform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer2Transform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer1Scroll", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer2Scroll", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maskAtlasID", be.READWRITE | be.PERSIST ],
    [ meta.ATTR, "blinkData", meta.PERSIST ]
  ]
})
export class EvePlaneSetItem extends IRoot
{

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /** m_layer1Transform (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  layer1Transform = vec4.fromValues(1, 1, 0, 0);

  /** m_layer2Transform (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  layer2Transform = vec4.fromValues(1, 1, 0, 0);

  /** m_layer1Scroll (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  layer1Scroll = vec4.create();

  /** m_layer2Scroll (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  layer2Scroll = vec4.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_maskAtlasID (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  maskAtlasID = 0;

  /** m_boneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  boneIndex = 0;

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  // Carbon omits this SOF-authored value from Blue serialization, but it is
  // part of the editable plane description and must survive values exchange.

  /** @carbon */
  @type.vec4
  blinkData = vec4.fromValues(1, 0, 1, 0);

  /**
   * Fills the caller-owned out box with the plane's unit box transformed by its
   * rotation, position and scaling.
   *
   * @adapted Carbon returns AxisAlignedBox by value; JavaScript fills a caller-supplied
   *   box3.
   * @carbon
   * @param {box3} out Receives the plane's box in set space.
   * @returns {box3} out
   */
  GetBounds(out)
  {
    // Carbon TransformationMatrix(scaling, rotation, position).
    const transform = mat4.fromRotationTranslationScale(
      EvePlaneSetItem._transform,
      this.rotation,
      this.position,
      this.scaling
    );
    return box3.transformMat4(out, EvePlaneSetItem._bounds, transform);
  }

  /**
   * The parent bone this plane rides.
   *
   * @implemented
   * @carbon
   * @returns {number} The bone index.
   */
  GetBoneIndex()
  {
    return this.boneIndex;
  }

  static _bounds = box3.fromValues(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5);

  static _transform = mat4.create();

  static _transformedBounds = box3.create();
}
