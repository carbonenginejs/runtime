import { blue, CjsLoadingObject, RemoteFileCache, BlueResFileSystemRemote, CjsBlueResFileSystemFetch } from "../blue/index.js";
import { BeClasses } from "#exposure/registry";
import { CjsOverlay2D } from "./overlay/CjsOverlay2D.js";

import { CopyConfiguration, ValidateConfiguration } from "./configurationValues.js";
import { CjsLibraryBackend } from "./CjsLibraryBackend.js";
import { CjsLibraryGraphics } from "./CjsLibraryGraphics.js";
import { DefaultConfiguration, GRANNY_EXTENSIONS } from "./configuration.js";
import { ImageIO } from "#imageio";
import { GeometryIO } from "#geometryio";
import { AudioIO } from "#audioio";
import { FontIO } from "#fontio";
import * as CcpLog from "#logging";
import { Tr2EffectRes } from "../trinity/shader/Tr2EffectRes.js";
import { trinity, TriDevice, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext, EveSpaceSceneRenderDriver, Tr2ShadowMap } from "../trinity/index.js";
import { GrannyDeprecationLevel } from "../trinity/resources/geometry/grannyDeprecationLevel.js";
import { TR2SHADERMODEL } from "../global/consts/graphics/trinityEnums.js";
import { SetEffectPathDefaults } from "#utils/effectPath";
import { CjsAudMan } from "../audio/CjsAudMan.js";
import { CjsAvatarFactory } from "../character/avatar/CjsAvatarFactory.js";
// The SOF's index registers its data classes, which its door's reads through resMan create.
import { CjsLibrarySOF } from "../sof/index.js";
import { Backend, registerSetting, SettingApplies, SettingCategory } from "#exposure/meta";

/** The device backends, as a setting's `backend` names them, with their labels. */
const BACKEND_CATEGORIES = Object.freeze({ webgpu: "WebGPU", webgl2: "WebGL2", stub: "GPU-free" });

/** The renderer's shader model for each value of the `shaderModel` setting. */
const SHADER_MODELS = { low: TR2SHADERMODEL.TR2SM_3_0_LO, medium: TR2SHADERMODEL.TR2SM_3_0_HI, high: TR2SHADERMODEL.TR2SM_3_0_DEPTH };

/** The order Initialize applies the library's sections to their owners in. */
const CONFIGURATION_SECTIONS = [ "resMan", "objectLoaders", "objectBuilders", "extensions",
  "resourceConstructors", "imageHandlers", "geometryHandlers", "audioHandlers", "fontHandlers", "paths", "outputs",
  "callbackModules", "callbackMan", "effects" ];

/**
 * A `{ warn, error }` logger on one of CcpLog's module channels, as the library gives imageio.
 * @param {object} channel The channel.
 * @returns {{ warn: Function, error: Function }} The logger.
 */
function ChannelLogger(channel)
{
  return {
    warn: (format, ...args) => CcpLog.CCP_LOGWARN_CH(channel, format, ...args),
    error: (format, ...args) => CcpLog.CCP_LOGERR_CH(channel, format, ...args)
  };
}

/**
 * The library, `cjs`: the door for users and the orchestrator of configuration, backend setup and probing. It
 * holds each domain's root and calls it; it has little logic of its own. A host decides three things: the options
 * it passes to `Initialize`, when it calls `Initialize`, and when it calls `Tick` from its own frame loop.
 * There is one, the exported `cjs`; a second construction throws. Ours, standing in for Carbon's client.
 */
export class CjsLibrary
{
  /** The one library, set by its construction; a second construction throws. */
  static instance = null;

  /**
   * Constructs the one library; `cjs` is it. Construction starts nothing.
   *
   * Throws Error when a library already exists.
   */
  constructor()
  {
    if (CjsLibrary.instance) throw new Error("CjsLibrary is a singleton: use the exported cjs");
    CjsLibrary.instance = this;
  }

  /** Blue: the global `blue`. */
  blue = blue;

  /** Trinity: the global `trinity`, which always exists. */
  trinity = trinity;

  /**
   * The library's backend: it probes, picks and realizes one backend, produces its abstraction layer and
   * configures what depends on it. Shutdown releases it.
   */
  backend = new CjsLibraryBackend();

  /**
   * The library's audio: the root for all audio. It always exists; its sound engine is the silent stub until
   * audio is enabled. Initialize starts it and Shutdown disposes of it.
   */
  audio = new CjsAudMan();

