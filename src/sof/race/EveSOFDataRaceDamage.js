import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";
import { BlueList } from "#blue";

/** Stores, combines, and assigns race-level armor and shield damage parameters and textures. */
@be.define({
  name: "EveSOFDataRaceDamage",
  // EveSOFData.h:1842-1843: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:260-266, in Carbon's order.
  members: [
    [ be.ATTR, "armorImpactParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "armorImpactTextures", be.READ | be.PERSIST ],
    [ be.ATTR, "shieldImpactParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "shieldImpactTextures", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataRaceDamage extends IRoot
{

  /** m_armorImpactParameters (PEveSOFDataParameterVector) [READ, PERSIST] */
  @type.list("EveSOFDataParameter")
  armorImpactParameters = new BlueList();

  /** m_armorImpactTextures (PEveSOFDataTextureVector) [READ, PERSIST] */
  @type.list("EveSOFDataTexture")
  armorImpactTextures = new BlueList();

  /** m_shieldImpactParameters (PEveSOFDataParameterVector) [READ, PERSIST] */
  @type.list("EveSOFDataParameter")
  shieldImpactParameters = new BlueList();

  /** m_shieldImpactTextures (PEveSOFDataTextureVector) [READ, PERSIST] */
  @type.list("EveSOFDataTexture")
  shieldImpactTextures = new BlueList();

  /**
   * Ensures output maps exist and writes the race's armor-impact parameters and
   * texture paths into them.
   *
   * @param {object} out The target; its `parameters` and `textures` maps are created when absent.
   * @returns {object} `out`, with the armor-impact parameters and textures written in.
   */
  AssignArmor(out)
  {
    out.parameters ??= {};
    out.textures ??= {};
    for (let i = 0; i < this.armorImpactParameters.length; i++)
    {
      const parameter = this.armorImpactParameters[i];
      parameter.Assign(out.parameters);
    }
    for (let i = 0; i < this.armorImpactTextures.length; i++)
    {
      const texture = this.armorImpactTextures[i];
      texture.Assign(out.textures);
    }
    return out;
  }

  /**
   * Ensures output maps exist and writes the race's shield-impact parameters and
   * texture paths into them.
   *
   * @param {object} out The target; its `parameters` and `textures` maps are created when absent.
   * @returns {object} `out`, with the shield-impact parameters and textures written in.
   */
  AssignShield(out)
  {
    out.parameters ??= {};
    out.textures ??= {};
    for (let i = 0; i < this.shieldImpactParameters.length; i++)
    {
      const parameter = this.shieldImpactParameters[i];
      parameter.Assign(out.parameters);
    }
    for (let i = 0; i < this.shieldImpactTextures.length; i++)
    {
      const texture = this.shieldImpactTextures[i];
      texture.Assign(out.textures);
    }
    return out;
  }

  /**
   * Merges base and override armor and shield parameter and texture lists by
   * authored name into a reusable damage record.
   *
   * @param {EveSOFDataRaceDamage|null} base The base record, or null for an empty one.
   * @param {EveSOFDataRaceDamage|null} overrides The overriding record, or null for an empty one.
   * @param {EveSOFDataRaceDamage|null} [out=null] The record to write into; null creates one.
   * @returns {EveSOFDataRaceDamage} `out`: one entry per base parameter and texture, valued from the override of
   *   the same name when there is one.
   */
  static combine(base, overrides, out = null)
  {
    out ??= new this();
    base ??= new this();
    overrides ??= new this();
    EveSOFDataTexture.combineArrays(base.armorImpactTextures, overrides.armorImpactTextures, out.armorImpactTextures);
    EveSOFDataTexture.combineArrays(base.shieldImpactTextures, overrides.shieldImpactTextures, out.shieldImpactTextures);
    EveSOFDataParameter.combineArrays(base.armorImpactParameters, overrides.armorImpactParameters, out.armorImpactParameters);
    EveSOFDataParameter.combineArrays(base.shieldImpactParameters, overrides.shieldImpactParameters, out.shieldImpactParameters);
    return out;
  }

}
