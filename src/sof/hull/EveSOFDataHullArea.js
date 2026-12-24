import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataArea } from "../shared/EveSOFDataArea.js";
import { BlueList } from "#blue";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";

/** Carbon-authored hull mesh-area record. */
@be.define({
  name: "EveSOFDataHullArea",
  // EveSOFData.h:1099-1100: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:765-775, in Carbon's order.
  members: [
    [ be.ATTR, "index", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "count", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shader", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blockedMaterials", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "areaType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataArea.AreaType" ],
    [ be.ATTR, "textures", be.READ | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ]
  ]
})
export class EveSOFDataHullArea extends IRoot
{
  /** AreaType (EveSOFData.h:363). */
  static AreaType = EveSOFDataArea.AreaType;


  /**
   * m_areaType (EveSOFDataArea::AreaType - enum AreaType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:773); chooser EveSOFDataAreaTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:113).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataArea.AreaType")
  areaType = 0;

  /** m_textures (PEveSOFDataTextureVector) [READ, PERSIST] */
  @type.list("EveSOFDataTexture")
  textures = new BlueList();

  /** m_parameters (PEveSOFDataParameterVector) [READ, PERSIST] */
  @type.list("EveSOFDataParameter")
  parameters = new BlueList();

  /** m_index (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  index = 0;

  /** m_count (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  count = 1;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_shader (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  shader = "";

  /** m_blockedMaterials (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  blockedMaterials = 0;

  /**
   * Populates a mesh-area configuration with this record's authored texture and
   * parameter values.
   *
   * @param {object} [config={}] The mesh-area configuration to fill; its `textures` and `parameters` maps are
   *   created when absent.
   * @returns {object} `config`, with this record's textures and parameters written in.
   */
  Assign(config = {})
  {
    config.textures = this.AssignTextures(config.textures ?? {});
    config.parameters = this.AssignParameters(config.parameters ?? {});
    return config;
  }

  /**
   * Writes every authored mesh-area parameter into the supplied map.
   *
   * @param {object} out The parameter map, keyed by parameter name.
   * @returns {object} `out`, with each parameter written by its own `Assign`.
   */
  AssignParameters(out)
  {
    for (let i = 0; i < this.parameters.length; i++)
    {
      const parameter = this.parameters[i];
      parameter.Assign(out);
    }
    return out;
  }

  /**
   * Writes every authored mesh-area texture path into the supplied map.
   *
   * @param {object} out The texture map, keyed by texture name.
   * @returns {object} `out`, with each texture written by its own `Assign`.
   */
  AssignTextures(out)
  {
    for (let i = 0; i < this.textures.length; i++)
    {
      const texture = this.textures[i];
      texture.Assign(out);
    }
    return out;
  }

}
