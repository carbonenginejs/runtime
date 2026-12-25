import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2_Blue.cpp
import { IsMatch, BlueList } from "#blue";
import { mat4 } from "#math/mat4";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type, SettingCategory } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { EveEntity } from "../../EveEntity.js";
import { EveBoosterSet2SingleBoosterData } from "./EveBoosterSet2SingleBoosterData.js";
import { EveBoosterSet2Renderable } from "./EveBoosterSet2Renderable.js";
import { EveComponentType } from "../../EntityComponents.js";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { Tr2SuballocatedBufferAllocation } from "../../../core/device/Tr2SuballocatedBuffer/index.js";
import { SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { TR2SHADERMODEL } from "#consts/graphics";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import {
  AddBoosterLights,
  CreateBoosterFlares,
  GenerateBoosterLightPhase,
  MakeBoosterBoxBuffer,
  MakeBoosterStarBuffer
} from "./boosterUtilities.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_TRANSFORM = mat4.create();

/** The booster cylinder's caps (cpp:1092-1093). */
const DEBUG_CAP0 = vec3.fromValues(0, 0, 0);
const DEBUG_CAP1 = vec3.fromValues(0, 0, -1);



/**
 * Owns a hull's booster records and derives from them the glow
 * flares, trails, set bounding sphere and flickering point lights that its
 * renderable instances draw.
 */
@be.define({
  name: "EveBoosterSet2",
  // EveBoosterSet2.h:174-179: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, Tr2DeviceResource, ITr2LightOwner, EveEntity ],
  interfaces: [ INotify, IInitialize, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "physicsUpdate", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinyUpdate", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxSize", be.READ ],
    [ be.ATTR, "warpIntensity", be.READWRITE ],
    [ be.PROP_RO, "boosterBoundingSphereCenter" ],
    [ be.ATTR_INDEX, "boosterBoundingSphereRadius", be.READ, 3, "_boosterBoundingSphere" ],
    [ be.ATTR, "maxVel", be.READWRITE ],
    [ be.ATTR, "trailsSmoothing", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "glowScale", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "glowColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "symHaloScale", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloScaleX", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloScaleY", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "warpGlowColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "warpHaloColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lightOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightFlickerAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightFlickerFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightWarpRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightWarpColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "alwaysOn", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "alwaysOnIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTrailLength", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "flareLodEnabled", be.READWRITE | be.NOTIFY ],
    [ be.ATTR_INDEX, "trailsStaticOffsets0", be.READWRITE | be.PERSIST, 0, "_trailsStaticOffsets" ],
    [ be.ATTR_INDEX, "trailsStaticOffsets1", be.READWRITE | be.PERSIST, 1, "_trailsStaticOffsets" ],
    [ be.ATTR_INDEX, "trailsStaticOffsets2", be.READWRITE | be.PERSIST, 2, "_trailsStaticOffsets" ],
    [ be.ATTR_INDEX, "trailsStaticOffsets3", be.READWRITE | be.PERSIST, 3, "_trailsStaticOffsets" ],
    [ be.ATTR_INDEX, "trailsStaticOffsets4", be.READWRITE | be.PERSIST, 4, "_trailsStaticOffsets" ],
    [ be.ATTR, "instances", be.READ ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectFar", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "glows", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "trails", be.READWRITE | be.PERSIST ],
    [ meta.ATTR, "_singleBoosters", meta.PERSISTONLY ]
  ]
})
export class EveBoosterSet2 extends IInitialize
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_flareLodEnabled (bool) [READWRITE, NOTIFY] */
  @type.boolean
  @meta.ui({
    group: "Fakery"
  })
  flareLodEnabled = true;

  /** m_staticTrailLength (float) [READWRITE, PERSIST, NOTIFY] */



  @type.float32
  @meta.ui({
    group: "Fakery"
  })
  staticTrailLength = 0;

  /**
   * m_trailsStaticOffsets[EVE_MAX_CONTROL_POINT_COUNT] (Vector3[5], private, EveBoosterSet2.h:340): the static trail control
   * offsets. Carbon maps each element under its own name (EveBoosterSet2_Blue.cpp:136-140).
   */
  @type.array({ kind: "vec3" })
  @meta.ui({
    group: "Fakery"
  })
  @meta.ui({
    group: "Fakery"
  })
  @meta.ui({
    group: "Fakery"
  })
  @meta.ui({
    group: "Fakery"
  })
  @meta.ui({
    group: "Fakery"
  })
  _trailsStaticOffsets = [ vec3.create(), vec3.create(), vec3.create(), vec3.create(), vec3.create() ];

  /** m_lightOffset (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lights"
  })
  lightOffset = 0;

  /** m_lightFlickerAmplitude (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lights"
  })
  lightFlickerAmplitude = 0;

  /** m_lightFlickerFrequency (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lights"
  })
  lightFlickerFrequency = 0;

  /** m_lightRadius (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lights"
  })
  lightRadius = 0;

  /** m_lightColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Lights"
  })
  lightColor = vec4.create();

  /** m_lightWarpRadius (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lights"
  })
  lightWarpRadius = 0;

  /** m_lightWarpColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Lights"
  })
  lightWarpColor = vec4.create();

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_alwaysOnIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Fakery"
  })
  alwaysOnIntensity = 1;

  /** m_warpGlowColor (Color) [READWRITE, PERSIST, NOTIFY] */



  @type.color
  @meta.ui({
    group: "Glow"
  })
  warpGlowColor = vec4.create();

  /** m_glowColor (Color) [READWRITE, PERSIST, NOTIFY] */



  @type.color
  @meta.ui({
    group: "Glow"
  })
  glowColor = vec4.create();

  /** m_haloColor (Color) [READWRITE, PERSIST, NOTIFY] */



  @type.color
  @meta.ui({
    group: "Glow"
  })
  haloColor = vec4.create();

  /** m_warpHaloColor (Color) [READWRITE, PERSIST, NOTIFY] */



  @type.color
  @meta.ui({
    group: "Glow"
  })
  warpHaloColor = vec4.create();

  /** m_effectFar (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effectFar = null;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */


  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_boosterRenderables (PEveBoosterSet2RenderableVector) [READ] */
  @type.list("EveBoosterSet2Renderable")
  instances = new BlueList();

  /** m_maxVel (float) [READWRITE] */
  @type.float32
  maxVel = 250;

  /** m_glowScale (float) [READWRITE, PERSIST, NOTIFY] */



  @type.float32
  @meta.ui({
    group: "Glow"
  })
  glowScale = 1;

  /** m_symHaloScale (float) [READWRITE, PERSIST, NOTIFY] */



  @type.float32
  @meta.ui({
    group: "Glow"
  })
  symHaloScale = 1;

  /** m_haloScaleX (float) [READWRITE, PERSIST, NOTIFY] */



  @type.float32
  @meta.ui({
    group: "Glow"
  })
  haloScaleX = 1;

  /** m_haloScaleY (float) [READWRITE, PERSIST, NOTIFY] */



  @type.float32
  @meta.ui({
    group: "Glow"
  })
  haloScaleY = 1;

  /** m_trailsSmoothing (float) [READWRITE, PERSIST] */
  @type.float32
  trailsSmoothing = 10;

  /** m_glows (EveSpriteSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSpriteSet")
  glows = null;

  /** m_maxSize (float) [READ] */
  @type.float32
  maxSize = 0;

  /**
   * m_boosterBoundingSphere (Vector4) [READ]: the boosters' minimum bounding sphere, centre in xyz and radius in w. The radius is
   * exposed as its w (EveBoosterSet2_Blue.cpp:53); the centre through boosterBoundingSphereCenter.
   */
  @type.vec4
  _boosterBoundingSphere = vec4.create();

  /** A view onto _boosterBoundingSphere's xyz, made once; the sphere is written in place and never replaced. */
  _boosterBoundingSphereCenter = this._boosterBoundingSphere.subarray(0, 3);

  /**
   * The centre of the boosters' minimum bounding sphere: the first three floats of _boosterBoundingSphere.
   *
   * @adapted Stands in for Carbon's MAPFLOATARRAYSIZE( "boosterBoundingSphereCenter", m_boosterBoundingSphere, ..., 3 )
   *   (EveBoosterSet2_Blue.cpp:50) as a read-only property over the same floats.
   * @returns {Float32Array} The live view.
   */
  @type.vec3
  get boosterBoundingSphereCenter()
  {
    return this._boosterBoundingSphereCenter;
  }

  /** m_warpIntensity (float) [READWRITE] */
  @type.float32
  warpIntensity = 0;

  /** m_physicsUpdate (bool) [READWRITE, PERSIST] */
  @type.boolean
  physicsUpdate = true;

  /** m_destinyUpdate (bool) [READWRITE, PERSIST] */
  @type.boolean
  destinyUpdate = true;

  /** m_alwaysOn (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Fakery"
  })
  alwaysOn = false;

  /** m_trails (EveTrailsSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveTrailsSet")
  trails = null;

  /**
   * m_singleBoosters (h:284); read by the friend EveBoosterSet2Renderable.
   * Carbon does not map it; it persists here so values carry the boosters,
   * and Initialize derives the flares, bounds and max size from it.
   *
   * @carbon
   */
  @type.object.embed.array("EveBoosterSet2::SingleBoosterData")
  _singleBoosters = [];

  /**
   * m_vertexDeclHandle (h:304)
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer (h:306): the box, as Carbon's constructor makes it (cpp:613).
   *
   * @carbon
   */
  _vertexBuffer = MakeBoosterBoxBuffer();

  /**
   * m_instanceBuffer (h:307): invalid until RebuildInstanceData.
   *
   * @carbon
   */
  _instanceBuffer = new Tr2SuballocatedBufferAllocation();

  /**
   * m_glowsVisible (cpp:682) - starts visible, recomputed by UpdateVisibility.
   *
   * @carbon
   */
  _glowsVisible = true;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveBoosterSet2.h:174-179).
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
   * Carbon's constructor (cpp:583-622). Destruct unregisters it.
   *
   * @adapted Carbon registers with the device here, as the Tr2DeviceResource
   *   base constructor does (Tr2DeviceResource.cpp:10-13). Here the set registers
   *   on use (IsGood at its use site), so one built and never drawn is never
   *   listed and one left unused is released.
   */
  constructor()
  {
    super();
  }

  /**
   * Carbon's destructor (cpp:646-648) is empty; what it releases is its
   * members' and bases': the m_instanceBuffer Allocation destructor frees the
   * shared-buffer range (Tr2SuballocatedBuffer.cpp:184-190) and the
   * Tr2DeviceResource destructor unregisters (Tr2DeviceResource.cpp:15-18).
   * m_vertexBuffer is a shared Tr2ProceduralBuffer handle and owns nothing.
   *
   * Adapted: JavaScript has no deterministic destructor, so the owner calls
   * this explicitly. No owner calls Destruct yet.
   *
   * Carbon: ~EveBoosterSet2 (trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.cpp:646-648).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    if (this._instanceBuffer.IsValid()) this._instanceBuffer._parent.Free(this._instanceBuffer);
  }

  /** Carbon g_eveSpaceObjectTrailsEnabled (cpp:31-32), a registered engine setting: trails update and draw. */
  @be.setting({
    name: "eveSpaceObjectTrailsEnabled",
    category: SettingCategory.TRAILS
  })
  static eveSpaceObjectTrailsEnabled = true;

  /** g_eveSpaceObjectTrailsMinLength (cpp:34-35): below this trail length, in metres, a trail is not drawn. */
  @be.setting({
    name: "eveSpaceObjectTrailsMinLength",
    category: SettingCategory.TRAILS
  })
  static eveSpaceObjectTrailsMinLength = 200;

  /** g_eveSpaceObjectTrailsMinLengthFade (cpp:36-37): the length over which a trail fades in above the minimum. */
  @be.setting({
    name: "eveSpaceObjectTrailsMinLengthFade",
    category: SettingCategory.TRAILS
  })
  static eveSpaceObjectTrailsMinLengthFade = 1000;

  /** g_eveSpaceObjectTrailsMaxLength (cpp:39-40): above this trail length a trail is not drawn. */
  @be.setting({
    name: "eveSpaceObjectTrailsMaxLength",
    category: SettingCategory.TRAILS
  })
  static eveSpaceObjectTrailsMaxLength = 50000;

  /** g_eveSpaceObjectTrailsMaxLengthFade (cpp:41-42): the length over which a trail fades out below the maximum. */
  @be.setting({
    name: "eveSpaceObjectTrailsMaxLengthFade",
    category: SettingCategory.TRAILS
  })
  static eveSpaceObjectTrailsMaxLengthFade = 20000;

  /**
   * Carbon Initialize (cpp:654-658) prepares the device resources.
   *
   * @adapted a set whose boosters arrived as records rather than through Add
   *   derives what Add derives from them: the flares, the bounding sphere and
   *   the max size. Every renderable instance is bound back to this set. Nothing
   *   prepares here: the first use (IsGood) does, so a build that fails or is
   *   never drawn holds no device objects.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    if (this._singleBoosters.length) EveBoosterSet2._DeriveFromBoosters(this);
    for (const renderable of this.instances)
    {
      renderable.SetBoosterSet(this);
    }
    return true;
  }

  /**
   * Carbon EveBoosterSet2::ReleaseResources (cpp:891-895): frees the instance
   * range back to the shared buffer and forgets the vertex declaration.
   *
   * @adapted the allocation's own parent stands in for g_sharedBuffer, since
   *   the shared buffer here is per render context (TriGeometryResAllocations).
   * @carbon
   * @param {number} _storage The storage to release; unused.
   */
  ReleaseResources(_storage)
  {
    if (this._instanceBuffer.IsValid()) this._instanceBuffer._parent.Free(this._instanceBuffer);
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
  }

  /**
   * Carbon EveBoosterSet2::OnPrepareResources (cpp:902-950): the instanced
   * vertex declaration, the box or star by shader model, and the instance
   * buffer.
   *
   * @implemented
   * @carbon
   * @returns {boolean} False when the vertex declaration cannot be made; otherwise true.
   */
  _OnPrepareResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(EveBoosterSet2._BoosterInstancedVertex());
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;

    this._vertexBuffer = Tr2Renderer.GetShaderModel() >= TR2SHADERMODEL.TR2SM_3_0_HI
      ? MakeBoosterBoxBuffer()
      : MakeBoosterStarBuffer();

    this.RebuildInstanceData(Tr2RenderContext_GetMainThreadRenderContext());

    // cpp:945-948
    if (this.trails !== null) this.trails.PrepareResources();
    return true;
  }

  /**
   * Carbon EveBoosterSet2::RebuildInstanceData (cpp:955-985): one 92-byte
   * InstanceVertex per booster (h:221-228) - transform, functionality,
   * wavePhase, atlasIndex0, atlasIndex1. Carbon's Matrix and gl-matrix share
   * the byte layout, so the transform copies straight across.
   *
   * @adapted the allocation's own parent stands in for g_sharedBuffer (see
   *   ReleaseResources), and Allocate returns a new Allocation rather than
   *   filling m_instanceBuffer in place.
   * @carbon
   * @param {Tr2RenderContext} renderContext The render context whose shared buffer receives the instances.
   */
  RebuildInstanceData(renderContext)
  {
    if (this._instanceBuffer.IsValid()) this._instanceBuffer._parent.Free(this._instanceBuffer);

    const boosterCount = this._singleBoosters.length;
    if (!boosterCount) return;

    const vertices = new Float32Array(boosterCount * 23);
    for (let index = 0; index < boosterCount; index++)
    {
      const booster = this._singleBoosters[index];
      const at = index * 23;
      vertices.set(booster.transform, at);
      vertices.set(booster.functionality, at + 16);
      // (float)rand() / (float)RAND_MAX
      vertices[at + 20] = carbonRandom.triFloatRandom01();
      vertices[at + 21] = booster.atlasIndex0;
      vertices[at + 22] = booster.atlasIndex1;
    }

    const allocation = SharedGeometryBuffer(renderContext).Allocate(92, boosterCount, vertices, renderContext);
    if (allocation) this._instanceBuffer = allocation;
  }

  /**
   * Carbon's function-local static s_boosterInstancedVertex (cpp:906-919).
   *
   * @returns {Tr2VertexDefinition} The shared instanced vertex definition, built on first call.
   */
  static _BoosterInstancedVertex()
  {
    if (!EveBoosterSet2._boosterInstancedVertex)
    {
      const vd = new Tr2VertexDefinition();
      vd.Add("FLOAT32_3", "POSITION");
      vd.Add("FLOAT32_2", "TEXCOORD", 0);
      // stream 1
      vd.Add("FLOAT32_4", "TEXCOORD", 1, 1, 1);
      vd.Add("FLOAT32_4", "TEXCOORD", 2, 1, 1);
      vd.Add("FLOAT32_4", "TEXCOORD", 3, 1, 1);
      vd.Add("FLOAT32_4", "TEXCOORD", 4, 1, 1);
      vd.Add("FLOAT32_4", "TEXCOORD", 5, 1, 1);
      vd.Add("FLOAT32_1", "TEXCOORD", 6, 1, 1);
      vd.Add("FLOAT32_2", "TEXCOORD", 7, 1, 1);
      EveBoosterSet2._boosterInstancedVertex = vd;
    }
    return EveBoosterSet2._boosterInstancedVertex;
  }

  static _boosterInstancedVertex = null;

  /**
   * Carbon OnModified (cpp:660-685): a flare member rebuilds the flares, and
   * staticTrailLength respaces the static trail offsets; both only with glows.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (this.glows)
    {
      if (IsMatch(propertyName, "glowScale") || IsMatch(propertyName, "haloScaleX")
        || IsMatch(propertyName, "haloScaleY") || IsMatch(propertyName, "symHaloScale")
        || IsMatch(propertyName, "glowColor") || IsMatch(propertyName, "warpGlowColor")
        || IsMatch(propertyName, "haloColor") || IsMatch(propertyName, "warpHaloColor"))
      {
        this.glows.Clear();
        for (const booster of this._singleBoosters)
        {
          CreateBoosterFlares(this.glows, booster.transform, EveBoosterSet2._GetFlareParams(this));
        }
        this.glows.Rebuild();
      }
      if (IsMatch(propertyName, "staticTrailLength"))
      {
        EveBoosterSet2._UpdateStaticTrailOffsets(this);
      }
    }
    return true;
  }

  /**
   * Resizes the renderable instance list - one instance per ship drawing this
   * booster set - keeping at least one, and rebinds every instance; returns the
   * resulting count.
   *
   * @implemented
   * @carbon
   * @param {number} count The number of instances wanted; at least one is kept.
   * @returns {number} The resulting instance count.
   */
  SetCount(count)
  {
    const requested = Math.trunc(Number(count));
    const target = Number.isFinite(requested) ? Math.max(1, requested) : 1;
    if (this.instances.length > target)
    {
      this.instances.splice(target);
    }
    while (this.instances.length < target)
    {
      const renderable = new EveBoosterSet2Renderable();
      renderable.SetBoosterSet(this);
      this.instances.push(renderable);
    }
    for (const renderable of this.instances)
    {
      renderable.SetBoosterSet(this);
    }
    return this.instances.length;
  }

  /**
   * Carbon EveBoosterSet2::Update (cpp:702-717): updates one renderable instance from the parent's transform, speed,
   * acceleration and rotation, creating the first instance when the set has none.
   *
   * Fix (EveBoosterSet2.cpp:712; Carbon known defect CE-401): Carbon tests `(unsigned)boosterInstance > size`, which
   * admits index == size and reads past the list; the port refuses an index equal to the count too.
   *
   * @adapted fixes Carbon known defect CE-401: an index equal to the count updates nothing.
   * @carbon
   * @param {number} deltaTime Seconds since the last update.
   * @param {number} time The current time, in Blue ticks.
   * @param {mat4} parentMatrix The parent's world transform.
   * @param {number} parentSpeed The parent's speed.
   * @param {vec3} parentAcceleration The parent's acceleration.
   * @param {quat} parentRotation The parent's rotation.
   * @param {number} [boosterInstance=0] The index of the instance to update (h:234).
   * @returns {void}
   */
  Update(deltaTime, time, parentMatrix, parentSpeed, parentAcceleration, parentRotation, boosterInstance = 0)
  {
    if (!this.instances.length)
    {
      this.SetCount(1);
    }
    if ((boosterInstance >>> 0) >= this.instances.length)
    {
      return;
    }
    this.instances[boosterInstance].Update(deltaTime, time, parentMatrix, parentSpeed, parentAcceleration, parentRotation);
  }

  /**
   * Advances every instance's trail spline and then the trail set itself;
   * returns false when no trail set is attached.
   *
   * @adapted
   * @carbon
   * @param {number} deltaTime Seconds since the last update.
   * @param {number} time The current time, in Blue ticks.
   * @returns {boolean} False without a trail set or with trails turned off; otherwise whether any instance updated its trail.
   */
  UpdateTrails(deltaTime, time)
  {
    // cpp:729: trails advance only while the setting is on.
    if (!this.trails || !EveBoosterSet2.eveSpaceObjectTrailsEnabled)
    {
      return false;
    }
    let updated = false;
    for (let i = 0; i < this.instances.length; i++)
    {
      const renderable = this.instances[i];
      updated = renderable.UpdateTrails(deltaTime, time) || updated;
    }
    this.trails.Update(time);
    return updated;
  }

  /**
   * Carbon Clear (cpp:748-767): drops the boosters, their glows and trails and
   * the bounding sphere, and releases the device resources. Carbon leaves the
   * max size as it was.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this._singleBoosters.length = 0;
    if (this.glows !== null) this.glows.Clear();
    if (this.trails !== null) this.trails.Clear();
    vec4.set(this._boosterBoundingSphere, 0, 0, 0, 0);
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon Add (cpp:770-814): records one booster - its light position pushed
   * back along -Z by lightOffset, its light radius from the larger X/Y basis
   * length, a random flicker phase - then creates its flares, its trail when
   * hasTrail (offset back half a unit along the booster axis), and grows the
   * bounding sphere and max size. Throws a TypeError when localMatrix is not
   * sixteen values.
   *
   * @implemented
   * @carbon
   * @param {mat4} localMatrix The booster's transform in the set's space; sixteen values.
   * @param {vec4|null} functionality The booster's functionality values; (0, 1, 1, 1) when missing.
   * @param {boolean} hasTrail Whether the booster gets a trail.
   * @param {number} atlasIndex0 The first texture atlas index.
   * @param {number} atlasIndex1 The second texture atlas index.
   * @param {number} lightScale The light radius multiplier; 1 by default.
   */
  Add(
    localMatrix,
    functionality,
    hasTrail,
    atlasIndex0,
    atlasIndex1,
    lightScale = 1
  )
  {
    if (!localMatrix || localMatrix.length !== 16)
    {
      throw new TypeError("EveBoosterSet2 transforms must contain 16 values");
    }
    const booster = new EveBoosterSet2SingleBoosterData();
    mat4.copy(booster.transform, localMatrix);
    vec4.copy(booster.functionality, functionality ?? EveBoosterSet2._defaultFunctionality);
    vec3.transformMat4(booster.lightPosition, [0, 0, -this.lightOffset], booster.transform);
    const scale = EveBoosterSet2._GetBoosterScale(booster.transform);
    booster.lightRadius = scale * Number(lightScale);
    booster.lightPhase = GenerateBoosterLightPhase();
    booster.atlasIndex0 = Number(atlasIndex0) >>> 0;
    booster.atlasIndex1 = Number(atlasIndex1) >>> 0;
    this._singleBoosters.push(booster);

    if (this.glows)
    {
      CreateBoosterFlares(this.glows, booster.transform, EveBoosterSet2._GetFlareParams(this));
    }
    if (this.trails && hasTrail)
    {
      const offset = mat4.clone(booster.transform);
      offset[12] -= offset[8] * 0.5;
      offset[13] -= offset[9] * 0.5;
      offset[14] -= offset[10] * 0.5;
      this.trails.Add(offset, scale);
    }

    EveBoosterSet2._UpdateBoundingSphere(this, booster.transform.subarray(12, 15));
    if (scale > this.maxSize) this.maxSize = scale;
  }

  /**
   * Re-derives from the booster records what Add derives beside them: the
   * flares (cleared and recreated), the bounding sphere and the max size.
   * The trails keep their own records.
   *
   * @param {EveBoosterSet2} owner The set to derive for.
   */
  static _DeriveFromBoosters(owner)
  {
    if (owner.glows)
    {
      owner.glows.Clear();
      for (const booster of owner._singleBoosters)
      {
        CreateBoosterFlares(owner.glows, booster.transform, EveBoosterSet2._GetFlareParams(owner));
      }
      owner.glows.Rebuild();
    }
    vec4.set(owner._boosterBoundingSphere, 0, 0, 0, 0);
    owner.maxSize = 0;
    for (const booster of owner._singleBoosters)
    {
      EveBoosterSet2._UpdateBoundingSphere(owner, booster.transform.subarray(12, 15));
      owner.maxSize = Math.max(owner.maxSize, EveBoosterSet2._GetBoosterScale(booster.transform));
    }
  }

  /**
   * The larger of a booster transform's X and Y basis lengths (cpp:785).
   *
   * @param {mat4} transform The booster transform.
   * @returns {number} The larger basis length.
   */
  static _GetBoosterScale(transform)
  {
    return Math.max(
      Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]),
      Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6])
    );
  }

  /**
   * Sets the whole flare description in one call: glow and halo scales with
   * their normal and warp colours, plus the always-on flag.
   * Carbon declaration: EveBoosterSet2::SetData (trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.h:240).
   *
   * @implemented
   * @carbon
   * @param {number} glowScale The glow scale.
   * @param {vec4} glowColor The glow colour.
   * @param {vec4} warpGlowColor The glow colour in warp.
   * @param {number} symHaloScale The symmetric halo scale.
   * @param {number} haloScaleX The halo's X scale.
   * @param {number} haloScaleY The halo's Y scale.
   * @param {vec4} haloColor The halo colour.
   * @param {vec4} warpHaloColor The halo colour in warp.
   * @param {boolean} alwaysOn Whether the boosters are always on.
   */
  SetData(
    glowScale,
    glowColor,
    warpGlowColor,
    symHaloScale,
    haloScaleX,
    haloScaleY,
    haloColor,
    warpHaloColor,
    alwaysOn
  )
  {
    this.glowScale = Number(glowScale);
    vec4.copy(this.glowColor, glowColor);
    vec4.copy(this.warpGlowColor, warpGlowColor);
    this.symHaloScale = Number(symHaloScale);
    this.haloScaleX = Number(haloScaleX);
    this.haloScaleY = Number(haloScaleY);
    vec4.copy(this.haloColor, haloColor);
    vec4.copy(this.warpHaloColor, warpHaloColor);
    this.alwaysOn = !!alwaysOn;
  }

  /**
   * Sets the whole booster point-light description in one call: light offset,
   * flicker amplitude and frequency, and the normal and warp radius and colour.
   *
   * @implemented
   * @carbon
   * @param {number} offset How far the light sits back along the booster's -Z axis.
   * @param {number} flickerAmplitude The flicker amplitude.
   * @param {number} flickerFrequency The flicker frequency.
   * @param {number} radius The light radius.
   * @param {vec4} color The light colour.
   * @param {number} warpRadius The light radius in warp.
   * @param {vec4} warpColor The light colour in warp.
   */
  SetLightData(offset, flickerAmplitude, flickerFrequency, radius, color, warpRadius, warpColor)
  {
    this.lightOffset = Number(offset);
    this.lightFlickerAmplitude = Number(flickerAmplitude);
    this.lightFlickerFrequency = Number(flickerFrequency);
    this.lightRadius = Number(radius);
    vec4.copy(this.lightColor, color);
    this.lightWarpRadius = Number(warpRadius);
    vec4.copy(this.lightWarpColor, warpColor);
  }

  /**
   * Sets the near and far booster effects; the renderable's boosterHighLod flag
   * picks between them at draw time.
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} effect The near effect.
   * @param {Tr2Effect|null} effectFar The far effect.
   */
  SetEffect(effect, effectFar)
  {
    this.effect = effect ?? null;
    this.effectFar = effectFar ?? null;
  }

  /**
   * Attaches the sprite set that the per-booster flares are added to; without
   * one no flares are created.
   *
   * @implemented
   * @carbon
   * @param {EveSpriteSet|null} glow The sprite set, or null.
   */
  SetGlow(glow)
  {
    this.glows = glow ?? null;
  }

  /**
   * Attaches the trails set that per-booster trails are added to; without one no
   * trails are created.
   *
   * @implemented
   * @carbon
   * @param {EveTrailsSet|null} trail The trails set, or null.
   */
  SetTrail(trail)
  {
    this.trails = trail ?? null;
  }

  /**
   * Carbon's GetBoosterIntensity(): the mean intensity across every renderable
   * instance; zero when the set has none (EveBoosterSet2.cpp:1048).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetBoosterIntensity()
  {
    let intensity = 0;
    const oneOverCount = 1 / this.instances.length;
    for (const renderable of this.instances)
    {
      intensity += renderable.GetIntensity() * oneOverCount;
    }
    return intensity;
  }

  /**
   * Carbon's GetBoosterIntensity( int index ): one renderable instance's
   * intensity, zero when the index is out of range (EveBoosterSet2.cpp:1067).
   *
   * @implemented
   * @param {number} index Renderable instance index.
   * @returns {number}
   * @carbon
   */
  GetBoosterIntensity__Index(index)
  {
    const renderable = this.instances[index >>> 0];
    return renderable ? renderable.GetIntensity() : 0;
  }

  /**
   * Carbon EveBoosterSet2::RenderDebugInfo (cpp:1082-1108). Carbon declares no
   * GetDebugOptions and tests no option: the owning ship calls this directly
   * (EveShip2.cpp:219).
   *
   * Per renderable instance: a lit unit cylinder from the origin to -Z for
   * every booster, under the booster's transform then the instance's parent
   * transform, owned by the set with the booster's index as the area; the
   * instance's trails box, untransformed; then the glow sprite set's own debug
   * drawing at the instance's parent transform, with no bones.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    for (const renderable of this.instances)
    {
      for (let j = 0; j < this._singleBoosters.length; ++j)
      {
        // Carbon (row-vector): m_singleBoosters[j].transform * m_parentTransform.
        const transform = mat4.multiply(DEBUG_TRANSFORM, renderable.GetParentTransform(), this._singleBoosters[j].transform);
        renderer.DrawCylinder__TransformCaps(
          Tr2DebugObjectReference.create__ObjectArea(this, j),
          transform,
          DEBUG_CAP0,
          DEBUG_CAP1,
          1.0,
          8,
          ITr2DebugRenderer2.Effect.Lit,
          Tr2DebugColor.create__Uint32ZFail(0x88ffff00, 0x22ffff00));
      }

      // trails box
      renderer.DrawBox__MinMax(
        Tr2DebugObjectReference.create__Object(this),
        renderable.trailsBoundsMin,
        renderable.trailsBoundsMax,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff00ffff));

      if (this.glows)
      {
        this.glows.RenderDebugInfo(renderer, renderable.GetParentTransform(), null, 0);
      }
    }
  }

  /**
   * The union of every renderable's world bounding sphere. Carbon has no
   * set-level equivalent (each renderable answers for itself); `out` is
   * required so a caller can keep its own scratch. An empty set leaves `out`
   * empty (sph3 radius -1) rather than reporting a zero-radius sphere at the
   * origin.
   *
   * @adapted Carbon EveBoosterSet2.cpp:1115–1124 aggregates renderable spheres; JS writes the result to the caller's
   *   output array.
   * @carbon
   * @param {vec4} out Receives the sphere as (x, y, z, radius).
   * @returns {vec4} out
   */
  GetBoundingSphere(out)
  {
    sph3.empty(out);
    for (const renderable of this.instances)
    {
      renderable.GetBoundingSphere(EveBoosterSet2._sphereScratch);
      sph3.union(out, out, EveBoosterSet2._sphereScratch);
    }
    return out;
  }

  /**
   * The derived runtime boosters as deep copies - transform, functionality,
   * light position, radius and phase, and atlas indices - safe for an
   * adapter to keep.
   *
   * @adapted
   * @returns {Array<object>} One copied record per booster.
   */
  GetBoosterData()
  {
    return this._singleBoosters.map(booster => ({
      transform: mat4.clone(booster.transform),
      functionality: vec4.clone(booster.functionality),
      lightPosition: vec3.clone(booster.lightPosition),
      lightRadius: booster.lightRadius,
      lightPhase: booster.lightPhase,
      atlasIndex0: booster.atlasIndex0,
      atlasIndex1: booster.atlasIndex1
    }));
  }

  /**
   * Carbon EveBoosterSet2::UpdateVisibility (EveBoosterSet2.cpp:988-1009): a display gate, then per-renderable LOD,
   * then ONE glow test - the loop breaks on the first renderable whose glow sprite set is on screen, so
   * m_glowsVisible is a whole-set flag, not per booster. Booster glows are placed by each renderable's parent
   * transform (its locator), not a bone, so no bone palette is passed (cpp:1001).
   *
   * @adapted returns m_glowsVisible; Carbon returns void.
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @returns {boolean} whether a glow is on screen
   * @carbon
   */
  UpdateVisibility(updateContext)
  {
    this._glowsVisible = false;
    if (this.display)
    {
      // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Its renderables draw from the buffers preparing builds.
      this.IsGood();
      for (let i = 0; i < this.instances.length; i++)
      {
        const renderable = this.instances[i];
        renderable.UpdateVisibility(updateContext);
      }
      if (this.glows)
      {
        for (let i = 0; i < this.instances.length; i++)
        {
          const renderable = this.instances[i];
          if (this.glows.UpdateVisibility(updateContext, renderable.GetParentTransform(), null, 0))
          {
            this._glowsVisible = true;
            break;
          }
        }
      }
    }
    return this._glowsVisible;
  }

  /**
   * Carbon EveBoosterSet2::RegisterWithQuadRenderer (EveBoosterSet2.cpp:1132-1138): registers the glow sprites.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.glows)
    {
      this.glows.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveBoosterSet2::AddToQuadRenderer (EveBoosterSet2.cpp:1147-1160): one glow per booster instance, at its
   * own parent transform and intensity, while the glows are on screen and the instance passed flare LOD (or flare
   * LOD is off). Carbon does not read world: each instance carries its own transform.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer
   * @param {mat4} _world - the parent's world transform
   * @carbon
   */
  AddToQuadRenderer(quadRenderer, _world)
  {
    if (!this.glows || !this._glowsVisible || !this.display)
    {
      return;
    }

    for (let i = 0; i < this.instances.length; i++)
    {
      const renderable = this.instances[i];
      if (renderable.boostersVisible || !this.flareLodEnabled)
      {
        this.glows.AddBoosterGlowToQuadRenderer(quadRenderer, renderable.GetParentTransform(), renderable.overallIntensity, this.warpIntensity);
      }
    }
  }

  /**
   * Carbon EveBoosterSet2::GetRenderables (cpp:1130-1145): gated on display
   * AND on the set owning an effect, then delegated to each renderable's own
   * visibility.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the visible renderables are appended to.
   * @returns {Array} out
   */
  GetRenderables(out)
  {
    if (!this.display || !this.effect)
    {
      return out;
    }
    for (let i = 0; i < this.instances.length; i++)
    {
      const renderable = this.instances[i];
      renderable.GetRenderables(out);
    }
    return out;
  }

  /**
   * Carbon EveBoosterSet2::RegisterComponents (cpp:1272-1279): unconditional
   * LightOwner leaf self-registration.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Carbon EveBoosterSet2::GetLights (cpp:1287-1319): NO display gate
   * (registration is unconditional too) - the effective gates are both light
   * radii <= 0 (cpp:1289) and per-renderable overallIntensity <= 0
   * (cpp:1296). Per renderable: warp blend of radius factor and color
   * (clamped warpIntensity, cpp:1301-1304 - the COLOR blend itself is
   * unclamped 4-component lerp); per single booster: the shared 128-entry
   * random noise table drives a flicker of 1 +/- amplitude around the
   * interpolated noise (cpp:1308-1312), and AddPointLight submits the
   * booster light position under the renderable's parent transform
   * (TransformCoord - single matrix, no composition) with radius *
   * radiusFactor and color * flicker (the 3-arg overload: innerRadius 0,
   * FLAG_DEFAULT - manager-side).
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @adapted
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    if (this.lightRadius <= 0 && this.lightWarpRadius <= 0)
    {
      return;
    }

    const time = Tr2Renderer.GetAnimationTime();
    // Carbon EveBoosterSet2.cpp:1186: radii deliberately UNSCALED here (the
    // child booster set pre-multiplies by its parent scale; this class does
    // not - do not unify).
    const params = {
      lightRadius: this.lightRadius,
      lightColor: this.lightColor,
      lightWarpRadius: this.lightWarpRadius,
      lightWarpColor: this.lightWarpColor,
      lightFlickerAmplitude: this.lightFlickerAmplitude,
      lightFlickerFrequency: this.lightFlickerFrequency
    };

    for (const renderable of this.instances)
    {
      if (renderable.overallIntensity <= 0)
      {
        continue;
      }
      const transform = renderable.GetParentTransform();
      AddBoosterLights(
        lightManager, this._singleBoosters, transform,
        renderable.overallIntensity, this.warpIntensity, params, time);
    }
  }

  /**
   * The flare parameters CreateBoosterFlares consumes, in Carbon's
   * EveBoosterFlareParams shape (EveBoosterSet2.cpp:739-742).
   *
   * @carbon
   * @param {EveBoosterSet2} owner The set to read.
   * @returns {object} The flare parameters.
   */
  static _GetFlareParams(owner)
  {
    return {
      warpGlowColor: owner.warpGlowColor,
      glowScale: owner.glowScale,
      glowColor: owner.glowColor,
      haloScaleX: owner.haloScaleX,
      haloScaleY: owner.haloScaleY,
      symHaloScale: owner.symHaloScale,
      haloColor: owner.haloColor,
      warpHaloColor: owner.warpHaloColor
    };
  }

  /**
   * Grows the set bounding sphere just far enough to include one booster
   * position, leaving it unchanged when the position already falls inside.
   *
   * @param {EveBoosterSet2} owner The set whose sphere grows.
   * @param {vec3} position The booster position.
   */
  static _UpdateBoundingSphere(owner, position)
  {
    const sphere = owner._boosterBoundingSphere;
    const delta = vec3.subtract(vec3.create(), position, sphere);
    const distance = vec3.length(delta);
    const radius = sphere[3];
    if (distance * distance <= radius * radius + 1e-4 || !distance)
    {
      return;
    }
    // vec3 on the vec4 updates its xyz in place and leaves the radius in w.
    vec3.scaleAndAdd(sphere, sphere, delta, 0.5 * (1 - radius / distance));
    sphere[3] = 0.5 * (radius + distance);
  }

  /**
   * Redistributes the five static trail control offsets evenly backwards along
   * -Z across staticTrailLength.
   *
   * @param {EveBoosterSet2} owner The set whose offsets are respaced.
   */
  static _UpdateStaticTrailOffsets(owner)
  {
    const step = owner.staticTrailLength / 4;
    const offsets = owner._trailsStaticOffsets;
    for (let index = 0; index < offsets.length; index++)
    {
      vec3.set(offsets[index], 0, 0, -step * index);
    }
  }

  static _sphereScratch = sph3.create();

  static _defaultFunctionality = [0, 1, 1, 1];

  /** @carbon */
  static Shape = Object.freeze({
    STAR: 0,
    BOX: 1,
    SHAPE_COUNT: 2
  });

  /**
   * Carbon EveBoosterSet2::SingleBoosterData (private, EveBoosterSet2.h:274-283).
   *
   * @carbon
   */
  static SingleBoosterData = EveBoosterSet2SingleBoosterData;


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

// EveBoosterSet2_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
