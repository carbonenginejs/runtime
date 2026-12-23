import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2StaticResourceBindings } from "../Tr2StaticResourceBindings.js";
import { Tr2MaterialStageInput } from "./Tr2MaterialStageInput.js";
import { PassParametersOwner } from "./PassParametersOwner.js";

/**
 * Collects one effect pass's per-stage inputs, rerouted parameters, used resources, and static bindings. The
 * rerouted parameters and used resources are borrowed from the effect and the variable store, which own them;
 * Carbon's destructor only unlocks the reroutables (Tr2Material.cpp:125-132), so ending a binding does not hand them
 * to the desMan.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2EffectPassParameters",
  inherit: [ PassParametersOwner ],
  notOwned: [ "reroutedParameters", "usedResources" ]
})
export class Tr2EffectPassParameters extends PassParametersOwner
{

  /**
   * m_stageInput (Tr2MaterialStageInput)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2MaterialStageInput", 6)
  stageInput = Array.from({ length: 6 }, () => new Tr2MaterialStageInput());

  /**
   * m_reroutedParameters (std::vector<ITriReroutable*>)
   *
   * @carbon
   */
  @type.object.ref.array("ITriReroutable")
  reroutedParameters = [];

  /** m_staticBindings (Tr2StaticResourceBindings), held by value (Shader/Tr2Material.h:141). */
  @type.object.embed("Tr2StaticResourceBindings")
  staticBindings = new Tr2StaticResourceBindings();

  /** Borrowed AL context that supplied the currently retained sampler handles. */
  staticBindingsContext = null;

  /**
   * m_usedResources (std::vector<ITr2EffectValuePtr>)
   *
   * @carbon
   */
  @type.object.ref.array("ITr2EffectValue")
  usedResources = [];

  /**
   * m_usedTextures (Tr2BindlessResourcesAL)
   *
   * @carbon
   */
  usedTextures = null;

  /**
   * m_compatibleWithGdr (bool)
   *
   * @carbon
   */
  @type.boolean
  compatibleWithGdr = true;

  /**
   * m_usedTexturesDirty (bool): true from the constructor (Shader/Tr2Material.cpp:119-123).
   *
   * @carbon
   */
  @type.boolean
  usedTexturesDirty = true;

  /**
   * Disconnects rerouted values; member release then ends the static bindings and stage inputs.
   * Carbon: ~Tr2EffectPassParameters (trinity/trinity/Shader/Tr2Material.cpp:125-132); static bindings are a value member (1bcd480b trinity/trinity/Shader/Tr2Material.h:137-145).
   * @adapted Each rerouted parameter's Unlock is the desMan's release of reroutedParameters; staticBindingsContext is ours.
   * @adapted Bindless used-texture storage is unported and never acquired by this class.
   * @returns {void}
   */
  _Destructor()
  {
    for (const parameter of this.reroutedParameters) parameter.SetDestination(null, 0);
    this.staticBindingsContext = null;
  }

  // States: AddUsedResource and AddReroutable are Tr2Material.cpp:136-146. AllocateConstantMirror and GetSharedConstantBuffer forward as cpp:148-156 do,
  // adapted: the stage array grows on demand and a bad index clamps to 0 where Carbon indexes a fixed array by shader type.

  /**
   * Records a resource this pass binds and marks the used-texture list stale.
   *
   * @implemented
   * @param {object} resource The resource parameter.
   * @carbon
   */
  AddUsedResource(resource)
  {
    this.usedResources.push(resource);
    this.usedTexturesDirty = true;
  }

  /**
   * Records a parameter whose value destination has been rerouted into this
   * pass's storage.
   *
   * @implemented
   * @param {object} reroutable The rerouted parameter.
   * @carbon
   */
  AddReroutable(reroutable)
  {
    this.reroutedParameters.push(reroutable);
  }

  /**
   * Allocates the CPU-side constant mirror for one shader stage of this pass.
   *
   * @adapted
   * @param type stage index into stageInput
   * @param size mirror size in bytes, rounded up to 16 by the stage
   * @carbon
   */
  AllocateConstantMirror(type, size)
  {
    this._stage(type).AllocateConstants(size);
  }

  /**
   * Fills one stage's constant mirror from already-built shared buffer contents and clears that stage's dirty flag.
   *
   * @adapted
   * @param type stage index into stageInput
   * @param {ArrayBuffer|ArrayBufferView|ArrayLike<number>} contents The buffer contents.
   * @param {number} size The byte count to copy.
   * @carbon
   */
  GetSharedConstantBuffer(type, contents, size)
  {
    this._stage(type).GetSharedConstantBuffer(contents, size);
  }

  /**
   * The stage input at the given index, created on demand; negative or
   * non-numeric indices clamp to 0.
   *
   * @param {number} type The stage index.
   * @returns {Tr2MaterialStageInput} The stage input.
   */
  _stage(type)
  {
    const index = Math.max(0, Number(type) || 0);
    this.stageInput[index] ??= new Tr2MaterialStageInput();
    return this.stageInput[index];
  }

}
