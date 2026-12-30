import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet_Blue.cpp
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { EveEntity } from "../EveEntity.js";
import { EveComponentType } from "../EntityComponents.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
//
// The attachment-side booster family (EveBoosterSet2 + renderable + trails)
// lives in eve/attachment/booster/; both sides share
// eve/attachment/booster/boosterUtilities.js.
import { mat4 } from "#math/mat4";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { sph3 } from "#math/sph3";
import { meta, type } from "#schema";
import { IsMatch } from "#blue";
import { TriBatchType } from "#consts/graphics";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveChildBoosterSetSingleBoosterData } from "./EveChildBoosterSetSingleBoosterData.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";
import {
  AddBoosterLights,
  CreateBoosterFlares,
  GenerateBoosterLightPhase,
  MakeChildBoosterBoxBuffer,
  PadBoosterBoundingSphere
} from "../attachment/booster/boosterUtilities.js";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/index.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { Tr2RingBuffer, Tr2RingBufferOffsets } from "../../core/device/Tr2RingBuffer/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";

// Tr2ChildBoosterInstanceData (Tr2RingBuffer.h:19-26): Float4x3 transform
// (COLUMN-stride rows), intensity, wavePhase, atlasIndex0, atlasIndex1 -
// 64 bytes, 16 four-byte lanes per instance.
export const CHILD_BOOSTER_INSTANCE_STRIDE = 16;

const SPHERE_SCRATCH = vec4.create();

const POSITION_SCRATCH = vec3.create();

const DEBUG_TRANSFORM = mat4.create();

const DEBUG_CAP0 = vec3.fromValues(0, 0, 0);

const DEBUG_CAP1 = vec3.fromValues(0, 0, -1);


/**
 * The child-graph booster set: instanced booster geometry, the lensflare
 * sprite set at each exhaust point, and the flickering point lights.
 * Placement comes entirely from Add() matrices. Carbon keeps the resulting
 * booster records private; they persist here, and Initialize derives the
 * flares, bounds and max size from them.
 *
 * RENDERING SEAM: Carbon draws through the Tr2ChildBoosterInstanceData ring
 * buffer (global "ChildBoosterSetInstances", GPU buffer
 * "ChildBoosterSetInstanceBuffer", EveSpaceScene.cpp:261-262) - the AL
 * backend's lane. The CPU half packs the instance rows every async update;
 * without an installed ring buffer the frame offset stays INVALID and
 * GetBatches produces nothing, which is Carbon's own no-draw path for an
 * invalid offset (EveChildBoosterSet.cpp:478).
 */
