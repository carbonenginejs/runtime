import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSetItem.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSetItem.cpp
import { quat } from "#math/quat";
import { box3 } from "#math/box3";
import { mat3 } from "#math/mat3";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";

/** Carbon's TRI_2PI (TriMath.h:245), the float literal 6.283185307f. */
const TRI_2PI = Math.fround(6.283185307);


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

  /** m_boneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  boneIndex = 0;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_isCircle (bool) [READWRITE, PERSIST] */
  @type.boolean
  isCircle = false;

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_spacing (float) [READWRITE, PERSIST] */
  @type.float32
  spacing = 1;

  /** m_blinkRate (float) [READWRITE, PERSIST] */
  @type.float32
  blinkRate = 0.1;

  /** m_blinkPhase (float) [READWRITE, PERSIST] */
  @type.float32
  blinkPhase = 0;

  /** m_blinkPhaseShift (float) [READWRITE, PERSIST] */
  @type.float32
  blinkPhaseShift = 0;

  /** m_minScale (float) [READWRITE, PERSIST] */
  @type.float32
  minScale = 1;

  /** m_maxScale (float) [READWRITE, PERSIST] */
  @type.float32
  maxScale = 10;

  /** m_falloff (float) [READWRITE, PERSIST] */
  @type.float32
  falloff = 0;

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /**
   * Fills the caller-owned out box with the run's bounds: for a line, the sphere
   * centred halfway along its numOfSprites * spacing length; for a circle, the
   * sphere around the position at the larger of the two radii. Carbon's float
   * arithmetic is kept.
   *
   * Carbon: EveSpriteLineSetItem::GetBounds (EveSpriteLineSetItem.cpp:28-44).
   *
   * @adapted Carbon returns the CcpMath::Sphere; its callers here take the box around it.
   * @param {Float32Array} out The box3 written into.
   * @returns {Float32Array} out.
   * @carbon
   */
  GetBounds(out)
  {
    if (this.isCircle === false)
    {
      const m = mat4.fromQuat(EveSpriteLineSetItem._m, this.rotation);
      const dir = vec3.transformMat3(EveSpriteLineSetItem._dir, EveSpriteLineSetItem._unitX, mat3.fromMat4(EveSpriteLineSetItem._m3, m));

      const numOfSprites = Math.trunc(this.scaling[0]);
      const endPos = vec3.scale(EveSpriteLineSetItem._pos, dir, this.spacing);
      vec3.add(endPos, this.position, vec3.scale(endPos, endPos, numOfSprites));
      const center = vec3.scale(endPos, vec3.add(endPos, this.position, endPos), 0.5);
      return box3.fromPositionRadius(out, center, Math.fround(Math.fround(numOfSprites * this.spacing) * 0.5));
    }
    else
    {
      return box3.fromPositionRadius(out, this.position, Math.max(this.scaling[0], this.scaling[1]));
    }
  }

  /**
   * The parent bone this sprite run rides.
   *
   * @implemented
   * @carbon
   * @returns {number} The bone index.
   */
  GetBoneIndex()
  {
    return this.boneIndex;
  }

  /**
   * Expands the run into its individual sprite positions in parent space -
   * stepped around the rotated ellipse for a circle, or spaced along the rotated
   * X axis for a line - as freshly allocated vectors. Carbon's float arithmetic is
   * kept: the circle's angle steps by TRI_2PI / spacing and the line's position by
   * spacing, each accumulated in float.
   *
   * Carbon: EveSpriteLineSetItem::GetPositions (EveSpriteLineSetItem.cpp:52-95).
   *
   * @implemented
   * @carbon
   * @returns {Array<vec3>} One new vector per sprite.
   */
  GetPositions()
  {
    const positions = [];
    const m = mat4.fromQuat(EveSpriteLineSetItem._m, this.rotation);

    if (this.isCircle)
    {
      // how many sprites on this line?
      const numOfSprites = Math.trunc(this.spacing);

      let alpha = 0;
      for (let i = 0; i < numOfSprites; ++i)
      {
        // position on an ellipsoid in x,z-plane
        const pos = vec3.fromValues(this.scaling[0] * Math.fround(Math.sin(alpha)), 0, this.scaling[1] * Math.fround(Math.cos(alpha))); // alloc: the returned position
        vec3.transformMat4(pos, pos, m);
        vec3.add(pos, pos, this.position);
        positions.push(pos);

        // next
        alpha = Math.fround(alpha + Math.fround(TRI_2PI / this.spacing));
      }
    }
    else
    {
      // how many sprites on this line?
      const numOfSprites = Math.trunc(this.scaling[0]);

      // start populating the sprites from this line
      const pos = vec3.copy(EveSpriteLineSetItem._pos, this.position);
      const dir = vec3.transformMat3(EveSpriteLineSetItem._dir, EveSpriteLineSetItem._unitX, mat3.fromMat4(EveSpriteLineSetItem._m3, m));

      for (let i = 0; i < numOfSprites; ++i)
      {
        positions.push(vec3.clone(pos)); // alloc: the returned position

        // next
        vec3.scaleAndAdd(pos, pos, dir, this.spacing);
      }
    }
    return positions;
  }

  static _unitX = vec3.fromValues(1, 0, 0);

  /** Scratch for GetPositions and GetBounds: the rotation matrix, its 3x3, the line's direction and a position. */
  static _m = mat4.create();
  static _m3 = mat3.create();
  static _dir = vec3.create();
  static _pos = vec3.create();
}
