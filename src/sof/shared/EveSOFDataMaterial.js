import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:187-195
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataParameter } from "./EveSOFDataParameter.js";

/** Stores named material parameters and assigns them to a target with an optional parameter prefix.
 * Native IRoot-only data with a self-only Blue table. Owned authored records
 * are not loaded resources; native construction and empty destruction need
 * no additional initialization or update lifecycle.
 */
@be.define({
  name: "EveSOFDataMaterial",
  // EveSOFData.h:1895-1896: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:189-193, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataMaterial extends IRoot
{

  /**
   * Authored material identifier, used as the SOF catalog lookup key.
   * Native m_name (std::string), READWRITE | PERSIST.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Owned authored shader-parameter records, including typed subclasses.
   * Native m_parameters (PEveSOFDataParameterVector), READ | PERSIST.
   * @type {EveSOFDataParameter[]}
   */
  @type.list("EveSOFDataParameter")
  parameters = new BlueList();

  /**
   * Writes every authored material parameter into the supplied map using an
   * optional prefix.
   * Custom: retained JavaScript SOF parameter-map helper.
   * @param {object} [out={}] Destination parameter map.
   * @param {string} [prefix=""] Optional name prefix.
   * @returns {object} The destination map.
   */
  AssignParameters(out = {}, prefix = "")
  {
    for (let i = 0; i < this.parameters.length; i++)
    {
      const parameter = this.parameters[i];
      parameter.Assign(out, prefix);
    }
    return out;
  }

  /**
   * Carbon: EveSOFDataMgr::GenerateMaterialData (EveSOFDataMgr.cpp:1859-1869). The material's MaterialData: each
   * parameter's value by name, a later parameter of a name replacing an earlier one.
   *
   * Ours: Carbon's data manager keeps this for each material from load; ours generates it on each request.
   * @param {EveSOFDataMaterial} material The material record.
   * @returns {{parameters: Map<string, number[]>}} The material's parameters by name.
   */
  static generateMaterialData(material)
  {
    return { parameters: EveSOFDataParameter.getMapByName(material.parameters) };
  }

}