  /**
   * The graphics settings of the app's main view. The host gives it the main view's driver (`SetMainDriver`), and
   * Shutdown lets go of it.
   */
  graphics = new CjsLibraryGraphics();

  /** The library's characters: the character root, whose Initialize registers its object builders. */
  character = new CjsAvatarFactory();

  /**
   * The library's SOF: its one async door, which holds the SOF and its data. Everything that wants anything from
   * the SOF asks it; `Fetch` routes DNA to it.
   */
  sof = new CjsLibrarySOF();

  /**
   * The engine's settings, Blue's (`blue.settings`): `cjs.settings.SetValue(name, value)`, `cjs.settings.GetValue(name)`.
   *
   * @returns {import("../blue/services/CjsSettings.js").CjsSettings} The settings.
   */
  get settings()
  {
    return blue.settings;
  }

  /**
   * Selects and acquires one backend, as Initialize does, and stages its effect policy; Initialize joins this
   * acquisition. Runs before Initialize, because effects are committed at startup. It writes the settings first, as
   * Initialize does, so the device is made under them. Ours: Carbon's client builds its device itself.
   *
   * @adapted Browser backend preparation replaces native client device creation.
   * @param {object} [options={}] Initialize's options; `library.backends` steers selection.
   * @returns {Promise<CjsLibraryBackend>} The backend, `this.backend`.
   */
  async AcquireBackend({ library = {}, ...settings } = {})
  {
    const acquisition = LibraryAcquisition(library);
    // The library reads Granny geometry by design, so Carbon's report of each Granny load is off unless a host sets it.
    blue.settings.SetValue("grannyDeprecationLevel", GrannyDeprecationLevel.DO_NOTHING);
    blue.settings.SetValues(settings);
    await this.backend.Acquire(acquisition);
    return this.backend;
  }

  /**
   * Starts the library: writes the settings, picks and realizes the backend and runs the registrations
   * (formats, loaders and builders, resource constructors, image handlers, file systems, outputs, callback
   * modules, the effect and texture-load policies), starts Blue, then Trinity on the backend's device, then
   * the library's SOF, audio and characters. When it resolves, the library is good.
   *
   * `library` is the startup orchestration, each section over `DefaultConfiguration`'s, and is never read back.
   * Every other key is a setting, as `blue.settings.SetValues` takes them: a category holding `{ <name>: value }`, or
   * a name directly.
   *
   * @adapted Browser backend selection and the browser's configuration precede Carbon-shaped Blue startup. The
   *   backend creates the device, not TriDevice's ChangeDevice or CreateSimpleDevice, so the upscaling technique
   *   those enable first (TriDevice.cpp:274, :374) is enabled here, once the device and render context exist.
   * @param {object} [options={}] The library section and the settings.
   * @param {object} [options.library={}] Configuration sections over `DefaultConfiguration`, and the backend inputs.
   * @param {object|null} [options.library.canvas=null] The page canvas; none selects GPU-free.
   * @param {"opaque"|"premultiplied"} [options.library.alphaMode="opaque"] Canvas compositing.
   * @param {string[]} [options.library.preference] Legacy candidate order, mapped to `backends.given` and `request`.
   * @param {object} [options.library.fileSources={}] Protocols mapped to ordered `{ root, indices? }` source arrays.
   * @param {Window|typeof globalThis} [view=globalThis] The top-level window. A host that runs the library in a frame
   *   passes its own, as only the top-level window hears of long animation frames and of the page's user gestures.
   * @returns {Promise<CjsLibrary>} This library.
   */
  async Initialize({ library = {}, ...settings } = {}, view = globalThis)
  {
    // The library is validated before anything is applied; the settings are written before the backend is made.
    const acquisition = LibraryAcquisition(library);
    // The library reads Granny geometry by design, so Carbon's report of each Granny load is off unless a host sets it.
    blue.settings.SetValue("grannyDeprecationLevel", GrannyDeprecationLevel.DO_NOTHING);
    blue.settings.SetValues(settings);
    const configured = await this.backend.Acquire(acquisition);
    this._ApplyConfiguration(configured);
    await this._RegisterFileSources(configured.fileSources);
    this.backend.ConfigureTextureLoads(blue.resMan);
    await blue.Initialize(view);

    // WebGL2 has no texture views to sample a composed target as sRGB through, as Carbon and WebGPU do,
    // so the avatar publishes sRGB copies there.
    blue.settings.SetValue("characterPublishSrgb", this.backend.name === Backend.WEBGL2);
    Tr2RenderContext_GetMainThreadRenderContext().SetRenderContextAL(this.backend.al);
    trinity.Initialize();
    // The backend created the layer's device, so the device is told the parameters it was created with, as an app
    // that set up the device tells it (TriDevice::SetPresentation, TriDevice.cpp:669-685).
    const device = new TriDevice();
    device.SetPresentation(0, this.backend.presentParameters);
    device.CreateUpscalingTechnique(device.adapter);
    trinity.SetDevice(device);

    await this.sof.Initialize();
    await this.audio.Initialize(view);
    await this.character.Initialize();
    return this;
  }

