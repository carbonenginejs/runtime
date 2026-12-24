import { meta } from "#schema";
import { EveSOFDataArea } from "./EveSOFDataArea.js";
import { EveSOFDataPatternLayer } from "../pattern/EveSOFDataPatternLayer.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFUtils.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFUtils.cpp

// Tr2RenderContextEnum::TextureAddressMode values. SOF may not import TrinityAL, so it writes the values it names.
const TA_WRAP = 1;
const TA_CLAMP = 3;
const TA_BORDER = 4;

/**
 * A pattern layer's projection onto a hull as the SOF data manager keeps it (Carbon
 * EveSOFDataMgr::PatternProjectionData, EveSOFDataMgr.h:56-63).
 *
 * @typedef {object} PatternProjectionData
 * @property {boolean} enabled Whether the hull has a transform for the layer.
 * @property {number[]} position The projection's position.
 * @property {number[]} scaling The projection's scaling.
 * @property {number[]} rotation The projection's rotation quaternion.
 * @property {boolean} isMirrored Whether the projection is mirrored.
 */

/**
 * A pattern layer as the SOF data manager keeps it (Carbon EveSOFDataMgr::PatternLayerData, EveSOFDataMgr.h:65-87).
 *
 * @typedef {object} PatternLayerData
 * @property {string} textureName The layer's texture name.
 * @property {string} textureResFilePath The layer's texture res path.
 * @property {number} projectionAddressModeU The U address mode, a TextureAddressMode.
 * @property {number} projectionAddressModeV The V address mode, a TextureAddressMode.
 * @property {number} materialSourceID The material the layer takes its colours from.
 * @property {number[]} materialTargets One per material slot: 1 where the layer applies to it, else 0.
 * @property {Map<number, boolean>} applicableAreas Whether the layer applies to each area type.
 */

/**
 * Static helpers the SOF data manager and builder share.
 *
 * Carbon: EveSOFUtils (trinity/trinity/Eve/SpaceObjectFactory/EveSOFUtils.h:46-55)
 *
 * @carbon
 */
@meta.define("EveSOFUtils")
export class EveSOFUtils
{

  /**
   * Carbon: EveSOFUtils::GeneratePatternProjectionData (EveSOFUtils.cpp:79-97). A pattern layer's projection: the
   * transform's position, scaling, rotation and mirroring, enabled; a disabled identity projection without one.
   *
   * @adapted Returns the data; Carbon fills the caller's PatternProjectionData.
   * @param {import("../pattern/EveSOFDataPatternTransform.js").EveSOFDataPatternTransform|null} patternTransform The
   *   hull's transform for the layer, or null.
   * @returns {PatternProjectionData} The projection's data.
   */
  static generatePatternProjectionData(patternTransform)
  {
    if (patternTransform === null)
    {
      return { enabled: false, position: [ 0, 0, 0 ], scaling: [ 1, 1, 1 ], rotation: [ 0, 0, 0, 1 ], isMirrored: false };
    }
    return {
      enabled: true,
      position: Array.from(patternTransform.position),
      scaling: Array.from(patternTransform.scaling),
      rotation: Array.from(patternTransform.rotation),
      isMirrored: patternTransform.isMirrored
    };
  }

  /**
   * Carbon: EveSOFUtils::GeneratePatternLayerData (EveSOFUtils.cpp:103-146). A pattern layer's data: its texture and
   * material source from the layer; its address modes, material targets and applicable areas from the properties
   * when given, else from the layer, which applies to every area. Defaults when there is no layer.
   *
   * @adapted Returns the data; Carbon fills the caller's PatternLayerData.
   * @param {EveSOFDataPatternLayer|null} patternLayer The layer.
   * @param {import("../pattern/EveSOFDataPatternLayerProperties.js").EveSOFDataPatternLayerProperties|null} patternProperties
   *   A hull's properties for the layer, or null.
   * @returns {PatternLayerData} The layer's data.
   */
  static generatePatternLayerData(patternLayer, patternProperties)
  {
    // PatternLayerData's constructor applies the layer to every area (EveSOFDataMgr.h:80-86).
    const applicableAreas = new Map();
    for (let areaType = 0; areaType < EveSOFDataArea.AreaType.TYPE_MAX; areaType++) applicableAreas.set(areaType, true);

    if (patternLayer === null)
    {
      return {
        textureName: "",
        textureResFilePath: "",
        projectionAddressModeU: TA_WRAP,
        projectionAddressModeV: TA_WRAP,
        materialSourceID: 0,
        materialTargets: [ 0, 0, 0, 0 ],
        applicableAreas
      };
    }

    const source = patternProperties !== null ? patternProperties : patternLayer;
    if (patternProperties !== null)
    {
      for (let areaType = 0; areaType < EveSOFDataArea.AreaType.TYPE_MAX; areaType++)
      {
        applicableAreas.set(areaType, patternProperties.IsApplicableToArea(areaType));
      }
    }
    return {
      textureName: patternLayer.textureName,
      textureResFilePath: patternLayer.textureResFilePath,
      projectionAddressModeU: EveSOFUtils.getTextureAddressMode(source.projectionTypeU),
      projectionAddressModeV: EveSOFUtils.getTextureAddressMode(source.projectionTypeV),
      materialSourceID: patternLayer.materialSource,
      materialTargets: EveSOFUtils.createMaterialApplicationVector(
        source.isTargetMtl1,
        source.isTargetMtl2,
        source.isTargetMtl3,
        source.isTargetMtl4
      ),
      applicableAreas
    };
  }

