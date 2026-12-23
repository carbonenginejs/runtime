import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2StaticResourceBindings } from "../Tr2StaticResourceBindings.js";
import { Tr2MaterialStageInput } from "./Tr2MaterialStageInput.js";
import { PassParametersOwner } from "./PassParametersOwner.js";

/**
 * Collects one effect library's local and global stage inputs, rerouted parameters, and static bindings. The
 * rerouted parameters and used resources are borrowed from the effect and the variable store, which own them, as a
 * pass's are (Tr2Material.h:159-160), so ending a binding does not hand them to the desMan.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2EffectLibraryParameters",
  inherit: [ PassParametersOwner ],
  notOwned: [ "reroutedParameters", "usedResources" ]
})
export class Tr2EffectLibraryParameters extends PassParametersOwner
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

  /** m_globalStaticBindings (Tr2StaticResourceBindings), held by value (Shader/Tr2Material.h:158). */
  @type.object.embed("Tr2StaticResourceBindings")
  globalStaticBindings = new Tr2StaticResourceBindings();

  /**
   * m_reroutedParameters (std::vector<ITriReroutable*>)
   *
   * @carbon
   */
  @type.object.ref.array("ITriReroutable")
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

  /**
   * m_usedTexturesDirty (bool): true from the constructor (Shader/Tr2Material.cpp:98-100).
   *
   * @carbon
   */
  @type.boolean
  usedTexturesDirty = true;

  // States: Tr2Material.cpp:108-117, statement for statement.

  /**
   * Records a resource this library binds and marks the used-texture list stale.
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
   * library's storage.
   *
   * @implemented
   * @param {object} reroutable The rerouted parameter.
   * @carbon
   */
  AddReroutable(reroutable)
  {
    this.reroutedParameters.push(reroutable);
  }

}
