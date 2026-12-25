import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { EveSOFDataArea } from "../shared/EveSOFDataArea.js";
import { EveSOFDataGenericShader } from "./EveSOFDataGenericShader.js";
import { ErrSOFAreaShaderNotFound } from "./ErrSOFAreaShaderNotFound.js";
import { ErrSOFDecalShaderNotFound } from "./ErrSOFDecalShaderNotFound.js";
import { ErrSOFMaterialPrefixNotFound } from "./ErrSOFMaterialPrefixNotFound.js";
import { ErrSOFPatternMaterialPrefixNotFound } from "./ErrSOFPatternMaterialPrefixNotFound.js";
import { BlueList } from "#blue";
import { EveSOFDataGenericDecalShader } from "./EveSOFDataGenericDecalShader.js";
import { EveSOFDataGenericHullCategory } from "./EveSOFDataGenericHullCategory.js";
import { EveSOFDataGenericString } from "./EveSOFDataGenericString.js";
import { EveSOFDataGenericVariant } from "./EveSOFDataGenericVariant.js";
import { EveSOFDataVisibilityGroup } from "./EveSOFDataVisibilityGroup.js";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";

/**
 * An area shader as the SOF data manager keeps it (Carbon GenericShaderData, EveSOFDataMgr.h:762-774).
 *
 * @typedef {object} GenericShaderData
 * @property {string[]} parameters Every parameter the shader takes.
 * @property {string} transparencyTextureName The shader's transparency map, or "".
 * @property {boolean} doGenerateDepthArea Whether SOF makes a depth area for the shader.
 * @property {Map<string, {resFilePath: string}>} defaultTextures The shader's default textures by name.
 * @property {Map<string, number[]>} defaultParameters The shader's default parameter values by name.
 */

/**
 * A decal shader as the SOF data manager keeps it (Carbon GenericDecalShaderData, EveSOFDataMgr.h:776-785).
 *
 * @typedef {object} GenericDecalShaderData
 * @property {string[]} parameters Every parameter the shader takes.
 * @property {Map<string, {resFilePath: string}>} defaultTextures The shader's default textures by name.
 * @property {string[]} parentTextures The hull textures the shader takes.
 * @property {boolean} additive Whether the decal draws additively.
 */

/**
 * The banner shader as the SOF data manager keeps it (Carbon GenericBannerShaderData, EveSOFDataMgr.h:795-800).
 *
 * @typedef {object} GenericBannerShaderData
 * @property {string} shader The shader's file.
 * @property {Map<string, {resFilePath: string}>} defaultTextures The shader's default textures by name.
 * @property {Map<string, number[]>} defaultParameters The shader's default parameter values by name.
 */

/**
 * A variant as the SOF data manager keeps it (Carbon VariantData, EveSOFDataMgr.h:787-793).
 *
 * Ours: hullAreaData is the variant's area record, read through EveSOFDataHullArea's statics; Carbon keeps the
 * HullAreas it loads from it.
 * @typedef {object} VariantData
 * @property {boolean} isTransparent Whether the variant's area goes with the transparent areas.
 * @property {import("../hull/EveSOFDataHullArea.js").EveSOFDataHullArea} hullAreaData The variant's area.
 */

/**
 * A swarm's behaviour (Carbon EveSwarm::BehaviorProperties, EveSwarm.h:135-214), each member without its `m_`.
 *
 * @typedef {Object<string, number>} BehaviorProperties
 */