  /**
   * Carbon: EveSOFUtils::CreateMaterialApplicationVector (EveSOFUtils.cpp:149-152). The four material flags as the
   * shader takes them, 1 for true and 0 for false.
   *
   * @param {boolean} material1 Whether the first material is a target.
   * @param {boolean} material2 Whether the second material is a target.
   * @param {boolean} material3 Whether the third material is a target.
   * @param {boolean} material4 Whether the fourth material is a target.
   * @returns {number[]} The four flags as numbers.
   */
  static createMaterialApplicationVector(material1, material2, material3, material4)
  {
    return [ material1 ? 1 : 0, material2 ? 1 : 0, material3 ? 1 : 0, material4 ? 1 : 0 ];
  }

  /**
   * Carbon: EveSOFUtils::GetTextureAddressMode (EveSOFUtils.cpp:158-169). The address mode for a pattern projection
   * type: border and clamp as themselves, anything else wraps.
   *
   * @param {number} projectionType An EveSOFDataPatternLayer.ProjectionType.
   * @returns {number} The TextureAddressMode.
   */
  static getTextureAddressMode(projectionType)
  {
    switch (projectionType)
    {
      case EveSOFDataPatternLayer.ProjectionType.PROJECTION_BORDER:
        return TA_BORDER;
      case EveSOFDataPatternLayer.ProjectionType.PROJECTION_CLAMP:
        return TA_CLAMP;
      default:
        return TA_WRAP;
    }
  }

  /**
   * Carbon: EveSOFUtils::SearchForParameterData (EveSOFUtils.cpp:172-184), the material overload. The value a named
   * material holds for a parameter, read by the parameter's name without its material prefix.
   *
   * @adapted `dataMgr` is whatever answers GetMaterialData: the data manager, or the EveSOFDNA building, which keeps
   *   each material's data for its build; Carbon's data manager keeps it from load (EveSOFDataMgr.cpp:1859-1869).
   * @param {{GetMaterialData: function(string): ?object}} dataMgr The source of the material's data.
   * @param {string} materialName The material's name.
   * @param {import("./EveSOFUtilsParameterName.js").EveSOFUtilsParameterName} parameterName The parameter's name.
   * @returns {?number[]} The material's value, or null when there is no such material or it lacks the parameter.
   */
  static searchForParameterData(dataMgr, materialName, parameterName)
  {
    const materialData = dataMgr.GetMaterialData(materialName);
    if (materialData !== null)
    {
      const value = materialData.parameters.get(parameterName.GetShortName());
      if (value !== undefined) return value;
    }
    return null;
  }

  /**
   * Carbon: EveSOFUtils::SearchForParameterData (EveSOFUtils.cpp:187-218), the area overload. A prefixed parameter
   * reads the material the area type names for its slot, and answers what that material holds, null included; an
   * unprefixed one reads the glow colour the area type names. An area type that names neither tries TYPE_PRIMARY.
   *
   * @param {{GetMaterialData: function(string): ?object}} dataMgr The source of the material's data, as
   *   searchForParameterData takes it.
   * @param {number[][]} colorSet The faction's colours, indexed by colour type.
   * @param {{materialNames: Map<string, string>, glowColor: Map<string, number>}} areaMaterialData The area
   *   materials, keyed `${areaType}:${materialIdx}` and `${areaType}:${fullName}`.
   * @param {number} areaType An EveSOFDataArea.AreaType.
   * @param {import("./EveSOFUtilsParameterName.js").EveSOFUtilsParameterName} parameterName The parameter's name.
   * @returns {?number[]} The value, or null.
   */
  static searchForParameterData__AreaMaterialData(dataMgr, colorSet, areaMaterialData, areaType, parameterName)
  {
    if (parameterName.IsMaterialIdxValid())
    {
      const materialName = areaMaterialData.materialNames.get(`${areaType}:${parameterName.GetMaterialIdx()}`);
      if (materialName !== undefined) return EveSOFUtils.searchForParameterData(dataMgr, materialName, parameterName);
    }
    else
    {
      const glowColorType = areaMaterialData.glowColor.get(`${areaType}:${parameterName.GetFullName()}`);
      if (glowColorType !== undefined) return colorSet[glowColorType];
    }

    if (areaType !== EveSOFDataArea.AreaType.TYPE_PRIMARY)
    {
      return EveSOFUtils.searchForParameterData__AreaMaterialData(
        dataMgr, colorSet, areaMaterialData, EveSOFDataArea.AreaType.TYPE_PRIMARY, parameterName);
    }
    return null;
  }

}
