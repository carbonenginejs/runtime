// Source: trinity/trinity/Tr2ReflectionProbe.h
// Source: trinity/trinity/Tr2ReflectionProbe.cpp
// Source: trinity/trinity/Tr2ReflectionProbe_Blue.cpp
import { exposure as be } from "#be";
import { INotify } from "#exposure/interfaces/INotify";
//
// Filters a cube into the prefiltered reflection EveSpaceSceneEnvMap reads:
// a 256x256 HDR cube whose mips 1..7 hold the environment convolved for
// increasing roughness and whose mip 0 is the source itself. The shaders pick
// the mip from roughness (`7 * (1 - 0.0357 * log2(2 / r^2 - 1))`), so a surface
// reading the unfiltered source sees sharp reflections at every roughness.
//
// Two halves, as in Carbon. FILTERING is ported: `RunFilter` filters the
// `customSourceTexture` (a nebula cube), and `Filter` is the pre-filter,
// mip generation, main filter and copy. RENDERING the scene into six faces
// (InitRenderPass/StartRenderFace/EndRenderPass/GetFrustum) needs the scene's
// reflection pass and refuses by name until it is ported.
//
// THE RENDER CONTEXT. Carbon reaches the main-thread context through
// USE_MAIN_THREAD_RENDER_CONTEXT(); ours is Tr2RenderContext_GetMainThreadRenderContext().
// Preparation takes no context, as Carbon's does; Filter takes the drawing one.
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { Tr2TextureSubresource } from "#trinityal";
import { Tr2ColorAttachment } from "../../trinityal/Tr2RenderPassAL/Tr2ColorAttachment.js";
import { Tr2DepthAttachment } from "../../trinityal/Tr2RenderPassAL/Tr2DepthAttachment.js";
import { TriFrustum } from "./view/TriFrustum.js";
import { ExFlag, PixelFormat, ShaderType, TextureType, Tr2GpuUsage, Tr2LoadAction, Tr2StoreAction } from "#consts/render-context";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { Tr2RenderTarget } from "./device/Tr2RenderTarget.js";
import { Tr2Renderer } from "./Tr2Renderer.js";
import { GPU_REGION, GPU_REGION_END } from "./Tr2GpuProfilerZone.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "./context/Tr2RenderContext.js";
import { Tr2Effect } from "../shader/Tr2Effect.js";
import { Tr2RuntimeTextureParameter } from "../shader/parameter/Tr2RuntimeTextureParameter.js";
import { blue, EnumRegistrationType } from "#blue";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2DeviceResource } from "./device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./device/deviceResourceState.js";

/** Carbon's MIP_COUNT (`cpp:15`): filtered levels below the top. */
const MIP_COUNT = 7;

/** Carbon's FILTER_SIZE (`cpp:16`). */
const FILTER_SIZE = 128;

/** Carbon's FILTER_GROUP_DIM (`cpp:17`): ceil(sum(4^x for x in 1..MIP_COUNT) / group size). */
const FILTER_GROUP_DIM = 342;

const PRE_FILTER_EFFECT = "res:/graphics/effect/managed/space/System/Reflection/ReflectionFilterActivisionPre.fx";
const FILTER_EFFECT = "res:/graphics/effect/managed/space/System/Reflection/ReflectionFilterActivision128.fx";
const COPY_MIP_EFFECT = "res:/graphics/effect/managed/space/System/Reflection/CopyCube.fx";

/**
 * Filters a cube into the prefiltered HDR reflection cube Eve's scene binds as its environment map.
 *
 * EveSpaceSceneEnvMap is this probe's filtered cube whenever the probe is valid, and the static nebula
 * (envMapResPath) only otherwise (EveSpaceScene.cpp:3184-3200). The probe is valid once its unordered-access cubes
 * exist (IsValid is PrepareResources, Tr2ReflectionProbe.cpp:57-60, :184-199). It filters with three compute
 * effects under graphics/effect/managed/space/system/reflection/: ReflectionFilterActivisionPre.fx,
 * ReflectionFilterActivision128.fx and CopyCube.fx (:204-205, :232). Hollywood mode is on by default (:38).
 *
 * Carbon: Tr2ReflectionProbe (trinity/trinity/Tr2ReflectionProbe.h:15-17)
 */