  /**
   * Registers each configured source in order, after loading its indices in order.
   * @adapted Browser hosts provide URL roots and complete index locations before Blue startup.
   * @param {object} fileSources Protocols mapped to ordered source descriptions.
   * @returns {Promise<void>} Resolves when every source is registered.
   */
  async _RegisterFileSources(fileSources)
  {
    for (const [protocol, sources] of Object.entries(fileSources))
    {
      const FetchFileSystem = class extends CjsBlueResFileSystemFetch
      {
        static protocols = [protocol];
      };
      const RemoteFileSystem = class extends BlueResFileSystemRemote
      {
        static protocols = [protocol];
      };
      for (const source of sources)
      {
        const fetchFileSystem = new FetchFileSystem();
        fetchFileSystem.SetPath(protocol, source.root);
        if (source.indices === undefined)
        {
          blue.paths.RegisterFileSystem(fetchFileSystem);
        }
        else
        {
          const remoteFileSystem = new RemoteFileSystem(new RemoteFileCache(), fetchFileSystem);
          await remoteFileSystem.LoadIndices(source.indices);
          blue.paths.RegisterFileSystem(remoteFileSystem);
        }
      }
    }
  }

  /**
   * Applies the library's sections to their owners, in order: the resource manager's providers and registrations,
   * the IO hubs' readers (image, geometry, audio, font; a null entry registers nothing), file systems, outputs,
   * callback modules and the callback manager's worker module, then the effect policy, with the shader model the
   * `shaderModel` setting names. It gives imageio CcpLog's Trinity channel, where Carbon's HostBitmap logs
   * (HostBitmap.cpp:77). Without a gr2 reader the Granny routes are not registered, as in a build without Granny.
   *
   * @adapted The JavaScript application selects its formats and policies before Blue starts loading.
   * @param {object} configuration The configuration, with the selected backend's effects.
   * @returns {void}
   */
  _ApplyConfiguration(configuration)
  {
    const { resMan, paths, outputs, callbackMan } = blue;
    ImageIO.logger = ChannelLogger(CcpLog.GetModuleChannel("trinity"));
    const granny = Object.values(configuration.geometryHandlers).some(Format => Format !== null && Format.checkExtension("gr2"));
    for (const section of CONFIGURATION_SECTIONS)
    {
      const entries = configuration[section];
      if (section === "effects")
      {
        // Effects are committed together, once: the tree `/effect/` paths
        // resolve into is the tree Tr2EffectRes translates from.
        const { source = null, target = null, translator = null, translatorOptions, permutations } = entries;
        if (source !== null && target !== null) Tr2EffectRes.CommitBackend({ source, target, translator, translatorOptions, permutations });
        SetEffectPathDefaults({ platformName: source, shaderModel: this.graphics.shaderModel });
        Tr2Renderer.SetShaderModel(SHADER_MODELS[this.graphics.shaderModel]);
        continue;
      }
      if (section === "resMan")
      {
        if (Object.keys(entries).length) resMan.Register({ ...entries });
        continue;
      }
      if (section === "callbackMan")
      {
        if (entries.workerModule !== undefined) callbackMan.SetWorkerModule(entries.workerModule);
        continue;
      }
      for (const [key, value] of Object.entries(entries))
      {
        if (value === null) continue;
        if (section === "objectLoaders") CjsLoadingObject.registerObjectLoader(key, value);
        else if (section === "objectBuilders") CjsLoadingObject.registerObjectBuilder(key, value);
        else if (section === "extensions")
        {
          if (granny || !GRANNY_EXTENSIONS.includes(key)) resMan.RegisterExtension(key, value);
        }
        else if (section === "resourceConstructors")
          resMan.RegisterResourceConstructor(key, typeof value === "function" ? new value(resMan) : value);
        else if (section === "imageHandlers") ImageIO.registerImageHandler(value);
        else if (section === "geometryHandlers") GeometryIO.registerGeometryHandler(value);
        else if (section === "audioHandlers") AudioIO.registerAudioHandler(value);
        else if (section === "fontHandlers") FontIO.registerFontHandler(value);
        else if (section === "paths")
        {
          if (!paths.IsFileSystemRegistered(value)) paths.RegisterFileSystem(value);
        }
        else if (section === "outputs")
        {
          if (!outputs.IsOutputRegistered(value)) outputs.RegisterOutput(value);
        }
        else if (section === "callbackModules") callbackMan.RegisterCallbackModule(key, value);
      }
    }
  }

