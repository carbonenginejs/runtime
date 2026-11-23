import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBoosterSet_Blue.cpp
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { EveEntity } from "../EveEntity.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { INotify } from "../../../blue/exposure/INotify.js";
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
import { ITr2DebugRenderable, ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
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

// Tr2ChildBoosterInstanceData (Tr2RingBuffer.h:19-26): Float4x3 transform
// (COLUMN-stride rows), intensity, wavePhase, atlasIndex0, atlasIndex1 -
// 64 bytes, 16 four-byte lanes per instance.
export const CHILD_BOOSTER_INSTANCE_STRIDE = 16;

// Tr2RingBufferOffsets::INVALID_OFFSET (Tr2RingBuffer.h:95); moves onto
// the Tr2RingBufferOffsets class as its owner once the AL lane ships it.
export const INVALID_RING_OFFSET = 0xffffffff;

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
    [ be.ATTR_INDEX, "boosterBoundingSphereRadius", be.READ, 3, "_boosterBoundingSphere" ],
    [ be.PROP_RO, "boosterBoundingSphereCenter" ],
    [ meta.ATTR, "_singleBoosters", meta.PERSISTONLY ]
  ]
})
export class EveChildBoosterSet extends EveSpaceObjectChild
{

  /** @carbon */
  static DEFAULT_DRIVE_NAME = "ThrustMain";

  /** @carbon */
  static WARP_DRIVE_NAME = "WarpState";

  /** @carbon */
  static DEFAULT_EFFECT_PATH = "res:/Graphics/Effect/Managed/Space/Booster/ChildBoosterVolumetric.fx";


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



  @type.float32
  glowScale = 1;



  @type.vec4
  glowColor = vec4.create();



  @type.float32
  symHaloScale = 1;



  @type.float32
  haloScaleX = 1;



  @type.float32
  haloScaleY = 1;



  @type.vec4
  haloColor = vec4.create();



  @type.vec4
  warpGlowColor = vec4.create();



  @type.vec4
  warpHaloColor = vec4.create();


  @type.float32
  lightOffset = 0;


  @type.float32
  lightFlickerAmplitude = 0;


  @type.float32
  lightFlickerFrequency = 0;


  @type.float32
  lightRadius = 0;


  @type.vec4
  lightColor = vec4.create();


  @type.float32
  lightWarpRadius = 0;


  @type.vec4
  lightWarpColor = vec4.create();

  /** Controller name the booster observes for the thrust value. */

  @type.string
  driveName = EveChildBoosterSet.DEFAULT_DRIVE_NAME;

  /** When false the flares draw even at booster-LOD distances. */

  @type.boolean
  flareLodEnabled = true;


  @type.object.ref("Tr2Effect")
  effect = null;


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

  // The packed Tr2ChildBoosterInstanceData rows (CPU half of cpp:107-117).
  _instanceData = new Float32Array(0);

  _instanceDataU32 = new Uint32Array(0);

  _instanceCount = 0;

  // The AL ring buffer (Carbon's Tr2RingBuffer singleton) and this set's
  // per-consumer cursor (Carbon m_ringBufferOffsets, a Tr2RingBufferOffsets
  // value member, EveChildBoosterSet.h:229). Until the AL lane ships the
  // real classes the engine installs both; a null pair keeps the frame
  // offset INVALID and the set undrawn, exactly as Carbon's invalid ring
  // offset does.
  _ringBuffer = null;

  /** @carbon */
  _ringBufferOffsets = null;

  /** @carbon */
  _parentTransform = mat4.create();

  /** @carbon */
  _parentScale = 1;

  /** @carbon */
  _boosterHighLod = false;

  /** @carbon */
  _boostersVisible = false;

  /** @carbon */
  _glowsVisible = false;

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
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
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
   * @adapted a set whose boosters arrived as records rather than through Add
   *   derives what Add derives from them: the flares, the bounding sphere and
   *   the max size. Only a prepared set prepares again; one not yet used is
   *   prepared by its first use (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   * @carbon
   */

  Initialize()
  {
    if (this._singleBoosters.length) this._DeriveFromBoosters();
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    return true;
  }

  /** Re-derives the flares, bounding sphere and max size from the booster records. */
  _DeriveFromBoosters()
  {
    if (this.glows)
    {
      this.glows.Clear();
      for (const booster of this._singleBoosters)
      {
        CreateBoosterFlares(this.glows, booster.transform, this._GetFlareParams());
      }
      this.glows.Rebuild();
    }
    // BoundingSphereInitialize (BoundingSphere.cpp:9-12).
    vec4.set(this._boosterBoundingSphere, 0, 0, 0, 0);
    this.maxSize = 0;
    for (const booster of this._singleBoosters)
    {
      const transform = booster.transform;
      sph3.boundingSphereUpdateCarbon(this._boosterBoundingSphere, mat4.getTranslation(POSITION_SCRATCH, transform));
      this.maxSize = Math.max(this.maxSize, Math.max(
        Math.hypot(transform[0], transform[1], transform[2]),
        Math.hypot(transform[4], transform[5], transform[6])));
    }
  }

  /**
   * Carbon OnPrepareResources (cpp:267-286): the box's one-position vertex declaration.
   *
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
   * @implemented
   * @carbon
   */

  ReleaseResources(_storage)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
  }

