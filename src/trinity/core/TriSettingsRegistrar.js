// Source: trinity/trinity/TriSettingsRegistrar.h
//   trinity/trinity/Tr2Renderer.cpp:1387-1391 (GetSettings)
import { TriSettingNames } from "../../global/consts/trinity.js";
import { getSettings, registerSetting } from "../../global/blueexposure/meta.js";
import { CjsSettings } from "./CjsSettings.js";

/**
 * Carbon's `TRI_REGISTER_SETTING( name, value )` is a file-scope
 * `static TriSettingsRegistrar` that registers a global with the renderer's
 * settings.
 *
 * Here a class static is marked with `@be.setting({ ... })` (a Carbon name) or
 * `@meta.setting({ ... })` (ours) instead, and getSettings() registers every
 * marked static. Constructing a registrar is left for a value that has no
 * decorator: a module variable reached through accessors, or a static on a
 * resource class.
 *
 * The registry itself is `Tr2Renderer::GetSettings()`'s function-local static.
 * It is held here, and `Tr2Renderer.getSettings()` returns it, so that
 * low-level classes such as TriFrustum can register without importing the
 * renderer and everything it imports.
 */
export class TriSettingsRegistrar
{
  /**
   * Carbon TriSettingsRegistrar( name, T* value ) (TriSettingsRegistrar.h:19-23).
   *
   * @adapted A JavaScript value has no address, so the owner and key stand for
   *   `value`, and the name sits in the decorators' bag; whether it is Carbon's
   *   comes from Carbon's name list.
   * @param {object|Function} owner The object holding the value.
   * @param {string} key The owner's property holding the value.
   * @param {import("../../global/blueexposure/meta.js").SettingBag} bag The setting's description.
   * @throws {TypeError} For a malformed bag (`registerSetting`).
   */
  constructor(owner, key, bag)
  {
    registerSetting(owner, key, bag, TriSettingNames.includes(bag.name));

    // Carbon registers straight into Tr2Renderer::GetSettings() (TriSettingsRegistrar.h:22).
    TriSettingsRegistrar.getSettings();
  }

  /**
   * The renderer's settings, created on first use as Carbon's function-local
   * static is, with every registered setting in it.
   *
   * @returns {CjsSettings} The registry.
   */
  static getSettings()
  {
    const settings = TriSettingsRegistrar._settings ??= new CjsSettings();

    // Carbon's registrars run in static-initialisation order (TriSettingsRegistrar.h:13-14). The global list is in
    // registration order already: a name registered again keeps its first place.
    for (const record of getSettings())
    {
      const registered = settings.FindSetting(record.name);
      if (registered !== null && registered.owner === record.owner && registered.key === record.key) continue;
      settings.RegisterSettingInfo(record);
    }
    return settings;
  }

  static _settings = null;
}
