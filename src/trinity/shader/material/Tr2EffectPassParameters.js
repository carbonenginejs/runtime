import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2ResourceSetAL, Tr2ResourceSetDescriptionAL } from "../../../trinityal/Tr2ResourceSetAL/index.js";
import { Tr2MaterialStageInput } from "./Tr2MaterialStageInput.js";

/**
 * Collects one effect pass's per-stage inputs, rerouted parameters, used resources, and resource-set state.
 *
 * @carbon
 */
@meta.define("Tr2EffectPassParameters")
export class Tr2EffectPassParameters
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
  @type.object.weak.array("ITriReroutable")
  reroutedParameters = [];

  // TWO DIFFERENT OBJECTS USED TO SHARE THIS NAME, and the field held the
  // wrong one until 2026-09-05. `Tr2Effect` assigned the READER's
  // `HlslResourceSetDescription` straight in - a class with `SetSampler` and
  // the D3D12 heap-view setters, but no `SetSrv`, `SetUav` or
  // `ClearResources`. Carbon's `m_resourceSetDesc` is a member of the pass
  // parameters, constructed here and filled at bind time by
  // `UpdateResourceSetDesc`; it is not something a format reader hands over.
  //
  // The reader's object is not junk - its heap views are a fidelity artifact
  // of the binding-manifest round trip and its own test asserts them - so the
  // two are separated rather than one deleted.

  /** m_resourceSetDesc (Tr2ResourceSetDescriptionAL) */
  resourceSetDesc = new Tr2ResourceSetDescriptionAL();

  /**
   * m_resourceSet (Tr2ResourceSetAL), held by value (Shader/Tr2Material.h:142),
   * so it is created with the pass. A default handle is invalid until
   * Create__Program fills it (trinityal/src/Tr2ResourceSetAL.cpp:552-555);
   * IsValid() says whether a set has been created yet.
   */
  resourceSet = new Tr2ResourceSetAL();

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

  /** m_resourceSetHash (uint32_t) */
  @type.uint32
  resourceSetHash = 0;

  /** m_resourceSetDirty (bool) */
  @type.boolean
  resourceSetDirty = true;

  /**
   * m_compatibleWithGdr (bool)
   *
   * @carbon
   */
  @type.boolean
  compatibleWithGdr = true;

  /**
   * m_usedTexturesDirty (bool). Carbon leaves it unset: the constructor
   * (Shader/Tr2Material.cpp:120) initializes only the other three scalars.
   *
   * @carbon
   */
  @type.boolean
  usedTexturesDirty = false;

  /**
   * Disconnects rerouted values before releasing owned stage and resource-set storage.
   * Carbon: ~Tr2EffectPassParameters (trinity/trinity/Shader/Tr2Material.cpp:125-132); resource-set value members remain from eee9b12d~1 Shader/Tr2Material.h:137-144, pending the static-binding port.
   * @adapted Explicit member teardown replaces C++ value destruction; reference-count Unlock is unsupported.
   * @adapted Bindless used-texture storage is unported and never acquired by this class.
   * @returns {void}
   */
  _Destructor()
  {
    for (const parameter of this.reroutedParameters) parameter.SetDestination(null, 0);
    this.resourceSet.Destroy();
    CjsGraph.finalDelete(this.resourceSetDesc);
    for (let i = this.stageInput.length - 1; i >= 0; i--) CjsGraph.finalDelete(this.stageInput[i]);
  }

  // States: AddUsedResource and AddReroutable are Tr2Material.cpp:136-146. AllocateConstantMirror and GetSharedConstantBuffer forward as cpp:148-156 do,
  // adapted: the stage array grows on demand and a bad index clamps to 0 where Carbon indexes a fixed array by shader type.

  /**
   * Records a resource this pass binds and marks the used-texture list stale.
   *
   * @implemented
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
   * @carbon
   */
  GetSharedConstantBuffer(type, contents, size)
  {
    this._stage(type).GetSharedConstantBuffer(contents, size);
  }

  /**
   * The stage input at the given index, created on demand; negative or
   * non-numeric indices clamp to 0.
   */
  _stage(type)
  {
    const index = Math.max(0, Number(type) || 0);
    this.stageInput[index] ??= new Tr2MaterialStageInput();
    return this.stageInput[index];
  }

}