  /** Carbon's function-local static s_boosterVertex (cpp:271-276). */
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
   * @implemented
   * @param {*} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   */

  OnModified(value = null)
  {
    if (this.glows && (IsMatch(value, "glowScale") || IsMatch(value, "haloScaleX") || IsMatch(value, "haloScaleY")
      || IsMatch(value, "symHaloScale") || IsMatch(value, "glowColor") || IsMatch(value, "warpGlowColor")
      || IsMatch(value, "haloColor") || IsMatch(value, "warpHaloColor")))
    {
      this.glows.Clear();
      for (const booster of this._singleBoosters)
      {
        CreateBoosterFlares(this.glows, booster.transform, this._GetFlareParams());
      }
      this.glows.Rebuild();
    }
    return true;
  }

  /**
   * Collects this booster's glow and halo settings for flare creation.
   *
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
   * Installs the AL ring buffer and this set's per-consumer offsets cursor.
   * Both contracts are NOMINAL, not duck-typed: the offsets object MUST
   * provide Carbon's Tr2RingBufferOffsets surface - AdvanceFrame(),
   * UploadTransforms(ringBuffer, data, count) returning void, and
   * GetCurrentFrameOffset()/GetPreviousFrameOffset() (Tr2RingBuffer.h:
   * 84-99; all Carbon's own names). Only the OBJECTS are nullable - null
   * means no AL backend, Carbon's invalid-offset undrawn state. Once the
   * AL lane ships Tr2RingBufferOffsets as a runtime class, this set will
   * construct its own cursor by value as Carbon does and this method will
   * take only the ring.
   */
  SetRingBuffer(ringBuffer, ringBufferOffsets = null)
  {
    this._ringBuffer = ringBuffer ?? null;
    this._ringBufferOffsets = this._ringBuffer ? (ringBufferOffsets ?? null) : null;
  }

  /** The current ring frame offset, INVALID without an AL backend. */
  _CurrentFrameOffset()
  {
    return this._ringBufferOffsets
      ? this._ringBufferOffsets.GetCurrentFrameOffset()
      : INVALID_RING_OFFSET;
  }

  /** The packed instance rows and lane count for the AL upload. */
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
   * indices), uploads them when a ring buffer is installed, and caches the
   * parent transform and its largest-axis scale.
   *
   * @adapted Ring-buffer AdvanceFrame/UploadTransforms are the AL backend's; the CPU packs the rows and the offset
   *   stays INVALID (Carbon's own no-draw state) until a ring buffer is installed.
   * @carbon
   */

  UpdateAsyncronous(_updateContext = null, params = null)
  {
    // Carbon cpp:103; the offsets cursor owns its methods - nullability is
    // state, method existence is contract.
    if (this._ringBufferOffsets)
    {
      this._ringBufferOffsets.AdvanceFrame();
    }

    if (params?.isVisible)
    {
      const lanes = this._singleBoosters.length * CHILD_BOOSTER_INSTANCE_STRIDE;
      if (this._instanceData.length < lanes)
      {
        this._instanceData = new Float32Array(lanes);
        this._instanceDataU32 = new Uint32Array(this._instanceData.buffer);
      }
      let lane = 0;
      for (const booster of this._singleBoosters)
      {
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

      if (this._ringBuffer && this._ringBufferOffsets)
      {
        // Carbon cpp:118: offsets.UploadTransforms(ring, data, count) is
        // void; the frame offset is read back from the cursor.
        this._ringBufferOffsets.UploadTransforms(
          this._ringBuffer, this.GetInstanceBufferData().data, this._instanceCount);
      }
    }

    const parentTransform = params?.localToWorldTransform;
    if (parentTransform && parentTransform.length === 16)
    {
      mat4.copy(this._parentTransform, parentTransform);
    }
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
   */
  _AddSingleBooster(localMatrix, atlasIndex0, atlasIndex1, lightScale)
  {
    const booster = new EveChildBoosterSetSingleBoosterData();
    mat4.copy(booster.transform, localMatrix);
    const transform = booster.transform;
    const scale = Math.max(
      Math.hypot(transform[0], transform[1], transform[2]),
      Math.hypot(transform[4], transform[5], transform[6])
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
   * The flickering booster point lights (Carbon cpp:416-440): gated on the
   * first update, a usable radius and positive thrust; radii pre-multiplied
   * by the parent scale - EveBoosterSet2 deliberately does NOT.
   *
   * @implemented
   * @carbon
   */

  GetLights(lightManager)
  {
    if (!this._hasUpdated) return;
    if (this.lightRadius <= 0 && this.lightWarpRadius <= 0) return;
    if (this.thrust <= 0) return;
    if (!lightManager) return;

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
   * @adapted The procedural box vertex buffer and quad-list index buffer are not ported yet; the batch carries the
   *   material, per-object data, vertex declaration, draw arguments and the shared buffer name.
   * @carbon
   */

  GetBatches(batches, batchType, perObjectData = null)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE) return;
    if (!this.display) return;
    if (this._CurrentFrameOffset() === INVALID_RING_OFFSET) return;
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
    vs.Set("instanceOffset", this._CurrentFrameOffset());
    ps.Set("warpIntensity", this.warpIntensity);
    return { vs, ps };
  }

  /** The booster records for tests and tooling; live references. */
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

}
