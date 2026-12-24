import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch2.h
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch2.cpp
import { IsMatch, CcpTime } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { box3 } from "#math/box3";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TriBatchType } from "#consts/graphics";
import { type } from "#schema";
import { IEveFiringEffectElement } from "../../IEveFiringEffectElement.js";
import { EveEntity } from "../../EveEntity.js";
import { EveComponentType } from "../../EntityComponents.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { ITr2GenericEmitterUpdateArguments } from "../../../particle/ITr2GenericEmitter/index.js";
import { Tr2ProceduralBuffer } from "../../../core/Tr2ProceduralBuffer.js";
import { SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { Tr2VertexUsageCode } from "../../../core/vertex/usageCode.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";

/**
 * Carbon GetEveStretch2Quads (EveStretch2.cpp:51-72): MAX_QUAD_COUNT quads of
 * four vertices, each (quadIndex, cornerIndex) as two floats, in the shared
 * geometry buffer. The shader places every corner from these and the
 * per-object source/destination.
 */
function GetEveStretch2Quads(renderContext)
{
  const count = 128;
  const data = new Float32Array(count * 4 * 2);
  for (let quad = 0; quad < count; quad++)
  {
    for (let corner = 0; corner < 4; corner++)
    {
      data[(quad * 4 + corner) * 2] = quad;
      data[(quad * 4 + corner) * 2 + 1] = corner;
    }
  }
  return SharedGeometryBuffer(renderContext).Allocate(8, count * 4, data, renderContext);
}

/** Carbon's Vector4 temporaries in the per-object fill, made once; each is consumed by the Set that receives it. */
const VECTOR4_SCRATCH = vec4.create();

/** Carbon OnPrepareResources' declaration (cpp:380-383): one FLOAT32_2 POSITION. */
const STRETCH_VERTEX_DECL = [ { usage: Tr2VertexUsageCode.POSITION, usageIndex: 0, type: "FLOAT32_2", offset: 0 } ];


/**
 * A simplified stretch that renders the span between two points as a strip of
 * quads with its own effect, end emitters, observers and point lights, instead
 * of hosting child objects.
 */
@be.define({
  name: "EveStretch2",
  // EveStretch2.h:25-33: the C++ base list, in Carbon's order.
  inherit: [ IEveFiringEffectElement, ITr2Renderable, Tr2DeviceResource, IInitialize, INotify, ITr2DebugRenderable, ITr2LightOwner, EveEntity ],
  // EveStretch2_Blue.cpp:11-83, in Carbon's order.
  interfaces: [ ITr2Renderable, IEveFiringEffectElement, IInitialize, INotify, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "quadCount", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "start", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "loop", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "end", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceLight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationLight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceObserver", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationObserver", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingRadius", be.READWRITE | be.PERSIST ]
  ]
})
export class EveStretch2 extends IEveFiringEffectElement
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /**
   * m_registry (EveComponentRegistry*) - runtime-only.
   *
   * @carbon
   */
  registry = null;

  /**
   * m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only.
   *
   * @carbon
   */
  _componentIndexLookup = new Map();

  /**
   * m_indexInRegistry (size_t) - runtime-only.
   *
   * @carbon
   */
  indexInRegistry = -1;

  static MAX_QUAD_COUNT = 128;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_loop (TriCurveSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriCurveSet")
  loop = null;

  /** m_start (TriCurveSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriCurveSet")
  start = null;

  /** m_end (TriCurveSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriCurveSet")
  end = null;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_destinationEmitter (Tr2GpuSharedEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2GpuSharedEmitter")
  destinationEmitter = null;

  /** m_sourceEmitter (Tr2GpuSharedEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2GpuSharedEmitter")
  sourceEmitter = null;


  /** m_quadCount (uint32_t) [READWRITE, PERSIST, NOTIFY] */
  @type.uint32
  quadCount = 0;

  /** m_destinationObserver (TriObserverLocalPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriObserverLocal")
  destinationObserver = null;

  /** m_sourceObserver (TriObserverLocalPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriObserverLocal")
  sourceObserver = null;

  /** m_destinationLight (Tr2PointLightPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PointLight")
  destinationLight = null;

  /** m_sourceLight (Tr2PointLightPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PointLight")
  sourceLight = null;

  /** m_boundingRadius (float) [READWRITE, PERSIST] */
  @type.float32
  boundingRadius = 100;

  /** @carbon */
  _source = vec3.create();
  /** @carbon */
  _destination = vec3.create();
  /** @carbon */
  _sourceTransform = mat4.create();
  /** @carbon */
  _destinationTransform = mat4.create();
  /** @carbon */
  _destinationScale = 1;
  /** @carbon */
  _currentDestinationScale = 1;
  /** @carbon */
  _visible = true;
  /** m_isInFrustum (bool) @carbon */
  _inFrustum = true;
  /** @carbon */
  _startTime = 0;
  /** @carbon */
  _intensity = 1;
  /** @carbon */
  _effectData = [vec4.fromValues(0, 0, 0, carbonRandom.triFloatRandom01()), vec4.fromValues(1, 0, 0, 0)];

  /**
   * m_vb (Tr2ProceduralBuffer "EveStretch2VB"): the shared quad vertices (cpp:90).
   *
   * @carbon
   */
  _vb = new Tr2ProceduralBuffer("EveStretch2VB", GetEveStretch2Quads);

  /**
   * m_vertexDeclHandle (cpp:84), set by OnPrepareResources.
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveStretch2.h:25-33).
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
   * Carbon Initialize (cpp:96-100): prepares the device half.
   *
   * Carbon prepares here (cpp:96-100); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects.
   *
   * @adapted Carbon Initialize (cpp:96-100): prepares the device half. Carbon prepares here (cpp:96-100); here nothing prepares during a build: the first use (IsGood) does, so a build
   *   that fails or is never drawn holds no device objects.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    return true;
  }

  /**
   * Carbon OnModified (cpp:102-111): a new quad count re-prepares. Carbon's
   * CCP_ASSERT on more than MAX_QUAD_COUNT quads (cpp:106) is compiled out of
   * shipping builds, so nothing stops the count there.
   *
   * Prepares now, as Carbon does, rather than on first use: preparing reserves
   * the shared quad-list index buffer for the new quadCount, which the next
   * draw indexes into, and holds no CPU state of its own. IsGood then lists and stamps
   * the stretch as in use, since a quad-count edit is made to one being shown;
   * one edited and never drawn is still released by the sweep.
   *
   * @adapted Carbon OnModified (cpp:102-111): a new quad count re-prepares. Carbon's CCP_ASSERT on more than MAX_QUAD_COUNT quads (cpp:106) is compiled out of shipping builds, so
   *   nothing stops the count there.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "quadCount" re-prepares.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "quadCount"))
    {
      this.ReleaseResources();
      this.PrepareResources();
      this.IsGood();
    }
    return true;
  }

  /**
   * Carbon ReleaseResources (cpp:371-374): forgets the declaration.
   *
   * @implemented
   * @carbon
   * @param {number|null} [_storage=null] The TriStorageFlags to release; unused.
   */
  ReleaseResources(_storage = null)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
  }

  /**
   * Carbon OnPrepareResources (cpp:376-386): the FLOAT32_2 POSITION
   * declaration, and the quad-list index buffer reserved for quadCount.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  _OnPrepareResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(STRETCH_VERTEX_DECL);
    Tr2Renderer.ReserveQuadListIndexBuffer(this.quadCount);
    return true;
  }

  /**
   * Sets the destination-end scale and adopts it as the current one, undoing any
   * hidden-destination override left by DisplayEndPoints.
   *
   * @implemented
   * @carbon
   * @param {number} scale The destination-end scale.
   */
  SetDestObjectScale(scale)
  {
    this._destinationScale = this._currentDestinationScale = Number(scale);
  }

  /**
   * IEveFiringEffectElement move hook; EveStretch2 has no travelling child.
   *
   * @adapted IEveFiringEffectElement move hook; EveStretch2 has no travelling child
   * @carbon
   */
  StartMoving()
  {
  }

  /**
   * Longer of the start and loop curve-set durations.
   *
   * @implemented
   * @carbon
   * @returns {number} The longer duration, or 0 when neither set exists.
   */
  GetCurveDuration()
  {
    let duration = 0;
    if (this.start) duration = Math.max(duration, this.start.GetMaxCurveDuration());
    if (this.loop) duration = Math.max(duration, this.loop.GetMaxCurveDuration());
    return duration;
  }

  /**
   * Begins a shot: reseeds the per-shot random value carried in the effect data, plays the start and loop sets from -delay and stops the end set.
   *
   * Uses the shared CRT rand()/RAND_MAX stream (EveStretch2.cpp:137-152).
   *
   * @adapted Begins a shot: reseeds the per-shot random value carried in the effect data, plays the start and loop sets from -delay and stops the end set. Uses the shared CRT
   *   rand()/RAND_MAX stream (EveStretch2.cpp:137-152).
   * @param {number} [delay] - seconds the curve sets wait before reaching time zero
   * @carbon
   */
  StartFiring(delay = 0)
  {
    this._effectData[0][3] = carbonRandom.triFloatRandom01();
    if (this.start) this.start.PlayFrom(-delay);
    if (this.loop) this.loop.PlayFrom(-delay);
    if (this.end) this.end.Stop();
  }

  /**
   * Ends a shot: stops the start and loop sets and plays the end set.
   *
   * @implemented
   * @carbon
   */
  StopFiring()
  {
    if (this.start) this.start.Stop();
    if (this.loop) this.loop.Stop();
    if (this.end) this.end.Play();
  }

  /**
   * Sets both endpoints, accepting either a 16-element source transform - of
   * which only the translation is kept, since the span orientation is rebuilt
   * each update - or a source position.
   *
   * @implemented
   * @carbon
   * @param {mat4|vec3} source A 16-element source transform, or a source position.
   * @param {vec3} destination The destination position.
   */
  SetFiringTransform(source, destination)
  {
    if (source.length === 16) mat4.getTranslation(this._source, source);
    else vec3.copy(this._source, source);
    vec3.copy(this._destination, destination);
  }

  /**
   * Hides the destination end by zeroing its current scale; the source end is
   * always drawn, so the source flag is ignored.
   *
   * @implemented
   * @carbon
   * @param {boolean} _displaySource The source flag; ignored.
   * @param {boolean} displayDestination False hides the destination end.
   */
  DisplayEndPoints(_displaySource, displayDestination)
  {
    this._currentDestinationScale = displayDestination ? this._destinationScale : 0;
  }

  /**
   * Shows or hides the stretch, gating visibility, renderable collection and
   * light contribution; a change re-registers its components (EveStretch2.cpp:187-195).
   *
   * @implemented
   * @carbon
   * @param {boolean} display True to show the stretch.
   */
  SetDisplay(display)
  {
    const previous = this._visible;
    this._visible = !!display;
    if (this._visible !== previous) this.ReRegister();
  }

  /**
   * Sets the intensity uploaded in per-object data. Crossing zero in either
   * direction re-registers its components (EveStretch2.cpp:197-206); a zero
   * intensity also suppresses visibility, renderables and lights.
   *
   * @implemented
   * @carbon
   * @param {number} intensity The intensity.
   */
  SetIntensity(intensity)
  {
    const previous = this._intensity;
    this._intensity = Number(intensity);
    if ((previous === 0 && this._intensity > 0) || (previous > 0 && this._intensity === 0)) this.ReRegister();
  }

  /**
   * IEveFiringEffectElement synchronous hook; EveStretch2 does all of its work
   * in the asynchronous phase.
   *
   * @adapted IEveFiringEffectElement synchronous hook; EveStretch2 does all of its work in the asynchronous phase
   * @carbon
   * @param {EveUpdateContext} _context The update context; unused.
   * @returns {boolean} Always true.
   */
  UpdateEffectSync(_context)
  {
    return true;
  }

  /**
   * IEveFiringEffectElement asynchronous hook; runs Update.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context Passed on to Update.
   * @returns {boolean} Update's result.
   */
  UpdateEffectAsync(context)
  {
    return this.Update(context);
  }

  /**
   * Advances the start, loop and end curve sets on time measured from the first
   * update, records each set's scaled time into the effect data that
   * GetPerObjectData uploads, rebuilds the two endpoint bases, and drives the
   * end observers and GPU emitters from them (EveStretch2.cpp:218-269).
   *
   * @adapted the emitters receive the JavaScript mirror of Carbon's ITr2GenericEmitter::UpdateArguments, one reused
   *   object per end, rather than a stack-constructed structure.
   * @carbon
   * @param {EveUpdateContext} context Supplies the scene time, in Blue ticks.
   * @returns {boolean} Always true.
   */
  Update(context)
  {
    const time = context.GetTime();
    if (this._startTime === 0) this._startTime = time;
    const relative = CcpTime.timeAsDouble(time - this._startTime);
    const effectData = this._effectData[0];
    effectData[0] = effectData[1] = effectData[2] = 0;
    if (this.start)
    {
      this.start.Update(relative);
      effectData[0] = this.start.GetScaledTime();
    }
    if (this.loop)
    {
      this.loop.Update(relative);
      effectData[1] = this.loop.GetScaledTime();
    }
    if (this.end)
    {
      this.end.Update(relative);
      effectData[2] = this.end.GetScaledTime();
    }
    this.GetEndPointTransforms(this._sourceTransform, this._destinationTransform);
    if (this.sourceObserver) this.sourceObserver.Update(this._sourceTransform);
    if (this.destinationObserver) this.destinationObserver.Update(this._destinationTransform);
    const gpuParticleSystem = context.GetGpuParticleSystem();
    const originShift = context.GetOriginShift();
    if (this.sourceEmitter)
    {
      const argumentsValue = EveStretch2._sourceEmitterArguments;
      argumentsValue.time = time;
      argumentsValue.system = gpuParticleSystem;
      mat4.copy(argumentsValue.parentTransform, this._sourceTransform);
      vec3.copy(argumentsValue.originShift, originShift);
      argumentsValue.emitCountFactor = 1;
      this.sourceEmitter.Update(argumentsValue);
    }
    if (this.destinationEmitter)
    {
      const argumentsValue = EveStretch2._destinationEmitterArguments;
      argumentsValue.time = time;
      argumentsValue.system = gpuParticleSystem;
      mat4.copy(argumentsValue.parentTransform, this._destinationTransform);
      vec3.copy(argumentsValue.originShift, originShift);
      argumentsValue.emitCountFactor = 1;
      this.destinationEmitter.Update(argumentsValue);
    }
    return true;
  }

  /**
   * Frustum-tests the beam's box (EveStretch2.cpp:303-315): boundingRadius sideways and the endpoint distance plus
   * boundingRadius forwards in the source basis, transformed by the source transform into its world-space bounds, so
   * a beam stays visible while any of it is in view. A hidden or zero-intensity stretch fails without testing; the
   * result gates GetRenderables.
   *
   * @adapted Frustum-tests the beam's box (EveStretch2.cpp:303-315): boundingRadius sideways and the endpoint distance plus boundingRadius forwards in the source basis, transformed by
   *   the source transform into its world-space bounds, so a beam stays visible while any of it is in view.
   * @param {EveUpdateContext} context Update context carrying the frustum.
   * @returns {boolean} Whether the stretch is in the frustum.
   * @carbon
   */
  UpdateVisibility(context)
  {
    if (!(this._visible && this._intensity > 0))
    {
      this._inFrustum = false;
      return false;
    }
    const { box3_0 } = EveStretch2.scratch;
    const radius = this.boundingRadius;
    box3.set(box3_0, -radius, -radius, -radius, radius, radius, vec3.distance(this._source, this._destination) + radius);
    box3.transformMat4(box3_0, box3_0, this._sourceTransform);
    this._inFrustum = context.GetFrustum().IsBoxVisible(box3_0);
    return this._inFrustum;
  }

  /**
   * Builds the two endpoint bases. The source basis's Z axis points from the source to the destination, X is
   * normalize(cross(up, Z)) and Y is cross(X, Z), where up is the world axis least aligned with the direction (+Z when
   * no axis is strictly least). The destination basis is the same frame with X and Z negated, so it faces back down
   * the line. A zero-length span normalizes to a zero Z axis, as XMVector3Normalize does, which leaves X and Y zero too.
   * Quirk, reproduced: when the two smallest components tie (a beam exactly along Z), up is +Z, parallel to the beam,
   * so X and Y collapse to zero (EveStretch2.cpp:274-294).
   * Carbon (row-vector) writes the axes as rows; gl-matrix stores them as columns at the same offsets.
   *
   * @implemented
   * @param {mat4} source Receives the source basis, translated to the source.
   * @param {mat4} destination Receives the destination basis, translated to the destination.
   * @carbon
   */
  GetEndPointTransforms(source, destination)
  {
    // vec3_0 is the direction (Z), vec3_1 the up reference, vec3_2 the X axis and vec3_3 the Y axis.
    const { vec3_0, vec3_1, vec3_2, vec3_3 } = EveStretch2.scratch;
    vec3.subtract(vec3_0, this._destination, this._source);
    const x = Math.abs(vec3_0[0]), y = Math.abs(vec3_0[1]), z = Math.abs(vec3_0[2]);
    if (x < y && x < z) vec3.set(vec3_1, 1, 0, 0);
    else if (y < x && y < z) vec3.set(vec3_1, 0, 1, 0);
    else vec3.set(vec3_1, 0, 0, 1);
    vec3.normalize(vec3_0, vec3_0);
    vec3.normalize(vec3_2, vec3.cross(vec3_2, vec3_1, vec3_0));
    vec3.cross(vec3_3, vec3_2, vec3_0);

    mat4.identity(source);
    source[0] = vec3_2[0]; source[1] = vec3_2[1]; source[2] = vec3_2[2];
    source[4] = vec3_3[0]; source[5] = vec3_3[1]; source[6] = vec3_3[2];
    source[8] = vec3_0[0]; source[9] = vec3_0[1]; source[10] = vec3_0[2];
    source[12] = this._source[0]; source[13] = this._source[1]; source[14] = this._source[2];

    mat4.copy(destination, source);
    destination[8] = -vec3_0[0]; destination[9] = -vec3_0[1]; destination[10] = -vec3_0[2];
    destination[0] = -vec3_2[0]; destination[1] = -vec3_2[1]; destination[2] = -vec3_2[2];
    destination[12] = this._destination[0]; destination[13] = this._destination[1]; destination[14] = this._destination[2];
  }

  static scratch = {
    box3_0: box3.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create()
  };

  /**
   * Pushes the stretch itself when displayed, at non-zero intensity and in the frustum (EveStretch2.cpp:318-324);
   * its batch comes from GetBatches.
   *
   * @implemented
   * @param {Array} out Receives this stretch when it is drawn.
   * @returns {Array} out
   * @carbon
   */
  GetRenderables(out)
  {
    if (this._visible && this._intensity > 0 && this._inFrustum) out.push(this);
    return out;
  }

  /**
   * Carbon EveStretch2::GetPerObjectData (cpp:327-337): stamps
   * m_effectData[1].x = m_intensity, then uploads the contiguous member run
   * m_source..m_effectData[2] (EveStretch2.h:105-109) - 4 vec4s - to BOTH
   * per-object slots (cpp:23-39). One payload, stages ["vs", "ps"].
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Allocates the per-object data.
   * @returns {Tr2PerObjectData} The filled EveStretch2PerObjectData.
   */
  GetPerObjectData(accumulator)
  {
    this._effectData[1][0] = this._intensity;

    const data = accumulator.Alloc("EveStretch2PerObjectData");

    data.Set("sourceData", vec4.set(VECTOR4_SCRATCH,
      this._source[0], this._source[1], this._source[2], this._currentDestinationScale
    ));
    data.Set("destinationData", vec4.set(VECTOR4_SCRATCH,
      this._destination[0], this._destination[1], this._destination[2], this._destinationScale
    ));
    data.SetIndex("effectData", 0, this._effectData[0]);
    data.SetIndex("effectData", 1, this._effectData[1]);

    return data;
  }

  /**
   * Carbon GetBatches (cpp:339-360): one additive batch over the shared quad
   * vertices and the renderer's quad-list index buffer, 6 indices a quad,
   * based at the allocation's first vertex.
   *
   * @adapted Carbon GetBatches (cpp:339-360): one additive batch over the shared quad vertices and the renderer's quad-list index buffer, 6 indices a quad, based at the allocation's
   *   first vertex.
   * @param {ITriRenderBatchAccumulator} batches Receives the batch.
   * @param {number} batchType The TriBatchType being drawn; only the additive pass draws.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {number} _reason The render reason; unused.
   * @returns {boolean} whether the batch was committed
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE) return false;
    // Renew both dependencies even when either is waiting for preparation.
    const effectGood = this.effect ? this.effect.IsGood() : false;
    const good = this.IsGood();
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the draw: preparing makes the declaration and reserves the quad-list indices.
    if (!good || !effectGood) return false;
    // The shared allocation is null until a device has run the factory (Tr2ProceduralBuffer.GetSharedResource).
    const vb = this._vb.GetSharedResource();
    if (!vb || !vb.IsValid()) return false;

    const indexBuffer = Tr2Renderer.GetQuadListIndexBuffer();
    if (!indexBuffer.IsValid()) return false;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, vb.GetBuffer(), vb.GetStride());
    batch.SetIndices(indexBuffer.GetBuffer(), indexBuffer.GetStride());
    batch.SetDrawIndexedInstanced(6 * this.quadCount, 1, indexBuffer.GetStartIndex(), vb.GetOffset() / vb.GetStride(), 0);
    return batches.Commit(batch);
  }

  /**
   * Carbon EveStretch2::HasTransparentBatches: the strip is additive.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon EveStretch2::GetSortValue: additive batches are unsorted.
   *
   * @implemented
   * @carbon
   * @returns {number} Always 0.
   */
  GetSortValue()
  {
    return 0;
  }

  /**
   * Offers the source and destination point lights at their endpoint bases, the
   * destination scaled by its current scale; nothing is offered while hidden or
   * at exactly zero intensity (EveStretch2.cpp:400-418).
   *
   * @implemented
   * @carbon
   * @param {Tr2LightManager} lightManager Receives the endpoint lights.
   */
  GetLights(lightManager)
  {
    if (!this._visible || this._intensity === 0) return;
    if (this.sourceLight) this.sourceLight.AddLight(lightManager, this._sourceTransform, 1);
    if (this.destinationLight) this.destinationLight.AddLight(lightManager, this._destinationTransform, this._currentDestinationScale);
  }

  /**
   * Carbon EveStretch2::RegisterComponents (cpp:389-398): LightOwner leaf
   * self-registration. Gate (m_visible && m_intensity > 0) && a source or
   * destination light.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    const isActive = this._visible && this._intensity > 0;
    const hasLights = this.sourceLight || this.destinationLight;
    if (registry && isActive && hasLights)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Copies the source endpoint position.
   * @param {Array} out - caller-owned vec3
   * @returns {Array} out
   */
  GetSourcePosition(out)
  {
    return vec3.copy(out, this._source);
  }

  /**
   * Copies the destination endpoint position.
   * @param {Array} out - caller-owned vec3
   * @returns {Array} out
   */
  GetDestinationPosition(out)
  {
    return vec3.copy(out, this._destination);
  }

  /**
   * Copies the source endpoint basis, which is only valid once Update has run.
   * @param {Array} out - caller-owned mat4
   * @returns {Array} out
   */
  GetSourceTransform(out)
  {
    return mat4.copy(out, this._sourceTransform);
  }

  /**
   * Copies the destination endpoint basis, which is only valid once Update has run.
   * @param {Array} out - caller-owned mat4
   * @returns {Array} out
   * @carbon
   */
  GetDestinationTransform(out)
  {
    return mat4.copy(out, this._destinationTransform);
  }

  /** Deferred descriptor for Carbon's MAX_QUAD_COUNT float2 vertex buffer. */
  static _sourceEmitterArguments = new ITr2GenericEmitterUpdateArguments();

  static _destinationEmitterArguments = new ITr2GenericEmitterUpdateArguments();

  /**
   * Carbon: EveStretch2::GetDebugOptions (trinity/trinity/Eve/Renderable/Stretch/EveStretch2.cpp:420-423).
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Stretch bounds");
  }

  /**
   * Carbon RenderDebugInfo (EveStretch2.cpp:425-435): with the "Stretch bounds" option, draws the bounds UpdateVisibility
   * tests, once as a box in the source's space and once as the world-space box that holds it.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Stretch bounds"))
    {
      const { box3_0, vec3_0, vec3_1 } = EveStretch2.scratch;
      const owner = Tr2DebugObjectReference.create__Object(this);
      const color = Tr2DebugColor.create__Uint32ZFail(0xff00ffff, 0x2200ffff);
      const radius = this.boundingRadius;
      box3.set(box3_0, -radius, -radius, -radius, radius, radius, vec3.distance(this._destination, this._source) + radius);

      renderer.DrawBox__Transform(owner, this._sourceTransform, box3.getMin(vec3_0, box3_0), box3.getMax(vec3_1, box3_0), ITr2DebugRenderer2.Effect.Wireframe, color);
      box3.transformMat4(box3_0, box3_0, this._sourceTransform);
      renderer.DrawBox__MinMax(owner, box3.getMin(vec3_0, box3_0), box3.getMax(vec3_1, box3_0), ITr2DebugRenderer2.Effect.Wireframe, color);
    }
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

// EveStretch2_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
