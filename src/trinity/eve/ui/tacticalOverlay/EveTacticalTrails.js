import { exposure as be } from "#be";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
// Source: trinity/trinity/Eve/UI/EveTacticalTrails.h
// Source: trinity/trinity/Eve/UI/EveTacticalTrails.cpp
// Hand-maintained after promotion from generated schema intake.
import { type } from "#schema";
import { CcpTime } from "#blue";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { EveTacticalTrailsPostion } from "./EveTacticalTrailsPostion.js";
import { EveTacticalTrailsTrackedObject } from "./EveTacticalTrailsTrackedObject.js";
import { TriBatchType, RenderingMode } from "#consts/graphics";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { Tr2BufferAL } from "../../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Failed } from "../../../../trinityal/ALResult.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/Tr2RenderBatch.js";

/**
 * A kept control point: a Postion holding the position and the time, as Carbon's UpdateSyncronous pushes one
 * (`object.positions.push_back( { position, now } )`).
 *
 * @param {ArrayLike<number>} position The ball's position.
 * @param {number} time The time it was taken.
 * @returns {EveTacticalTrailsPostion} The control point.
 */
function newPostion(position, time)
{
  const point = new EveTacticalTrailsPostion();
  point.position.set(position);
  point.time = time;
  return point;
}


// Carbon's anonymous-namespace LineVertex (EveTacticalTrails.cpp:15-21):
// { Vector3 position; Vector3 lineDir; float time; Vector2 quad; } - nine
// floats, 36 bytes.
const LINE_VERTEX_FLOATS = 9;

/** "4 triangles: one quad and two connectors" (cpp:37). */
const SEGMENT_VERTEX_COUNT = 12;

// The trail declaration, built as Carbon builds it inside UpdateGraphicsState
// (cpp:189-201); the ledger lands on the 36-byte LineVertex.
const TRAIL_VERTEX_DEFINITION = new Tr2VertexDefinition();
TRAIL_VERTEX_DEFINITION.Add("FLOAT32_3", "POSITION");
TRAIL_VERTEX_DEFINITION.Add("FLOAT32_3", "TEXCOORD", 0);
TRAIL_VERTEX_DEFINITION.Add("FLOAT32_1", "TEXCOORD", 1);
TRAIL_VERTEX_DEFINITION.Add("FLOAT32_2", "TEXCOORD", 2);

const LINE_VERTEX_BYTES = TRAIL_VERTEX_DEFINITION.nextOffset[0];


/**
 * Carbon's EveTacticalTrails: fading trails behind registered objects (destiny balls), sampled each frame as control
 * points relative to the ego ball and drawn as a strip of quads with connectors, transparent under RM_ALPHA.
 */
@be.define({
  notOwned: [
    "egoBall"
  ],
  name: "EveTacticalTrails",
  // EveTacticalTrails.h:11-14: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObject2, ITr2Renderable, Tr2DeviceResource ],
  // EveTacticalTrails_Blue.cpp:11-28, in Carbon's order.
  interfaces: [ IEveSpaceObject2, ITr2Renderable ],
  members: [
    [ be.ATTR, "fadeOutTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "trailEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "egoBall", be.READWRITE ],
    [ be.ATTR, "segments", be.READ ],
    [ be.METHOD, "RegisterObject", be.WRAP ],
    [ be.METHOD, "UnregisterObject", be.WRAP ]
  ]
})
export class EveTacticalTrails extends IEveSpaceObject2
{
  /**
   * m_vertexDeclHandle, interned on first need.
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer, filled by UpdateGraphicsState.
   *
   * @carbon
   */
  _vertexBuffer = new Tr2BufferAL();

  /** The LineVertex records an upload copies from, grown with the segment count (Carbon allocates from the pool). */
  _staging = new Float32Array(0);

  /**
   * m_egoBallPosition (Vector3d): the double-precision origin every trail position is rebased against.
   *
   * @carbon
   */
  _egoBallPosition = new Float64Array(3); // alloc: Carbon Vector3d; no double-precision math type

  /**
   * m_trackedObjects: TrackedObject records (h:65), each ball held by a WeakRef (Carbon's BlueWeakRef).
   *
   * @carbon
   */
  @type.object.embed.array("EveTacticalTrails::TrackedObject")
  trackedObjects = [];

  /** m_segmentCount (uint32_t) [READ] */
  @type.uint32
  segments = 0;

  /** m_egoBall (ITriVectorFunctionPtr) [READWRITE] */
  @type.object.ref("ITriVectorFunction")
  egoBall = null;

