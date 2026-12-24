import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataPatternLayer } from "./EveSOFDataPatternLayer.js";
import { EveSOFDataPatternPerHull } from "./EveSOFDataPatternPerHull.js";
import { ErrSOFProjectionNotFound } from "./ErrSOFProjectionNotFound.js";
import { BlueList } from "#blue";
import { EveSOFDataPatternApplicationGroup } from "./EveSOFDataPatternApplicationGroup.js";
import { EveSOFUtils } from "../shared/EveSOFUtils.js";

// Each pattern record's PatternData, generated on its first request (generatePatternData).
const patternDataByRecord = new WeakMap();

/**
 * A pattern as the SOF data manager keeps it (Carbon EveSOFDataMgr::PatternData, EveSOFDataMgr.h:94-104): its layers
 * with their projections, applied to each hull by name.
 *
 * @typedef {object} PatternData
 * @property {boolean} sof6 Whether the pattern applies through its application groups.
 * @property {Map<string, {layerAndProjection: Array<{layer: object, projection: object}>}>} oldApplicationData Each
 *   hull's application from the pattern's own projections (Carbon old_applicationData).
 * @property {Map<string, {layerAndProjection: Array<{layer: object, projection: object}>}>} applicationData Each
 *   hull's application from the application groups.
 */

