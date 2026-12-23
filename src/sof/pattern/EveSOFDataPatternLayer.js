import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { blue, EnumRegistrationType } from "#blue";

/** Defines a pattern layer's texture, material source, UV modes and slots, and helpers that populate textures and custom masks. */
@be.define({
  name: "EveSOFDataPatternLayer",
  // EveSOFData.h:446-447: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:1199-1210, in Carbon's order.
  members: [
    [ be.ATTR, "textureName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "textureResFilePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "projectionTypeU", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataPatternLayer.ProjectionType" ],
    [ be.ATTR_CHOOSER, "projectionTypeV", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataPatternLayer.ProjectionType" ],
    [ be.ATTR_CHOOSER, "materialSource", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataPatternLayer.MaterialSource" ],
    [ be.ATTR, "isTargetMtl1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl4", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataPatternLayer extends IRoot
{

  /** @carbon */
  static ProjectionType = {
    PROJECTION_REPEAT: 0,
    PROJECTION_CLAMP: 1,
    PROJECTION_BORDER: 2
  };

  /** @carbon */
  static MaterialSource = {
    SOURCE_MATERIAL1: 0,
    SOURCE_MATERIAL2: 1,
    SOURCE_MATERIAL3: 2,
    SOURCE_MATERIAL4: 3,
    SOURCE_PATTERN1: 4,
    SOURCE_PATTERN2: 5
  };

  static EMPTY_TEXTURE_RES_FILE_PATH = "";

  /**
   * m_materialSource (MaterialSource - enum MaterialSource) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1206); chooser EveSOFDataPatternLayerMaterialSourceChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1186).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataPatternLayer.MaterialSource")
  materialSource = 0;

  /**
   * m_projectionTypeU (ProjectionType - enum ProjectionType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1204); chooser EveSOFDataPatternLayerProjectionTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1153).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataPatternLayer.ProjectionType")
  projectionTypeU = 0;

  /**
   * m_projectionTypeV (ProjectionType - enum ProjectionType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1205); chooser EveSOFDataPatternLayerProjectionTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1153).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataPatternLayer.ProjectionType")
  projectionTypeV = 0;

  /** m_textureName (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  textureName = "";

  /** m_textureResFilePath (std::string) [READWRITE, PERSIST] */
  @type.path("TriTextureRes")
  textureResFilePath = "";

  /** m_isTargetMtl1 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl1 = true;

  /** m_isTargetMtl2 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl2 = true;

  /** m_isTargetMtl3 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl3 = true;

  /** m_isTargetMtl4 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl4 = true;

  /**
   * Creates a pattern layer associated with the supplied texture parameter name.
   *
   * @param {string} [textureName=""] The texture parameter name the layer writes.
   */
  constructor(textureName = "")
  {
    super();
    this.textureName = textureName;
  }

  /**
   * Disables every material target and restores repeat projection, primary
   * material source, and a blank texture path.
   *
   * @returns {this} This layer.
   */
  Empty()
  {
    this.isTargetMtl1 = false;
    this.isTargetMtl2 = false;
    this.isTargetMtl3 = false;
    this.isTargetMtl4 = false;
    this.materialSource = this.constructor.MaterialSource.SOURCE_MATERIAL1;
    this.projectionTypeU = this.constructor.ProjectionType.PROJECTION_REPEAT;
    this.projectionTypeV = this.constructor.ProjectionType.PROJECTION_REPEAT;
    this.textureResFilePath = this.constructor.EMPTY_TEXTURE_RES_FILE_PATH;
    return this;
  }

  /**
   * Copies a texture parameter's resource path and translates its sampler
   * override into U and V projection modes.
   *
   * @param {object} textureParameter The texture parameter: its `resourcePath`, and its `overrides` when
   *   `useAllOverrides` is set; a missing parameter throws.
   * @param {object|null} [samplerOverride=null] Sampler state whose `addressUMode` and `addressVMode` set the
   *   projection; null uses the parameter's own overrides, if any.
   * @returns {this} This layer.
   */
  SetFromTexture(textureParameter, samplerOverride = null)
  {
    if (!textureParameter) throw new TypeError("EveSOFDataPatternLayer.SetFromTexture requires a texture parameter");
    this.projectionTypeU = this.constructor.ProjectionType.PROJECTION_REPEAT;
    this.projectionTypeV = this.constructor.ProjectionType.PROJECTION_REPEAT;
    const value = textureParameter.resourcePath;
    this.textureResFilePath = value || this.constructor.EMPTY_TEXTURE_RES_FILE_PATH;

    if (!samplerOverride && textureParameter.useAllOverrides)
    {
      samplerOverride = textureParameter.overrides;
    }
    if (samplerOverride)
    {
      this.projectionTypeU = this.constructor.FromAddressMode(samplerOverride.addressUMode);
      this.projectionTypeV = this.constructor.FromAddressMode(samplerOverride.addressVMode);
    }
    return this;
  }

  /**
   * Maps a custom mask's material targets, source index, texture path, and
   * sampler policy onto this layer, or clears it for null.
   *
   * @param {object|null} customMask The custom mask: `targetMaterials`, `materialIndex` and
   *   `parameters.PatternMaskMap`; null empties the layer.
   * @returns {this} This layer.
   */
  SetFromCustomMask(customMask)
  {
    if (!customMask) return this.Empty();
    const targets = customMask.targetMaterials ?? [];
    this.isTargetMtl1 = Boolean(targets[0]);
    this.isTargetMtl2 = Boolean(targets[1]);
    this.isTargetMtl3 = Boolean(targets[2]);
    this.isTargetMtl4 = Boolean(targets[3]);
    this.materialSource = Number(customMask.materialIndex ?? 0);
    return this.SetFromTexture(customMask.parameters.PatternMaskMap);
  }

  /**
   * Translates a SOF projection enum to sampler address-mode constants 1, 3, or
   * 4.
   *
   * @param {number} projectionType An `EveSOFDataPatternLayer.ProjectionType` value.
   * @returns {number} 4 for border, 3 for clamp, 1 for anything else.
   */
  static ToAddressMode(projectionType)
  {
    switch (projectionType)
    {
      case this.ProjectionType.PROJECTION_BORDER:
        return 4;
      case this.ProjectionType.PROJECTION_CLAMP:
        return 3;
      default:
        return 1;
    }
  }

  /**
   * Translates sampler constants 3 and 4 to clamp and border projection, using
   * repeat otherwise.
   *
   * @param {number} addressMode A sampler address mode.
   * @returns {number} `PROJECTION_BORDER` for 4, `PROJECTION_CLAMP` for 3, `PROJECTION_REPEAT` otherwise.
   */
  static FromAddressMode(addressMode)
  {
    switch (addressMode)
    {
      case 4:
        return this.ProjectionType.PROJECTION_BORDER;
      case 3:
        return this.ProjectionType.PROJECTION_CLAMP;
      default:
        return this.ProjectionType.PROJECTION_REPEAT;
    }
  }

}

// Native chooser labels and selection; the enum object retains all C++ members.
blue.enums.Create("trinity.EveSOFDataPatternLayer.ProjectionType", EveSOFDataPatternLayer.ProjectionType, {
  exposedName: "EveSOFDataPatternLayerProjectionType", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Repeat", value: EveSOFDataPatternLayer.ProjectionType.PROJECTION_REPEAT, description: "Repeat pattern texture projection" },
    { name: "Clamp", value: EveSOFDataPatternLayer.ProjectionType.PROJECTION_CLAMP, description: "Clamp the projection" },
    { name: "Border", value: EveSOFDataPatternLayer.ProjectionType.PROJECTION_BORDER, description: "Border the projection" }
  ]
});

// Native chooser labels and selection; the enum object retains all C++ members.
blue.enums.Create("trinity.EveSOFDataPatternLayer.MaterialSource", EveSOFDataPatternLayer.MaterialSource, {
  exposedName: "EveSOFDataPatternLayerMaterialSource", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Material1", value: EveSOFDataPatternLayer.MaterialSource.SOURCE_MATERIAL1, description: "Base material #1" },
    { name: "Material2", value: EveSOFDataPatternLayer.MaterialSource.SOURCE_MATERIAL2, description: "Base material #2" },
    { name: "Material3", value: EveSOFDataPatternLayer.MaterialSource.SOURCE_MATERIAL3, description: "Base material #3" },
    { name: "Material4", value: EveSOFDataPatternLayer.MaterialSource.SOURCE_MATERIAL4, description: "Base material #4" },
    { name: "PatternMaterial1", value: EveSOFDataPatternLayer.MaterialSource.SOURCE_PATTERN1, description: "Pattern material 1" },
    { name: "PatternMaterial2", value: EveSOFDataPatternLayer.MaterialSource.SOURCE_PATTERN2, description: "Pattern material 2" }
  ]
});
