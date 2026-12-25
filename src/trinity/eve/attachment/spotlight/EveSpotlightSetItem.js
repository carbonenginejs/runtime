import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSetItem.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSetItem.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSetItem_Blue.cpp
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";

/**
 * One authored spotlight: its bone attachment, placement matrix, the separate
 * cone, flare and sprite colours drawn for it, and whether booster gain
 * modulates it.
 */
@be.define({
  name: "EveSpotlightSetItem",
  // EveSpotlightSetItem.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSpotlightSetItem_Blue.cpp:10-24, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "coneColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spriteColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "flareColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boosterGainInfluence", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spriteScale", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSpotlightSetItem extends IRoot
{
  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_boneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  boneIndex = 0;

  /** m_coneColor (Color) [READWRITE, PERSIST] */
  @type.color
  coneColor = vec4.fromValues(1, 1, 1, 1);

  /** m_flareColor (Color) [READWRITE, PERSIST] */
  @type.color
  flareColor = vec4.fromValues(1, 1, 1, 1);

  /** m_spriteColor (Color) [READWRITE, PERSIST] */
  @type.color
  spriteColor = vec4.fromValues(1, 1, 1, 1);

  /** m_transform (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  transform = mat4.create();

  /** m_spriteScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  spriteScale = vec3.fromValues(1, 1, 1);

  /** m_boosterGainInfluence (bool) [READWRITE, PERSIST] */
  @type.boolean
  boosterGainInfluence = false;

  /**
   * Fills the caller-owned out box with the spotlight's unit box transformed by
   * its authored placement matrix.
   *
   * @adapted Carbon returns AxisAlignedBox by value; JavaScript fills a caller-supplied
   *   box3.
   * @carbon
   * @param {box3} out Receives the spotlight's box in set space.
   * @returns {box3} out
   */
  GetBounds(out)
  {
    return box3.transformMat4(out, EveSpotlightSetItem._bounds, this.transform);
  }

  /**
   * The parent bone this spotlight rides.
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
}