  /**
   * Whether a registered setting is available, and why not. The UI asks this
   * when it draws a setting: an unavailable one shows disabled with its reason.
   * Ours, with no Carbon counterpart. A value written while a setting is
   * unavailable is still stored; it only has no effect.
   *
   * @param {string} name The setting's name.
   * @returns {{available: boolean, reason: string|null}} The availability.
   * @throws {RangeError} When the setting is not registered (CjsSettings.GetSettingInfo).
   */
  GetSettingAvailability(name)
  {
    const unavailable = reason => ({ available: false, reason });
    if (name === "audioEnabled") return this.audio.GetEnableAvailability();
    const { backend } = blue.settings.GetSettingInfo(name);
    if (this.backend.name !== null && backend !== null && backend !== this.backend.name) return unavailable(`${BACKEND_CATEGORIES[backend]} only`);
    return { available: true, reason: null };
  }

  /**
   * Whether a class is registered under a name. A thin door over Blue's class registry.
   *
   * @param {string} name Class name.
   * @returns {boolean} Whether it is registered.
   */
  HasClass(name)
  {
    return BeClasses.GetClassRegistration(name) !== null;
  }

  /**
   * The class registered under a name, or null. A thin door over `BlueClasses.GetClassRegistration`.
   *
   * @param {string} name Class name.
   * @returns {Function|null} The class.
   */
  GetClass(name)
  {
    const registration = BeClasses.GetClassRegistration(name);
    return registration === null ? null : registration.type;
  }

  /**
   * Registers a class under a name, replacing the one registered there, so everything Blue creates by that name
   * (`CreateInstance`) is the new class. A thin door over `BlueClasses.UnregisterClasses` and `RegisterClasses`.
   *
   * @param {string} name Class name.
   * @param {Function} type The class.
   * @returns {void}
   */
  SetClass(name, type)
  {
    BeClasses.UnregisterClasses([ { name } ]);
    BeClasses.RegisterClasses([ { name, type } ]);
  }

  /**
   * Creates the 2D overlay canvas over a 3D canvas; it draws on Blue ticks.
   *
   * @param {object} options Overlay options, passed to the CjsOverlay2D constructor.
   * @param {HTMLCanvasElement} options.canvas The 3D canvas to overlay.
   * @param {Document} [options.document] Document that owns it; defaults to the canvas's owner document.
   * @param {boolean} [options.tick=true] Draw on every Blue pump; false leaves Render to the caller.
   * @returns {CjsOverlay2D} The new overlay.
   */
  CreateOverlay2D(options)
  {
    return new CjsOverlay2D(options);
  }

  /**
   * Ends the library: the main view, Trinity, the backend, then the audio. Blue stays alive.
   * @adapted Application cleanup delegates font/device shutdown to Trinity and leaves process-wide Blue owners alive.
   * @returns {Promise<CjsLibrary>} This library.
   */
  async Shutdown()
  {
    this.graphics.Shutdown();
    trinity.Shutdown();
    this.backend.Shutdown();
    this.audio.Shutdown();
    return this;
  }

  /**
   * One frame: Blue's tick. The host calls it from its own frame loop.
   * @returns {void}
   */
  Tick()
  {
    blue.Tick();
  }

  /**
   * Keeps a root the caller holds outside any scene alive for this frame, such as a scene it is preparing: Blue's
   * scheduler walks it once, renewing what it reaches. It holds nothing: call it again
   * within resMan's purge window to keep the root's resources, or stop, and they fall back to the cache.
   * Ours, an extension: Carbon keeps what is referenced.
   * @param {object} root The root.
   * @returns {void}
   */
  KeepGraphAlive(root)
  {
    blue.os.scheduler.QueueKeepAlive(root);
  }

