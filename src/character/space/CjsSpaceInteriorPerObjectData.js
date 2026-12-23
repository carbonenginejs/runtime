import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { ShaderType } from "#consts/render-context";
import { Tr2PerObjectData } from "../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderUtils } from "../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_PS } from "../../trinity/core/Tr2Renderer.js";
import { Tr2PerObjectDataSkinned, TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";

/**
 * The per-object data of a character drawn in a space scene: its world transform and joint palette for this frame and
 * the last, and the pixel block of the V5 character entries (`CharacterObjectDataPS`). Each of its mesh areas copies
 * the joints it uses into a `CjsSpaceInteriorPerAreaData`, which asks this object for the world transforms, as
 * Carbon's skinned area asks its object (Tr2PerObjectData.cpp:147-182).
 *
 * The vertex block is `CharacterSkinnedObjectDataVS`, 427 registers: joints from register 0, the world transform at
 * 207, registers 211-215 free (Carbon's WorldPos and mirror matrix), last frame's joints from 216 and its world
 * transform at 423. The last frame's pair feeds the velocity map.
 *
 * Its renderable advances it once per update, so the depth, opaque, transparent and pick passes of a frame see the
 * same pair of poses, and copies in the SH lighting the holder received, as `EveSwarmRenderable` copies its swarm's.
 *
 * Modelled on: Tr2PerObjectDataSkinned (trinity/trinity/Tr2PerObjectData.h:100-150)
 * Modelled on: EveSwarmRenderable::SetShaderData (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:135-152)
 */
@meta.define({
  name: "CjsSpaceInteriorPerObjectData",
  chainTo: Tr2PerObjectData
})
export class CjsSpaceInteriorPerObjectData extends Tr2PerObjectData
{
  /** Float offset of the world transform in the vertex block, register 207. */
  static WORLD = TR2_MAX_BONES_PER_MESHAREA * 12;

  /** Float offset of last frame's joints in the vertex block, register 216. */
  static JOINTS_LAST = (TR2_MAX_BONES_PER_MESHAREA * 3 + 9) * 4;

  /** Float offset of last frame's world transform in the vertex block, register 423. */
  static WORLD_LAST = CjsSpaceInteriorPerObjectData.JOINTS_LAST + TR2_MAX_BONES_PER_MESHAREA * 12;

  /** The vertex block's size in floats, 427 registers. */
  static VERTEX_FLOATS = CjsSpaceInteriorPerObjectData.WORLD_LAST + 16;

  /** This frame's world transform: the holder's world times the character's skinning transform. */
  worldTransform = mat4.create();

  /** Last frame's world transform. */
  worldTransformLast = mat4.create();

  /** This frame's palette, twelve floats a joint, copied from the character's; null until the first update. */
  jointTransforms = null;

  /** Last frame's palette; null until the first update. */
  jointTransformsLast = null;

  /** `CharacterObjectDataPS.ShLighting`: seven coefficients, the SH lighting the holder received; zero until it receives any. */
  shLighting = new Float32Array(7 * 4); // alloc: retained pixel constant block

  /** The character's palette the copies were taken from; a different one is a new rig. */
  _sourcePalette = null;

  /**
   * Forgets the poses, so the next update seeds both frames from the current one.
   * @returns {void}
   */
  ResetPose()
  {
    this._sourcePalette = null;
  }

  /**
   * Advances one frame: this frame's world and palette become last frame's, and the character's current ones are
   * copied in. The palette is copied because the character rewrites it in place each update. A new rig, or the first
   * update, starts both frames from the current pose.
   *
   * @param {mat4} parentTransform The holder's world transform.
   * @param {mat4} skinningTransform The character's skinning transform, in the holder's space.
   * @param {Float32Array} palette The character's joint palette, twelve floats a joint.
   * @returns {void}
   */
  Update(parentTransform, skinningTransform, palette)
  {
    mat4.copy(this.worldTransformLast, this.worldTransform);
    // Carbon (row-vector): skinning * parent, the child's transform first (EveChildTransform.cpp:59-64).
    mat4.multiply(this.worldTransform, parentTransform, skinningTransform);

    if (this._sourcePalette !== palette)
    {
      this._sourcePalette = palette;
      this.jointTransforms = palette.slice(); // alloc: once per rig, sized to its palette
      this.jointTransformsLast = palette.slice(); // alloc: once per rig, sized to its palette
      mat4.copy(this.worldTransformLast, this.worldTransform);
      return;
    }

    const next = this.jointTransformsLast;
    this.jointTransformsLast = this.jointTransforms;
    this.jointTransforms = next;
    next.set(palette);
  }

  /**
   * This frame's joint `ix`, or the identity for an unbound joint.
   * @param {number} ix The joint's index in the animation rig, or 0xffffffff.
   * @returns {Float32Array} Twelve floats.
   */
  GetSkinningMatrix(ix)
  {
    if (ix === 0xffffffff) return Tr2PerObjectDataSkinned.unboundJoint;
    return this.jointTransforms.subarray(ix * 12, ix * 12 + 12);
  }

  /**
   * Last frame's joint `ix`, or the identity for an unbound joint.
   * @param {number} ix The joint's index in the animation rig, or 0xffffffff.
   * @returns {Float32Array} Twelve floats.
   */
  GetSkinningMatrixLast(ix)
  {
    if (ix === 0xffffffff) return Tr2PerObjectDataSkinned.unboundJoint;
    return this.jointTransformsLast.subarray(ix * 12, ix * 12 + 12);
  }

  /**
   * Writes the two world transforms into an area's vertex block, Carbon's matrix rows as registers, as
   * Tr2PerObjectDataSkinned writes its world transform (Tr2PerObjectData.cpp:128-133).
   * @param {Float32Array} floats The area's vertex block.
   * @returns {void}
   */
  UpdateVertexShaderCBMirror(floats)
  {
    floats.set(this.worldTransform, CjsSpaceInteriorPerObjectData.WORLD);
    floats.set(this.worldTransformLast, CjsSpaceInteriorPerObjectData.WORLD_LAST);
  }

  /**
   * Uploads the pixel block for a technique with a pixel stage; the vertex block is each area's.
   * @param {Tr2ConstantBufferAL[]} buffers The render context's per-object buffers.
   * @param {number} constantTypeMask The technique's shader-stage bits.
   * @param {Tr2RenderContext} renderContext The destination context.
   * @returns {number} The number of buffers uploaded.
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    const mask = constantTypeMask & Tr2PerObjectData.StageBits.ps;
    if (!mask) return 0;
    const data = this.shLighting;
    return Tr2RenderUtils.fillAndSetConstants(buffers[ShaderType.PIXEL_SHADER], data, data.byteLength, mask, PER_OBJECT_PS, renderContext) ? 1 : 0;
  }
}
