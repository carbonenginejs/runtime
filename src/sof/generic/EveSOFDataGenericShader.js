import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:517-529
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataGenericString } from "./EveSOFDataGenericString.js";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";

/** Defines a generic shader's parameters, textures, defaults, transparency and depth policy, and generated configuration.
 * Native IRoot-only data with a self-only Blue table. Independently initialized
 * lists retain native parent-owned data; none is a loaded resource. Native
 * construction needs no additional lifecycle, and the destructor is empty.
 * Existing JavaScript configuration helpers remain custom conveniences.
 */
@be.define({
  name: "EveSOFDataGenericShader",
  // EveSOFData.h:2224-2225: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:519-527, in Carbon's order.
  members: [
    [ be.ATTR, "shader", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transparencyTextureName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "doGenerateDepthArea", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "defaultTextures", be.READ | be.PERSIST ],
    [ be.ATTR, "defaultParameters", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataGenericShader extends IRoot
{

  /**
   * Shader filename identifying this generic shader definition; native m_shader
   * (BlueSharedString).
   * @type {string}
   */

  @type.string
  shader = "";

  /**
   * Texture binding name used to obtain the transparency mask for generated depth effects; native
   * m_transparencyTextureName (BlueSharedString).
   * @type {string}
   */

  @type.string
  transparencyTextureName = "";

  /**
   * Whether mesh areas using this shader request a generated depth area; native
   * m_doGenerateDepthArea (bool).
   * @type {boolean}
   */

  @type.boolean
  doGenerateDepthArea = true;

  /**
   * Owned declarations naming accepted shader parameters; each record's str is the binding name.
   * Native m_parameters vector.
   * @type {Array<EveSOFDataGenericString>}
   */

  @type.list("EveSOFDataGenericString")
  parameters = new BlueList(EveSOFDataGenericString, { className: "EveSOFDataGenericString" });

  /**
   * Owned named texture defaults applied before supplied texture values; native m_defaultTextures
   * vector.
   * @type {Array<EveSOFDataTexture>}
   */

  @type.list("EveSOFDataTexture")
  defaultTextures = new BlueList(EveSOFDataTexture, { className: "EveSOFDataTexture" });

  /**
   * Owned named parameter defaults used to seed shader configuration values; native
   * m_defaultParameters vector.
   * @type {Array<EveSOFDataParameter>}
   */

  @type.list("EveSOFDataParameter")
  defaultParameters = new BlueList(EveSOFDataParameter, { className: "EveSOFDataParameter" });

  /**
   * Checks whether a name is referenced by transparency, declared or default
   * parameters, or default textures.
   * Custom: retained SOF configuration helper; native shader records are data only.
   * @param {string} key Authored usage name.
   * @returns {boolean} Whether this shader references the name.
   */
  HasUsage(key)
  {
    if (!key) return false;
    return this.transparencyTextureName === key
      || this.defaultParameters.some(value => value?.name === key)
      || this.parameters.some(value => value?.str === key)
      || this.defaultTextures.some(value => value?.name === key);
  }

  /**
   * Reports whether either canonical pattern-mask texture appears among the
   * shader defaults.
   * Custom: retained SOF configuration helper; native shader records are data only.
   * Kept outside schema declarations: this computed convenience is not an
   * authored property and must not enter dictionary copy or values output.
   * @returns {boolean} Whether a canonical pattern-mask default is present.
   */
  get hasPatternMaskMaps()
  {
    return EveSOFDataGenericShader.PatternMaskMaps.some(name =>
      this.defaultTextures.some(value => value?.name === name)
    );
  }

  /**
   * Populates a shader configuration's parameter and texture maps from defaults
   * plus caller-provided values.
   * Custom: retained SOF configuration helper; native shader records are data only.
   * @param {object|null} [config={}] Destination configuration.
   * @param {object|null} [provided={}] Caller-supplied parameter and texture maps.
   * @returns {object} The populated configuration.
   */
  Assign(config = {}, provided = {})
  {
    config = config || {};
    provided = provided || {};
    config.parameters = this.AssignParameters(config.parameters ?? {}, provided.parameters);
    config.textures = this.AssignTextures(config.textures ?? {}, provided.textures);
    return config;
  }

  /**
   * Applies default values, copies provided declared values, and supplies the
   * canonical [0,0,0,1] fallback for missing declarations.
   * Custom: retained SOF configuration helper; native shader records are data only.
   * @param {object} out Destination parameter map.
   * @param {object|null} [provided=null] Caller-supplied parameter values.
   * @returns {object} The populated parameter map.
   */
  AssignParameters(out, provided = null)
  {
    for (const value of this.defaultParameters)
    {
      if (value) value.Assign(out);
    }
    for (const value of this.parameters)
    {
      const name = value?.str;
      if (!name) continue;
      if (provided && Object.hasOwn(provided, name))
      {
        const parameter = provided[name];
        out[name] = Array.isArray(parameter) || ArrayBuffer.isView(parameter)
          ? Array.from(parameter)
          : parameter;
      }
      else if (!Object.hasOwn(out, name))
      {
        out[name] = [0, 0, 0, 1];
      }
    }
    return out;
  }

  /**
   * Applies authored texture defaults before overlaying caller-provided texture
   * entries.
   * Custom: retained SOF configuration helper; native shader records are data only.
   * @param {object} out Destination texture map.
   * @param {object|null} [provided=null] Caller-supplied texture values.
   * @returns {object} The populated texture map.
   */
  AssignTextures(out, provided = null)
  {
    for (const value of this.defaultTextures)
    {
      if (value) value.Assign(out);
    }
    if (provided && typeof provided === "object") Object.assign(out, provided);
    return out;
  }

  /**
   * Canonical pattern-mask texture binding names used by the custom hasPatternMaskMaps
   * convenience lookup.
   * @type {Array<string>}
   */
  static PatternMaskMaps = [
    "PatternMask1Map",
    "PatternMask2Map"
  ];

}