  /**
   * Acquires an object: DNA through the library's SOF, anything else through Blue's resource manager.
   * Ours: Carbon's client asks the SOF and `blue.resMan` itself.
   *
   * @param {string|object} value DNA, or a resource path or request.
   * @param {object} [options] Options forwarded to the SOF or resMan, except `awaitResources`.
   * @param {boolean} [options.awaitResources=false] Resolve only once every resource the result
   *   reaches has loaded or failed (`BlueResMan.Watch`, ccpwgl's `Tw2Library.Fetch(source, awaitResources)`).
   * @returns {Promise<object|null>} Constructed graph, loaded resource, or the SOF's null build result.
   */
  async Fetch(value, { awaitResources = false, ...options } = {})
  {
    const result = IsDna(value)
      ? await this.sof.BuildFromDNA(value, options)
      : await blue.resMan.Fetch(value, options);
    if (awaitResources && result) await blue.resMan.Watch(result);
    return result;
  }
}

/**
 * Whether a Fetch value is DNA: a string of at least three `:` parts that is not a `scheme:/` path.
 * @param {string|object} value The Fetch value.
 * @returns {boolean} Whether it is DNA.
 */
function IsDna(value)
{
  return typeof value === "string" && !/^[a-z][a-z0-9+.-]*:[/\\]/i.test(value) && value.split(":").length >= 3;
}

/**
 * The configuration Initialize applies: each requested section's entries over the defaults' (no deep merge).
 * @param {object} configuration Requested sections.
 * @returns {object} The whole configuration, detached from the request.
 */
function RequestedConfiguration(configuration)
{
  ValidateConfiguration(configuration);
  const requested = CopyConfiguration(DefaultConfiguration);
  for (const [section, entries] of Object.entries(CopyConfiguration(configuration)))
    requested[section] = { ...requested[section], ...entries };
  return requested;
}

/**
 * The backend's acquisition inputs from Initialize's `library`: the backend inputs, and the rest as the requested
 * configuration.
 * @param {object} library Initialize's `library`.
 * @returns {object} What `CjsLibraryBackend.Acquire` takes.
 */
function LibraryAcquisition({ canvas, alphaMode, preference, ...configuration })
{
  return { canvas, alphaMode, preference, configuration: RequestedConfiguration(configuration) };
}

/** The library: the one `CjsLibrary`. */
export const cjs = new CjsLibrary();

// The library's audio holds its own setting, and its setter starts or stops it (CjsAudMan#audioEnabled): no decorator
// fits an instance, so it is one registerSetting.
registerSetting(cjs.audio, "audioEnabled", { name: "audioEnabled", category: SettingCategory.AUDIO }, false);

// The main view's graphics settings, each a member of the library's graphics. Ray-traced shadows are not ported, and
// Quality.COUNT is not a quality.
const { AntiAliasingQuality, AmbientOcclusionQuality, Quality, ShadowQuality, SubSurfaceScatteringMode, Tr2VolumerticQuality } = EveSpaceSceneRenderDriver;
for (const bag of [
  { name: "antiAliasingQuality", enum: AntiAliasingQuality },
  { name: "volumetricQuality", enum: Tr2VolumerticQuality },
  { name: "aoQuality", enum: AmbientOcclusionQuality },
  { name: "shadowQuality", enum: ShadowQuality, values: [ ShadowQuality.SHADOW_DISABLED, ShadowQuality.SHADOW_LOW, ShadowQuality.SHADOW_HIGH ] },
  { name: "shadowSplitMode", enum: Tr2ShadowMap.ShadowSplitMode, values: [ Tr2ShadowMap.ShadowSplitMode.STATIC, Tr2ShadowMap.ShadowSplitMode.DYNAMIC ] },
  { name: "subSurfaceScatteringWidth" },
  { name: "subSurfaceScatteringMode", enum: SubSurfaceScatteringMode },
  { name: "skinScatterWidth" },
  { name: "postProcessingQuality", enum: Quality, values: [ Quality.LOW, Quality.MEDIUM, Quality.HIGH ] },
  { name: "enableDistortion" },
  { name: "liveReflections", backend: Backend.WEBGPU },
  { name: "shaderModel", values: Object.keys(SHADER_MODELS), applies: SettingApplies.START }
]) registerSetting(cjs.graphics, bag.name, { ...bag, category: SettingCategory.GRAPHICS }, false);
