import { EveSpaceSceneRenderDriver, EveSpaceSceneRenderDriverSettings, Tr2ReflectionProbe, Tr2ShadowMap } from "../trinity/index.js";

/** The settings that are the driver's own members (EveSpaceSceneRenderDriver_Blue.cpp:148-241). */
const DRIVER_SETTINGS = [ "antiAliasingQuality", "volumetricQuality", "aoQuality", "shadowQuality", "postProcessingQuality",
  "enableDistortion" ];

/**
 * The graphics settings of the app's main view, `cjs.graphics`: it holds their values and puts them on the main view's
 * driver and that driver's scene, when the host gives it the driver and each time one changes. Any other driver is
 * configured on the driver itself. `CjsLibrary` registers them, so they are read and written through `cjs.settings`.
 * The driver's members start at Carbon's defaults.
 *
 * Modelled on: EveSpaceSceneRenderDriver::Settings (trinity/trinity/Eve/EveSpaceSceneRenderDriver.h:46-65)
 */
export class CjsLibraryGraphics
{
  /**
   * The quality of the shaders the library starts with, "low", "medium" or "high": the compiled file `/effect/` paths
   * resolve to and the renderer's shader model. The library reads it when it starts.
   *
   * @type {string}
   */
  shaderModel = "high";

  /** The values of the settings that are the driver's members, each at Carbon's default. */
  _settings = new EveSpaceSceneRenderDriverSettings();

  /** The value of `liveReflections`. */
  _liveReflections = false;

  /** The value of `shadowSplitMode`. */
  _shadowSplitMode = Tr2ShadowMap.ShadowSplitMode.DYNAMIC;

  /** The value of `subSurfaceScatteringWidth`. */
  _subSurfaceScatteringWidth = 0.0015;

  /** The value of `subSurfaceScatteringMode`. */
  _subSurfaceScatteringMode = EveSpaceSceneRenderDriver.SubSurfaceScatteringMode.SKIN_SCATTER;

  /** The value of `skinScatterWidth`. */
  _skinScatterWidth = 0.003;

  /** The main view's driver; null while there is none. */
  _driver = null;

  /**
   * The main view's anti-aliasing (`EveSpaceSceneRenderDriver.AntiAliasingQuality`).
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get antiAliasingQuality()
  {
    return this._settings.antiAliasingQuality;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {number} value The new value.
   */
  set antiAliasingQuality(value)
  {
    this._SetDriverSetting("antiAliasingQuality", value);
  }

  /**
   * The quality of the main view's clouds and fog (`EveSpaceSceneRenderDriver.Tr2VolumerticQuality`).
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get volumetricQuality()
  {
    return this._settings.volumetricQuality;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {number} value The new value.
   */
  set volumetricQuality(value)
  {
    this._SetDriverSetting("volumetricQuality", value);
  }

  /**
   * The main view's ambient occlusion (`EveSpaceSceneRenderDriver.AmbientOcclusionQuality`).
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get aoQuality()
  {
    return this._settings.aoQuality;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {number} value The new value.
   */
  set aoQuality(value)
  {
    this._SetDriverSetting("aoQuality", value);
  }

  /**
   * The main view's shadows (`EveSpaceSceneRenderDriver.ShadowQuality`).
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get shadowQuality()
  {
    return this._settings.shadowQuality;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {number} value The new value.
   */
  set shadowQuality(value)
  {
    this._SetDriverSetting("shadowQuality", value);
    if (this._driver !== null) this._ApplyShadowSplitMode();
  }

