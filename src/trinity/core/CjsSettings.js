import { TriSettings } from "./TriSettings.js";

/**
 * Our record of a setting, as `GetSettingInfo` returns it: the global record without its owner.
 *
 * @typedef {object} CjsSettingInfo
 * @property {string} name The setting's name.
 * @property {string} key The owner's property holding the value.
 * @property {boolean} carbon Whether the name is one Carbon registers.
 * @property {string} category A `SettingCategory` value.
 * @property {string|null} backend A `SettingBackend` value, or null for every backend.
 * @property {boolean} user Whether a user may change it.
 * @property {string} applies A `SettingApplies` value.
 * @property {object|null} enum The registered enum its value comes from, or null.
 * @property {Array<*>|null} values The values it takes, or null.
 * @property {*} default The value it held when it registered.
 * @property {number} sequence Its place in the registration order across every owner.
 */

/**
 * The renderer's settings with our record per setting: Carbon's TriSettings
 * registry, plus, keyed by name as Carbon's table is, what a settings menu needs
 * and Carbon records nowhere (its entry is a type, a size and a pointer,
 * TriSettings.h:21-26): category, backend, who may change it, when a change
 * applies, its choices and its default. Ours.
 *
 * Every name registers through the global registration function
 * (`registerSetting`, global/blueexposure/meta.js) and reaches here through
 * `TriSettingsRegistrar.getSettings()`, so every name has a record.
 *
 * Modelled on: TriSettings (trinity/trinity/TriSettings.h:9-77)
 */
export class CjsSettings extends TriSettings
{
  static className = "CjsSettings";

  /** Our record per setting name, without its owner (`CjsSettingInfo`). */
  _infos = new Map();

  /**
   * Registers a setting from its global record: Carbon's entry (`RegisterSetting`)
   * and our record beside it. A name registered again replaces both.
   *
   * @param {import("../../global/blueexposure/meta.js").SettingRecord} record The global record.
   * @returns {CjsSettings} This registry.
   * @throws {TypeError} For a value that is not a boolean, number or string.
   */
  RegisterSettingInfo(record)
  {
    this.RegisterSetting(record.name, record.owner, record.key);

    const { owner, ...info } = record;
    info.values = info.values === null ? null : [ ...info.values ];
    this._infos.set(record.name, info);
    return this;
  }

  /**
   * The registered names, in name order. Carbon iterates `m_map` directly
   * (TriSettings.h:47); a settings menu lists from here.
   *
   * @returns {string[]} The names.
   */
  GetNames()
  {
    return [ ...this._settings.keys() ].sort();
  }

  /**
   * Our record of a setting, a copy.
   *
   * @param {string} name The setting's name.
   * @returns {CjsSettingInfo} The record.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  GetSettingInfo(name)
  {
    const info = this._RequireInfo(name);
    return { ...info, values: info.values === null ? null : [ ...info.values ] };
  }

  /**
   * The value a setting held when it registered: its field's initial value.
   *
   * @param {string} name The setting's name.
   * @returns {boolean|number|string} The default.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  GetDefault(name)
  {
    return this._RequireInfo(name).default;
  }

  /**
   * Our record for a name, or a RangeError when it is not registered, as `_Require`.
   *
   * @param {string} name The setting's name.
   * @returns {CjsSettingInfo} The held record, not a copy.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  _RequireInfo(name)
  {
    const key = CjsSettings._GetKey(name);
    const info = this._infos.get(key);
    if (!info)
    {
      throw new RangeError(`Setting '${key}' is not registered`);
    }
    return info;
  }
}
