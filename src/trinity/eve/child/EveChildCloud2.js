import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import "#consts/graphics/trinityEnums";
import { meta, type } from "#schema";
import { BlueList, IListNotify, IInitialize, INotify, IsMatch } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { DepthStencilFormat, ExFlag, Tr2GpuUsage, Tr2CpuUsage, TextureType, PixelFormat, ShaderType } from "#consts/render-context";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DepthStencil } from "../../core/device/Tr2DepthStencil.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2Light } from "../lights/Tr2Light.js";
import { Tr2TextureReference } from "../../core/Tr2TextureReference.js";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { EveEntity } from "../EveEntity.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { ReflectionMode, RenderingMode, TriBatchType, TriStorageFlags } from "#consts/graphics";
import { EveComponentType, EntityComponents } from "../EntityComponents.js";
import { EveChildCloud2PerObjectData } from "../../core/rawData/perObjectData/EveChildCloud2PerObjectData.js";
import { RawData } from "../../core/rawData/RawData.js";
import { BitmapDimensions } from "#imageio";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2SubresourceData } from "../../../trinityal/Tr2HalHelperStructures/Tr2SubresourceData.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { TriTextureParameter } from "../../shader/parameter/TriTextureParameter.js";
import { Tr2TextureAnimationParameter } from "../../shader/parameter/Tr2TextureAnimationParameter.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TriFrustumOrtho } from "../../core/view/TriFrustumOrtho.js";
import { Tr2RenderReason, Tr2VolumerticQuality, TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { ITr2VolumetricRenderable } from "../../core/ITr2VolumetricRenderable.js";
import "../../core/volumetrics/Tr2VolumetricsRenderer.js";
import { trinity } from "../../CjsTrinity.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

// Carbon std::numeric_limits<float>::max() (cpp:898). The renderable-side sort
// value is a finite float32, NOT Infinity - downstream distance sums must stay
// finite.
const FLOAT32_MAX = 3.4028234663852886e38;

// Module scratch (per-frame paths - never allocate in the hot loop).
const INV_SCRATCH = mat4.create();
const WV_SCRATCH = mat4.create();
const PROJECTION_SCRATCH = mat4.create();
const BASIS_SCRATCH = mat4.create();
const LIGHT_VIEW_SCRATCH = mat4.create();
const WORLD_LIGHT_SCRATCH = mat4.create();
const ORTHO_SCRATCH = mat4.create();
const CORNER_MIN_SCRATCH = vec3.create();
const CORNER_MAX_SCRATCH = vec3.create();
const CORNER_SCRATCH = vec3.create();
const SHIFT_SCRATCH = vec3.create();
const SUN_SCRATCH = vec3.create();
const SCALE_SCRATCH = vec3.create();
const BOUNDS_MIN_SCRATCH = vec3.create();
const BOUNDS_MAX_SCRATCH = vec3.create();
const LIGHT_SCRATCH = { position: vec3.create(), radius: 0, color: vec3.create() };

// Carbon's vector temporaries in PopulatePerObjectData, each consumed by the write that receives it. Plain arrays,
// so a UINT32 field receives the value itself, not a float rounding of it.
const LANES2_SCRATCH = [ 0, 0 ];
const LANES3_SCRATCH = [ 0, 0, 0 ];
const LANES4_SCRATCH = [ 0, 0, 0, 0 ];

/** Carbon OrthoOffCenterMatrix (math Matrix_inline.h:749-765): D3D-style
 * z-in-[0,1] off-center orthographic projection. Deliberately NOT gl-matrix's
 * mat4.ortho (GL z-in-[-1,1], different off-center terms). Carbon m[i][j]
 * lands at gl flat [i*4+j] on the shared byte layout. */
function OrthoOffCenterMatrix(out, l, r, b, t, zn, zf)
{
  mat4.identity(out);
  out[0] = 2 / (r - l);
  out[5] = 2 / (t - b);
  out[10] = 1 / (zn - zf);
  out[12] = -1 - 2 * l / (r - l);
  out[13] = 1 + 2 * t / (b - t);
  out[14] = zn / (zn - zf);
  return out;
}

/** Carbon TransformNormal(v, M) - row-vector basis-only transform (no
 * translation): out_j = sum_i v_i * M[i][j], rows at gl flat [0..2]/[4..6]/
 * [8..10]. vec3.transformMat4 would add the translation - do not use it. */
function TransformNormal(out, v, m)
{
  const x = v[0];
  const y = v[1];
  const z = v[2];
  out[0] = x * m[0] + y * m[4] + z * m[8];
  out[1] = x * m[1] + y * m[5] + z * m[9];
  out[2] = x * m[2] + y * m[6] + z * m[10];
  return out;
}

/** A volumetric cloud entity that renders as a raymarched unit-cube volume with its own lightmap, shadow map and lighting, and can also contribute reflection batches. */
@be.define({
  name: "EveChildCloud2",
  // EveChildCloud2.h:29-39: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, ITr2VolumetricRenderable, Tr2DeviceResource, IInitialize, INotify, IListNotify, ITr2DebugRenderable, ITr2Renderable, ITr2LightOwner, EveEntity ],
  interfaces: [ ITr2VolumetricRenderable, IInitialize, INotify, IListNotify, EveSpaceObjectChild, IEveSpaceObjectChild, ITr2Renderable, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "minVisibleQuality", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2VolumerticQuality" ],
    [ be.ATTR, "castShadows", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "receiveShadows", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sortingModifier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "reflectionEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lights", be.READ | be.PERSIST ],
    [ be.ATTR, "lightmap", be.READ ],
    [ be.PROP, "lightmapDirty" ],
    [ be.ATTR, "lightmapSizeScale", be.READ ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseTextureSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.EntityComponents.ReflectionMode" ],
    [ be.ATTR, "animation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shadowMapDS", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "textureTiling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detailTiling1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detailTiling2", be.READWRITE | be.PERSIST ],
    [ be.ATTR_INDEX, "mapOffset0", be.READ, 0, "mapOffsets" ],
    [ be.ATTR_INDEX, "mapOffset1", be.READ, 1, "mapOffsets" ],
    [ be.ATTR_INDEX, "mapOffset2", be.READ, 2, "mapOffsets" ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildCloud2 extends EveSpaceObjectChild
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * m_reflectionMode (EntityComponents::ReflectionMode - enum ReflectionMode) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2_Blue.cpp:47); chooser ReflectionModeChooser (trinity/trinity/Eve/EveEntity_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.EntityComponents.ReflectionMode")
  reflectionMode = ReflectionMode.REFLECT_NEVER;

  /**
   * m_minVisibleQuality (Tr2VolumerticQuality - enum Tr2VolumerticQuality) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2_Blue.cpp:26); chooser Tr2VolumetricQuality_Chooser (trinity/trinity/Tr2VolumetricsRenderer_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.Tr2VolumerticQuality")
  minVisibleQuality = 0;

  /** m_sortingModifier (float) [READWRITE, PERSIST] */
  @type.float32
  sortingModifier = 1;

  /** m_animation (Tr2TextureAnimationPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2TextureAnimation")
  animation = null;

  /** m_shadowMapDS (Tr2DepthStencilPtr) [READWRITE, NOTIFY] */
  @type.object.ref("Tr2DepthStencil")
  shadowMapDS = null;

  /** m_lightMap (Tr2TextureReferencePtr) [READ] */
  @type.object.ref("Tr2TextureReference")
  lightmap = new Tr2TextureReference();

  /** m_lightmapSizeScale (float) [READ] */
  @type.float32
  lightmapSizeScale = 0.5;

  /** m_lights (PTr2LightVector) [READ, PERSIST] */
  @type.list("Tr2Light")
  lights = new BlueList();

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  minScreenSize = 0;

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_reflectionEffect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  reflectionEffect = null;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_noiseTextureSize (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  noiseTextureSize = 32;

  /**
   * m_mapOffsets (Vector3[3], EveChildCloud2.h:204): the three textures' scroll offsets. Carbon exposes one element per
   * row, mapOffset0 to mapOffset2 [READ] (EveChildCloud2_Blue.cpp:65-67).
   */
  @type.array({ kind: "vec3" })
  @meta.ui({
    group: "Tiling"
  })
  @meta.ui({
    group: "Tiling"
  })
  @meta.ui({
    group: "Tiling"
  })
  mapOffsets = [ vec3.create(), vec3.create(), vec3.create() ];

  /** m_castShadows (bool) [READWRITE, PERSIST] */
  @type.boolean
  castShadows = true;

  /** m_receiveShadows (bool) [READWRITE, PERSIST] */
  @type.boolean
  receiveShadows = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_mapTiling[1] (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Tiling"
  })
  detailTiling1 = vec3.fromValues(1, 1, 1);

  /** m_mapTiling[2] (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Tiling"
  })
  detailTiling2 = vec3.fromValues(1, 1, 1);

  /** m_mapTiling[0] (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Tiling"
  })
  textureTiling = vec3.fromValues(1, 1, 1);

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  // Runtime state follows EveChildCloud2.cpp:72-118.

  /**
   * m_localTransform - stamped by UpdateAsyncronous (cpp:671).
   *
   * @carbon
   */
  localTransform = mat4.create();

  /**
   * m_worldTransform - stamped by UpdateAsyncronous (cpp:675).
   *
   * @carbon
   */
  worldTransform = mat4.create();

  /**
   * m_boundingSphere (CcpMath::Sphere) - the TriFrustum sphere-duck shape.
   *
   * @carbon
   */
  boundingSphere = { center: vec3.create(), radius: 0 };

  /**
   * m_hasUpdated (false until the first UpdateAsyncronous).
   *
   * @carbon
   */
  hasUpdated = false;

  /**
   * m_adjustedMinScreenSize = minScreenSize * lodFactor (cpp:688).
   *
   * @carbon
   */
  adjustedMinScreenSize = 0;

  /**
   * m_currentQuality (cpp:85) - Tr2VolumerticQuality.High.
   *
   * @carbon
   */
  currentQuality = 2;

  /**
   * m_lightmapDirty (private, h:185; ctor cpp:89).
   *
   * @carbon
   */
  _lightmapDirty = true;

  /**
   * Carbon MAP_PROPERTY "lightmapDirty" over IsLightmapDirty/MarkLightmapDirty
   * (EveChildCloud2_Blue.cpp:38): setting it also zeroes the dirty offset.
   *
   * @returns {boolean} Whether the lightmap is dirty.
   * @implemented
   */
  @type.boolean
  get lightmapDirty()
  {
    return this.IsLightmapDirty();
  }

  /**
   * Marks the lightmap dirty or clean and restarts the slice offset.
   *
   * @param {boolean} value Whether the lightmap is dirty.
   * @implemented
   */
  set lightmapDirty(value)
  {
    this.MarkLightmapDirty(value);
  }

  /**
   * m_renderedLastFrame (cpp:90).
   *
   * @carbon
   */
  renderedLastFrame = true;

  /**
   * m_effectHash - effect identity tracked by UpdateSyncronous (cpp:607-615).
   *
   * @carbon
   */
  effectHash = 0;

  /** Unscaled lightmap dimensions - Carbon discovers them from the effect's
   * DensityMap resource (cpp:616-647, engine-owned in JS; 0 fail-closes
   *
   * @carbon
   * UpdateVolumetricLightmap). */
  lightmapWidth = 0;

  /**
   * m_lightmapHeight - see lightmapWidth.
   *
   * @carbon
   */
  lightmapHeight = 0;

  /**
   * m_lightmapDepth - see lightmapWidth.
   *
   * @carbon
   */
  lightmapDepth = 0;

  /**
   * m_lightmapDirtyOffset - the incremental lightmap update cursor.
   *
   * @carbon
   */
  lightmapDirtyOffset = 0;

  /**
   * m_prevSunDirection (SetSceneInformation's re-dirty threshold state).
   *
   * @carbon
   */
  prevSunDirection = vec3.create();

  /**
   * m_localSunDirection (SetSceneInformation cpp:389).
   *
   * @carbon
   */
  localSunDirection = vec3.create();

  /** m_depthSlices - SceneInformation::depthSliceCount = 4
   *
   * @carbon
   * (ITr2VolumetricRenderable.h:26). */
  depthSlices = new Float32Array(4);

  /** m_targetWidth - Carbon leaves it uninitialized until SetSceneInformation;
   * JS zeroes (targetInvSize then divides by zero to Infinity, matching
   *
   * @carbon
   * Carbon's float semantics on garbage-free zero). */
  targetWidth = 0;

  /**
   * m_targetHeight - see targetWidth.
   *
   * @carbon
   */
  targetHeight = 0;

  /** m_lightViewProj - Carbon: uninitialized memory until SetupShadowFrustum;
   *
   * @carbon
   * JS: identity. */
  lightViewProj = mat4.create();

  /**
   * m_shadowMapSize (cpp:101).
   *
   * @carbon
   */
  shadowMapSize = 512;

  /**
   * Global DepthShadowMap variable registered by the native constructor.
   *
   * @carbon
   */
  depthShadowMapHandle = null;

  /**
   * Native constructor-owned empty lightmap provider (EveChildCloud2.cpp:105).
   *
   * @carbon
   */
  _emptyLightMap = new Tr2TextureReference();

  /**
   * Native per-cloud shader variable store (EveChildCloud2.cpp:107).
   *
   * @carbon
   */
  _variableStore = new Tr2VariableStore();

  /** @carbon */
  _vertexBuffer = new Tr2BufferAL();
  /** @carbon */
  _indexBuffer = new Tr2BufferAL();
  /** @carbon */
  _declaration = Tr2EffectStateManager.Unknown;
  /** Reused for Carbon's local perObjectData in the lightmap pass (EveChildCloud2.cpp:331). */
  _lightmapPerObjectData = new EveChildCloud2PerObjectData();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildCloud2.h:29-39).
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
   * Owns the lightmap bindings from EveChildCloud2.cpp:103-109.
   * Adapted: explicit ownership replaces native by-value resource destruction.
   *
   * @adapted Carbon registers with the device and prepares here, as the
   *   Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13).
   *   Here it does both on its first use (IsGood at its use site), so one built
   *   and never drawn is never listed and holds no device objects, and one left
   *   unused is released.
   */
  constructor()
  {
    super();
    this._variableStore.RegisterVariableInternal("LightMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._emptyLightMap);
    this._variableStore.RegisterVariableInternal("LightMapRW", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.lightmap);
    // Carbon's typed-null texture overload (Tr2VariableStore.h:42): JS null
    // carries no type, so the type is stated.
    this.depthShadowMapHandle = Tr2VariableStore.globalStore().RegisterVariableType(
      "DepthShadowMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES);
    this.depthShadowMapHandle.SetValue(null);
    this.lights.SetNotify(this);
    this._lightmapPerObjectData.data = RawData.create("EveChildCloud2PerObjectData");
  }

  /**
   * Rebinds effects and resets the vertex buffer (EveChildCloud2.cpp:165-180).
   *
   * @returns {boolean} Always true.
   * @adapted only a prepared cloud prepares again; one not yet used is prepared
   *   by its first use.
   * @carbon
   */
  Initialize()
  {
    const list = [this.effect, this.reflectionEffect];
    for (let i = 0; i < list.length; i++)
    {
      const effect = list[i];
      if (effect) { effect.SetVariableStore(this._variableStore); effect.RebuildCachedData(); }
    }
    this._vertexBuffer.Destroy();
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    return true;
  }

  /**
   * Creates the native eight vertices, 36 uint16 indices and float3 declaration
   * (EveChildCloud2.cpp:435-514). Adapted: descriptions express the AL overload.
   * Carbon does not check either buffer creation result; preserve that flow.
   *
   * @returns {boolean} Always true; buffer creation results are not checked.
   * @adapted JavaScript has no overloads, so both buffers are created from AL descriptions.
   * @carbon
   */
  _OnPrepareResources()
  {
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (!this._vertexBuffer.IsValid())
    {
      this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        12, 8, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE), EveChildCloud2._vertices, context);
      this._indexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        2, 36, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE), EveChildCloud2._indices, context);
    }
    if (this._declaration === Tr2EffectStateManager.Unknown)
    {
      const definition = EveChildCloud2._vertexDefinition;
      if (definition.empty()) definition.Add("FLOAT32_3", "POSITION");
      this._declaration = Tr2EffectStateManager.getVertexDeclarationHandle(definition);
    }
    return true;
  }

  /**
   * Resets declaration, dirty state and shadow ownership, and releases owned storage.
   * Carbon: trinity/Eve/SpaceObject/Children/EveChildCloud2.cpp:408-508;
   *   lightmaps rebuild at cpp:268-289, 302-376 and 603-655.
   *
   * @param {number} [storage] TriStorageFlags being released; managed memory also zeroes lightmapWidth.
   * @adapted idle release also destroys cube buffers and lightmaps retained by
   *   Carbon; explicit AL destruction frees registered storage without member RAII.
   * @carbon
   */
  ReleaseResources(storage = 0)
  {
    this._declaration = Tr2EffectStateManager.Unknown;
    this._lightmapDirty = true;
    this.lightmapDirtyOffset = 0;
    if (storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY) this.lightmapWidth = 0;
    this.ClearVariableStore();
    if (this.shadowMapDS) this.shadowMapDS.Destroy();
    this.shadowMapDS = null;
    this._vertexBuffer.Destroy();
    this._indexBuffer.Destroy();
    this.lightmap.GetTexture().Destroy();
    this.lightmap.OnTextureChange().Broadcast();
    this._emptyLightMap.GetTexture().Destroy();
    this._emptyLightMap.OnTextureChange().Broadcast();
  }

  /**
   * Explicit final release substitutes for Carbon's deterministic resource destructors.
   *
   * Carbon: ~EveChildCloud2 (trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2.cpp:120-122).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
    this.lights.SetNotify(null);
  }

  /**
   * Creates Carbon's sampled 1x1x1 RG8 fallback (cpp:268-289).
   *
   * @param {object} [context] The render context the texture is created on; the main-thread context by default.
   * @adapted AL options express the native Create overload.
   * @carbon
   */
  CreateEmptyLightMap(context = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const texture = this._emptyLightMap.GetTexture();
    if (texture.IsValid()) return;
    texture.Create__GpuUsageCpuUsageInitialData(BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_R8G8_UNORM, 1, 1, 1, 1), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE,
    [new Tr2SubresourceData(EveChildCloud2._gray, 4, 4)], context);
    texture.SetName("EveChildCloud2 Empty Lightmap");
    this._emptyLightMap.OnTextureChange().Broadcast();
  }

  /**
   * Maintains light-owner membership on native list events (cpp:124-146).
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} _key List key of the change; unused.
   * @param {number} _key2 Second list key of the change; unused.
   * @param {*} _value The inserted or removed item; unused.
   * @param {BlueList} list The list that changed; only the lights list is handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key, _key2, _value, list)
  {
    if (list !== this.lights) return;
    const kind = event & BLUELISTEVENT.BELIST_EVENTMASK;
    const registry = this.GetComponentRegistry();
    if (!registry) return;
    if (kind === BLUELISTEVENT.BELIST_UNLOADSTART ||
      (kind === BLUELISTEVENT.BELIST_REMOVED && this.lights.length === 0))
      registry.UnRegisterComponent(EveComponentType.LightOwner, this);
    else if (kind === BLUELISTEVENT.BELIST_INSERTED && this.lights.length === 1)
      registry.RegisterComponent(EveComponentType.LightOwner, this);
  }

  /**
   * Clears the shared shadow binding (EveChildCloud2.cpp:427-433).
   *
   * @implemented
   * @carbon
   */
  ClearVariableStore()
  {
    if (this.depthShadowMapHandle) this.depthShadowMapHandle.Clear();
  }

  /**
   * Carbon EveChildCloud2::GetDebugOptions (cpp:692-696).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Bounding Box");
    options.add("Bounding Sphere");
  }

  /**
   * Carbon EveChildCloud2::RenderDebugInfo (cpp:698-712): with "Bounding Box",
   * the unit box under the world transform; with "Bounding Sphere", the
   * world-space bounding sphere.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Bounding Box"))
    {
      vec3.set(CORNER_MIN_SCRATCH, -0.5, -0.5, -0.5);
      vec3.set(CORNER_MAX_SCRATCH, 0.5, 0.5, 0.5);
      const color = 0xff00ff00;
      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        this.worldTransform,
        CORNER_MIN_SCRATCH,
        CORNER_MAX_SCRATCH,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(color));
    }

    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      renderer.DrawSphere__CenterRadius(
        Tr2DebugObjectReference.create__Object(this),
        this.boundingSphere.center,
        this.boundingSphere.radius,
        18,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff00ff00));
    }
  }

  /**
   * Native EveChildCloud2.cpp:182-204: refresh affected registrations and effects.
   *
   * @param {*} names The changed member, matched with IsMatch against the members that need a refresh.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "reflectionMode") || IsMatch(names, "display") || IsMatch(names, "reflectionEffect"))
      this.ReRegister();
    if (IsMatch(names, "effect"))
    {
      if (this.effect)
      {
        this.effect.SetVariableStore(this._variableStore);
        this.effect.RebuildCachedData();
      }
      this.MarkLightmapDirty(true);
    }
    if (IsMatch(names, "reflectionEffect") && this.reflectionEffect)
    {
      this.reflectionEffect.SetVariableStore(this._variableStore);
      this.reflectionEffect.RebuildCachedData();
    }
    return true;
  }

  /**
   * Carbon EveChildCloud2::RegisterComponents (EveChildCloud2.cpp:148-163):
   * LightOwner when lights are authored; VolumetricRenderable UNCONDITIONAL;
   * ReflectionRenderable only when ShouldReflect && display &&
   * reflectionEffect. Note: no whole-block display gate in Carbon. No
   * UnRegisterComponents override (base no-op; EveEntity::UnRegister already
   * removes the components, EveEntity.cpp:90).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      if (this.lights.length)
      {
        registry.RegisterComponent(EveComponentType.LightOwner, this);
      }
      registry.RegisterComponent(EveComponentType.VolumetricRenderable, this);
      if (EntityComponents.shouldReflect(this.reflectionMode) && this.display && this.reflectionEffect)
      {
        registry.RegisterComponent(EveComponentType.ReflectionRenderable, this);
      }
    }
  }

  /**
   * Carbon EveChildCloud2::UpdateSyncronous (cpp:603-667): an effect-hash
   * change invalidates the lightmap and zeroes its dimensions (cpp:607-615);
   * dimensions come from DensityMap, with a 1x1x1 fallback when LightMap is
   * absent from the shader; the texture animation advances gated
   * on UpdateOnlyWhenRendered/renderedLastFrame (cpp:659-665) and
   * renderedLastFrame is cleared every pass (cpp:666) - the flag is only
   * re-stamped by the volumetric batch path (GetVolumetricBatches cpp:265),
   * deliberately NOT by the reflection path.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the time for the texture animation.
   * @param {object} _params EveChildUpdateParams; unused.
   * @adapted Ours: asks the effect IsGood before reading its shader, which renews it. No destructors: the lightmap's
   *   texture is destroyed explicitly where Carbon assigns an empty one.
   * @carbon
   */
  UpdateSyncronous(updateContext, _params)
  {
    if (this.effect)
    {
      const hash = this.effect.GetHashValue();
      if (this.effectHash !== hash)
      {
        this.effectHash = hash;
        this._lightmapDirty = true;
        this.lightmapWidth = 0;
        this.lightmapHeight = 0;
        this.lightmapDepth = 0;
      }
      // Asked before reading its shader: renews the effect while the cloud updates.
      const shader = this.effect.IsGood() ? this.effect.GetShaderStateInterface() : null;
      if (this._lightmapDirty && this.lightmapWidth === 0 && shader)
      {
        if (shader.GetResource("LightMap"))
        {
          const param = this.effect.GetResourceByName("DensityMap");
          const textureParam = BeClasses.DynamicCast(param, TriTextureParameter);
          const animationParam = BeClasses.DynamicCast(param, Tr2TextureAnimationParameter);
          let texture = null;
          if (textureParam)
          {
            const resource = textureParam.GetResource();
            if (resource) texture = resource.GetTexture();
          }
          else if (animationParam) texture = animationParam.GetTexture();
          if (texture && texture.IsValid())
          {
            const desc = texture.GetDesc();
            this.lightmapWidth = desc.GetWidth();
            this.lightmapHeight = desc.GetHeight();
            this.lightmapDepth = desc.GetDepth();
            this.MarkLightmapDirty(true);
          }
        }
        else
        {
          this.CreateEmptyLightMap();
          this._variableStore.RegisterVariableInternal("LightMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._emptyLightMap);
          this.lightmap.GetTexture().Destroy();
          this.lightmap.OnTextureChange().Broadcast();
          this._lightmapDirty = false;
        }
      }
    }

    if (this.animation)
    {
      if (!this.animation.UpdateOnlyWhenRendered() || this.renderedLastFrame)
      {
        this.animation.AdvanceTime(updateContext.GetDeltaT());
      }
    }
    this.renderedLastFrame = false;
  }

  /**
   * Carbon EveChildCloud2::UpdateAsyncronous (cpp:669-690): local SRT
   * transform (cpp:671); world = localTransform * parent - Carbon row-vector,
   * local applies first, so the gl-matrix operands swap (cpp:675); bounding
   * sphere = CcpMath::Sphere(unit cube, world) which transforms ONLY the min
   * and max corners (math Sphere.cpp:10-17 - the cheap two-corner form, not an
   * 8-corner bound; preserved); map-offset scroll from the origin-shift-
   * corrected world movement rotated into local space (cpp:679-686 - QUIRK
   * kept verbatim: the .z offset scrolls by mapTiling.y, cpp:685); adjusted
   * min screen size (cpp:688); hasUpdated stamp (cpp:689).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    // Carbon TransformationMatrix(m_scaling, m_rotation, m_translation)
    // (cpp:671) - argument order differs, matrix identical.
    mat4.fromRotationTranslationScale(this.localTransform, this.rotation, this.translation, this.scaling);

    // Carbon reads params.localToWorldTransform unchecked (EveChildCloud2.cpp:673).
    const parent = params.localToWorldTransform;
    const w = this.worldTransform;
    const prevX = w[12];
    const prevY = w[13];
    const prevZ = w[14];
    // Carbon (row-vector): m_localTransform * parent - local first.
    mat4.multiply(w, parent, this.localTransform);

    // CcpMath::Sphere(AxisAlignedBox(-0.5..0.5), world) (cpp:677).
    vec3.set(CORNER_MIN_SCRATCH, -0.5, -0.5, -0.5);
    vec3.transformMat4(CORNER_MIN_SCRATCH, CORNER_MIN_SCRATCH, w);
    vec3.set(CORNER_MAX_SCRATCH, 0.5, 0.5, 0.5);
    vec3.transformMat4(CORNER_MAX_SCRATCH, CORNER_MAX_SCRATCH, w);
    const center = this.boundingSphere.center;
    center[0] = (CORNER_MIN_SCRATCH[0] + CORNER_MAX_SCRATCH[0]) * 0.5;
    center[1] = (CORNER_MIN_SCRATCH[1] + CORNER_MAX_SCRATCH[1]) * 0.5;
    center[2] = (CORNER_MIN_SCRATCH[2] + CORNER_MAX_SCRATCH[2]) * 0.5;
    this.boundingSphere.radius = vec3.distance(CORNER_MIN_SCRATCH, CORNER_MAX_SCRATCH) * 0.5;

    // shift = -originShift + (new - previous world translation), then rotated
    // into local space with TransformNormal(shift, Inverse(world)) (cpp:679-680).
    const originShift = updateContext.GetOriginShift();
    SHIFT_SCRATCH[0] = -originShift[0] + w[12] - prevX;
    SHIFT_SCRATCH[1] = -originShift[1] + w[13] - prevY;
    SHIFT_SCRATCH[2] = -originShift[2] + w[14] - prevZ;
    // Carbon's one-arg Inverse returns the INPUT unchanged on a singular
    // matrix (math Matrix.cpp:12-16) and the scroll still runs - mirrored.
    const inverse = mat4.invert(INV_SCRATCH, w) ?? w;
    TransformNormal(SHIFT_SCRATCH, SHIFT_SCRATCH, inverse);
    const offsets = this.mapOffsets;
    const tilings = [this.textureTiling, this.detailTiling1, this.detailTiling2];
    for (let i = 0; i < 3; ++i)
    {
      const offset = offsets[i];
      const tiling = tilings[i];
      offset[0] = (offset[0] + SHIFT_SCRATCH[0] * tiling[0]) % 1;
      offset[1] = (offset[1] + SHIFT_SCRATCH[1] * tiling[1]) % 1;
      // Carbon bug preserved verbatim: .z scrolls by mapTiling.y (cpp:685).
      offset[2] = (offset[2] + SHIFT_SCRATCH[2] * tiling[1]) % 1;
    }

    this.adjustedMinScreenSize = this.minScreenSize * updateContext.GetLodFactor();
    this.hasUpdated = true;
  }

  /**
   * Carbon EveChildCloud2::GetBoundingSphere (cpp:208-212): the packed
   * (center, radius) cloud sphere, unconditionally true. IEveSpaceObjectChild
   * override - parent bounds unions consume it optional-chained.
   *
   * @param {vec4} out Receives the centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    out[0] = this.boundingSphere.center[0];
    out[1] = this.boundingSphere.center[1];
    out[2] = this.boundingSphere.center[2];
    out[3] = this.boundingSphere.radius;
    return true;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildCloud2.cpp:214-217): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon EveChildCloud2::IsVisible (cpp:819-834): display + one-arg
   * IsSphereVisible (the back-plane-ignored TriFrustum quirk applies), then
   * the Sphere-duck GetPixelSizeAccross (Est path) against minScreenSize *
   * the LIVE lodFactor (not the adjusted stamp). Carbon's override of the
   * defaulted ITr2Renderable::IsVisible (ITr2Renderable.h:46-49 returns true) - without it
   * the reflection gather would treat the cloud as always visible.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum and LOD factor.
   * @returns {boolean} True when displayed, in the frustum and at least the minimum screen size.
   * @implemented
   * @carbon
   */
  IsVisible(updateContext)
  {
    const frustum = updateContext.GetFrustum();
    const sphere = this.boundingSphere;
    if (!this.display || !frustum.IsSphereVisible__CenterRadius(sphere.center, sphere.radius))
    {
      return false;
    }
    // Carbon passes the CcpMath::Sphere (EveChildCloud2.cpp:238, :828): the Sphere overload, CE-04 Est maths.
    const screenSize = frustum.GetPixelSizeAccross__Sphere(sphere);
    if (screenSize < this.minScreenSize * updateContext.GetLodFactor())
    {
      return false;
    }
    return true;
  }

  /**
   * Carbon EveChildCloud2::HasValidTransform (cpp:291-299): determinant is
   * nonzero and finite.
   *
   * @returns {boolean} True when the world transform's determinant is nonzero and finite.
   * @implemented
   * @carbon
   */
  HasValidTransform()
  {
    const det = mat4.determinant(this.worldTransform);
    return det !== 0 && Number.isFinite(det);
  }

  /**
   * Carbon EveChildCloud2::IsLightmapDirty (cpp:730-733).
   *
   * @returns {boolean} Whether the lightmap is dirty.
   * @implemented
   * @carbon
   */
  IsLightmapDirty()
  {
    return this._lightmapDirty;
  }

  /**
   * Carbon EveChildCloud2::MarkLightmapDirty (cpp:735-739): also zeroes the
   * dirty offset (contrast SetSceneInformation's scale-change path, which
   * sets the flag WITHOUT resetting the offset - cpp:380-384).
   *
   * @param {boolean} dirty Whether the lightmap is dirty.
   * @implemented
   * @carbon
   */
  MarkLightmapDirty(dirty)
  {
    this._lightmapDirty = !!dirty;
    this.lightmapDirtyOffset = 0;
  }

  /**
   * Carbon EveChildCloud2::GetLights (cpp:714-728): display gate only (no
   * hasUpdated gate, unlike EveChildContainer), average world-basis-row-length
   * scaling (Carbon LengthEst; exact hypot is the accepted divergence - single
   * matrix reads, no composition), each light submitted with the world
   * transform through the supplied light manager. Inside Tr2Light::AddLight
   * Carbon composes boneTransform * transform (Tr2Light.cpp:132) - that swap
   * belongs to the Tr2Light port, not here.
   *
   * @param {object} lightManager The light manager each light is added to.
   * @implemented
   * @carbon
   */
  GetLights(lightManager)
  {
    if (!this.display)
    {
      return;
    }
    const m = this.worldTransform;
    const scaling = (
      Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) +
      Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]) +
      Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10])
    ) / 3;
    const lights = this.lights;
    for (let i = 0; i < lights.length; i++)
    {
      const light = lights[i];
      light.AddLight(lightManager, m, scaling);
    }
  }

  /**
   * Carbon's ITr2Renderable GetSortValue() (cpp:896): float32 max (finite,
   * NOT Infinity), so the transparent reflection pass sorts the cloud to draw first.
   *
   * @returns {number} The largest float32 value.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    return FLOAT32_MAX;
  }

  /**
   * Carbon's ITr2VolumetricRenderable GetSortValue( frustum ) (cpp:219): view
   * distance minus |authored local scaling| * sortingModifier, consumed by the
   * volumetric renderer's DESCENDING stable sort (farthest first,
   * Tr2VolumetricsRenderer.cpp:276-287).
   *
   * @param {object} frustum The view frustum; supplies viewPos.
   * @returns {number} View distance less the scaling length times sortingModifier.
   * @implemented
   * @carbon
   */
  GetSortValue__Frustum(frustum)
  {
    const viewPos = frustum.viewPos;
    const w = this.worldTransform;
    const dx = viewPos[0] - w[12];
    const dy = viewPos[1] - w[13];
    const dz = viewPos[2] - w[14];
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - vec3.length(this.scaling) * this.sortingModifier;
  }

  /**
   * Carbon EveChildCloud2::GetVolumetricBatches (cpp:226-266), exact gate
   * order: quality (cpp:228), display+hasUpdated+frustum sphere (cpp:232),
   * Sphere-duck pixel size vs the adjusted min screen size (cpp:238-242),
   * HasValidTransform (cpp:244), unit-cube buffers + effect shader
   * (cpp:249-256), then ONE transparent volumetric batch with the real
   * screenSize per-object data and Carbon's 36-index draw (cpp:258-263).
   * Stamps renderedLastFrame (cpp:265) - the texture-animation keep-alive.
   * Returns whether a batch was committed (JS addition; Carbon returns void).
   *
   * @param {object} frustum The view frustum used for the visibility and screen-size gates.
   * @param {object} batches The batch accumulator that receives the batch.
   * @returns {boolean} Whether a batch was committed.
   * @adapted Ours: asks the cloud and its effect IsGood before the buffer tests, which renews their device resources;
   *   the effect's answer stands in for Carbon's GetShaderStateInterface test. Returns whether a batch was committed,
   *   false from every early exit, where Carbon returns void.
   * @carbon
   */
  GetVolumetricBatches(frustum, batches)
  {
    if (this.currentQuality < this.minVisibleQuality)
    {
      return false;
    }
    const sphere = this.boundingSphere;
    const isVisible = this.display && this.hasUpdated &&
      frustum.IsSphereVisible__CenterRadius(sphere.center, sphere.radius);
    if (!isVisible)
    {
      return false;
    }

    // Carbon passes the CcpMath::Sphere (EveChildCloud2.cpp:238, :828): the Sphere overload, CE-04 Est maths.
    const screenSize = frustum.GetPixelSizeAccross__Sphere(sphere);
    if (screenSize < this.adjustedMinScreenSize)
    {
      return false;
    }
    if (!this.HasValidTransform())
    {
      return false;
    }
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the cube checks: preparing builds it.
    const good = this.IsGood();
    // Asked with it, not after: renews what the effect holds, and skips it while its resource is not good.
    const effectGood = !!this.effect && this.effect.IsGood();
    if (!good || !effectGood) return false;
    if (!this._vertexBuffer.IsValid() || this._declaration === Tr2EffectStateManager.Unknown) return false;

    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(this.GetPerObjectData__ScreenSize(batches, screenSize));
    batch.SetGeometry(this._declaration, this._vertexBuffer, 12, this._indexBuffer, this._indexBuffer.GetDesc().stride);
    batch.SetDrawIndexedInstanced(12 * 3, 1, 0, 0, 0);
    const committed = batches.Commit(batch);

    this.renderedLastFrame = true;
    return committed;
  }

  /**
   * Carbon EveChildCloud2::UpdateVolumetricLightmap (cpp:301-364): the
   * scene-facing contract is the gates and the bool return - true means "this
   * cloud consumed the frame's single scene-wide lightmap budget"
   * (Tr2VolumetricsRenderer::ProcessComponentsUntil stops at the FIRST true,
   * cpp:219-221). Slice budget: VOXELS_PER_UPDATE = 6400000 * scale^3;
   * slices = max(VOXELS / (scaledHeight * scaledDepth), 1) (cpp:336-337).
   * QUIRK verbatim: the dispatch group Y/Z counts use the UNSCALED dims while
   * the slice count uses the scaled ones (cpp:341-343). Success advances
   * lightmapDirtyOffset by slices; reaching scaledWidth completes the map
   * (dirty false, offset 0); failure resets the offset and returns false.
   *
   * @param {object} renderContext The render context the lightmap is updated on.
   * @returns {boolean} True when this cloud used the frame's lightmap budget.
   * @adapted no destructors: the empty lightmap's texture is destroyed explicitly once the map completes. The context
   *   argument goes to CreateEmptyLightMap and to the lightmap's Create, where Carbon uses the main-thread context for
   *   both; the per-object record is a member where Carbon's is a local.
   * @carbon
   */
  UpdateVolumetricLightmap(renderContext)
  {
    if (this.currentQuality < this.minVisibleQuality || !this.hasUpdated)
    {
      return false;
    }
    if (this._lightmapDirty && this.effect && this.lightmapWidth > 0 && this.HasValidTransform())
    {
      const scaledWidth = Math.max(1, Math.floor(this.lightmapWidth * this.lightmapSizeScale));
      const scaledHeight = Math.max(1, Math.floor(this.lightmapHeight * this.lightmapSizeScale));
      const scaledDepth = Math.max(1, Math.floor(this.lightmapDepth * this.lightmapSizeScale));

      this.CreateEmptyLightMap(renderContext);
      const texture = this.lightmap.GetTexture();
      if (texture.GetWidth() !== scaledWidth || texture.GetHeight() !== scaledHeight ||
        texture.GetDesc().GetDepth() !== scaledDepth)
      {
        const result = texture.Create__GpuUsageCpuUsage(BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_R8G8_UNORM, scaledWidth, scaledHeight, scaledDepth, 1), Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.UNORDERED_ACCESS, Tr2CpuUsage.NONE, renderContext);
        if (Failed(result)) return false;
        texture.SetName("EveChildCloud2 Lightmap");
        this.lightmap.OnTextureChange().Broadcast();
        this.lightmapDirtyOffset = 0;
        this._variableStore.RegisterVariableInternal("LightMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._emptyLightMap);
      }
      const record = this._lightmapPerObjectData;
      this.PopulatePerObjectData(record.data, 1);
      record.SetPerObjectDataToDevice([renderContext.GetConstantBuffer(0)], 1 << ShaderType.COMPUTE_SHADER, renderContext);

      const VOXELS_PER_UPDATE = Math.floor(6400000 * this.lightmapSizeScale ** 3);
      const slices = Math.max(Math.floor(VOXELS_PER_UPDATE / (scaledHeight * scaledDepth)), 1);
      const success = Tr2Renderer.runComputeShader(
        this.effect,
        "GenerateLightmap",
        slices,
        Math.floor((this.lightmapHeight + 7) / 8),
        Math.floor((this.lightmapDepth + 7) / 8),
        renderContext
      );
      if (success)
      {
        this.lightmapDirtyOffset += slices;
        if (this.lightmapDirtyOffset >= scaledWidth)
        {
          this._lightmapDirty = false;
          this.lightmapDirtyOffset = 0;
          this._variableStore.RegisterVariableInternal("LightMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.lightmap);
          this._emptyLightMap.GetTexture().Destroy();
          this._emptyLightMap.OnTextureChange().Broadcast();
        }
        return true;
      }
      this.lightmapDirtyOffset = 0;
    }
    return false;
  }

  /**
   * Carbon EveChildCloud2::SetSceneInformation (cpp:366-406): quality maps to
   * lightmapSizeScale (Low 0.1 / Medium 0.15 / default 0.25, cpp:368-379); a
   * scale change sets lightmapDirty WITHOUT resetting the dirty offset
   * (cpp:380-384 - asymmetric vs MarkLightmapDirty, preserved); copies the 4
   * depth slices; localSunDirection = Normalize(TransformNormal(sunDir,
   * Inverse(world))) (cpp:389 - single-matrix inverse + basis transform, no
   * composition); re-dirties the lightmap when the sun moved past
   * cos(5/180) - QUIRK verbatim: Carbon omits the degree conversion, so the
   * threshold is ~1.59 degrees, not 5 (cpp:390); stamps target dims; flips
   * the two cloud-shadow effect options (cpp:399-405).
   *
   * @param {object} sceneInformation Scene data: quality, depth slices, sun direction, target size and shadow flags.
   * @implemented
   * @carbon
   */
  SetSceneInformation(sceneInformation)
  {
    let lightmapSizeScale;
    switch (sceneInformation.quality)
    {
      case EveChildCloud2.Tr2VolumerticQuality.Low:
        lightmapSizeScale = 0.1;
        break;
      case EveChildCloud2.Tr2VolumerticQuality.Medium:
        lightmapSizeScale = 0.15;
        break;
      default:
        lightmapSizeScale = 0.25;
    }
    if (lightmapSizeScale !== this.lightmapSizeScale)
    {
      this.lightmapSizeScale = lightmapSizeScale;
      this._lightmapDirty = true;
    }
    this.currentQuality = sceneInformation.quality;

    for (let i = 0; i < 4; ++i)
    {
      this.depthSlices[i] = sceneInformation.depthSlices[i];
    }

    // Carbon's one-arg Inverse returns the INPUT unchanged on a singular
    // matrix (math Matrix.cpp:12-16) and the recompute still runs - mirrored.
    const inverse = mat4.invert(INV_SCRATCH, this.worldTransform) ?? this.worldTransform;
    TransformNormal(SUN_SCRATCH, sceneInformation.sunDirection, inverse);
    vec3.normalize(this.localSunDirection, SUN_SCRATCH);
    if (vec3.dot(this.prevSunDirection, this.localSunDirection) < Math.cos(5.0 / 180.0))
    {
      vec3.copy(this.prevSunDirection, this.localSunDirection);
      this.MarkLightmapDirty(true);
    }

    this.targetWidth = sceneInformation.targetWidth;
    this.targetHeight = sceneInformation.targetHeight;

    const receive = !!sceneInformation.receiveShadows && !!this.receiveShadows;
    this.effect.SetOption(
      "CLOUD_SHADOWS",
      receive ? "CLOUD_SHADOWS_RECEIVE" : "CLOUD_SHADOWS_NONE"
    );
    this.effect.SetOption(
      "CLOUD_SHADOW_ALGORITHM",
      receive && sceneInformation.raytracedShadows ? "CLOUD_SHADOWS_RAYTRACED" : "CLOUD_SHADOWS_CASCADED"
    );
  }

  /**
   * Carbon EveChildCloud2::GetVolumetricShadowBatches (cpp:741-767): gated on
   * display + effect + castShadows, then the "Shadow" technique presence
   * (cpp:748-758); emits ONE alpha, declaration-less (NULL_DECLARATION,
   * cpp:764), non-indexed single-triangle batch with screenSize-1 per-object
   * data (cpp:760-766). Does NOT stamp renderedLastFrame. Returns whether the
   * batch was committed (JS addition).
   *
   * @param {object} batches The batch accumulator that receives the shadow batch.
   * @returns {boolean} Whether the batch was committed.
   * @adapted The 'Shadow' technique gate applies only when a shader-state interface is present, and the batch is
   *   dropped otherwise; NULL_DECLARATION maps to declaration 0.
   * @carbon
   */
  GetVolumetricShadowBatches(batches)
  {
    if (!this.display || !this.effect || !this.castShadows)
    {
      return false;
    }
    // cpp:748-758 - the "Shadow" technique must exist. The shader
    // (Tr2Shader.GetTechniqueIndex) returns an INDEX: -1 for missing, 0..n
    // for found - 0 is a valid technique (compare < 0, never truthiness).
    // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
    if (!this.effect.IsGood()) return false;
    const shader = this.effect.GetShaderStateInterface();
    if (!shader) return false;
    if (shader.GetTechniqueIndex("Shadow") < 0)
    {
      return false;
    }

    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(this.GetPerObjectData__ScreenSize(batches, 1));
    batch.SetRenderingMode(RenderingMode.RM_ALPHA);
    batch.SetVertexDeclaration(0);
    batch.SetDrawInstanced(3, 1, 0, 0);
    return batches.Commit(batch);
  }

  /**
   * Carbon EveChildCloud2::GetVolumetricShadowInfo (cpp:769-772): pure
   * delegation to SetupShadowFrustum. The scene calls this to build the
   * shadow-camera package before rendering casters into the cloud shadow map
   * (EveSpaceScene.cpp:2355-2371).
   *
   * @param {object} shadowInfo Receives the shadow camera data.
   * @param {vec3} sunDir The sun direction.
   * @returns {object} The shadowInfo object.
   * @implemented
   * @carbon
   */
  GetVolumetricShadowInfo(shadowInfo, sunDir)
  {
    return this.SetupShadowFrustum(shadowInfo, sunDir);
  }

  /**
   * Carbon EveChildCloud2::SetupShadowFrustum (cpp:868-889):
   * lightView = Inverse(OrthoNormalBasisZ(-sunDir)) (cpp:871 - single-matrix
   * build + invert); the unit-cube AABB transformed by worldTransform *
   * lightView - COMPOSITION, world applies first, so the gl-matrix operands
   * swap (cpp:875; all 8 corners, math AxisAlignedBox.cpp:9-33); max.z
   * extended by the 2,500,000 sun-ray magic constant (cpp:877); lightViewProj
   * = lightView * OrthoOffCenterMatrix(...) - COMPOSITION, lightView first,
   * operands swap (cpp:879), with Carbon's deliberately mirrored argument
   * order (max.x, min.x, max.y, min.y, -max.z, -min.z) and D3D z-in-[0,1]
   * formula both preserved; DeriveFrustum(lightView, aabb.min, aabb.max)
   * (cpp:882-883); outputs aabbMax / lightViewProj copy / shadowFrustum /
   * shadowMapSize (cpp:885-888).
   *
   * @param {object} shadowInfo Receives aabbMax, lightViewProj, shadowFrustum and shadowMapSize.
   * @param {vec3} sunDir The sun direction.
   * @returns {object} The shadowInfo object.
   * @implemented
   * @carbon
   */
  SetupShadowFrustum(shadowInfo, sunDir)
  {
    vec3.set(SUN_SCRATCH, -sunDir[0], -sunDir[1], -sunDir[2]);
    mat4.orthoNormalBasisZCarbon(BASIS_SCRATCH, SUN_SCRATCH);
    if (!mat4.invert(LIGHT_VIEW_SCRATCH, BASIS_SCRATCH))
    {
      mat4.identity(LIGHT_VIEW_SCRATCH);
    }

    // Carbon (row-vector): m_worldTransform * lightView - world first.
    mat4.multiply(WORLD_LIGHT_SCRATCH, LIGHT_VIEW_SCRATCH, this.worldTransform);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let corner = 0; corner < 8; ++corner)
    {
      CORNER_SCRATCH[0] = (corner & 1) ? 0.5 : -0.5;
      CORNER_SCRATCH[1] = (corner & 2) ? 0.5 : -0.5;
      CORNER_SCRATCH[2] = (corner & 4) ? 0.5 : -0.5;
      vec3.transformMat4(CORNER_SCRATCH, CORNER_SCRATCH, WORLD_LIGHT_SCRATCH);
      minX = Math.min(minX, CORNER_SCRATCH[0]);
      minY = Math.min(minY, CORNER_SCRATCH[1]);
      minZ = Math.min(minZ, CORNER_SCRATCH[2]);
      maxX = Math.max(maxX, CORNER_SCRATCH[0]);
      maxY = Math.max(maxY, CORNER_SCRATCH[1]);
      maxZ = Math.max(maxZ, CORNER_SCRATCH[2]);
    }
    maxZ += 2500000;

    OrthoOffCenterMatrix(ORTHO_SCRATCH, maxX, minX, maxY, minY, -maxZ, -minZ);
    // Carbon (row-vector): lightView * ortho - lightView first.
    mat4.multiply(this.lightViewProj, ORTHO_SCRATCH, LIGHT_VIEW_SCRATCH);

    const shadowFrustum = new TriFrustumOrtho();
    vec3.set(BOUNDS_MIN_SCRATCH, minX, minY, minZ);
    vec3.set(BOUNDS_MAX_SCRATCH, maxX, maxY, maxZ);
    shadowFrustum.DeriveFrustum(LIGHT_VIEW_SCRATCH, BOUNDS_MIN_SCRATCH, BOUNDS_MAX_SCRATCH);

    shadowInfo.aabbMax = vec3.fromValues(maxX, maxY, maxZ);
    shadowInfo.lightViewProj = mat4.clone(this.lightViewProj);
    shadowInfo.shadowFrustum = shadowFrustum;
    shadowInfo.shadowMapSize = this.shadowMapSize;
    return shadowInfo;
  }

  /**
   * Prepares the native D32F shadow target (EveChildCloud2.cpp:774-808).
   *
   * @param {object} [renderContext] The render context; the main-thread context by default.
   * @returns {boolean} False when the cloud does not receive shadows, otherwise true.
   * @adapted pass the explicit context to Tr2DepthStencil.Create; the AL owns
   *   the surface. The caller restores the three pushed states after rendering.
   * @carbon
   */
  PrepareCloudShadowMap(renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveChildCloud2::PrepareCloudShadowMap");
    try
    {
      if (!this.receiveShadows) return false;
      if (!this.shadowMapDS) this.shadowMapDS = new Tr2DepthStencil();
      if (!this.shadowMapDS.IsValid())
        this.shadowMapDS.Create(this.shadowMapSize, this.shadowMapSize,
          DepthStencilFormat.DSFMT_D32F, 1, 0, ExFlag.EX_NONE, renderContext);
      const esm = renderContext.GetEffectStateManager();
      esm.PushViewport();
      esm.PushRenderTarget__TextureAL(null);
      esm.PushDepthStencilBuffer__TextureAL(this.shadowMapDS.GetTexture());
      esm.UpdateRenderTargetViewport(this.shadowMapDS.GetWidth(), this.shadowMapDS.GetHeight());
      // Depth is writable before the clear (EveChildCloud2.cpp:800).
      renderContext.SetReadOnlyDepth(false);
      // Carbon: Clear( CLEARFLAGS_ZBUFFER, 0xffffffff, 1, 0 ) (EveChildCloud2.cpp:803).
      renderContext.Clear({ clearDepth: true, color: 0xffffffff, depth: 1 });
      esm.SetViewport({ width: this.shadowMapDS.GetWidth(), height: this.shadowMapDS.GetHeight(),
        x: 0, y: 0, minZ: 0, maxZ: 1 });
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon EveChildCloud2::SetCloudShadowMapHandle (cpp:811-817): publish the
   * shadow depth-stencil into the global "DepthShadowMap" variable handle
   * (registered in the Carbon ctor, cpp:115). QUIRK: Carbon dereferences
   * m_shadowMapDS with no null guard - safe only via the
   * PrepareCloudShadowMap-first call order (see above); here too a null
   * shadowMapDS throws.
   *
   * @implemented
   * @carbon
   */
  SetCloudShadowMapHandle()
  {
    if (this.shadowMapDS.IsValid())
    {
      this.depthShadowMapHandle.SetValue(this.shadowMapDS);
    }
  }

  /**
   * Carbon EveChildCloud2::GetBatches (cpp:836-866): quality gate, then ONLY
   * the (REFLECTION, TRANSPARENT) type/reason pair produces anything
   * (cpp:842) - every other combination is a silent no-op; HasValidTransform
   * + unit-cube buffers + reflectionEffect gates (cpp:844-856); one alpha
   * batch with the hardcoded 10000 screen size forcing max lodFactor
   * (cpp:860). QUIRK: unlike GetVolumetricBatches this does NOT stamp
   * renderedLastFrame - reflection-only rendering does not keep texture
   * animations alive. Returns whether a batch was committed (JS addition).
   *
   * @param {object} batches The batch accumulator that receives the batch.
   * @param {number} batchType The TriBatchType being collected; only transparent draws.
   * @param {object} _perObjectData Per-object data; unused, the cloud fills its own.
   * @param {number} [reason] The Tr2RenderReason; only the reflection reason draws.
   * @returns {boolean} Whether a batch was committed.
   * @adapted Ours: asks the cloud and its reflection effect IsGood before the buffer tests, which renews their device
   *   resources; the effect's answer stands in for Carbon's GetShaderStateInterface test. Returns whether a batch was
   *   committed, false from every early exit, where Carbon returns void.
   * @carbon
   */
  GetBatches(batches, batchType, _perObjectData, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (this.currentQuality < this.minVisibleQuality)
    {
      return false;
    }
    if (reason !== Tr2RenderReason.TR2RENDERREASON_REFLECTION || batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT)
    {
      return false;
    }
    if (!this.HasValidTransform())
    {
      return false;
    }
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the cube checks: preparing builds it.
    const good = this.IsGood();
    // Asked with it, not after: renews what the effect holds, and skips it while its resource is not good.
    const effectGood = !!this.reflectionEffect && this.reflectionEffect.IsGood();
    if (!good || !effectGood) return false;
    if (!this._vertexBuffer.IsValid() || this._declaration === Tr2EffectStateManager.Unknown) return false;

    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.reflectionEffect);
    batch.SetPerObjectData(this.GetPerObjectData__ScreenSize(batches, 10000));
    batch.SetGeometry(this._declaration, this._vertexBuffer, 12, this._indexBuffer, this._indexBuffer.GetDesc().stride);
    batch.SetDrawIndexedInstanced(12 * 3, 1, 0, 0, 0);
    batch.SetRenderingMode(RenderingMode.RM_ALPHA);
    return batches.Commit(batch);
  }

  /**
   * Carbon EveChildCloud2::HasTransparentBatches (cpp:891-894):
   * unconditionally true - the reflection gather always routes the cloud
   * through the transparent leg that feeds GetBatches' type/reason filter.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Carbon's ITr2Renderable GetPerObjectData( accumulator ): the cloud struct
   * filled with screen size 1 (cpp:901).
   *
   * @param {object} accumulator The batch accumulator the record is allocated from.
   * @returns {object|null} The filled record with screen size 1, or null when none could be allocated.
   * @implemented
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    return this.GetPerObjectData__ScreenSize(accumulator, 1);
  }

  /**
   * Carbon's GetPerObjectData( accumulator, screenSize ): allocates and fills the
   * concrete cloud struct (cpp:516).
   *
   * @param {object} accumulator The batch accumulator the record is allocated from.
   * @param {number} screenSize The screen size written into the record.
   * @returns {object|null} The filled record, or null when none could be allocated.
   * @implemented
   * @carbon
   */
  GetPerObjectData__ScreenSize(accumulator, screenSize)
  {
    const record = EveChildCloud2PerObjectData.alloc(accumulator);
    if (!record) return null;
    this.PopulatePerObjectData(record.data, screenSize);
    return record;
  }

  /**
   * Fills Cloud2's native struct (cpp:526-601), including integer bit patterns.
   *
   * @param {object} data The per-object data block to fill.
   * @param {number} [screenSize] The screen size written into the block.
   * @returns {object} The data block.
   * @adapted RawData transposes matrices once.
   *   Noise offsets use CRT rand; zero noise size retains the existing zero guard.
   * @carbon
   */
  PopulatePerObjectData(data, screenSize = 1)
  {
    const w = this.worldTransform;
    data.SetAndTranspose("world", w);
    const projection = Tr2Renderer.GetReversedDepthProjectionTransform(PROJECTION_SCRATCH);
    if (!mat4.invert(INV_SCRATCH, projection)) mat4.copy(INV_SCRATCH, projection);
    data.SetAndTranspose("projectionInv", INV_SCRATCH);
    // Carbon row-vector world * view: world first, so operands reverse.
    mat4.multiply(WV_SCRATCH, Tr2Renderer.GetViewTransform(), w);
    if (!mat4.invert(INV_SCRATCH, WV_SCRATCH)) mat4.copy(INV_SCRATCH, WV_SCRATCH);
    data.SetAndTranspose("worldViewInv", INV_SCRATCH);
    if (!mat4.invert(INV_SCRATCH, w)) mat4.copy(INV_SCRATCH, w);
    vec3.transformMat4(SHIFT_SCRATCH, Tr2Renderer.GetViewPosition(), INV_SCRATCH);
    data.Set("viewPosition", SHIFT_SCRATCH);
    data.SetAndTranspose("lightViewProj", this.lightViewProj);
    LANES4_SCRATCH[0] = Math.max(1, Math.floor(this.lightmapWidth * this.lightmapSizeScale));
    LANES4_SCRATCH[1] = Math.max(1, Math.floor(this.lightmapHeight * this.lightmapSizeScale));
    LANES4_SCRATCH[2] = Math.max(1, Math.floor(this.lightmapDepth * this.lightmapSizeScale));
    LANES4_SCRATCH[3] = this.lightmapDirtyOffset;
    data.Set("lightmapDimensions", LANES4_SCRATCH);
    const noiseSize = this.noiseTextureSize >>> 0;
    LANES4_SCRATCH[0] = noiseSize ? (carbonRandom.crtRand() % (noiseSize)) : 0;
    LANES4_SCRATCH[1] = noiseSize ? (carbonRandom.crtRand() % (noiseSize)) : 0;
    LANES4_SCRATCH[2] = noiseSize;
    LANES4_SCRATCH[3] = noiseSize;
    data.Set("noiseConfig", LANES4_SCRATCH);
    LANES3_SCRATCH[0] = -WV_SCRATCH[2];
    LANES3_SCRATCH[1] = -WV_SCRATCH[6];
    LANES3_SCRATCH[2] = -WV_SCRATCH[10];
    data.Set("viewDirection", LANES3_SCRATCH);
    data.Set("depthSlice0", -WV_SCRATCH[14] - this.depthSlices[0] * WV_SCRATCH[15]);
    data.Set("depthSlice1", -WV_SCRATCH[14] - this.depthSlices[1] * WV_SCRATCH[15]);
    data.Set("depthSlice2", -WV_SCRATCH[14] - this.depthSlices[2] * WV_SCRATCH[15]);
    vec3.negate(SUN_SCRATCH, this.localSunDirection);
    data.Set("sunDirection", SUN_SCRATCH);
    mat4.getScaling(SCALE_SCRATCH, w);
    vec3.scale(SCALE_SCRATCH, SCALE_SCRATCH, 1 / Math.max(SCALE_SCRATCH[0], SCALE_SCRATCH[1], SCALE_SCRATCH[2]));
    data.Set("relativeScaling", SCALE_SCRATCH);
    data.Set("lodFactor", Math.max(0, screenSize / Math.max(1, this.minScreenSize) - 1));
    LANES2_SCRATCH[0] = 2 / this.targetWidth;
    LANES2_SCRATCH[1] = 2 / this.targetHeight;
    data.Set("targetInvSize", LANES2_SCRATCH);
    for (let i = 0; i < 4; i++)
    {
      if (i >= this.lights.length)
      {
        LANES4_SCRATCH[0] = LANES4_SCRATCH[1] = LANES4_SCRATCH[2] = LANES4_SCRATCH[3] = 0;
        data.SetIndex("lights", i * 2, LANES4_SCRATCH);
        data.SetIndex("lights", i * 2 + 1, LANES4_SCRATCH);
        continue;
      }
      const light = this.lights[i];
      light.GetLight(LIGHT_SCRATCH);
      const position = LIGHT_SCRATCH.position, radius = LIGHT_SCRATCH.radius, color = LIGHT_SCRATCH.color;
      LANES4_SCRATCH[0] = position[0];
      LANES4_SCRATCH[1] = position[1];
      LANES4_SCRATCH[2] = position[2];
      LANES4_SCRATCH[3] = radius;
      data.SetIndex("lights", i * 2, LANES4_SCRATCH);
      const innerRadius = radius > 0 ? Math.max(0, Math.min(light.GetLightData().innerRadius / radius, 1)) : 0;
      const boost = radius > 0 ? light.GetBrightnessMultiplier() * (innerRadius * 2 + 1) ** 3 : 0;
      LANES4_SCRATCH[0] = color[0] * boost;
      LANES4_SCRATCH[1] = color[1] * boost;
      LANES4_SCRATCH[2] = color[2] * boost;
      LANES4_SCRATCH[3] = innerRadius;
      data.SetIndex("lights", i * 2 + 1, LANES4_SCRATCH);
    }
    for (let i = 0; i < this.mapOffsets.length; i++)
    {
      const offset = this.mapOffsets[i];
      LANES4_SCRATCH[0] = offset[0];
      LANES4_SCRATCH[1] = offset[1];
      LANES4_SCRATCH[2] = offset[2];
      LANES4_SCRATCH[3] = 0;
      data.SetIndex("mapOffsets", i, LANES4_SCRATCH);
    }
    return data;
  }

  static _vertexDefinition = new Tr2VertexDefinition();
  static _vertices = new Float32Array([
    -0.5,-0.5,0.5, 0.5,-0.5,0.5, 0.5,0.5,0.5, -0.5,0.5,0.5,
    -0.5,-0.5,-0.5, 0.5,-0.5,-0.5, 0.5,0.5,-0.5, -0.5,0.5,-0.5
  ]);
  static _indices = new Uint16Array([0,1,2,2,3,0, 1,5,6,6,2,1, 7,6,5,5,4,7,
    4,0,3,3,7,4, 4,5,1,1,0,4, 3,2,6,6,7,3]);
  static _gray = new Uint8Array([127,127,127,127]);

  /** EntityComponents::ReflectionMode (EveEntity.h:9-15). */
  static ReflectionMode = ReflectionMode;

  /** Tr2VolumerticQuality (ITr2VolumetricRenderable.h:11; Carbon's spelling). */
  static Tr2VolumerticQuality = Tr2VolumerticQuality;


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
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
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

  /**
   * Leaves adding a light to owners that override this native default.
   *
   * @implemented
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#AddLight
   */
  AddLight(_light)
  {
    return ITr2LightOwner.prototype.AddLight.call(this, _light);
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#ClearLights
   */
  ClearLights()
  {
    return ITr2LightOwner.prototype.ClearLights.call(this);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * Override point where a subclass releases the components it published; nothing by default.
   * Carbon: EveEntity::UnRegisterComponents (EveEntity.h:49), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegisterComponents
   */
  UnRegisterComponents()
  {
    return EveEntity.prototype.UnRegisterComponents.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}
