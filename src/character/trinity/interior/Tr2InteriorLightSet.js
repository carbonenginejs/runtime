import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Interior/Tr2InteriorLightSet.h
import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { Tr2InteriorPerObjectLightData } from "../../generated/interior/Tr2InteriorPerObjectLightData.js";
import { Tr2InteriorLightSource } from "./Tr2InteriorLightSource.js";

/**
 * Transient collection of active interior light sources and packed records.
 *
 * @carbon
 */
@meta.define("Tr2InteriorLightSet")
export class Tr2InteriorLightSet
{

  /**
   * m_lightInstances: the set's light records, the first `_lightInstanceCount` of them in the set.
   *
   * @adapted the records outlive `Clear` and are refilled by the next adds, where Carbon's std::list makes a node per
   *   add (Interior/Tr2InteriorLightSet.h:55): the set is cleared and filled again for every query, each frame.
   * @carbon
   */
  _lightInstances = [];

  /** Ours: how many of `_lightInstances` are in the set (Carbon's list size). */
  _lightInstanceCount = 0;

  /**
   * Adds one native light identity to the transient active-light set.
   *
   * @implemented
   * @param {ITr2InteriorLight} lightSource The light source to add.
   * @param {vec3} _viewPosition The view position; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  AddLight(lightSource, _viewPosition)
  {
    this._AddInstance(lightSource);
  }

  /**
   * Ours: the next light record, a kept one refilled or a new one, set to the light with its data not yet populated
   * and no mirror transform.
   * @param {ITr2InteriorLight} lightSource The light source.
   * @returns {{lightSource: ITr2InteriorLight, lightDataValid: boolean, lightData: Tr2InteriorPerObjectLightData, mirrorToWorldMatrix: ?mat4}}
   *   The record.
   */
  _AddInstance(lightSource)
  {
    let instance = this._lightInstances[this._lightInstanceCount];
    if (instance === undefined)
    {
      instance = { lightSource: null, lightDataValid: false, lightData: new Tr2InteriorPerObjectLightData(), mirrorToWorldMatrix: null };
      this._lightInstances.push(instance);
    }
    instance.lightSource = lightSource;
    instance.lightDataValid = false;
    instance.mirrorToWorldMatrix = null;
    this._lightInstanceCount++;
    return instance;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): AddInstancedLight (Interior/Tr2InteriorLightSet.cpp:56-70).
   * Current Carbon dropped it; nothing calls it now. Stores the mirror transform by value as the native instance does.
   * Current PopulateLightData still has its current-Carbon non-mirrored path; restoring mirrored population is separate.
   * @implemented
   * @param {ITr2InteriorLight} lightSource The source identity.
   * @param {vec3} viewPosition Unused by the donor.
   * @param {mat4} mirrorToWorld The instance's mirror-to-world transform.
   * @returns {void}
   * @carbon
   */
  AddInstancedLight(lightSource, viewPosition, mirrorToWorld)
  {
    this._AddInstance(lightSource).mirrorToWorldMatrix = mat4.clone(mirrorToWorld); // alloc: the instance owns its native matrix value.
  }

  /**
   * Clears every transient light instance.
   *
   * @adapted keeps the records for the next adds (see `_lightInstances`).
   * @carbon
   */
  Clear()
  {
    this._lightInstanceCount = 0;
  }

  /**
   * Returns the source-backed active-light count.
   *
   * @implemented
   * @returns {number} The number of light instances in the set.
   * @carbon
   */
  GetNumOfActiveLights()
  {
    return this._lightInstanceCount;
  }

  /**
   * Carbon PopulateLightData (Interior/Tr2InteriorLightSet.cpp:61-88).
   *
   * @adapted writes directly into the leased RawData PS buffer instead of a
   *   stack struct copied afterwards. Cached records retain native field order.
   *   Native lightCount is the full list size even when only ten records fit.
   *   The first four viewProjection matrices are already packed: copy raw.
   * @param {RawData} perObjectPSData The per-object pixel data (`Tr2InteriorPerObjectPSData`) to fill: the light
   *   count, the first four lights' spotlight view-projections and the first ten lights' records.
   * @returns {void}
   * @carbon
   */
  PopulateLightData(perObjectPSData)
  {
    perObjectPSData.Set("lightCount", this.GetNumOfActiveLights());
    const lights = perObjectPSData.Get("pointLights");
    const count = Math.min(10, this._lightInstanceCount);
    for (let i = 0; i < count; i++)
    {
      const instance = this._lightInstances[i];
      if (i < 4)
      {
        const source = BeClasses.DynamicCast(instance.lightSource, Tr2InteriorLightSource);
        perObjectPSData.SetWithoutTransposingIndex("spotLights", i, source.viewProjection);
      }
      if (!instance.lightDataValid)
      {
        instance.lightSource.PopulateLightData(instance.lightData);
        instance.lightDataValid = true;
      }
      const data = instance.lightData;
      const offset = i * 24;
      lights.set(data.position, offset);
      lights[offset + 3] = data.radius;
      lights.set(data.color, offset + 4);
      lights[offset + 7] = data.pointLightFalloff;
      lights[offset + 8] = data.shadow0Influence;
      lights[offset + 9] = data.shadow1Influence;
      lights[offset + 10] = data.coneCosAlphaOuter;
      lights[offset + 11] = data.coneCosAlphaInner;
      lights.set(data.spotDirection, offset + 12);
      lights[offset + 15] = data.unused2;
      lights.set(data.boxTransformRow3, offset + 16);
      lights.set(data.boxTransformRow4, offset + 20);
    }
  }

}
