import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSetItem.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSetItem.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSetItem_Blue.cpp
import { vec3 } from "#math/vec3";
import { box3 } from "#math/box3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";

/**
 * One authored sprite: its bone attachment, position, blink timing, scale range,
 * falloff and normal and warp colours.
 */
@be.define({
  name: "EveSpriteSetItem",
  // EveSpriteSetItem.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSpriteSetItem_Blue.cpp:10-54, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "blinkRate", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blinkPhase", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "falloff", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "warpColor", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSpriteSetItem extends IRoot
{
  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_blinkRate (float) [READWRITE, PERSIST] */
  @type.float32
  blinkRate = 0.1;

  /** m_blinkPhase (float) [READWRITE, PERSIST] */
  @type.float32
  blinkPhase = 0;

  /** m_minScale (float) [READWRITE, PERSIST] */
  @type.float32
  minScale = 1;

  /** m_maxScale (float) [READWRITE, PERSIST] */
  @type.float32
  maxScale = 10;

  /** m_falloff (float) [READWRITE, PERSIST] */
  @type.float32
  falloff = 0;


  /** m_position (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  position = vec3.create();


  /** m_color (Color) [READWRITE, NOTIFY, PERSIST] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);


  /** m_warpColor (Color) [READWRITE, NOTIFY, PERSIST] */
  @type.color
  warpColor = vec4.fromValues(1, 1, 1, 1);

  /** m_boneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  boneIndex = 0;

  /**
   * Carbon EveSpriteSetItem::GetBounds (cpp:35-38): Sphere(position, maxScale)
   * - the sprite at its largest blink scale. `out` is required; the item-set
   * bounds builder supplies its own scratch.
   *
   * @adapted Carbon returns Sphere by value; JavaScript follows the runtime sphere
   *   out-parameter convention.
   * @carbon
   * @param {box3} out Receives the box around the sprite at its maximum scale.
   * @returns {box3} out
   */
  GetBounds(out)
  {
    return box3.fromPositionRadius(out, this.position, this.maxScale);
  }

  /**
   * The parent bone this sprite rides.
   *
   * @implemented
   * @carbon
   * @returns {number} The bone index.
   */
  GetBoneIndex()
  {
    return this.boneIndex;
  }
}