  /**
   * How the main view's sun cascades split the view (`Tr2ShadowMap.ShadowSplitMode`). DYNAMIC, the default, spaces
   * the splits between the camera's clip planes (Tr2ShadowMap.cpp:100-118), so the near cascade fits what is near the
   * camera: a character at a few metres gets millimetre texels, where STATIC's fixed 25 m first split gives it
   * centimetre ones. STATIC keeps Carbon's fixed splits. Its near detail needs a front clip plane near the camera.
   * Ours: Carbon has no such setting; it is the scene's shadow map's own member.
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get shadowSplitMode()
  {
    return this._shadowSplitMode;
  }

  /**
   * Stores the value and puts it on the main driver's scene's cascaded shadow map.
   *
   * @param {number} value The new value.
   */
  set shadowSplitMode(value)
  {
    this._shadowSplitMode = value;
    if (this._driver !== null) this._ApplyShadowSplitMode();
  }

  /**
   * The main view's skin blur width (`Tr2SSSSS.subSurfaceScatteringWidth`), the sample radius of the one screen pass
   * that blurs every skin pixel in view. 0.0015 by default, where Carbon's class default is 0.1277 (Tr2SSSSS.cpp:61):
   * at 0.1277 a character's face and torso blur to streaks, at 0.0015 they keep their detail.
   * Ours: Carbon has no such setting; it is the scene's Tr2SSSSS's own member (EveSpaceScene::m_sssss, exposed as subSurfaceScattering).
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get subSurfaceScatteringWidth()
  {
    return this._subSurfaceScatteringWidth;
  }

  /**
   * Stores the value and puts it on the main driver's scene's Tr2SSSSS.
   *
   * @param {number} value The new value.
   */
  set subSurfaceScatteringWidth(value)
  {
    this._subSurfaceScatteringWidth = value;
    if (this._driver !== null) this._driver.scene.subSurfaceScattering.subSurfaceScatteringWidth = value;
  }

  /**
   * The main view's skin scattering (`EveSpaceSceneRenderDriver.SubSurfaceScatteringMode`): our skin scatter filter
   * (CjsSkinScatter), the default; Carbon's Tr2SSSSS, which a driver uses until it is the main one; or none, which
   * still adds the skin's highlights back. Both scatter at the scene Tr2SSSSS's front scatter colour.
   * Ours: Carbon scatters with the scene's Tr2SSSSS alone.
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get subSurfaceScatteringMode()
  {
    return this._subSurfaceScatteringMode;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {number} value The new value.
   */
  set subSurfaceScatteringMode(value)
  {
    this._subSurfaceScatteringMode = value;
    if (this._driver !== null) this._driver.subSurfaceScatteringMode = value;
  }

  /**
   * The main view's skin scatter width in metres (`CjsSkinScatter.width`), how far from a pixel our filter's widest
   * taps reach in the world; 0.003 by default. A different unit from `subSurfaceScatteringWidth`, Tr2SSSSS's.
   * Ours: Carbon has no such filter.
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get skinScatterWidth()
  {
    return this._skinScatterWidth;
  }

  /**
   * Stores the value and puts it on the main driver's skin scatter.
   *
   * @param {number} value The new value.
   */
  set skinScatterWidth(value)
  {
    this._skinScatterWidth = value;
    if (this._driver !== null) this._driver.skinScatter.width = value;
  }