/**
 * Generic data as the SOF data manager keeps it (Carbon EveSOFDataMgr::GenericData, EveSOFDataMgr.h:802-832).
 *
 * @typedef {object} GenericData
 * @property {string} resPathDefaultAlliance The default alliance logo.
 * @property {string} resPathDefaultCorp The default corporation logo.
 * @property {string} resPathDefaultCeo The default CEO logo.
 * @property {string} shaderPrefix The prefix of a static shader's file name.
 * @property {string} shaderPrefixAnimated The prefix of an animated shader's file name.
 * @property {string} areaShaderLocation The folder of the area shaders.
 * @property {string} decalShaderLocation The folder of the decal shaders.
 * @property {number[]} decalMinScreenSize The minimum screen size of each decal usage.
 * @property {string[]} materialPrefixes The material parameter prefixes.
 * @property {string[]} patternMaterialPrefixes The pattern material parameter prefixes.
 * @property {Map<string, GenericShaderData>} areaShaderData Each area shader by its file.
 * @property {Map<string, GenericDecalShaderData>} decalShaderData Each decal shader by its file.
 * @property {Object<string, *>} damage The damage data (GenericDamageData, EveSOFDataMgr.h:715-742): the damage
 *   record's members, its four particle colours as armorParticleColors.
 * @property {Object<string, *>} hullDamage The hull damage data (GenericHullDamageData, EveSOFDataMgr.h:744-760): the
 *   hull damage record's members, its four particle colours as hullParticleColors.
 * @property {{materialNames: Map<string, string>, glowColor: Map<string, number>}} genericWreckMaterialData The wreck
 *   material names by `area:slot` and its glow colour type by `area:GeneralGlowColor`.
 * @property {Map<string, VariantData>} variants Each variant that has an area, by name.
 * @property {BehaviorProperties} swarmBehavior The swarm behaviour.
 * @property {GenericBannerShaderData} bannerShader The banner shader.
 * @property {Map<string, number>} categoryData Each hull category's reflection mode by name.
 * @property {number} turretAreaType The area whose materials turrets take.
 */

