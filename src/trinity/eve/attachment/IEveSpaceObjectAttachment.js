import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/IEveSpaceObjectAttachment.h
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";


/**
 * Carbon space-object attachment interface (IEveSpaceObjectAttachment.h:15-45): an IRoot with defaulted virtuals.
 * The six attachment sets implement it, each with EveEntity as a later base.
 */
@be.interface({
  name: "IEveSpaceObjectAttachment",
  inherit: [ IRoot ]
})
export class IEveSpaceObjectAttachment extends IRoot
{

  /**
   * Updates attachment visibility and reports whether it contributes visible content.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The frame's update context.
   * @param {mat4} _parentTransform The parent's world transform.
   * @param {Float32Array|null} _bones Packed Float4x3 bone matrices.
   * @param {number} _boneCount The number of bones.
   * @returns {boolean} False by default.
   */
  UpdateVisibility(_updateContext, _parentTransform, _bones, _boneCount)
  {
    return false;
  }

  /**
   * Contributes renderer-neutral batches when the attachment supports them.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} _batches The accumulator that receives the batches.
   * @param {number} _batchType A TriBatchType value.
   * @param {Tr2PerObjectData} _perObjectData The per-object data for the batches.
   * @param {number} _reason A Tr2RenderReason value; normal by default.
   */
  GetBatches(_batches, _batchType, _perObjectData, _reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
  }

  /**
   * Registers optional attachment content with a quad renderer.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Adds optional attachment records to a quad renderer.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer.
   * @param {mat4} _parentTransform The parent's world transform.
   * @param {number} _activation The parent's activation strength.
   * @param {number} _boosterGain The booster gain.
   * @param {Float32Array|null} _bones Packed Float4x3 bone matrices.
   * @param {number} _boneCount The number of bones.
   */
  AddToQuadRenderer(_quadRenderer, _parentTransform, _activation, _boosterGain, _bones, _boneCount)
  {
  }

  /**
   * Adds attachment-specific debug controls when available.
   *
   * @implemented
   * @carbon
   * @param {Set<string>} _options The caller-owned option set.
   */
  GetDebugOptions(_options)
  {
  }

  /**
   * Renders optional attachment debug information.
   *
   * @implemented
   * @carbon
   * @param {ITr2DebugRenderer2} _renderer The debug renderer.
   * @param {mat4} _parentTransform The parent's world transform.
   * @param {Float32Array|null} _bones Packed Float4x3 bone matrices.
   * @param {number} _boneCount The number of bones.
   */
  RenderDebugInfo(_renderer, _parentTransform, _bones, _boneCount)
  {
  }

  /**
   * Applies an optional shader option to the attachment.
   *
   * @implemented
   * @carbon
   * @param {string} _name The shader option name.
   * @param {string} _value The shader option value.
   */
  SetShaderOption(_name, _value)
  {
  }

  /**
   * Updates optional lights owned by the attachment.
   *
   * @implemented
   * @carbon
   * @param {mat4} _parentTransform The parent's world transform.
   * @param {Float32Array|null} _bones Packed Float4x3 bone matrices.
   * @param {number} _boneCount The number of bones.
   * @param {number} _parentStrength The parent's activation strength.
   * @param {number} _boosterGain The booster gain.
   */
  UpdateLights(_parentTransform, _bones, _boneCount, _parentStrength, _boosterGain)
  {
  }

}