  /** m_trailEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  trailEffect = null;

  /** m_fadeOutTime (float) [READWRITE, PERSIST]: seconds for a trail to fade out. */
  @type.float32
  fadeOutTime = 5;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveTacticalTrails.h:11-14).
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
   * Releases the declaration and vertex storage; the next update rebuilds the trail.
   * Carbon: trinity/Eve/UI/EveTacticalTrails.cpp:73-81 and 244-258.
   *
   * @adapted idle release destroys the buffer retained by Carbon, freeing
   *   strongly registered AL storage without deterministic member destruction.
   * @carbon
   * @param {number} _storage The TriStorageFlags; unused.
   */
  ReleaseResources(_storage)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
  }

  /**
   * Carbon OnPrepareResources (cpp:78-81): nothing to prepare; the buffer is built on demand.
   * Nothing prepares during a build, as in Carbon (constructor, cpp:69-72): the vertex buffer is
   * sized by the segment count, so the update creates or grows it where it fills it
   * (cpp:244-247).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Releases final ownership because JavaScript has no deterministic destructor.
   *
   * Carbon: ~EveTacticalTrails, implicit: m_vertexBuffer (trinity/trinity/Eve/UI/EveTacticalTrails.h:62).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Carbon RegisterObject (cpp:84-102): tracks a ball that will leave a trail as it moves. A null object or one
   * already tracked is logged and ignored. The ball is held weakly, as Carbon's BlueWeakRef holds it.
   *
   * @implemented
   * @param {ITriVectorFunction|null} object The ball to track.
   */
  RegisterObject(object)
  {
    if (!object)
    {
      console.error("EveTacticalTrails::RegisterObject: Object is null");
      return;
    }
    const found = this.trackedObjects.some(entry => entry.ball !== null && entry.ball.deref() === object);
    if (found)
    {
      console.warn("EveTacticalTrails::RegisterObject: Object already registered");
      return;
    }
    // Carbon: TrackedObject newObject; newObject.ball = object (cpp:91-96).
    const newObject = new EveTacticalTrailsTrackedObject();
    newObject.ball = new WeakRef(object);
    this.trackedObjects.push(newObject);
  }

  /**
   * Carbon UnregisterObject (cpp:104-111): stops tracking a ball; its trail fades out first.
   *
   * @implemented
   * @param {ITriVectorFunction} object The ball to stop tracking.
   */
  UnregisterObject(object)
  {
    const found = this.trackedObjects.find(entry => entry.ball !== null && entry.ball.deref() === object);
    if (found) found.ball = null;
  }

  /**
   * Carbon UpdateSyncronous (cpp:113-172). Drops control points older than fadeOutTime, keeping the one before the
   * first live point, and forgets an unregistered or freed object once its trail has faded. Each tracked ball then
   * adds a control point: a new one when the path bends by more than a metre from the last segment's line, turns
   * back, or the last segment is over 10 km long; otherwise it moves the last point. Finally it samples the ego ball
   * and rebuilds the vertices.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the time, in Blue ticks, at which the balls are sampled.
   */
  UpdateSyncronous(updateContext)
  {
    const now = updateContext.GetTime();
    // Remove expired control points.
    for (let i = 0; i < this.trackedObjects.length; i++)
    {
      const object = this.trackedObjects[i];
      const positions = object.positions;
      if (positions.length >= 2)
      {
        let it = 0;
        while (it + 1 !== positions.length && CcpTime.timeAsFloat(now - positions[it + 1].time) > this.fadeOutTime) ++it;
        positions.splice(0, it);
      }
    }
    // A ball the garbage collector freed reads as null, as a cleared BlueWeakRef does.
    for (let j = 0; j < this.trackedObjects.length; j++)
    {
      const object = this.trackedObjects[j];
      if (object.ball !== null && object.ball.deref() === undefined) object.ball = null;
    }
    // Remove deleted objects once their trails have fully faded out.
    this.trackedObjects = this.trackedObjects.filter(object => object.ball !== null || object.positions.length >= 2);

    // Add new control points.
    const { vec3d_0 } = EveTacticalTrails.scratch;
    for (let k = 0; k < this.trackedObjects.length; k++)
    {
      const object = this.trackedObjects[k];
      if (object.ball === null) continue;
      const position = object.ball.deref().InterpolatedPosition(now, vec3.set(vec3d_0, 0, 0, 0));
      const positions = object.positions;
      if (positions.length < 2)
      {
        positions.push(newPostion(position, now)); // alloc: a kept control point
      }
      else
      {
        const p0 = positions[positions.length - 2].position;
        const p1 = positions[positions.length - 1].position;

        const distance = EveTacticalTrails._DistanceFromPointToLine(p1, p0, position);
        const towards = (position[0] - p1[0]) * (p0[0] - p1[0]) + (position[1] - p1[1]) * (p0[1] - p1[1])
          + (position[2] - p1[2]) * (p0[2] - p1[2]);
        if (distance > 1 || towards > 0 || vec3.distance(p1, p0) > 10000)
        {
          positions.push(newPostion(position, now)); // alloc: a kept control point
        }
        else
        {
          const last = positions[positions.length - 1];
          vec3.copy(last.position, position);
          last.time = now;
        }
      }
    }

    if (this.egoBall) this.egoBall.InterpolatedPosition(now, this._egoBallPosition);
    else vec3.set(this._egoBallPosition, 0, 0, 0);

    this.UpdateGraphicsState(now);
  }

  /**
   * Carbon UpdateGraphicsState (cpp:174-258): counts the frame's segments, interns the line declaration on first
   * need, and packs twelve LineVertex records per segment. Positions are rebased against the ego ball in double
   * precision, then stored as floats; each point fades as TimeAsFloat( now - time ) / fadeOutTime, and the final
   * segment's third point is extrapolated as pos2 + (pos2 - pos1). The records go into the vertex buffer, which grows
   * to max(1024, 2x need) vertices when short; a failed map zeroes the segment count.
   *
   * @implemented
   * @param {number} now Scene time in Blue ticks.
   * @carbon
   */
  UpdateGraphicsState(now)
  {
    this.segments = this.trackedObjects.reduce((sum, object) => sum + Math.max(object.positions.length, 1) - 1, 0);
    if (this.segments === 0) return;

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    if (!renderContext.IsValid())
    {
      this.segments = 0;
      return;
    }

    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(TRAIL_VERTEX_DEFINITION);
    }

    const needed = this.segments * SEGMENT_VERTEX_COUNT;
    if (this._staging.length < needed * LINE_VERTEX_FLOATS)
    {
      this._staging = new Float32Array(needed * LINE_VERTEX_FLOATS); // alloc: grows with the segment count
    }
    const floats = this._staging;
    // vec3_0 is pos1, vec3_1 pos2 and vec3_2 posNext (cpp:220-238).
    const { vec3_0, vec3_1, vec3_2 } = EveTacticalTrails.scratch;
    const ego = this._egoBallPosition;
    let base = 0;
    for (let j = 0; j < this.trackedObjects.length; j++)
    {
      const object = this.trackedObjects[j];
      const positions = object.positions;
      if (positions.length < 2) continue;

      vec3.subtract(vec3_0, positions[0].position, ego);
      let time1 = CcpTime.timeAsFloat(now - positions[0].time) / this.fadeOutTime;
      vec3.subtract(vec3_1, positions[1].position, ego);

      for (let i = 0; i + 1 < positions.length; i++)
      {
        const time2 = CcpTime.timeAsFloat(now - positions[i + 1].time) / this.fadeOutTime;
        if (i + 2 >= positions.length) vec3.scaleAndAdd(vec3_2, vec3_1, vec3.subtract(vec3_2, vec3_1, vec3_0), 1);
        else vec3.subtract(vec3_2, positions[i + 2].position, ego);
        EveTacticalTrails._WriteLineVerticesToBuffer(vec3_0, time1, vec3_1, time2, vec3_2, floats, base);
        base += SEGMENT_VERTEX_COUNT * LINE_VERTEX_FLOATS;
        vec3.copy(vec3_0, vec3_1);
        vec3.copy(vec3_1, vec3_2);
        time1 = time2;
      }
    }

    if (!this._vertexBuffer.IsValid() || this._vertexBuffer.GetDesc().count < needed)
    {
      const capacity = Math.max(1024, needed * 2);
      this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(LINE_VERTEX_BYTES, capacity, Tr2GpuUsage.VERTEX_BUFFER,
        Tr2CpuUsage.WRITE_OFTEN), null, renderContext);
    }
    const mapping = this._vertexBuffer.IsValid() ? this._vertexBuffer.MapForWriting(renderContext) : null;
    if (mapping !== null && !Failed(mapping.result) && mapping.data)
    {
      mapping.data.set(new Uint8Array(floats.buffer, 0, needed * LINE_VERTEX_BYTES)); // alloc: byte view for the upload
      this._vertexBuffer.UnmapForWriting(renderContext);
    }
    else
    {
      this.segments = 0;
    }
  }

  /**
   * Carbon UpdateAsyncronous (cpp:261-263): nothing to do.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Carbon UpdateVisibility (cpp:265-267): nothing to do; the trails are never culled.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {mat4} _parentTransform The parent transform; unused.
   */
  UpdateVisibility(_updateContext, _parentTransform)
  {
  }

  /**
   * Carbon's GetRenderables( renderables, impostors ) (cpp:269-272): always the trails themselves.
   *
   * @implemented
   * @carbon
   * @param {Array} out Receives these trails.
   * @param {*} [_impostors=null] The impostor manager; unused.
   * @returns {Array} `out`.
   */
  GetRenderables__Impostors(out, _impostors = null)
  {
    out.push(this);
    return out;
  }

  /**
   * Carbon GetBoundingSphere (cpp:274-277): the trails have none.
   *
   * @implemented
   * @carbon
   * @param {vec4} _sphere The output sphere; left untouched.
   * @param {number} [_query=0] The bounding-sphere query; unused.
   * @returns {boolean} Always false.
   */
  GetBoundingSphere(_sphere, _query = 0)
  {
    return false;
  }

  /**
   * Carbon UpdateModelCenterWorldPosition (cpp:279-282): the origin.
   *
   * @implemented
   * @carbon
   * @param {vec3} position Receives the origin.
   * @param {number} _time The time; unused.
   */
  UpdateModelCenterWorldPosition(position, _time)
  {
    vec3.set(position, 0, 0, 0);
  }

  /**
   * Carbon GetModelCenterWorldPosition (cpp:284-287): the origin.
   *
   * @implemented
   * @carbon
   * @param {vec3} position Receives the origin.
   */
  GetModelCenterWorldPosition(position)
  {
    vec3.set(position, 0, 0, 0);
  }

  /**
   * Carbon GetLocalBoundingBox (cpp:289-292): the trails have none.
   *
   * @implemented
   * @carbon
   * @param {vec3} _min The output minimum corner; left untouched.
   * @param {vec3} _max The output maximum corner; left untouched.
   * @returns {boolean} Always false.
   */
  GetLocalBoundingBox(_min, _max)
  {
    return false;
  }

  /**
   * Carbon GetLocalToWorldTransform (cpp:294-297): the identity.
   *
   * @implemented
   * @carbon
   * @param {mat4} transform Receives the identity matrix.
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  /**
   * Carbon GetBatches (cpp:299-317): transparent only; with segments, a vertex buffer and a declaration, one draw of
   * twelve vertices per segment under RM_ALPHA.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches Receives the batch.
   * @param {number} batchType The TriBatchType being drawn; only the transparent pass draws.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {number} _reason The render reason; unused.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT) return;
    if (this.segments === 0) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing makes the declaration.
    if (!this.IsGood() || !this._vertexBuffer.IsValid() || this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.trailEffect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, this._vertexBuffer, LINE_VERTEX_BYTES);
    batch.SetDrawInstanced(SEGMENT_VERTEX_COUNT * this.segments, 1, 0, 0);
    batch.SetRenderingMode(RenderingMode.RM_ALPHA);
    batches.Commit(batch);
  }

  /**
   * Carbon EveTacticalTrails::HasTransparentBatches is always true (cpp:319-322).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Carbon EveTacticalTrails::GetSortValue is zero (cpp:324-327).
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
   * Carbon EveTacticalTrails::GetPerObjectData returns null (cpp:329-332).
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} _accumulator The accumulator; unused.
   * @returns {null} Always null.
   */
  GetPerObjectData(_accumulator)
  {
    return null;
  }

  /**
   * Carbon's anonymous-namespace DistanceFromPointToLine (cpp:23-35), in double precision.
   *
   * @param {vec3} point The point.
   * @param {vec3} lineStart The start of the line.
   * @param {vec3} lineEnd The end of the line.
   * @returns {number} The distance from the point to the line, or to lineStart when the line has no length.
   */
  static _DistanceFromPointToLine(point, lineStart, lineEnd)
  {
    const lx = lineEnd[0] - lineStart[0], ly = lineEnd[1] - lineStart[1], lz = lineEnd[2] - lineStart[2];
    const px = point[0] - lineStart[0], py = point[1] - lineStart[1], pz = point[2] - lineStart[2];
    const lineLengthSquared = lx * lx + ly * ly + lz * lz;
    if (lineLengthSquared === 0) return Math.sqrt(px * px + py * py + pz * pz);
    const t = (px * lx + py * ly + pz * lz) / lineLengthSquared;
    const ex = px - lx * t, ey = py - ly * t, ez = pz - lz * t;
    return Math.sqrt(ex * ex + ey * ey + ez * ez);
  }

  /**
   * Carbon's anonymous-namespace WriteLineVerticesToBuffer (cpp:39-64): one segment's twelve vertices, row for row.
   * The segment quad is two triangles between pos1 and pos2, lineDir carrying the offset to the other end; the two
   * connector triangles fan pos2 towards pos3.
   *
   * @param {vec3} pos1 The segment start, relative to the ego ball.
   * @param {number} time1 The start point's age as a fraction of fadeOutTime.
   * @param {vec3} pos2 The segment end, relative to the ego ball.
   * @param {number} time2 The end point's age as a fraction of fadeOutTime.
   * @param {vec3} pos3 The next point, which the connector triangles fan towards.
   * @param {Float32Array} floats The vertex data to write.
   * @param {number} base The float offset of the segment's first vertex.
   */
  static _WriteLineVerticesToBuffer(pos1, time1, pos2, time2, pos3, floats, base)
  {
    const dx = pos2[0] - pos1[0], dy = pos2[1] - pos1[1], dz = pos2[2] - pos1[2];
    const nx = pos3[0] - pos2[0], ny = pos3[1] - pos2[1], nz = pos3[2] - pos2[2];
    const write = EveTacticalTrails._WriteLineVertex;

    write(floats, base, 0, pos1, dx, dy, dz, time1, -1, -1);
    write(floats, base, 1, pos1, dx, dy, dz, time1, -1, 1);
    write(floats, base, 2, pos2, -dx, -dy, -dz, time2, 1, -1);

    write(floats, base, 3, pos1, dx, dy, dz, time1, -1, 1);
    write(floats, base, 4, pos2, -dx, -dy, -dz, time2, 1, 1);
    write(floats, base, 5, pos2, -dx, -dy, -dz, time2, 1, -1);

    write(floats, base, 6, pos2, -dx, -dy, -dz, time2, 1, -1);
    write(floats, base, 7, pos2, -dx, -dy, -dz, time2, 1, 0);
    write(floats, base, 8, pos2, nx, ny, nz, time2, -1, -1);

    write(floats, base, 9, pos2, -dx, -dy, -dz, time2, 1, 0);
    write(floats, base, 10, pos2, -dx, -dy, -dz, time2, 1, 1);
    write(floats, base, 11, pos2, nx, ny, nz, time2, -1, -1);
  }

  /**
   * One LineVertex: position, lineDir, time, quad.
   *
   * @param {Float32Array} floats The vertex data to write.
   * @param {number} base The float offset of the segment's first vertex.
   * @param {number} index The vertex index within the segment.
   * @param {vec3} position The vertex position.
   * @param {number} dirX The x component of the line direction.
   * @param {number} dirY The y component of the line direction.
   * @param {number} dirZ The z component of the line direction.
   * @param {number} time The vertex age as a fraction of fadeOutTime.
   * @param {number} quadX The quad corner x, -1 or 1.
   * @param {number} quadY The quad corner y, -1 or 1.
   */
  static _WriteLineVertex(floats, base, index, position, dirX, dirY, dirZ, time, quadX, quadY)
  {
    let at = base + index * LINE_VERTEX_FLOATS;
    floats[at++] = position[0]; floats[at++] = position[1]; floats[at++] = position[2];
    floats[at++] = dirX; floats[at++] = dirY; floats[at++] = dirZ;
    floats[at++] = time;
    floats[at++] = quadX; floats[at] = quadY;
  }

  static scratch = {
    vec3_0: new Float64Array(3),
    vec3_1: new Float64Array(3),
    vec3_2: new Float64Array(3),
    vec3d_0: new Float64Array(3)
  };

  /**
   * Carbon EveTacticalTrails::Postion (private, h:48-52; Carbon's spelling).
   *
   * @carbon
   */
  static Postion = EveTacticalTrailsPostion;

  /**
   * Carbon EveTacticalTrails::TrackedObject (private, h:54-58).
   *
   * @carbon
   */
  static TrackedObject = EveTacticalTrailsTrackedObject;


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
}