@be.define({
  name: "Tr2ReflectionProbe",
  // Tr2ReflectionProbe.h:13-15: the C++ base list, in Carbon's order.
  inherit: [ INotify, Tr2DeviceResource ],
  // Tr2ReflectionProbe_Blue.cpp:18-36, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "unfilteredTexture", be.READ ],
    [ be.ATTR, "reflectionTexture", be.READ ],
    [ be.ATTR, "position", be.READWRITE ],
    [ be.ATTR, "lockPosition", be.READWRITE ],
    [ be.ATTR, "reflectionSize", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "customSourceTexture", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "hdrOutput", be.READWRITE | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "renderFrequency", be.READWRITE | be.NOTIFY | be.ENUM, "trinity.Tr2ReflectionProbe.ReflectionProbeRenderFrequency" ],
    [ be.ATTR, "currentFrame", be.READ ],
    [ be.ATTR, "hollywoodMode", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "backlightContrast", be.READ ],
    [ be.ATTR, "backlightColor", be.READ ],
    [ be.METHOD, "RunFilter", be.WRAP ]
  ]
})
export class Tr2ReflectionProbe extends INotify
{

  /**
   * m_renderFrequency (ReflectionProbeRenderFrequency - enum ReflectionProbeRenderFrequency) [READWRITE, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2ReflectionProbe_Blue.cpp:29); chooser RenderFrequencyChooser (trinity/trinity/Tr2ReflectionProbe_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.Tr2ReflectionProbe.ReflectionProbeRenderFrequency")
  renderFrequency = 0;

  /** m_currentFrame (uint8_t) [READ] */
  @type.uint8
  currentFrame = 0;

  /** m_customSourceTexture (ITriTextureResPtr) [READWRITE, NOTIFY] */
  @type.object.ref("ITriTextureRes")
  customSourceTexture = null;

  /** m_backlightColor (Color) [READ] */
  @type.color
  @meta.ui({
    group: "Hollywood"
  })
  backlightColor = vec4.fromValues(1, 1, 1, 1);

  /** m_backlightContrast (float) [READ] */
  @type.float32
  @meta.ui({
    group: "Hollywood"
  })
  backlightContrast = 16;

  /** m_hollywoodMode (bool) [READWRITE, NOTIFY] */
  @type.boolean
  @meta.ui({
    group: "Hollywood"
  })
  hollywoodMode = true;

  /** m_postFilterTarget (Tr2RenderTargetPtr) [READ] */
  @type.object.ref("Tr2RenderTarget")
  reflectionTexture = null;

  /** m_hdrOutput (bool) [READWRITE, NOTIFY] */
  @type.boolean
  hdrOutput = true;

  /** m_lockPosition (bool) [READWRITE] */
  @type.boolean
  lockPosition = false;

  /** m_position (Vector3) [READWRITE] */
  @type.vec3
  position = vec3.create();

  /** m_intermediateSize (int) [READWRITE, NOTIFY]; Carbon's default is FILTER_SIZE * 4 (`cpp:32`). */
  @type.int32
  reflectionSize = FILTER_SIZE * 4;

  /** m_renderTargetCube (Tr2RenderTargetPtr) [READ] */
  @type.object.ref("Tr2RenderTarget")
  unfilteredTexture = null;

  /**
   * m_initialized
   *
   * @carbon
   */
  _initialized = false;

  /**
   * m_hasData
   *
   * @carbon
   */
  _hasData = false;

  /**
   * m_onePassDone
   *
   * @carbon
   */
  _onePassDone = false;

  /** m_renderTargets: the six face targets the scene renders into. */
  _renderTargets = Array.from({ length: 6 }, () => new Tr2RenderTarget());

  /** m_prevCullInversion (h:87): the cull inversion InitRenderPass replaces. */
  _prevCullInversion = false;

  /** InitRenderPass's square projection. */
  _faceProjection = mat4.create();

  /** StartRenderFace's view and look-at target. */
  _faceView = mat4.create();
  /** Scratch for the look-at target of the face being rendered. */
  _faceTarget = vec3.create();
  /** GetFrustum's frustum, Carbon's return value (cpp:73-78). */
  _frustum = new TriFrustum();
  /** The view direction handed to Filter, reused. */
  _viewDirection = vec3.create();

  /** m_stencilMaps: their depth buffers, Tr2TextureAL each. */
  _stencilMaps = new Array(6).fill(null);

  /**
   * m_preFilterTarget
   *
   * @carbon
   */
  _preFilterTarget = new Tr2RenderTarget();

  /**
   * m_preFilterEffect
   *
   * @carbon
   */
  _preFilterEffect = new Tr2Effect();

