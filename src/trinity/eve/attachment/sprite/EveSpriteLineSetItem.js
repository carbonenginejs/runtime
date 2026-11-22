import { exposure as be } from "#be";
import { IRoot } from "../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSetItem.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSetItem.cpp
import { quat } from "#math/quat";
import { box3 } from "#math/box3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";


/**
 * One authored run of identical sprites, laid out either evenly along a line or
 * distributed around a circle, with the blink timing and colour they share.
 */
@be.define({
  name: "EveSpriteLineSetItem",
  // EveSpriteLineSetItem.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSpriteLineSetItem_Blue.cpp:10-26, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isCircle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spacing", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blinkRate", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blinkPhase", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blinkPhaseShift", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "falloff", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSpriteLineSetItem extends IRoot
{

  @type.int32
  boneIndex = 0;

  @type.string
  name = "";

  @type.boolean
  isCircle = false;

  @type.vec3
  position = vec3.create();

  @type.quat
  rotation = quat.create();

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  @type.float32
  spacing = 1;

  @type.float32
  blinkRate = 0.1;

  @type.float32
  blinkPhase = 0;

  @type.float32
  blinkPhaseShift = 0;

  @type.float32
  minScale = 1;

  @type.float32
  maxScale = 10;

  @type.float32
  falloff = 0;

  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /**
   * Coerces an authored count field to a whole, non-negative sprite count; a
   * non-finite or non-positive value yields zero.
   */
  static GetSpriteCount(value)
  {
    const count = Math.trunc(Number(value));
    return Number.isFinite(count) && count > 0 ? count : 0;
  }

  /**
   * Fills the caller-owned out box with the run's bounds: for a circle, a box
   * around the position at the larger of the two radii; for a line, a box
   * centred on the run covering its full spaced length.
   *
   * @adapted
   * @carbon
   */

  GetBounds(out)
  {
    if (this.isCircle)
    {
      return box3.fromPositionRadius(out, this.position, Math.max(this.scaling[0], this.scaling[1]));
    }

    const count = EveSpriteLineSetItem.GetSpriteCount(this.scaling[0]);
    const direction = vec3.transformQuat(vec3.create(), EveSpriteLineSetItem._unitX, this.rotation);
    const distance = count * this.spacing;
    const center = vec3.scaleAndAdd(vec3.create(), this.position, direction, distance * 0.5);
    return box3.fromPositionRadius(out, center, distance * 0.5);
  }

  /**
   * The parent bone this sprite run rides.
   *
   * @implemented
   * @carbon
   */

  GetBoneIndex()
  {
    return this.boneIndex;
  }

  /**
   * Expands the run into its individual sprite positions in parent space -
   * stepped around the rotated ellipse for a circle, or spaced along the rotated
   * X axis for a line - as freshly allocated vectors.
   *
   * @adapted
   * @carbon
   */

  GetPositions()
  {
    const positions = [];
    if (this.isCircle)
    {
      const count = EveSpriteLineSetItem.GetSpriteCount(this.spacing);
      const step = Math.PI * 2 / this.spacing;
      for (let index = 0; index < count; index++)
      {
        const alpha = step * index;
        const position = vec3.fromValues(this.scaling[0] * Math.sin(alpha), 0, this.scaling[1] * Math.cos(alpha));
        vec3.transformQuat(position, position, this.rotation);
        vec3.add(position, position, this.position);
        positions.push(position);
      }
      return positions;
    }

    const count = EveSpriteLineSetItem.GetSpriteCount(this.scaling[0]);
    const direction = vec3.transformQuat(vec3.create(), EveSpriteLineSetItem._unitX, this.rotation);
    for (let index = 0; index < count; index++)
    {
      positions.push(vec3.scaleAndAdd(vec3.create(), this.position, direction, this.spacing * index));
    }
    return positions;
  }

  static _unitX = vec3.fromValues(1, 0, 0);
}
