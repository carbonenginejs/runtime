import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2ResourceSetAL, Tr2ResourceSetDescriptionAL } from "../../../trinityal/Tr2ResourceSetAL/index.js";
import { Tr2MaterialStageInput } from "./Tr2MaterialStageInput.js";

/**
 * Collects one effect library's local and global stage inputs, rerouted parameters, and resource-set state.
 *
 * @carbon
 */
@meta.define("Tr2EffectLibraryParameters")
export class Tr2EffectLibraryParameters
{

  /**
   * m_localInput (Tr2MaterialStageInput)
   *
   * @carbon
   */
  @type.object.embed("Tr2MaterialStageInput")
  localInput = new Tr2MaterialStageInput();

  /**
   * m_globalInput (Tr2MaterialStageInput)
   *
   * @carbon
   */
  @type.object.embed("Tr2MaterialStageInput")
  globalInput = new Tr2MaterialStageInput();

  /** m_globalResourceSetDesc (Tr2ResourceSetDescriptionAL) */
  globalResourceSetDesc = new Tr2ResourceSetDescriptionAL();

  /**
   * m_globalResourceSet (Tr2ResourceSetAL), held by value (Shader/Tr2Material.h:162),
   * so it is created with the library. A default handle is invalid until
   * created (trinityal/src/Tr2ResourceSetAL.cpp:552-555); Carbon tests
   * IsValid() before creating it (Shader/Tr2Material.cpp:581).
   */
  globalResourceSet = new Tr2ResourceSetAL();

  /**
   * m_reroutedParameters (std::vector<ITriReroutable*>)
   *
   * @carbon
   */
  @type.object.weak.array("ITriReroutable")
  reroutedParameters = [];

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

  /** m_globalResourceSetDirty (bool) */
  @type.boolean
  globalResourceSetDirty = true;

  /**
   * m_usedTexturesDirty (bool). Carbon leaves it unset: the constructor
   * (Shader/Tr2Material.cpp:99) initializes only globalResourceSetDirty.
   *
   * @carbon
   */
  @type.boolean
  usedTexturesDirty = false;

  /**
   * Releases the library's native stage and resource-set value members.
   * Carbon: ~Tr2EffectLibraryParameters, implicit: m_localInput, m_globalInput, m_globalResourceSetDesc, m_globalResourceSet (eee9b12d~1 trinity/trinity/Shader/Tr2Material.h:158-162).
   * @adapted Explicit owned-member calls replace C++ value destruction; the library has no written destructor body. The cited resource-set members were replaced by static bindings in eee9b12d; that port is pending.
   * @adapted Bindless used-texture storage is unported and never acquired by this class.
   * @returns {void}
   */
  _Destructor()
  {
    this.globalResourceSet.Destroy();
    CjsGraph.finalDelete(this.globalResourceSetDesc);
    CjsGraph.finalDelete(this.globalInput);
    CjsGraph.finalDelete(this.localInput);
  }

  // States: Tr2Material.cpp:108-117, statement for statement.

  /**
   * Records a resource this library binds and marks the used-texture list stale.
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
   * library's storage.
   *
   * @implemented
   * @carbon
   */
  AddReroutable(reroutable)
  {
    this.reroutedParameters.push(reroutable);
  }

}