@be.define({
  name: "EveChildBoosterSet",
  // EveChildBoosterSet.h:78-86: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, IInitialize, INotify, Tr2DeviceResource, ITr2LightOwner, EveEntity, ITr2Renderable, ITr2ControllerOwner, ITr2DebugRenderable ],
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, INotify, IInitialize, ITr2LightOwner, EveEntity, ITr2Renderable, ITr2ControllerOwner ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxSize", be.READ ],
    [ be.ATTR, "warpIntensity", be.READWRITE ],
    [ be.ATTR, "thrust", be.READWRITE ],
    [ be.PROP_RO, "boosterBoundingSphereCenter" ],
    [ be.ATTR_INDEX, "boosterBoundingSphereRadius", be.READ, 3, "_boosterBoundingSphere" ],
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
    [ be.ATTR, "driveName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "flareLodEnabled", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectFar", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "glows", be.READWRITE | be.PERSIST ],
    [ meta.ATTR, "_singleBoosters", meta.PERSISTONLY ]
  ]
})
export class EveChildBoosterSet extends EveSpaceObjectChild
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** @carbon */
  static DEFAULT_DRIVE_NAME = "ThrustMain";

  /** @carbon */
  static WARP_DRIVE_NAME = "WarpState";

  /** @carbon */
  static DEFAULT_EFFECT_PATH = "res:/Graphics/Effect/Managed/Space/Booster/ChildBoosterVolumetric.fx";


  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** The biggest booster size of this set; runtime-derived. */
  @type.float32
  maxSize = 0;

  /** The warp factor of the ship; runtime toggle, not persisted. */
  @type.float32
  warpIntensity = 0;

  /** The thrust of the ship; runtime toggle, not persisted. */
  @type.float32
  thrust = 0;



  /** m_glowScale (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Glow"
  })
  glowScale = 1;



  /** m_glowColor (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.vec4
  @meta.ui({
    group: "Glow"
  })
  glowColor = vec4.create();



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



  /** m_haloColor (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.vec4
  @meta.ui({
    group: "Glow"
  })
  haloColor = vec4.create();



  /** m_warpGlowColor (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.vec4
  @meta.ui({
    group: "Glow"
  })
  warpGlowColor = vec4.create();



  /** m_warpHaloColor (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.vec4
  @meta.ui({
    group: "Glow"
  })
  warpHaloColor = vec4.create();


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
  @type.vec4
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
  @type.vec4
  @meta.ui({
    group: "Lights"
  })
  lightWarpColor = vec4.create();

  /** Controller name the booster observes for the thrust value. */
  @type.string
  driveName = EveChildBoosterSet.DEFAULT_DRIVE_NAME;

  /** When false the flares draw even at booster-LOD distances. */
  @type.boolean
  @meta.ui({
    group: "Fakery"
  })
  flareLodEnabled = true;


  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;


  /** m_effectFar (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effectFar = null;

  /** Sprite set rendering the glows on the boosters. */
  @type.object.ref("EveSpriteSet")
  glows = null;

  /**
   * m_singleBoosters (h:180). Carbon does not map it; it persists here so
   * values carry the boosters, and Initialize derives the flares, bounds and
   * max size from it.
   *
   * @carbon
   */
  @type.object.embed.array("EveChildBoosterSet::SingleBoosterData")
  _singleBoosters = [];

  /**
   * m_boosterBoundingSphere (Vector4, private, h:187): the exact exhaust-point bounding sphere (positions only; padded in
   * GetBoundingSphere), centre in xyz and radius in w. BoundingSphereInitialize zeroes it, so the origin is always inside
   * (cpp:57,155). The radius is exposed as its w (EveChildBoosterSet_Blue.cpp:36); the centre through boosterBoundingSphereCenter.
   */
  @type.vec4
  _boosterBoundingSphere = vec4.create();

  /** A view onto _boosterBoundingSphere's xyz, made once; the sphere is written in place and never replaced. */
  _boosterBoundingSphereCenter = this._boosterBoundingSphere.subarray(0, 3);

  /**
   * The centre of the boosters' minimum bounding sphere: the first three floats of _boosterBoundingSphere.
   *
   * @adapted Stands in for Carbon's MAPFLOATARRAYSIZE( "boosterBoundingSphereCenter", m_boosterBoundingSphere, ..., 3 )
   *   (EveChildBoosterSet_Blue.cpp:33) as a read-only property over the same floats.
   * @returns {Float32Array} The live view.
   */
  @type.vec3
  get boosterBoundingSphereCenter()
  {
    return this._boosterBoundingSphereCenter;
  }

  /** m_ringBufferData (h:227): the packed Tr2ChildBoosterInstanceData rows (cpp:107-117). @carbon */
  _instanceData = new Float32Array(0);

  /** A Uint32Array view over _instanceData's buffer, for the packed integer fields. */
  _instanceDataU32 = new Uint32Array(0);

  /** The number of rows in _instanceData. */
  _instanceCount = 0;

  /** m_ringBufferOffsets (h:226): where this frame's rows are in the shared ring. @carbon */
  _ringBufferOffsets = new Tr2RingBufferOffsets();

  /** @carbon */
  _parentTransform = mat4.create();

  /** @carbon */
  _parentScale = 1;

  /** @carbon */
  _boosterHighLod = false;

  /** @carbon */
  _boostersVisible = false;

  /** @carbon */
  _glowsVisible = true;

  /** @carbon */
  _isVisible = false;

  /** @carbon */
  _hasUpdated = false;

  /**
   * m_vertexDeclHandle: the box's declaration, made by OnPrepareResources.
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer (h:196): the shared box, as Carbon's constructor makes it (cpp:48).
   *
   * @carbon
   */
  _vertexBuffer = MakeChildBoosterBoxBuffer();

  /**
   * m_parentMirrored (h:231): the parent transform flips winding, so the reversed quad indices draw.
   *
   * @carbon
   */
  _parentMirrored = false;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildBoosterSet.h:78-86).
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
   * Carbon Initialize (cpp:72-76) prepares the device resources.
   *
   * @returns {boolean} Always true.
   * @adapted derives bounds and max size from booster records. Current SOF values carry the flares.
   *   Older ready-made records with an empty glow set still need them rebuilt.
   *   Only a prepared set prepares again. First use prepares an unused set.
   * @carbon
   */
  Initialize()
  {
    if (this._singleBoosters.length) this._DeriveFromBoosters();
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    return true;
  }

  /**
   * Re-derives the flares, bounding sphere and max size from the booster records.
   */
  _DeriveFromBoosters()
  {
    // EveChildBoosterSet.cpp:173-181 creates each flare in Add. SOF values already carry
    // those sprites. Older ready-made values can still contain boosters with an empty glow set.
    if (this.glows && this.glows.GetSprites().length === 0)
    {
      this.glows.Clear();
      const singleBoosters = this._singleBoosters;
      for (let i = 0; i < singleBoosters.length; i++)
      {
        const booster = singleBoosters[i];
        CreateBoosterFlares(this.glows, booster.transform, this._GetFlareParams());
      }
      this.glows.Rebuild();
    }
    // BoundingSphereInitialize (BoundingSphere.cpp:9-12).
    vec4.set(this._boosterBoundingSphere, 0, 0, 0, 0);
    this.maxSize = 0;
    const singleBoosters = this._singleBoosters;
    for (let i = 0; i < singleBoosters.length; i++)
    {
      const booster = singleBoosters[i];
      const transform = booster.transform;
      sph3.boundingSphereUpdateCarbon(this._boosterBoundingSphere, mat4.getTranslation(POSITION_SCRATCH, transform));
      this.maxSize = Math.max(this.maxSize, Math.max(
        Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]),
        Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6])));
    }
  }

  /**
   * Carbon OnPrepareResources (cpp:267-286): the box's one-position vertex declaration.
   *
   * @returns {boolean} True when the vertex declaration handle is known.
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(EveChildBoosterSet._BoosterVertex());
    return this._vertexDeclHandle !== Tr2EffectStateManager.Unknown;
  }

  /**
   * Carbon ReleaseResources (cpp:258-261): forget the declaration.
   *
   * @param {number} _storage The TriStorage being released; unused.
   * @implemented
   * @carbon
   */
  ReleaseResources(_storage)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
  }

  /**
   * Carbon's function-local static s_boosterVertex (cpp:271-276).
   *
   * @returns {Tr2VertexDefinition} The shared one-position vertex definition, created on first use.
   */
  static _BoosterVertex()
  {
    if (!EveChildBoosterSet._boosterVertex)
    {
      const vd = new Tr2VertexDefinition();
      vd.Add("FLOAT32_3", "POSITION");
      EveChildBoosterSet._boosterVertex = vd;
    }
    return EveChildBoosterSet._boosterVertex;
  }

  static _boosterVertex = null;

  /**
   * Carbon EveChildBoosterSet::OnModified (cpp:77-93): rebuilds the flares when
   * a glow or halo field changes; other members (flareLodEnabled) rebuild
   * nothing.
   *
   * @param {*} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (this.glows && (IsMatch(value, "glowScale") || IsMatch(value, "haloScaleX") || IsMatch(value, "haloScaleY")
      || IsMatch(value, "symHaloScale") || IsMatch(value, "glowColor") || IsMatch(value, "warpGlowColor")
      || IsMatch(value, "haloColor") || IsMatch(value, "warpHaloColor")))
    {
      this.glows.Clear();
      const singleBoosters = this._singleBoosters;
      for (let i = 0; i < singleBoosters.length; i++)
      {
        const booster = singleBoosters[i];
        CreateBoosterFlares(this.glows, booster.transform, this._GetFlareParams());
      }
      this.glows.Rebuild();
    }
    return true;
  }

  /**
   * Collects this booster's glow and halo settings for flare creation.
   *
   * @returns {object} The glow and halo scales and colors used to create flares.
   * @carbon
   */
  _GetFlareParams()
  {
    return {
      warpGlowColor: this.warpGlowColor,
      glowScale: this.glowScale,
      glowColor: this.glowColor,
      haloScaleX: this.haloScaleX,
      haloScaleY: this.haloScaleY,
      symHaloScale: this.symHaloScale,
      haloColor: this.haloColor,
      warpHaloColor: this.warpHaloColor
    };
  }

  /**
   * The packed instance rows and their lane count.
   *
   * @returns {{data: Float32Array, count: number, stride: number}} The packed rows, the instance count and the floats
   *   per row.
   */
  GetInstanceBufferData()
  {
    return {
      data: this._instanceData.subarray(0, this._instanceCount * CHILD_BOOSTER_INSTANCE_STRIDE),
      count: this._instanceCount,
      stride: CHILD_BOOSTER_INSTANCE_STRIDE
    };
  }

  /**
   * Async update (Carbon cpp:101-131): packs the visible instance rows
   * (Float4x3 COLUMN-stride transform + intensity + wavePhase + atlas
   * indices), uploads them into the shared ring, and caches the
   * parent transform and its largest-axis scale.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} params EveChildUpdateParams; supplies visibility and the parent transform.
   * @adapted the rows are packed into one float array, which the ring takes whole, instead of a vector of structs.
   * @carbon
   */
  UpdateAsyncronous(_updateContext, params)
  {
    // Carbon cpp:104.
    this._ringBufferOffsets.AdvanceFrame();

    if (params.isVisible)
    {
      const lanes = this._singleBoosters.length * CHILD_BOOSTER_INSTANCE_STRIDE;
      if (this._instanceData.length < lanes)
      {
        this._instanceData = new Float32Array(lanes);
        this._instanceDataU32 = new Uint32Array(this._instanceData.buffer);
      }
      let lane = 0;
      const singleBoosters = this._singleBoosters;
      for (let i = 0; i < singleBoosters.length; i++)
      {
        const booster = singleBoosters[i];
        const transform = booster.transform;
        // Float4x3 rows are the transpose's rows: (m0 m4 m8 m12) ...
        this._instanceData[lane + 0] = transform[0];
        this._instanceData[lane + 1] = transform[4];
        this._instanceData[lane + 2] = transform[8];
        this._instanceData[lane + 3] = transform[12];
        this._instanceData[lane + 4] = transform[1];
        this._instanceData[lane + 5] = transform[5];
        this._instanceData[lane + 6] = transform[9];
        this._instanceData[lane + 7] = transform[13];
        this._instanceData[lane + 8] = transform[2];
        this._instanceData[lane + 9] = transform[6];
        this._instanceData[lane + 10] = transform[10];
        this._instanceData[lane + 11] = transform[14];
        this._instanceData[lane + 12] = this.thrust;
        this._instanceData[lane + 13] = booster.wavePhase;
        this._instanceDataU32[lane + 14] = booster.atlasIndex0;
        this._instanceDataU32[lane + 15] = booster.atlasIndex1;
        lane += CHILD_BOOSTER_INSTANCE_STRIDE;
      }
      this._instanceCount = this._singleBoosters.length;

      // Carbon cpp:119.
      const ring = Tr2RingBuffer.GetInstance("Tr2ChildBoosterInstanceData", 64, Tr2RenderContext_GetMainThreadRenderContext());
      this._ringBufferOffsets.UploadTransforms(ring, this.GetInstanceBufferData().data, this._instanceCount);
    }

    mat4.copy(this._parentTransform, params.localToWorldTransform);
    // cpp:123. Carbon IsMirrored (Utilities/MatrixUtils.cpp:28-31): Determinant( m ) < 0; a transpose keeps it.
    this._parentMirrored = mat4.determinant(this._parentTransform) < 0;

    // Scale with the highest axis factor - single sqrt of the max squared
    // basis-row length (Carbon cpp:123-128; keep the shape).
    const scaleXSq = this._parentTransform[0] ** 2 + this._parentTransform[1] ** 2 + this._parentTransform[2] ** 2;
    const scaleYSq = this._parentTransform[4] ** 2 + this._parentTransform[5] ** 2 + this._parentTransform[6] ** 2;
    const scaleZSq = this._parentTransform[8] ** 2 + this._parentTransform[9] ** 2 + this._parentTransform[10] ** 2;
    this._parentScale = Math.sqrt(Math.max(scaleXSq, scaleYSq, scaleZSq));

    this._hasUpdated = true;
  }

  /**
   * Clears every booster, the glows and the bounds (Carbon cpp:142-157).
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this._singleBoosters.length = 0;
    if (this.glows) this.glows.Clear();
    this.maxSize = 0;
    // BoundingSphereInitialize (BoundingSphere.cpp:9-12).
    vec4.set(this._boosterBoundingSphere, 0, 0, 0, 0);
    this._instanceCount = 0;
    // cpp:158 - also release the resources.
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Adds one exhaust point (Carbon cpp:160-192): light position pushed back
   * along -Z by lightOffset THROUGH the local matrix, radius from the larger
   * XY basis scale, a random flicker phase and wave phase, flares when a
   * glow set exists, and bounds/max-size growth. SetLightData and SetGlow
   * must run before Add - SOF respects that order.
   *
   * @param {mat4} localMatrix The booster's local transform.
   * @param {number} atlasIndex0 First texture atlas index, stored as an unsigned 32-bit value.
   * @param {number} atlasIndex1 Second texture atlas index, stored as an unsigned 32-bit value.
   * @param {number} [lightScale] Multiplier on the light radius taken from the transform scale.
   * @implemented
   * @carbon
   */
  Add(localMatrix, atlasIndex0, atlasIndex1, lightScale = 1)
  {
    this._AddSingleBooster(localMatrix, atlasIndex0, atlasIndex1, lightScale);
  }

  /**
   * Stores one booster transform and its light data, creates flares and extends
   * the bounds.
   *
   * @param {mat4} localMatrix The booster's local transform, copied into the record.
   * @param {number} atlasIndex0 First texture atlas index, stored as an unsigned 32-bit value.
   * @param {number} atlasIndex1 Second texture atlas index, stored as an unsigned 32-bit value.
   * @param {number} lightScale Multiplier on the light radius taken from the transform scale.
   */
  _AddSingleBooster(localMatrix, atlasIndex0, atlasIndex1, lightScale)
  {
    const booster = new EveChildBoosterSetSingleBoosterData();
    mat4.copy(booster.transform, localMatrix);
    const transform = booster.transform;
    const scale = Math.max(
      Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]),
      Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6])
    );
    vec3.transformMat4(booster.lightPosition, [ 0, 0, -this.lightOffset ], transform);
    booster.lightRadius = scale * Number(lightScale);
    booster.lightPhase = GenerateBoosterLightPhase();
    booster.atlasIndex0 = Number(atlasIndex0) >>> 0;
    booster.atlasIndex1 = Number(atlasIndex1) >>> 0;
    booster.wavePhase = carbonRandom.triFloatRandom01();
    this._singleBoosters.push(booster);

    if (this.glows)
    {
      CreateBoosterFlares(this.glows, booster.transform, this._GetFlareParams());
    }

    // Exact positions only - the exhaust size padding happens in
    // GetBoundingSphere (Carbon's warning comment, cpp:183-186).
    sph3.boundingSphereUpdateCarbon(this._boosterBoundingSphere, mat4.getTranslation(POSITION_SCRATCH, transform));

    if (scale > this.maxSize)
    {
      this.maxSize = scale;
    }
  }

  /**
   * Sets the whole flare description in one call (Carbon cpp:198-216).
   * Carbon declaration: EveChildBoosterSet::SetData (trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet.h:139).
   *
   * @param {number} glowScale Glow sprite scale.
   * @param {vec4} glowColor Glow color, copied.
   * @param {vec4} warpGlowColor Glow color during warp, copied.
   * @param {number} symHaloScale Symmetric halo scale.
   * @param {number} haloScaleX Halo scale along X.
   * @param {number} haloScaleY Halo scale along Y.
   * @param {vec4} haloColor Halo color, copied.
   * @param {vec4} warpHaloColor Halo color during warp, copied.
   * @implemented
   * @carbon
   */
  SetData(glowScale, glowColor, warpGlowColor, symHaloScale, haloScaleX, haloScaleY, haloColor, warpHaloColor)
  {
    this.glowScale = Number(glowScale);
    vec4.copy(this.glowColor, glowColor);
    vec4.copy(this.warpGlowColor, warpGlowColor);
    this.symHaloScale = Number(symHaloScale);
    this.haloScaleX = Number(haloScaleX);
    this.haloScaleY = Number(haloScaleY);
    vec4.copy(this.haloColor, haloColor);
    vec4.copy(this.warpHaloColor, warpHaloColor);
  }

  /**
   * Sets the point-light description in one call (Carbon cpp:222-231).
   *
   * @param {number} offset Distance the light sits back along the booster's -Z axis.
   * @param {number} flickerAmplitude Light flicker amplitude.
   * @param {number} flickerFrequency Light flicker frequency.
   * @param {number} radius Light radius.
   * @param {vec4} color Light color, copied.
   * @param {number} warpRadius Light radius during warp.
   * @param {vec4} warpColor Light color during warp, copied.
   * @implemented
   * @carbon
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
   * Sets the near and far booster effects (Carbon cpp:237-241).
   *
   * @param {object|null} effect The near booster effect; undefined stores null.
   * @param {object|null} effectFar The far booster effect; undefined stores null.
   * @implemented
   * @carbon
   */
  SetEffect(effect, effectFar)
  {
    this.effect = effect ?? null;
    this.effectFar = effectFar ?? null;
  }

  /**
   * Sets the glow sprite set (Carbon cpp:247-250).
   *
   * @param {object|null} glow The glow sprite set; undefined stores null.
   * @implemented
   * @carbon
   */
  SetGlow(glow)
  {
    this.glows = glow ?? null;
  }

  /**
   * Sets the controller name observed for the thrust value (Carbon cpp:396-399).
   *
   * @param {string} driveName The controller variable name read as thrust; null or undefined stores an empty string.
   * @implemented
   * @carbon
   */
  SetDriveName(driveName)
  {
    this.driveName = String(driveName ?? "");
  }

  /**
   * Frame visibility (Carbon cpp:286-319): uses the CACHED parent transform
   * from the async update, not the passed one - booster LOD from twice the
   * padded sphere's pixel size, plus the glow set's own visibility pass.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum and detail thresholds.
   * @param {mat4|null} [_parentTransform] Parent-to-world transform; unused, the cached one is used.
   * @param {number} [_parentLod] LOD of the owner space object; unused.
   * @returns {boolean} True when the padded bounding sphere is in the frustum.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, _parentTransform = null, _parentLod = 0)
  {
    this._glowsVisible = false;
    this._isVisible = false;
    this._boostersVisible = false;

    if (!this._hasUpdated) return false;

    if (this.display)
    {
      this.GetBoundingSphere(SPHERE_SCRATCH);
      const frustum = updateContext.GetFrustum();

      // LOD for boosters: use the bounding sphere
      const boosterLod = 2 * frustum.GetPixelSizeAccross(SPHERE_SCRATCH);
      this._boosterHighLod = boosterLod > updateContext.GetMediumDetailThreshold() * 1.5;
      this._boostersVisible = boosterLod > updateContext.GetLowDetailThreshold();
      this._isVisible = frustum.IsSphereVisible(SPHERE_SCRATCH);

      if (this.glows && this.glows.UpdateVisibility(updateContext, this._parentTransform, null, 0))
      {
        this._glowsVisible = true;
      }
    }
    return this._isVisible;
  }

  /**
   * Adds this set as a renderable when displayed, lit and visible (Carbon cpp:330-343).
   *
   * @param {Array} renderables Receives this set when it is displayed, has an effect and is visible.
   * @returns {Array} The same renderables array.
   * @implemented
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (!this.display) return renderables;
    if (this.effect && this._isVisible)
    {
      renderables.push(this);
    }
    return renderables;
  }

  /**
   * The padded world bounding sphere (Carbon cpp:350-360): the shared pad
   * helper, then - unlike EveBoosterSet2 - the radius multiplies by the
   * parent scale. False before the first async update.
   *
   * @param {vec4} sphere Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} False before the first async update, otherwise true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(sphere, _query = 0)
  {
    if (!this._hasUpdated) return false;
    PadBoosterBoundingSphere(sphere, this._boosterBoundingSphere, this._parentTransform);
    sphere[3] *= this._parentScale;
    return true;
  }

  /**
   * Forwards quad registration to the glow set (Carbon cpp:368-374).
   *
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to the glow set.
   * @implemented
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
   * Forwards glow quads when visible and past flare LOD (Carbon cpp:383-394).
   *
   * @param {object} _frustum The TriFrustum; unused.
   * @param {object} quadRenderer The Tr2QuadRenderer that receives the glow quads.
   * @implemented
   * @carbon
   */
  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (!this.glows || !this._glowsVisible || !this.display) return;
    if (this._boostersVisible || !this.flareLodEnabled)
    {
      this.glows.AddBoosterGlowToQuadRenderer(quadRenderer, this._parentTransform, this.thrust, this.warpIntensity);
    }
  }

  /**
   * Publishes this booster set to its registry as a light owner.
   * Carbon: EveChildBoosterSet::RegisterComponents (EveChildBoosterSet.cpp:403-410).
   *
   * @implemented
   * @returns {void}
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
   * The flickering booster point lights (Carbon cpp:418-442): gated on the
   * first update, a usable radius and positive thrust; radii pre-multiplied
   * by the parent scale - EveBoosterSet2 deliberately does NOT.
   *
   * @param {object} lightManager The light manager that receives the booster lights.
   * @implemented
   * @carbon
   */
  GetLights(lightManager)
  {
    if (!this._hasUpdated) return;
    if (this.lightRadius <= 0 && this.lightWarpRadius <= 0) return;
    if (this.thrust <= 0) return;

    const params = {
      lightWarpRadius: this.lightWarpRadius * this._parentScale,
      lightWarpColor: this.lightWarpColor,
      lightRadius: this.lightRadius * this._parentScale,
      lightColor: this.lightColor,
      lightFlickerAmplitude: this.lightFlickerAmplitude,
      lightFlickerFrequency: this.lightFlickerFrequency
    };
    const time = Tr2Renderer.GetAnimationTime();
    AddBoosterLights(
      lightManager, this._singleBoosters, this._parentTransform,
      this.thrust, this.warpIntensity, params, time);
  }

  /**
   * Thrust from the observed drive controller, warp from WarpState (Carbon cpp:442-452).
   *
   * @param {string} name Controller variable name; the drive name sets thrust, WARP_DRIVE_NAME sets warp intensity.
   * @param {number} value The variable's value.
   * @implemented
   * @carbon
   */
  SetControllerVariable(name, value)
  {
    if (name === this.driveName)
    {
      this.thrust = Number(value);
    }
    else if (name === EveChildBoosterSet.WARP_DRIVE_NAME)
    {
      this.warpIntensity = Number(value);
    }
  }

  /**
   * The booster pass is additive-only (Carbon cpp:458-461).
   *
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Fixed additive sort value (Carbon cpp:522-525).
   *
   * @returns {number} Always 1.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    return 1;
  }

  /**
   * Carbon EveChildBoosterSet::GetDebugOptions (cpp:565-568).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Boosters");
  }

  /**
   * Carbon EveChildBoosterSet::RenderDebugInfo (cpp:574-604): nothing before
   * the first update or without "Boosters"; otherwise a lit unit cylinder
   * along -Z per booster under its transform and the parent transform, owned
   * by the set with the booster's index as the area, then the glow sprite
   * set's debug info under the parent transform with no bones.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this._hasUpdated)
    {
      return;
    }

    if (!renderer.HasOption(this, "Boosters"))
    {
      return;
    }

    for (let j = 0; j < this._singleBoosters.length; ++j)
    {
      // Carbon (row-vector): m_singleBoosters[j].transform * m_parentTransform.
      const transform = mat4.multiply(DEBUG_TRANSFORM, this._parentTransform, this._singleBoosters[j].transform);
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

    if (this.glows)
    {
      this.glows.RenderDebugInfo(renderer, this._parentTransform, null, 0);
    }
  }

  /**
   * Emits the instanced booster batch (Carbon cpp:468-516): additive-only,
   * gated on display, a VALID ring offset, and a non-empty set; the LOD
   * chooses effect vs effectFar. 36 indices per instance over the shared
   * child-booster box.
   *
   * @param {object} batches The batch accumulator that receives the booster batch.
   * @param {number} batchType The TriBatchType being collected; only the additive pass draws.
   * @param {object|null} [perObjectData] Per-object data set on the batch.
   * @adapted it registers on use (IsGood) and draws only once its effect is good and the shared box exists; Carbon's
   *   resources exist from creation.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData = null)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE) return;
    if (!this.display) return;
    if (this._ringBufferOffsets.GetCurrentFrameOffset() === Tr2RingBufferOffsets.INVALID_OFFSET) return;
    if (!this._singleBoosters.length) return;
    if (!this._boostersVisible) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the declaration check: preparing makes it.
    const good = this.IsGood();
    const effect = (this._boosterHighLod || !this.effectFar) ? this.effect : this.effectFar;
    const effectGood = effect ? effect.IsGood() : false;
    if (!good || !effectGood || this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;

    // cpp:496.
    const indexBuffer = this._parentMirrored ? Tr2Renderer.GetReversedQuadListIndexBuffer() : Tr2Renderer.GetQuadListIndexBuffer();
    if (!indexBuffer.IsValid()) return;

    // The shared allocation is null until a device has run the factory (Tr2ProceduralBuffer.GetSharedResource).
    const vb = this._vertexBuffer.GetSharedResource();
    if (!vb) return;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    // cpp:506-515: Carbon's SetStreamSource( index, Allocation& ) and SetInidices( Allocation& ) take buffer and stride from the allocation.
    batch.SetStreamSource(0, vb.GetBuffer(), vb.GetStride());
    batch.SetIndices(indexBuffer.GetBuffer(), indexBuffer.GetStride());
    batch.SetDrawIndexedInstanced(3 * 2 * 6, this._singleBoosters.length, indexBuffer.GetStartIndex(), vb.GetOffset() / vb.GetStride(), 0);
    batches.Commit(batch);
  }

  /**
   * Fills the child-booster per-object records (Carbon cpp:533-557): the
   * LOGICAL parent transform through SetAndTranspose, the max booster size,
   * the ring frame offset, and the warp intensity.
   *
   * @param {object|null} [accumulator] The batch accumulator the records are allocated from.
   * @returns {{vs: object, ps: object}|null} The filled vertex and pixel records, or null without an accumulator.
   * @adapted Carbon's struct fill becomes the registered EveChildBoosterSet RawData layouts; the instanceOffset lane
   *   carries the AL ring offset when one is installed.
   * @carbon
   */
  GetPerObjectData(accumulator = null)
  {
    if (!accumulator) return null;
    const vs = accumulator.Alloc("EveChildBoosterSetVSData");
    const ps = accumulator.Alloc("EveChildBoosterSetPSData");
    vs.SetAndTranspose("worldMatrix", this._parentTransform);
    vs.Set("maxBoosterSize", this.maxSize);
    vs.Set("instanceOffset", this._ringBufferOffsets.GetCurrentFrameOffset());
    ps.Set("warpIntensity", this.warpIntensity);
    return { vs, ps };
  }

  /**
   * The booster records for tests and tooling; live references.
   *
   * @returns {Array<EveChildBoosterSetSingleBoosterData>} The booster records.
   */
  GetSingleBoosters()
  {
    return this._singleBoosters;
  }

  /**
   * Carbon EveChildBoosterSet::SingleBoosterData (private, EveChildBoosterSet.h:170-179).
   *
   * @carbon
   */
  static SingleBoosterData = EveChildBoosterSetSingleBoosterData;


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
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted Writes the receiver into a JavaScript object map and returns that map.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   * @delegates ITr2ControllerOwner#GetBindingRoots
   */
  GetBindingRoots(out)
  {
    return ITr2ControllerOwner.prototype.GetBindingRoots.call(this, out);
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#AddController
   */
  AddController(_controller)
  {
    return ITr2ControllerOwner.prototype.AddController.call(this, _controller);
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