  /**
   * The main view's post-processing quality (`EveSpaceSceneRenderDriver.Quality`).
   *
   * @type {number}
   * @returns {number} The stored value.
   */
  get postProcessingQuality()
  {
    return this._settings.postProcessingQuality;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {number} value The new value.
   */
  set postProcessingQuality(value)
  {
    this._SetDriverSetting("postProcessingQuality", value);
  }

  /**
   * Whether the main view draws its distortion effects.
   *
   * @type {boolean}
   * @returns {boolean} The stored value.
   */
  get enableDistortion()
  {
    return this._settings.enableDistortion;
  }

  /**
   * Stores the value and puts it on the main driver.
   *
   * @param {boolean} value The new value.
   */
  set enableDistortion(value)
  {
    this._SetDriverSetting("enableDistortion", value);
  }

  /**
   * Whether the main view's scene reflects itself: it has Carbon's reflection probe, which the driver draws one cube
   * face of each frame (Tr2ReflectionProbe.cpp:34). Off, it reflects its own environment map. `eveReflectionSetting`
   * says which objects the probe draws.
   *
   * @type {boolean}
   * @returns {boolean} The stored value.
   */
  get liveReflections()
  {
    return this._liveReflections;
  }

  /**
   * Stores the value and gives the main driver's scene its probe or takes it away.
   *
   * @param {boolean} value The new value.
   */
  set liveReflections(value)
  {
    this._liveReflections = value;
    if (this._driver !== null) this._ApplyLiveReflections();
  }

  /**
   * Makes a driver the main view's and puts every value on it and on its scene. The host calls it once the driver has
   * its scene, and again when it gives the driver another one.
   *
   * @param {EveSpaceSceneRenderDriver} driver The main view's driver.
   * @returns {void}
   */
  SetMainDriver(driver)
  {
    this._driver = driver;
    for (const name of DRIVER_SETTINGS) driver[name] = this._settings[name];
    this._ApplyLiveReflections();
    this._ApplyShadowSplitMode();
    driver.scene.subSurfaceScattering.subSurfaceScatteringWidth = this._subSurfaceScatteringWidth;
    driver.subSurfaceScatteringMode = this._subSurfaceScatteringMode;
    driver.skinScatter.width = this._skinScatterWidth;
  }

  /**
   * Lets go of the main driver; the values stay. Called by the library's Shutdown.
   *
   * @returns {void}
   */
  Shutdown()
  {
    this._driver = null;
  }

  /**
   * Stores one of the driver's settings and puts it on the main driver.
   *
   * @param {string} name The driver's member.
   * @param {number|boolean} value Its value.
   * @returns {void}
   */
  _SetDriverSetting(name, value)
  {
    this._settings[name] = value;
    if (this._driver !== null) this._driver[name] = value;
  }

  /**
   * Puts `shadowSplitMode` on the cascaded shadow map the main driver keeps, as a change from outside reaches a shadow
   * map (Tr2ShadowMap::OnModified, Tr2ShadowMap.cpp:66-93). The driver keeps a map under the low and high shadow
   * qualities, creating one when its scene has none, and drops it under disabled and ray-traced ones
   * (EveSpaceSceneRenderDriver.cpp:241-262). Under low and high this gives the scene that map first when it has none,
   * so the map the driver draws with has the mode from its first frame; under the others it leaves the scene alone.
   *
   * @returns {void}
   */
  _ApplyShadowSplitMode()
  {
    const { ShadowQuality } = EveSpaceSceneRenderDriver;
    const quality = this._settings.shadowQuality;
    if (quality === ShadowQuality.SHADOW_DISABLED || quality === ShadowQuality.SHADOW_RAYTRACED) return;

    const scene = this._driver.scene;
    if (scene.cascadedShadowMap === null) scene.cascadedShadowMap = new Tr2ShadowMap();

    const map = scene.cascadedShadowMap;
    if (map.shadowSplitMode === this._shadowSplitMode) return;
    map.shadowSplitMode = this._shadowSplitMode;
    map.OnModified("shadowSplitMode");
  }

  /**
   * Gives the main driver's scene a reflection probe, or ends the one it has, to follow `liveReflections`. The scene
   * sets its environment map when it is told its probe changed (EveSpaceScene.cpp:3279-3366).
   *
   * @returns {void}
   */
  _ApplyLiveReflections()
  {
    const scene = this._driver.scene;
    const probe = scene.reflectionProbe;
    if (this._liveReflections === (probe !== null)) return;

    if (!this._liveReflections)
    {
      scene.reflectionProbe = null;
      scene.OnModified("reflectionProbe");
      probe.Destruct();
      return;
    }

    const created = new Tr2ReflectionProbe();
    // Not valid without compute shaders (WebGL2): a scene holding it would never update its impostors.
    if (!created.IsValid())
    {
      created.Destruct();
      return;
    }
    scene.reflectionProbe = created;
    scene.OnModified("reflectionProbe");
  }
}