  /**
   * m_filterEffect
   *
   * @carbon
   */
  _filterEffect = new Tr2Effect();

  /**
   * m_copyMipEffect
   *
   * @carbon
   */
  _copyMipEffect = new Tr2Effect();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2ReflectionProbe.h:13-15).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon's constructor (`cpp:28-56`) creates the targets and effects and
   * prepares resources; ours creates them as fields and prepares on first use,
   * because a render context may not exist yet when the probe is built.
   *
   * @param {object} [values] Unused; the constructor ignores it.
   */
  constructor(values)
  {
    super();
    this.unfilteredTexture = new Tr2RenderTarget();
    this.reflectionTexture = new Tr2RenderTarget();
  }

  /**
   * Carbon `IsValid` (`cpp:63-66`): prepares, and answers whether the probe's resources are ready.
   *
   * @implemented
   * @returns {boolean} True when prepared.
   * @carbon
   */
  IsValid()
  {
    return this.PrepareResources();
  }

  /**
   * Carbon: Tr2DeviceResource::PrepareResources (trinity/trinity/Tr2DeviceResource.cpp:21-33), which the
   * probe's constructor and IsValid call (Tr2ReflectionProbe.cpp:55, 63-66).
   *
   * @adapted Called at use rather than construction, and renews JS residency; the base keeps the creation
   *   gate and readiness state. The targets the probe owns are not excluded from the idle sweep: DoPrepareResources
   *   asks each one on every call, which renews it, and creates again any that has lost its surface.
   * @returns {boolean} False when OnPrepareResources fails.
   */
  PrepareResources()
  {
    this.KeepAlive();
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Carbon `HasData` (`cpp:68-71`): whether a filter has written the reflection.
   *
   * @returns {boolean} True when a filter has run and the reflection target is valid.
   * @implemented
   * @carbon
   */
  HasData()
  {
    return this._hasData && this.reflectionTexture.IsValid();
  }

  /**
   * Carbon `GetReflection` (`cpp:206-209`): the filtered cube.
   *
   * @returns {Tr2RenderTarget} The reflection render target.
   * @implemented
   * @carbon
   */
  GetReflection()
  {
    return this.reflectionTexture;
  }

  /**
   * Carbon `SetBackLightColor` (`cpp:211-214`).
   *
   * @param {vec4} color The backlight colour, copied into `backlightColor`.
   * @implemented
   * @carbon
   */
  SetBackLightColor(color)
  {
    vec4.copy(this.backlightColor, color);
  }

  /**
   * Carbon `SetBackLightContrast` (`cpp:216-219`).
   *
   * @param {number} contrast The backlight contrast.
   * @implemented
   * @carbon
   */
  SetBackLightContrast(contrast)
  {
    this.backlightContrast = contrast;
  }

  /**
   * Carbon `ReleaseResources` (`cpp:221-224`).
   *
   * Clears the initialized flag.
   *
   * @param {number} _storage The `TriStorageFlags` being released; ignored.
   * @implemented
   * @carbon
   */
  ReleaseResources(_storage)
  {
    this._initialized = false;
  }

  /**
   * Carbon: ~Tr2ReflectionProbe (trinity/trinity/Tr2ReflectionProbe.cpp:52-55): ReleaseResources(TRISTORAGE_ALL).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon `OnPrepareResources` (`cpp:226-241`): needs compute, then prepares
   * in R11G11B10 (DX12 falls back to RGBA16F where R11G11B10 is not
   * UAV-compatible, `cpp:234-236`). WebGPU cannot write R11G11B10 from compute,
   * so it takes Carbon's DX12 fallback.
   *
   * @adapted RGBA16F on every backend: WebGPU cannot write R11G11B10 from compute.
   * @returns {boolean} Whether the resources are ready.
   * @carbon
   */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const al = renderContext.GetRenderContextAL();

    if (!(al.constructor.SHADER_TYPE_MASK & (1 << ShaderType.COMPUTE_SHADER))) return false;

    return this.DoPrepareResources(PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, renderContext);
  }

  /**
   * Carbon `DoPrepareResources` (`cpp:243-321`): the six face targets and
   * their depth buffers, the unfiltered cube, the pre-filter cube (8 mips),
   * the reflection cube (MIP_COUNT + 1 mips), and on first run the three
   * effects with their parameters.
   *
   * @implemented
   * @param {number} rtFormat The `PixelFormat` of the face, cube and filter targets.
   * @param {object} renderContext The context the targets are created against.
   * @returns {boolean} Whether every target was created.
   * @carbon
   */
  DoPrepareResources(rtFormat, renderContext)
  {
    const size = this.reflectionSize;

    for (let face = 0; face < 6; face += 1)
    {
      if (!this._renderTargets[face].IsValid()
        && this._renderTargets[face].CreateManual(size, size, 1, rtFormat, 0, 0, ExFlag.EX_BIND_UNORDERED_ACCESS,
          TextureType.TEX_TYPE_2D, 0, Tr2GpuUsage.RENDER_TARGET, renderContext) < 0) return false;

      if (!this._stencilMaps[face])
      {
        const source = this.customSourceTexture;
        const stencilSize = source && source.IsValid() ? source.GetWidth() : size;
        this._stencilMaps[face] = renderContext.CreateTexture(
          Tr2BitmapDimensions.create__WidthHeightMipCountFormat(stencilSize, stencilSize, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT),
          { gpuUsage: Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE });
        if (!this._stencilMaps[face]) return false;
      }
    }

    if (!this.unfilteredTexture.IsValid()
      && this.unfilteredTexture.Create(size, size, 1, rtFormat, 0, 0, ExFlag.EX_BIND_UNORDERED_ACCESS, TextureType.TEX_TYPE_CUBE, renderContext) < 0) return false;

    if (!this._preFilterTarget.IsValid()
      && this._preFilterTarget.Create(FILTER_SIZE, FILTER_SIZE, 8, rtFormat, 0, 0, ExFlag.EX_BIND_UNORDERED_ACCESS, TextureType.TEX_TYPE_CUBE, renderContext) < 0) return false;

    if (!this.reflectionTexture.IsValid())
    {
      if (this.reflectionTexture.Create(FILTER_SIZE * 2, FILTER_SIZE * 2, MIP_COUNT + 1,
        this.hdrOutput ? rtFormat : PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 0, 0, ExFlag.EX_BIND_UNORDERED_ACCESS,
        TextureType.TEX_TYPE_CUBE, renderContext) < 0) return false;
      this._hasData = false;
    }

    if (!this._initialized)
    {
      const source = this.customSourceTexture ?? this.unfilteredTexture;

      this._filterEffect.SetEffectPathName(FILTER_EFFECT);
      this._preFilterEffect.SetEffectPathName(PRE_FILTER_EFFECT);
      this._preFilterEffect.SetParameter__TextureProvider("tex_hi_res", source);
      this._preFilterEffect.SetParameter__TextureProvider("tex_lo_res", this._preFilterTarget);
      this._preFilterEffect.SetOption("HOLLYWOOD_MODE", this.hollywoodMode ? "HOLLYWOOD_ON" : "HOLLYWOOD_OFF");
      if (this.hollywoodMode)
      {
        this._preFilterEffect.SetParameter__Vector4("BackLightColor", Array.from(this.backlightColor));
        this._preFilterEffect.SetParameter("BackLightContrast", this.backlightContrast);
        this._preFilterEffect.SetParameter__Vector3("ViewDirection", [ 0, 1, 0 ]);
      }

      this._filterEffect.SetParameter__TextureProvider("tex_in", this._preFilterTarget);
      for (let mip = 0; mip < MIP_COUNT; mip += 1)
      {
        const parameter = new Tr2RuntimeTextureParameter();
        parameter.Create(`tex_out${mip}`, this.reflectionTexture, mip + 1);
        this._filterEffect.AddResource(parameter);
      }
      // Bug (Tr2ReflectionProbe.cpp:198, :230, :232-234; Carbon known defect CE-494): with hdrOutput off only the filter
      // sRGB-encodes its mips, 1-6; CopyCube has no output_srgb and writes mip 0 linear, so mip 0 reads too dark through
      // the target's sRGB view. Latent, as HDR is the default; reproduce or fix is decided when the 8-bit path is built.
      this._filterEffect.SetParameter("output_srgb", this.hdrOutput ? 0 : 1);

      this._copyMipEffect.SetEffectPathName(COPY_MIP_EFFECT);
      this._copyMipEffect.SetParameter__TextureProvider("tex_hi_res", source);
      this._copyMipEffect.SetParameter__TextureProvider("tex_lo_res", this.reflectionTexture);
      this._copyMipEffect.SetOption("HOLLYWOOD_MODE", this.hollywoodMode ? "HOLLYWOOD_ON" : "HOLLYWOOD_OFF");
      if (this.hollywoodMode)
      {
        this._copyMipEffect.SetParameter__Vector4("BackLightColor", Array.from(this.backlightColor));
        this._copyMipEffect.SetParameter("BackLightContrast", this.backlightContrast);
        this._copyMipEffect.SetParameter__Vector3("ViewDirection", [ 0, 1, 0 ]);
      }

      this._initialized = true;
    }

    return true;
  }

  /**
   * Carbon `OnModified` (`cpp:323-329`): destroy the render targets and prepare again, on any change.
   *
   * @param {*} _value The changed member; ignored.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value)
  {
    this.DestroyRenderTargets();
    this.PrepareResources();
    return true;
  }

  /**
   * Carbon `DestroyRenderTargets` (`cpp:331-345`).
   *
   * @implemented
   * @carbon
   */
  DestroyRenderTargets()
  {
    for (let face = 0; face < 6; face += 1)
    {
      this._renderTargets[face].Destroy();
      if (this._stencilMaps[face]) this._stencilMaps[face].Destroy();
      this._stencilMaps[face] = null;
    }

    this.unfilteredTexture.Destroy();
    this._preFilterTarget.Destroy();
    this.reflectionTexture.Destroy();
    this._initialized = false;
    this._onePassDone = false;
    this.currentFrame = 0;
  }

  /**
   * Carbon `Filter` (`cpp:267-301`): pre-filter the source into the 128x128
   * cube, generate its mips, filter those into the reflection's mips 1..7,
   * and copy the source into mip 0 - the last two with Hollywood backlighting
   * seen from the current view.
   *
   * Fix (Tr2ReflectionProbe.cpp:137-138; Carbon known defect CE-506): Carbon sets m_hasData after the filter whatever
   * the filter did, so a pass before the filter effects are ready marks an unfiltered target as data. Here it is set
   * only when all three filter passes ran.
   *
   * @param {vec3} viewDirection The direction the hollywood back light is judged from (Tr2ReflectionProbe.cpp:267).
   * @param {object} renderContext The context the compute passes run on.
   * @returns {boolean} Whether all three passes ran.
   * @adapted fixes CE-506 (returns whether the passes ran, where Carbon returns void)
   * @carbon
   */
  Filter(viewDirection, renderContext)
  {
    if (!this.IsValid()) return false;

    GPU_REGION(renderContext, "Reflection Pre Filter");

    if (this.hollywoodMode)
    {
      this._preFilterEffect.SetParameter__Vector4("BackLightColor", this.backlightColor);
      this._preFilterEffect.SetParameter("BackLightContrast", this.backlightContrast);
      this._preFilterEffect.SetParameter__Vector3("ViewDirection", viewDirection);

      this._copyMipEffect.SetParameter__Vector4("BackLightColor", this.backlightColor);
      this._copyMipEffect.SetParameter("BackLightContrast", this.backlightContrast);
      this._copyMipEffect.SetParameter__Vector3("ViewDirection", viewDirection);
    }

    const preFiltered = Tr2Renderer.runComputeShader(this._preFilterEffect, FILTER_SIZE * 2 / 8, FILTER_SIZE * 2 / 8, 6, renderContext);
    GPU_REGION_END(renderContext);

    GPU_REGION(renderContext, "Reflection Filter Mip Generation");
    this._preFilterTarget.GenerateMipMaps(renderContext);
    GPU_REGION_END(renderContext);
    GPU_REGION(renderContext, "Reflection Main Filter");
    const filtered = Tr2Renderer.runComputeShader(this._filterEffect, FILTER_GROUP_DIM, 6, 1, renderContext);
    GPU_REGION_END(renderContext);
    GPU_REGION(renderContext, "Copy Mip");
    const copied = Tr2Renderer.runComputeShader(this._copyMipEffect, FILTER_SIZE * 2 / 8, FILTER_SIZE * 2 / 8, 6, renderContext);
    GPU_REGION_END(renderContext);

    return preFiltered && filtered && copied;
  }

  /**
   * Carbon `RunFilter` (`cpp:303-309`), exposed to Blue as "Filters the
   * currently set texture": rebuild the targets in RGBA16F and filter
   * `customSourceTexture`.
   *
   * @implemented
   */
  RunFilter()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    this.DestroyRenderTargets();
    this.DoPrepareResources(PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, renderContext);
    this.Filter(Tr2ReflectionProbe._viewDirectionOf(this._viewDirection), renderContext);
  }

  /**
   * Carbon `IsHollyWoodModeOn` (`cpp:391-394`).
   *
   * @returns {boolean} The `hollywoodMode` flag.
   * @implemented
   * @carbon
   */
  IsHollyWoodModeOn()
  {
    return this.hollywoodMode;
  }

  /**
   * Carbon `ReadyForDynamicObjectReflections` (`cpp:396-400`).
   *
   * @returns {boolean} True once one full render pass has finished.
   * @implemented
   * @carbon
   */
  ReadyForDynamicObjectReflections()
  {
    return this._onePassDone;
  }

  /**
   * Carbon `GetStartFace` (`cpp:80-87`).
   *
   * @returns {number} 0 when every side renders each frame or no pass has finished, otherwise the current face.
   * @implemented
   * @carbon
   */
  GetStartFace()
  {
    return this.renderFrequency === Tr2ReflectionProbe.ReflectionProbeRenderFrequency.ALL_SIDES_PER_FRAME || !this._onePassDone
      ? 0
      : this.currentFrame;
  }

  /**
   * Carbon `GetEndFace` (`cpp:89-96`).
   *
   * @returns {number} 6 when every side renders each frame or no pass has finished, otherwise the face after the current one.
   * @implemented
   * @carbon
   */
  GetEndFace()
  {
    return this.renderFrequency === Tr2ReflectionProbe.ReflectionProbeRenderFrequency.ALL_SIDES_PER_FRAME || !this._onePassDone
      ? 6
      : this.currentFrame + 1;
  }

  /**
   * Carbon `InitRenderPass` (`cpp:99-140` before upstream 8122108a, which moved the face pass to the scene): takes the camera position unless
   * locked, saves the viewport, view, projection, target and depth buffer, sets
   * the intermediate-size viewport and a square projection that keeps the
   * current near/far terms, and inverts culling (the cube target is
   * left-handed). Without render-pass hints the faces are cleared here.
   *
   * @param {object} renderContext The context whose state is saved and set.
   * @implemented
   */
  InitRenderPass(renderContext)
  {
    this.UpdatePosition(Tr2Renderer.GetViewPosition());

    const esm = renderContext.GetEffectStateManager();
    esm.PushViewport();
    Tr2Renderer.PushViewTransform();
    Tr2Renderer.PushProjection();
    esm.PushRenderTarget__Current();
    esm.PushDepthStencilBuffer__Current();

    esm.SetViewport({ x: 0, y: 0, width: this.reflectionSize, height: this.reflectionSize, minZ: 0, maxZ: 1 });

    Tr2Renderer.SetProjectionTransform(this.GetFaceProjection(this._faceProjection, Tr2Renderer.GetProjectionTransform()));

    this._prevCullInversion = esm.IsCullModeInverted();
    esm.SetInvertedCullMode(true);

    // Carbon compiled this clear out where render-pass hints exist (cpp:128-139 before 8122108a).
    if (!renderContext.GetCaps().SUPPORTS_RENDER_PASS_HINTS)
    {
      for (let face = this.GetStartFace(); face < this.GetEndFace(); face += 1)
      {
        renderContext.SetRenderTarget(0, this._renderTargets[face].GetRenderTarget());
        esm.SetDepthStencilBuffer(this._stencilMaps[face]);
        renderContext.Clear({ clearColor: true, clearDepth: true, color: [ 0, 0, 0, 0 ], depth: 0 });
      }
    }
  }

  /**
   * Carbon `StartRenderFace` (`cpp:147-175` before upstream 8122108a): binds the face's target and depth
   * buffer and looks from the probe along the face's axis. The X axis is
   * mirrored for the left-handed cube: Carbon's `LookAtMatrix(...) * xInverter`
   * (row-vector) is `xInverter` applied after the look-at, so in gl order the
   * inverter is the left operand.
   *
   * @param {number} face The cube face index, 0 to 5.
   * @param {object} renderContext The context the face's targets are bound on.
   * @implemented
   */
  StartRenderFace(face, renderContext)
  {
    renderContext.RenderPassHint(
      new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 0),
      new Tr2DepthAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.DONT_CARE, 0));

    const esm = renderContext.GetEffectStateManager();
    esm.SetRenderTarget(0, this._renderTargets[face].GetRenderTarget());
    esm.SetDepthStencilBuffer(this._stencilMaps[face]);

    Tr2Renderer.SetViewTransform(this.GetFaceViewTransform(this._faceView, face));
  }

  /**
   * Carbon `EndRenderPass` (`cpp:177-204` before upstream 8122108a): copies the rendered faces into the
   * cube, restores culling and the saved state, filters, and advances the face
   * when only one side renders per frame.
   *
   * Fix (Tr2ReflectionProbe.cpp:137-138; Carbon known defect CE-506): Carbon sets m_hasData after the filter whatever
   * the filter did, so a pass before the filter effects are ready marks an unfiltered target as data. Here it is set
   * only when all three filter passes ran.
   *
   * @param {object} renderContext The context the copies, restores and filter run on.
   * @adapted fixes CE-506 (the reflection has data only once the filter passes ran)
   */
  EndRenderPass(renderContext)
  {
    const cube = this.GetCubeTarget();
    for (let face = this.GetStartFace(); face < this.GetEndFace(); face += 1)
    {
      cube.CopySubresourceRegion(Tr2TextureSubresource.create__FaceMipLevel(face, 0), this._renderTargets[face].GetRenderTarget(),
        Tr2TextureSubresource.create__FaceMipLevel(0, 0), renderContext);
    }

    const esm = renderContext.GetEffectStateManager();
    esm.SetInvertedCullMode(this._prevCullInversion);

    esm.PopDepthStencilBuffer();
    esm.PopRenderTarget();
    Tr2Renderer.PopProjection();
    Tr2Renderer.PopViewTransform();
    esm.PopViewport();

    this.FinishFaces(Tr2ReflectionProbe._viewDirectionOf(this._viewDirection), renderContext);
  }

  /**
   * A cube face's projection: square, keeping the current near and far terms.
   *
   * Carbon: Tr2ReflectionProbe::GetFaceProjection (Tr2ReflectionProbe.cpp:85-94)
   *
   * @adapted the matrix is written into `out`, so a face allocates none
   * @param {mat4} out Receives the projection.
   * @param {mat4} currentProjection The projection whose clip terms are kept.
   * @returns {mat4} `out`.
   * @carbon
   */
  GetFaceProjection(out, currentProjection)
  {
    // Carbon m[2][2], m[2][3], m[3][2], m[3][3]: the same offsets in gl-matrix's layout.
    mat4.identity(out);
    out[10] = currentProjection[10];
    out[11] = -1;
    out[14] = currentProjection[14];
    out[15] = 0;
    return out;
  }

  /**
   * A cube face's view from the probe position. The X axis is mirrored for the left-handed cube: Carbon's
   * `LookAtMatrix(...) * xInverter` (row-vector) is `xInverter` applied after the look-at, so in gl order the inverter
   * is the left operand.
   *
   * Carbon: Tr2ReflectionProbe::GetFaceViewTransform (Tr2ReflectionProbe.cpp:96-120)
   *
   * @adapted the matrix is written into `out`, so a face allocates none
   * @param {mat4} out Receives the view.
   * @param {number} face The cube face index, 0 to 5.
   * @returns {mat4} `out`.
   * @carbon
   */
  GetFaceViewTransform(out, face)
  {
    const up = Tr2ReflectionProbe._faceDirections[face * 2];
    const at = vec3.add(this._faceTarget, this.position, Tr2ReflectionProbe._faceDirections[face * 2 + 1]);
    mat4.lookAtCarbon(out, this.position, at, up);
    return mat4.multiply(out, Tr2ReflectionProbe._xInverter, out);
  }

  /**
   * Takes the view position unless the probe is locked.
   *
   * Carbon: Tr2ReflectionProbe::UpdatePosition (Tr2ReflectionProbe.cpp:122-128)
   *
   * @implemented
   * @param {vec3} viewPosition The view position.
   * @returns {void}
   * @carbon
   */
  UpdatePosition(viewPosition)
  {
    if (!this.lockPosition) vec3.copy(this.position, viewPosition);
  }

  /**
   * The cube the faces end up in.
   *
   * Carbon: Tr2ReflectionProbe::GetCubeTarget (Tr2ReflectionProbe.cpp:130-133)
   *
   * @implemented
   * @returns {object} The unfiltered cube's texture.
   * @carbon
   */
  GetCubeTarget()
  {
    return this.unfilteredTexture.GetRenderTarget();
  }

  /**
   * After the faces: filters, marks the reflection ready, and advances the face when only one side renders per frame.
   *
   * Carbon: Tr2ReflectionProbe::FinishFaces (Tr2ReflectionProbe.cpp:135-145)
   *
   * Fix (Tr2ReflectionProbe.cpp:137-138; Carbon known defect CE-506): Carbon sets m_hasData after the filter whatever
   * the filter did, so a pass before the filter effects are ready marks an unfiltered target as data. Here it is set
   * only when all three filter passes ran.
   *
   * @adapted fixes CE-506 (the reflection has data only once the filter passes ran)
   * @param {vec3} viewDirection The direction the filter judges the back light from.
   * @param {object} renderContext The context the filter runs on.
   * @returns {void}
   * @carbon
   */
  FinishFaces(viewDirection, renderContext)
  {
    if (this.Filter(viewDirection, renderContext)) this._hasData = true;
    this._onePassDone = true;

    if (this.renderFrequency !== Tr2ReflectionProbe.ReflectionProbeRenderFrequency.ALL_SIDES_PER_FRAME)
    {
      this.currentFrame = (this.currentFrame + 1) % 6;
    }
  }

  /**
   * The renderer's inverse view Z, the view direction Carbon's callers pass (`GetInverseViewTransform().GetZ()`): the
   * third row, which gl-matrix stores at the same offsets. Ours.
   *
   * @param {vec3} out Receives the direction.
   * @returns {vec3} `out`.
   */
  static _viewDirectionOf(out)
  {
    const inverseView = Tr2Renderer.GetInverseViewTransform();
    return vec3.set(out, inverseView[8], inverseView[9], inverseView[10]);
  }

  /**
   * Carbon `GetFrustum` (`cpp:73-78`): the frustum of the current view and
   * projection from the probe position, over the current viewport.
   *
   * @param {number} _face The cube face index; ignored, the current view is used.
   * @param {object} renderContext The context whose viewport is read.
   * @returns {TriFrustum} The probe's frustum, derived again on each call.
   * @adapted Carbon returns the frustum by value; the probe keeps one and the caller copies what it keeps.
   */
  GetFrustum(_face, renderContext)
  {
    const frustum = this._frustum;
    frustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), this.position, Tr2Renderer.GetProjectionTransform(),
      renderContext.GetEffectStateManager().GetViewport());
    return frustum;
  }

  /**
   * Carbon `GetDepthBuffer` (`h:59`): face `face`'s depth buffer.
   *
   * @param {number} face The cube face index, 0 to 5.
   * @returns {*} The face's depth texture.
   * @implemented
   */
  GetDepthBuffer(face)
  {
    return this._stencilMaps[face];
  }

  /** Carbon's faceDirections (cpp:98-111): up then look direction for +X, -X, +Y, -Y, +Z, -Z. */
  static _faceDirections = [
    vec3.fromValues(0, 1, 0), vec3.fromValues(1, 0, 0),
    vec3.fromValues(0, 1, 0), vec3.fromValues(-1, 0, 0),
    vec3.fromValues(0, 0, -1), vec3.fromValues(0, 1, 0),
    vec3.fromValues(0, 0, 1), vec3.fromValues(0, -1, 0),
    vec3.fromValues(0, 1, 0), vec3.fromValues(0, 0, 1),
    vec3.fromValues(0, 1, 0), vec3.fromValues(0, 0, -1)
  ];

  /** Carbon's xInverter (cpp:114-115): mirrors X for the left-handed cube. */
  static _xInverter = mat4.fromValues(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

  /** @carbon */
  static ReflectionProbeRenderFrequency = {
    ONE_SIDE_PER_FRAME: 0,
    ALL_SIDES_PER_FRAME: 1,
  };


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}

// Registered as Carbon registers it (trinity/trinity/Tr2ReflectionProbe_Blue.cpp:14).
blue.enums.Create("trinity.Tr2ReflectionProbe.ReflectionProbeRenderFrequency", Tr2ReflectionProbe.ReflectionProbeRenderFrequency, {
  exposedName: "ReflectionProbeRenderFrequency", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "OneSidePerFrame", value: Tr2ReflectionProbe.ReflectionProbeRenderFrequency.ONE_SIDE_PER_FRAME, description: "One side per frame" },
    { name: "AllSidesPerFrame", value: Tr2ReflectionProbe.ReflectionProbeRenderFrequency.ALL_SIDES_PER_FRAME, description: "All sides per frame" }
  ]
});

// Exact native Blue exposure: only these identities participate in loading.