/** Defines a named two-layer pattern with application groups, per-hull lookup, flip policy, and custom mask support. */
@be.define({
  name: "EveSOFDataPattern",
  // EveSOFData.h:541-542: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:201-209, in Carbon's order.
  members: [
    [ be.ATTR, "sof6", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "projections", be.READ | be.PERSIST ],
    [ be.ATTR, "applicationGroups", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataPattern extends IRoot
{

  /** m_projections (PEveSOFDataPatternPerHullVector) [READ, PERSIST] */
  @type.list("EveSOFDataPatternPerHull")
  projections = new BlueList();

  /** m_applicationGroups (PEveSOFDataPatternApplicationGroupVector) [READ, PERSIST] */
  @type.list("EveSOFDataPatternApplicationGroup")
  applicationGroups = new BlueList();

  /** m_layer1 (EveSOFDataPatternLayerPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternLayer")
  layer1 = null;

  /** m_layer2 (EveSOFDataPatternLayerPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternLayer")
  layer2 = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_sof6 (bool) [READWRITE, PERSIST] */
  @type.boolean
  sof6 = false;

  /**
   * Tests for a case-insensitive hull projection within this pattern.
   *
   * @param {string} hullName The hull's name.
   * @returns {boolean} True when a projection carries that name, case ignored.
   */
  Has(hullName)
  {
    return this.IndexOfProjection(hullName) !== -1;
  }

  /**
   * Returns the pattern's shared layers and hull-specific transforms, or rejects
   * a missing projection.
   *
   * @param {string} hullName The hull's name, case ignored.
   * @returns {{name: string, layer1: EveSOFDataPatternLayer|null, layer2: EveSOFDataPatternLayer|null, transformLayer1: EveSOFDataPatternTransform|null, transformLayer2: EveSOFDataPatternTransform|null}}
   *   The pattern's name and layers with the hull projection's two transforms; a missing projection throws
   *   ErrSOFProjectionNotFound.
   */
  Get(hullName)
  {
    const index = this.IndexOfProjection(hullName);
    if (index === -1)
    {
      throw new ErrSOFProjectionNotFound({ pattern: this.name, projection: hullName });
    }
    const projection = this.projections[index];
    return {
      name: this.name,
      layer1: this.layer1,
      layer2: this.layer2,
      transformLayer1: projection.transformLayer1,
      transformLayer2: projection.transformLayer2
    };
  }

  /**
   * Locates a hull projection case-insensitively and returns its array index or
   * -1.
   *
   * @param {string} hullName The hull's name.
   * @returns {number} The index of the first projection with that name, case ignored, or -1.
   */
  IndexOfProjection(hullName)
  {
    const name = String(hullName ?? "").toUpperCase();
    return this.projections.findIndex(value => String(value.name ?? "").toUpperCase() === name);
  }

  /**
   * Clears authored texture and material state from each existing layer while
   * retaining the layer objects.
   *
   * @returns {this} This pattern.
   */
  EmptyLayers()
  {
    if (this.layer1) this.layer1.Empty();
    if (this.layer2) this.layer2.Empty();
    return this;
  }

  /**
   * Swaps the first and second authored layer references in place.
   *
   * @returns {this} This pattern.
   */
  FlipLayers()
  {
    [this.layer1, this.layer2] = [this.layer2, this.layer1];
    return this;
  }

  /**
   * Mirrors the paired transforms in every hull projection without exchanging
   * the shared layers.
   *
   * @returns {this} This pattern.
   */
  FlipTransformLayers()
  {
    this.projections.forEach(projection => {
      if (projection) projection.Flip();
    });
    return this;
  }

  /**
   * Exchanges both shared layers and each projection's paired transforms as one
   * in-place operation.
   *
   * @returns {this} This pattern.
   */
  Flip()
  {
    this.FlipLayers();
    this.FlipTransformLayers();
    return this;
  }

  /**
   * Creates, updates, or clears the two pattern layers from caller-supplied
   * custom-mask descriptors.
   *
   * @param {object|null} customMask1 The first layer's custom mask (`targetMaterials`, `materialIndex`,
   *   `parameters.PatternMaskMap`); null removes the layer.
   * @param {object|null} customMask2 The second layer's custom mask; null removes the layer.
   * @returns {this} This pattern.
   */
  SetLayersFromCustomMasks(customMask1, customMask2)
  {
    this.layer1 = setLayerFromCustomMask(this.layer1, customMask1, "PatternMask1Map");
    this.layer2 = setLayerFromCustomMask(this.layer2, customMask2, "PatternMask2Map");
    return this;
  }

  /**
   * Creates or reuses the requested hull projection, copies both custom-mask
   * transforms into it, and returns that projection.
   *
   * @param {string} hullName The hull's name, case ignored when matching; an empty name throws.
   * @param {object|null} customMask1 The first transform's custom mask (`translation`, `scaling`, `rotation`,
   *   `isMirrored`); null removes the transform.
   * @param {object|null} customMask2 The second transform's custom mask; null removes the transform.
   * @returns {EveSOFDataPatternPerHull} The hull's projection, added to `projections` when it was new.
   */
  SetHullProjectionFromCustomMasks(hullName, customMask1, customMask2)
  {
    if (!hullName) throw new TypeError("EveSOFDataPattern requires a hull name");
    const index = this.IndexOfProjection(hullName);
    const projection = index === -1
      ? new EveSOFDataPatternPerHull(hullName)
      : this.projections[index];
    if (index === -1) this.projections.push(projection);
    projection.SetFromCustomMasks(customMask1, customMask2);
    return projection;
  }

  /**
   * Carbon: EveSOFDataMgr::GeneratePatternData (EveSOFDataMgr.cpp:1552-1618). The pattern's PatternData: for each hull
   * of its own projections, both layers without properties and the hull's transforms; for each hull of each
   * application group, the layers the group gives properties for and the hull has a transform for.
   *
   * Ours: Carbon's data manager generates this for each pattern at load and looks it up after; ours generates it on the
   * first request for a pattern record and keeps it, keyed by the record; a record given to UpdatePattern is generated
   * again. Callers read it and never change it. Carbon copies each layer into every application; ours generates it
   * for each.
   * @param {EveSOFDataPattern} pattern The pattern record.
   * @returns {PatternData} The pattern's data.
   */
  static generatePatternData(pattern)
  {
    let patternData = patternDataByRecord.get(pattern);
    if (patternData === undefined)
    {
      patternData = generatePatternData(pattern);
      patternDataByRecord.set(pattern, patternData);
    }
    return patternData;
  }

  /**
   * Ours: drops the PatternData kept for a pattern record, so the next request generates it again.
   * EveSOFDataMgr.UpdatePattern calls it, as Carbon's UpdatePattern generates the data again from the record it is
   * given (EveSOFDataMgr.cpp:449-468).
   *
   * @param {EveSOFDataPattern} pattern The pattern record.
   */
  static clearPatternData(pattern)
  {
    patternDataByRecord.delete(pattern);
  }

}

// EveSOFDataMgr::GeneratePatternData (EveSOFDataMgr.cpp:1552-1618), the body generatePatternData keeps the result of.
function generatePatternData(pattern)
{
  // cpp:1566-1580: every projection takes both layers, present or not.
  const oldApplicationData = new Map();
  for (let index = 0; index < pattern.projections.length; index++)
  {
    const hull = pattern.projections[index];
    oldApplicationData.set(hull.name, {
      layerAndProjection: [
        {
          layer: EveSOFUtils.generatePatternLayerData(pattern.layer1, null),
          projection: EveSOFUtils.generatePatternProjectionData(hull.transformLayer1)
        },
        {
          layer: EveSOFUtils.generatePatternLayerData(pattern.layer2, null),
          projection: EveSOFUtils.generatePatternProjectionData(hull.transformLayer2)
        }
      ]
    });
  }

  // cpp:1583-1616.
  const applicationData = new Map();
  for (let groupIndex = 0; groupIndex < pattern.applicationGroups.length; groupIndex++)
  {
    const group = pattern.applicationGroups[groupIndex];
    for (let index = 0; index < group.projections.length; index++)
    {
      const hull = group.projections[index];
      const layerAndProjection = [];
      if (pattern.layer1 !== null && group.layer1Properties !== null && hull.transformLayer1 !== null)
      {
        layerAndProjection.push({
          layer: EveSOFUtils.generatePatternLayerData(pattern.layer1, group.layer1Properties),
          projection: EveSOFUtils.generatePatternProjectionData(hull.transformLayer1)
        });
      }
      if (pattern.layer2 !== null && group.layer2Properties !== null && hull.transformLayer2 !== null)
      {
        layerAndProjection.push({
          layer: EveSOFUtils.generatePatternLayerData(pattern.layer2, group.layer2Properties),
          projection: EveSOFUtils.generatePatternProjectionData(hull.transformLayer2)
        });
      }
      applicationData.set(hull.name, { layerAndProjection });
    }
  }
  return { sof6: pattern.sof6, oldApplicationData, applicationData };
}

function setLayerFromCustomMask(layer, customMask, textureName)
{
  if (!customMask) return null;
  return (layer ?? new EveSOFDataPatternLayer(textureName)).SetFromCustomMask(customMask);
}