/** Provides the top-level generic SOF configuration for shaders, material prefixes, decals, material tables, variants, categories, visibility, swarm, and damage data, with their named lookup helpers. */
@be.define({
  name: "EveSOFDataGeneric",
  // EveSOFData.h:2337-2338: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "resPathDefaultAlliance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPathDefaultCorp", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPathDefaultCeo", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "areaShaderLocation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalShaderLocation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeSTANDARD", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeKILLCOUNTER", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeHOLE", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeCYLINDRICAL", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeGLOWCYLINDRICAL", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeGLOWSTANDARD", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalMinScreenSizeLOGO", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shaderPrefix", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shaderPrefixAnimated", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "turretAreaType", be.READ | be.PERSIST | be.ENUM, "trinity.EveSOFDataArea.AreaType" ],
    [ be.ATTR, "materialPrefixes", be.READ | be.PERSIST ],
    [ be.ATTR, "patternMaterialPrefixes", be.READ | be.PERSIST ],
    [ be.ATTR, "areaShaders", be.READ | be.PERSIST ],
    [ be.ATTR, "decalShaders", be.READ | be.PERSIST ],
    [ be.ATTR, "damage", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hullDamage", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "swarm", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bannerShader", be.READ | be.PERSIST ],
    [ be.ATTR, "genericWreckMaterial", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "variants", be.READ | be.PERSIST ],
    [ be.ATTR, "visibilityGroups", be.READ | be.PERSIST ],
    [ be.ATTR, "hullCategories", be.READ | be.PERSIST ],
    [ be.ATTR, "hullCategoriesData", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataGeneric extends IRoot
{
  /** AreaType (EveSOFData.h:363). */
  static AreaType = EveSOFDataArea.AreaType;


  /**
   * m_turretAreaType (EveSOFDataArea::AreaType - enum AreaType) [READ, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1241); chooser EveSOFDataAreaTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:113).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataArea.AreaType")
  turretAreaType = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_STANDARD] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeSTANDARD = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_KILLCOUNTER] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeKILLCOUNTER = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_HOLE] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeHOLE = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_CYLINDRICAL] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeCYLINDRICAL = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_GLOWCYLINDRICAL] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeGLOWCYLINDRICAL = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_GLOWSTANDARD] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeGLOWSTANDARD = 0;

  /** m_decalMinScreenSizes[EveSOFDataHullDecalSetItem::USAGE_LOGO] (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Decal Min Screen Size"
  })
  decalMinScreenSizeLOGO = 0;

  /** m_shaderPrefix (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "ShaderInfo"
  })
  shaderPrefix = "";

  /** m_shaderPrefixAnimated (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "ShaderInfo"
  })
  shaderPrefixAnimated = "";

  /** m_variants (PEveSOFDataGenericVariantVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericVariant")
  variants = new BlueList();

  /** m_hullCategories (PEveSOFDataGenericStringVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericString")
  hullCategories = new BlueList();

  /** m_visibilityGroups (PEveSOFDataVisibilityGroupVector) [READ, PERSIST] */
  @type.list("EveSOFDataVisibilityGroup")
  visibilityGroups = new BlueList();

  /** m_bannerShader (PEveSOFDataGenericShader) [READ, PERSIST] */
  @type.object.embed("EveSOFDataGenericShader")
  bannerShader = new EveSOFDataGenericShader();

  /** m_swarm (EveSOFDataGenericSwarmPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataGenericSwarm")
  swarm = null;

  /** m_damage (EveSOFDataGenericDamagePtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataGenericDamage")
  damage = null;

  /** m_hullDamage (EveSOFDataGenericHullDamagePtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataGenericHullDamage")
  hullDamage = null;

  /** m_genericWreckMaterial (EveSOFDataAreaMaterialPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataAreaMaterial")
  genericWreckMaterial = null;

  /** m_areaShaders (PEveSOFDataGenericShaderVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericShader")
  areaShaders = new BlueList();

  /** m_decalShaders (PEveSOFDataGenericDecalShaderVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericDecalShader")
  decalShaders = new BlueList();

  /** m_materialPrefixes (PEveSOFDataGenericStringVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericString")
  materialPrefixes = new BlueList();

  /** m_patternMaterialPrefixes (PEveSOFDataGenericStringVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericString")
  patternMaterialPrefixes = new BlueList();

  /** m_hullCategoryData (PEveSOFDataGenericHullCategoryVector) [READ, PERSIST] */
  @type.list("EveSOFDataGenericHullCategory")
  hullCategoriesData = new BlueList();

  /** m_areaShaderLocation (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "ShaderInfo"
  })
  areaShaderLocation = "";

  /** m_decalShaderLocation (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "ShaderInfo"
  })
  decalShaderLocation = "";

  /** m_resPathDefaultAlliance (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "DefaultTextures",
    widget: "filepath",
    fileFilter: "texture"
  })
  resPathDefaultAlliance = "";

  /** m_resPathDefaultCeo (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "DefaultTextures",
    widget: "filepath",
    fileFilter: "texture"
  })
  resPathDefaultCeo = "";

  /** m_resPathDefaultCorp (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "DefaultTextures",
    widget: "filepath",
    fileFilter: "texture"
  })
  resPathDefaultCorp = "";

  /**
   * Reports whether any decal shader declares NormalMap as a parent texture
   * requiring unpacked data.
   *
   * @returns {boolean} True when a decal shader lists NormalMap among its parent textures.
   */
  HasUnpackedTextures()
  {
    return this.decalShaders.some(shader =>
      shader.parentTextures.some(value => value.str === "NormalMap")
    );
  }

  /**
   * Tests a usage key against the named decal or area shader, preferring the
   * decal catalog when both contain it.
   *
   * @param {string} shaderName The shader's name.
   * @param {string} key The usage key.
   * @returns {boolean} The shader's answer for the key; false for an empty key or an unknown shader.
   */
  HasShaderUsage(shaderName, key)
  {
    if (!key) return false;
    const shader = findShader(this.decalShaders, shaderName)
      || findShader(this.areaShaders, shaderName);
    if (!shader) return false;
    return shader.HasUsage(key);
  }

  /**
   * Selects the animated or static filename prefix from the generic SOF
   * settings.
   *
   * @param {boolean} [isAnimated=false] Whether the animated prefix is wanted.
   * @returns {string} `shaderPrefixAnimated` when animated, otherwise `shaderPrefix`.
   */
  GetShaderPrefix(isAnimated = false)
  {
    return isAnimated ? this.shaderPrefixAnimated : this.shaderPrefix;
  }

  /**
   * Inserts the selected SOF prefix before a shader filename while preserving
   * its directory.
   *
   * @param {string} shader The shader's file path; a leading `/` is added when missing.
   * @param {boolean} [isAnimated=false] Whether the animated prefix is used.
   * @returns {string} The path with the prefix before its file name.
   */
  GetShaderPath(shader, isAnimated = false)
  {
    let path = String(shader ?? "");
    if (!path.startsWith("/")) path = "/" + path;
    const index = path.lastIndexOf("/");
    return path.slice(0, index + 1)
      + this.GetShaderPrefix(isAnimated)
      + path.slice(index + 1);
  }

  /**
   * Builds an area-effect resource path from the configured area location and
   * prefixed shader filename.
   *
   * @param {string} shader The shader's file path.
   * @param {boolean} [isAnimated=false] Whether the animated prefix is used.
   * @returns {string} `areaShaderLocation` followed by the prefixed shader path.
   */
  GetAreaShaderPath(shader, isAnimated = false)
  {
    return this.areaShaderLocation + this.GetShaderPath(shader, isAnimated);
  }

  /**
   * Builds a decal-effect resource path from the configured decal location and
   * prefixed shader filename.
   *
   * @param {string} shader The shader's file path.
   * @param {boolean} [isAnimated=false] Whether the animated prefix is used.
   * @returns {string} `decalShaderLocation` followed by the prefixed shader path.
   */
  GetDecalShaderPath(shader, isAnimated = false)
  {
    return this.decalShaderLocation + this.GetShaderPath(shader, isAnimated);
  }

  /**
   * Reports whether the area-shader catalog contains an entry with the requested
   * name.
   *
   * @param {string} name The area shader's name.
   * @returns {boolean} True when an area shader has that name.
   */
  HasAreaShader(name)
  {
    return Boolean(findShader(this.areaShaders, name));
  }

  /**
   * Returns the named area-shader definition or throws ErrSOFAreaShaderNotFound.
   *
   * @param {string} name The area shader's name.
   * @returns {EveSOFDataGenericShader} The first area shader of that name.
   */
  GetAreaShader(name)
  {
    const shader = findShader(this.areaShaders, name);
    if (!shader) throw new ErrSOFAreaShaderNotFound({ name });
    return shader;
  }

  /**
   * Reports whether the decal-shader catalog contains an entry with the
   * requested name.
   *
   * @param {string} name The decal shader's name.
   * @returns {boolean} True when a decal shader has that name.
   */
  HasDecalShader(name)
  {
    return Boolean(findShader(this.decalShaders, name));
  }

  /**
   * Returns the named decal-shader definition or throws
   * ErrSOFDecalShaderNotFound.
   *
   * @param {string} name The decal shader's name.
   * @returns {EveSOFDataGenericDecalShader} The first decal shader of that name.
   */
  GetDecalShader(name)
  {
    const shader = findShader(this.decalShaders, name);
    if (!shader) throw new ErrSOFDecalShaderNotFound({ name });
    return shader;
  }

  /**
   * Projects the authored material-prefix records into an ordered array of
   * strings.
   *
   * @returns {string[]} The material prefixes, in authored order.
   */
  GetMaterialPrefixes()
  {
    return this.materialPrefixes.map(value => value.str);
  }

  /**
   * Projects the authored pattern-material-prefix records into their ordered
   * string values.
   *
   * @returns {string[]} The pattern material prefixes, in authored order.
   */
  GetPatternMaterialPrefixes()
  {
    return this.patternMaterialPrefixes.map(value => value.str);
  }

  /**
   * Returns the one-based material prefix, rejecting indices absent from the
   * authored catalog.
   *
   * @param {number} index The one-based prefix index.
   * @returns {string} The prefix; an index with no prefix throws ErrSOFMaterialPrefixNotFound.
   */
  GetMaterialPrefix(index)
  {
    const value = this.materialPrefixes[Number(index) - 1];
    if (!value) throw new ErrSOFMaterialPrefixNotFound({ index });
    return value.str;
  }

  /**
   * Returns the one-based pattern-material prefix, rejecting indices absent from
   * its catalog.
   *
   * @param {number} index The one-based prefix index.
   * @returns {string} The prefix; an index with no prefix throws ErrSOFPatternMaterialPrefixNotFound.
   */
  GetPatternMaterialPrefix(index)
  {
    const value = this.patternMaterialPrefixes[Number(index) - 1];
    if (!value) throw new ErrSOFPatternMaterialPrefixNotFound({ index });
    return value.str;
  }

  /**
   * Carbon: EveSOFDataMgr::GenerateGenericData (EveSOFDataMgr.cpp:1892-2103). The generic record's GenericData: its
   * default logos and shader locations, the decal minimum screen sizes, its damage, swarm and banner shader data, its
   * material prefixes, each area and decal shader, the wreck material, each hull category's reflection mode, the
   * turret area type and each variant that has an area.
   *
   * Ours: Carbon's data manager keeps this from load; ours generates it when a caller asks.
   * @param {EveSOFDataGeneric} generic The generic record.
   * @returns {GenericData} The generic data.
   */
  static generateGenericData(generic)
  {
    // Fix (EveSOFDataMgr.cpp:1907-1961, :2063-2072; Carbon known defect CE-368): Carbon fills the damage, hull damage,
    // swarm behaviour and wreck material only when the record has them, over the GenericData an earlier install left, so
    // a re-installed generic without them keeps the earlier values; ours generates the data afresh from the record.
    const genericData = {
      resPathDefaultAlliance: generic.resPathDefaultAlliance,
      resPathDefaultCorp: generic.resPathDefaultCorp,
      resPathDefaultCeo: generic.resPathDefaultCeo,
      shaderPrefix: generic.shaderPrefix,
      shaderPrefixAnimated: generic.shaderPrefixAnimated,
      areaShaderLocation: generic.areaShaderLocation,
      decalShaderLocation: generic.decalShaderLocation,
      decalMinScreenSize: [
        generic.decalMinScreenSizeSTANDARD,
        generic.decalMinScreenSizeKILLCOUNTER,
        generic.decalMinScreenSizeHOLE,
        generic.decalMinScreenSizeCYLINDRICAL,
        generic.decalMinScreenSizeGLOWCYLINDRICAL,
        generic.decalMinScreenSizeGLOWSTANDARD,
        generic.decalMinScreenSizeLOGO
      ],
      damage: generateDamageData(generic.damage),
      hullDamage: generateHullDamageData(generic.hullDamage),
      swarmBehavior: generateBehaviorProperties(generic.swarm),
      bannerShader: {
        shader: generic.bannerShader.shader,
        defaultTextures: EveSOFDataTexture.getTextureDataByName(generic.bannerShader.defaultTextures),
        defaultParameters: EveSOFDataParameter.getMapByName(generic.bannerShader.defaultParameters)
      },
      materialPrefixes: getStrings(generic.materialPrefixes),
      patternMaterialPrefixes: getStrings(generic.patternMaterialPrefixes),
      areaShaderData: new Map(),
      decalShaderData: new Map(),
      genericWreckMaterialData: { materialNames: new Map(), glowColor: new Map() },
      categoryData: new Map(),
      turretAreaType: generic.turretAreaType,
      variants: new Map()
    };

    for (let index = 0; index < generic.areaShaders.length; index++)
    {
      const shader = generic.areaShaders[index];
      genericData.areaShaderData.set(shader.shader, {
        parameters: getStrings(shader.parameters),
        transparencyTextureName: shader.transparencyTextureName,
        doGenerateDepthArea: shader.doGenerateDepthArea,
        defaultTextures: EveSOFDataTexture.getTextureDataByName(shader.defaultTextures),
        defaultParameters: EveSOFDataParameter.getMapByName(shader.defaultParameters)
      });
    }

    for (let index = 0; index < generic.decalShaders.length; index++)
    {
      const shader = generic.decalShaders[index];
      genericData.decalShaderData.set(shader.shader, {
        parameters: getStrings(shader.parameters),
        defaultTextures: EveSOFDataTexture.getTextureDataByName(shader.defaultTextures),
        parentTextures: getStrings(shader.parentTextures),
        additive: shader.additive
      });
    }

    // EveSOFDataMgr.cpp:2063-2072: all four slots, an empty name too.
    const wreckMaterial = generic.genericWreckMaterial;
    if (wreckMaterial !== null)
    {
      const { materialNames, glowColor } = genericData.genericWreckMaterialData;
      const areaType = EveSOFDataArea.AreaType.TYPE_WRECK;
      materialNames.set(`${areaType}:0`, wreckMaterial.material1);
      materialNames.set(`${areaType}:1`, wreckMaterial.material2);
      materialNames.set(`${areaType}:2`, wreckMaterial.material3);
      materialNames.set(`${areaType}:3`, wreckMaterial.material4);
      glowColor.set(`${areaType}:GeneralGlowColor`, wreckMaterial.colorType);
    }

    for (let index = 0; index < generic.hullCategoriesData.length; index++)
    {
      const category = generic.hullCategoriesData[index];
      if (category.name !== "") genericData.categoryData.set(category.name, category.reflectionMode);
    }

    for (let index = 0; index < generic.variants.length; index++)
    {
      const variant = generic.variants[index];
      if (variant.hullArea === null) continue;
      genericData.variants.set(variant.name, { isTransparent: variant.isTransparent, hullAreaData: variant.hullArea });
    }
    return genericData;
  }

}

function findShader(values, name)
{
  if (!name || !Array.isArray(values)) return null;
  return values.find(value => value.shader === name) || null;
}

// Each EveSOFDataGenericString's m_str, in order.
function getStrings(values)
{
  const result = new Array(values.length);
  for (let index = 0; index < values.length; index++) result[index] = values[index].str;
  return result;
}

// EveSOFDataMgr.cpp:1907-1934. Without a damage record Carbon leaves GenericDamageData as constructed, its numbers
// unset; ours zero them.
function generateDamageData(damage)
{
  if (damage === null)
  {
    return {
      flickerPerlinSpeed: 0, flickerPerlinAlpha: 0, flickerPerlinBeta: 0, flickerPerlinN: 0,
      armorParticleRate: 0, armorParticleAngle: 0, armorParticleMinMaxSpeed: [ 0, 0 ], armorParticleMinMaxLifeTime: [ 0, 0 ],
      armorParticleSizes: [ 0, 0, 0, 0 ],
      armorParticleColors: [ [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ] ],
      armorParticleTextureIndex: 0, armorParticleVelocityStretchRotation: 0, armorParticleDrag: 0,
      armorParticleTurbulenceAmplitude: 0, armorParticleTurbulenceFrequency: 0, armorParticleColorMidPoint: 0,
      armorShader: "", shieldShaderEllipsoid: "", shieldShaderHull: "", shieldGeometryResFilePath: ""
    };
  }
  return {
    flickerPerlinSpeed: damage.flickerPerlinSpeed,
    flickerPerlinAlpha: damage.flickerPerlinAlpha,
    flickerPerlinBeta: damage.flickerPerlinBeta,
    flickerPerlinN: damage.flickerPerlinN,
    armorParticleRate: damage.armorParticleRate,
    armorParticleAngle: damage.armorParticleAngle,
    armorParticleMinMaxSpeed: Array.from(damage.armorParticleMinMaxSpeed),
    armorParticleMinMaxLifeTime: Array.from(damage.armorParticleMinMaxLifeTime),
    armorParticleSizes: Array.from(damage.armorParticleSizes),
    armorParticleColors: [
      Array.from(damage.armorParticleColor0),
      Array.from(damage.armorParticleColor1),
      Array.from(damage.armorParticleColor2),
      Array.from(damage.armorParticleColor3)
    ],
    armorParticleTextureIndex: damage.armorParticleTextureIndex,
    armorParticleVelocityStretchRotation: damage.armorParticleVelocityStretchRotation,
    armorParticleDrag: damage.armorParticleDrag,
    armorParticleTurbulenceAmplitude: damage.armorParticleTurbulenceAmplitude,
    armorParticleTurbulenceFrequency: damage.armorParticleTurbulenceFrequency,
    armorParticleColorMidPoint: damage.armorParticleColorMidPoint,
    armorShader: damage.armorShader,
    shieldShaderEllipsoid: damage.shieldShaderEllipsoid,
    shieldShaderHull: damage.shieldShaderHull,
    shieldGeometryResFilePath: damage.shieldGeometryResFilePath
  };
}

// EveSOFDataMgr.cpp:1937-1955. Without a hull damage record Carbon leaves GenericHullDamageData as constructed, its
// numbers unset; ours zero them.
function generateHullDamageData(hullDamage)
{
  if (hullDamage === null)
  {
    return {
      hullParticleRate: 0, hullParticleAngle: 0, hullParticleInnerAngle: 0, hullParticleColorMidpoint: 0,
      hullParticleMinMaxSpeed: [ 0, 0 ], hullParticleMinMaxLifeTime: [ 0, 0 ], hullParticleSizes: [ 0, 0, 0, 0 ],
      hullParticleColors: [ [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ] ],
      hullParticleTextureIndex: 0, hullParticleVelocityStretchRotation: 0, hullParticleDrag: 0,
      hullParticleTurbulenceAmplitude: 0, hullParticleTurbulenceFrequency: 0
    };
  }
  return {
    hullParticleRate: hullDamage.hullParticleRate,
    hullParticleAngle: hullDamage.hullParticleAngle,
    hullParticleInnerAngle: hullDamage.hullParticleInnerAngle,
    hullParticleColorMidpoint: hullDamage.hullParticleColorMidpoint,
    hullParticleMinMaxSpeed: Array.from(hullDamage.hullParticleMinMaxSpeed),
    hullParticleMinMaxLifeTime: Array.from(hullDamage.hullParticleMinMaxLifeTime),
    hullParticleSizes: Array.from(hullDamage.hullParticleSizes),
    hullParticleColors: [
      Array.from(hullDamage.hullParticleColor0),
      Array.from(hullDamage.hullParticleColor1),
      Array.from(hullDamage.hullParticleColor2),
      Array.from(hullDamage.hullParticleColor3)
    ],
    hullParticleTextureIndex: hullDamage.hullParticleTextureIndex,
    hullParticleVelocityStretchRotation: hullDamage.hullParticleVelocityStretchRotation,
    hullParticleDrag: hullDamage.hullParticleDrag,
    hullParticleTurbulenceAmplitude: hullDamage.hullParticleTurbulenceAmplitude,
    hullParticleTurbulenceFrequency: hullDamage.hullParticleTurbulenceFrequency
  };
}

// EveSOFDataMgr.cpp:1958-1961: the swarm record's m_behavior, or BehaviorProperties as its constructor sets it
// (EveSwarm.h:137-166) when there is no swarm record. The record exposes every member but m_mass, m_agility and
// m_timeMultiplier (EveSOFData_Blue2.cpp:490-512), which keep their constructed values.
function generateBehaviorProperties(swarm)
{
  const behavior = {
    mass: 1, speedMultiplier: 1.1, speedMinimum: 10, agility: 2, maxDistance0: 500, maxDistance1: 125,
    timeMultiplier: 1, maxTime: 0.2, speed0: 700, speed1: 1000, wanderDistance: 100, wanderRadius: 80,
    wanderFluctuation: 0.05, weightAlign: 50, weightAnchor: 0.5, anchorRadius0: 75, anchorRadius1: 250,
    weightCohesion: 0.1, weightSeparation: 0.1, separationDistance: 250, weightWander: 0.33, weightDecelerate: 0.1,
    maxDeceleration: 200, weightFormation: 1, formationDistance: 50
  };
  if (swarm === null) return behavior;

  behavior.speedMultiplier = swarm.speedMultiplier;
  behavior.speedMinimum = swarm.speedMinimum;
  behavior.maxDistance0 = swarm.maxDistance0;
  behavior.maxDistance1 = swarm.maxDistance1;
  behavior.maxTime = swarm.maxTime;
  behavior.speed0 = swarm.speed0;
  behavior.speed1 = swarm.speed1;
  behavior.wanderDistance = swarm.wanderDistance;
  behavior.wanderRadius = swarm.wanderRadius;
  behavior.wanderFluctuation = swarm.wanderFluctuation;
  behavior.weightAlign = swarm.weightAlign;
  behavior.weightAnchor = swarm.weightAnchor;
  behavior.anchorRadius0 = swarm.anchorRadius0;
  behavior.anchorRadius1 = swarm.anchorRadius1;
  behavior.weightCohesion = swarm.weightCohesion;
  behavior.weightSeparation = swarm.weightSeparation;
  behavior.separationDistance = swarm.separationDistance;
  behavior.weightWander = swarm.weightWander;
  behavior.weightDecelerate = swarm.weightDeceleration;
  behavior.maxDeceleration = swarm.maxDeceleration;
  behavior.weightFormation = swarm.weightFormation;
  behavior.formationDistance = swarm.formationDistance;
  return behavior;
}
