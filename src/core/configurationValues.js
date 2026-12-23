import { BeClasses } from "#exposure/registry";
import { ResourceHandlerMode } from "#consts/resourceHandlerMode";
import { IBlueResFileSystem } from "../blue/interfaces/IBlueResFileSystem.js";
import { ICjsBlueResOutput } from "../blue/interfaces/ICjsBlueResOutput.js";
import { IBlueDynamicResourceConstructor } from "../blue/interfaces/IBlueDynamicResourceConstructor.js";
import { DefaultConfiguration } from "./configuration.js";
import { ValidateBackendOptions } from "./platform/backendOptions.js";
import { normalizeResourceExtension } from "#utils/path";

/**
 * Copies configuration containers, preserving borrowed providers and executable identities.
 *
 * Each section and entry record is new. Entries of `paths`, `outputs`, `resourceConstructors`, `imageHandlers`,
 * `objectLoaders` and `objectBuilders`, the resMan providers and loaders, and `effects.translator` stay references;
 * every other value has its plain objects and arrays copied.
 *
 * @param {Object<string, Object<string, *>>} configuration Configuration by section and entry name.
 * @returns {Object<string, Object<string, *>>} The copy.
 */
export function CopyConfiguration(configuration)
{
  return Object.fromEntries(Object.entries(configuration).map(([section, entries]) => [section,
    Object.fromEntries(Object.entries(entries).map(([key, value]) => [key,
      ["paths", "outputs", "resourceConstructors", "imageHandlers", "objectLoaders", "objectBuilders"].includes(section)
        || (section === "resMan" && ["motherLode", "source", "mainThreadLoader", "workerLoader"].includes(key))
        || (section === "effects" && key === "translator")
        ? value : CopyConfigurationData(value)]))]));
}

/** Detaches plain option data; classes, functions and class instances remain references. */
function CopyConfigurationData(value)
{
  if (Array.isArray(value)) return value.map(CopyConfigurationData);
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, CopyConfigurationData(item)]));
  return value;
}

/**
 * Validates this bounded configuration vocabulary before invoking any owner.
 *
 * Throws TypeError for a configuration that is not a plain record, a section DefaultConfiguration lacks, a section
 * that is not a plain record, an invalid entry name, or an entry its section does not accept.
 *
 * @param {Object<string, Object<string, *>>} configuration Configuration by section and entry name.
 */
export function ValidateConfiguration(configuration)
{
  const plain = value => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
  const options = new Set(["motherLode", "autoPurgePolicy", "source", "mainThreadLoader", "workerLoader"]);
  if (!plain(configuration)) throw new TypeError("Configuration must contain named sections.");
  for (const [section, entries] of Object.entries(configuration))
  {
    if (!Object.hasOwn(DefaultConfiguration, section)) throw new TypeError(`Unsupported configuration section: ${section}`);
    if (!plain(entries)) throw new TypeError(`Configuration ${section} must contain named entries; reset is not supported.`);
    if (section === "backends") { ValidateBackendOptions(entries); continue; }
    for (const [key, value] of Object.entries(entries))
    {
      if (!key || ["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Invalid configuration entry name.");
      let valid = true;
      if (["objectLoaders", "objectBuilders"].includes(section)) valid = typeof value === "function";
      else if (section === "formats")
      {
        const Format = typeof value === "function" || value === null || value === undefined ? value : value.Format;
        valid = typeof Format === "function" && Array.isArray(Format.extensions) && Format.extensions.length > 0;
        if (valid && value.routes !== undefined)
          valid = Array.isArray(value.routes) && value.routes.length > 0
            && value.routes.every(route =>
            {
              if (!plain(route)) return false;
              const { Res, extension, ex } = route;
              return typeof extension === "string" && extension.trim().replace(/^\./u, "") !== ""
                && typeof Res === "function" && Res.resourceHandlerMode === ResourceHandlerMode.RESOURCE
                && (ex === undefined || typeof ex === "string");
            })
            && (value.options === undefined || plain(value.options))
            && (value.workers === undefined || typeof value.workers === "boolean");
      }

      else if (section === "extensions")
      {
        const Handler = typeof value === "function" || value === null || value === undefined ? value : value.Handler;
        valid = typeof Handler === "function" && !!Handler.resourceHandlerMode;
      }
      else if (section === "imageHandlers") valid = typeof value === "function";
      else if (section === "resourceConstructors") valid = typeof value === "function" || !!BeClasses.DynamicCast(value, IBlueDynamicResourceConstructor);
      else if (section === "fileSources")
        valid = /^[a-z][a-z0-9+.-]*$/u.test(key) && key !== "http" && key !== "https"
          && Array.isArray(value) && value.every(source => plain(source)
            && Object.keys(source).every(name => name === "root" || name === "indices")
            && isFileSourceUrl(source.root)
            && (source.indices === undefined || (Array.isArray(source.indices) && source.indices.every(isFileSourceUrl))));
      else if (section === "paths") valid = !!BeClasses.DynamicCast(value, IBlueResFileSystem);
      else if (section === "outputs") valid = !!BeClasses.DynamicCast(value, ICjsBlueResOutput);
      else if (section === "callbackModules") valid = typeof value === "string" && value !== "";
      else if (section === "effects")
      {
        if (key === "source" || key === "target") valid = typeof value === "string" && /^[a-z0-9_]+$/u.test(value);
        else if (key === "translator") valid = value === null || (value !== undefined && typeof value.buildEffect === "function");
        else if (key === "translatorOptions") valid = plain(value);
        else if (key === "permutations") valid = value === "onDemand" || value === "all";
        else valid = false;
      }
      else if (section === "callbackMan") valid = key === "workerModule" && (typeof value === "string" || value instanceof URL);
      else if (section === "resMan") valid = options.has(key) && value !== undefined;
      if (!valid) throw new TypeError(`Invalid configuration entry: ${section}.${key}`);
    }
  }

  // A resource class reads its own extension's bytes, so an object loader for that extension would never run.
  const routes = new Map(Object.entries({ ...DefaultConfiguration.extensions, ...configuration.extensions })
    .map(([ key, value ]) => [ normalizeResourceExtension(key), typeof value === "function" ? value : value.Handler ]));
  for (const value of Object.values({ ...DefaultConfiguration.formats, ...configuration.formats }))
    if (value.routes) for (const { extension, ex = "", Res } of value.routes) routes.set(normalizeResourceExtension(extension + ex), Res);
  for (const key of Object.keys(configuration.objectLoaders || {}))
  {
    const Handler = routes.get(normalizeResourceExtension(key));
    if (Handler !== undefined && Handler.resourceHandlerMode === ResourceHandlerMode.RESOURCE)
      throw new TypeError(`Invalid configuration entry: objectLoaders.${key}, which ${Handler.name} reads itself`);
  }
}

/** Whether a configured source location is a complete HTTP(S) URL. */
function isFileSourceUrl(value)
{
  return typeof value === "string" && URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol);
}
