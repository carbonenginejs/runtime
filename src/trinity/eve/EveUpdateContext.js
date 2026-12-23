// Source: trinity/trinity/Eve/EveUpdateContext.h
//
// Hand-maintained (NOT generated). Promoted out of src/trinity/generated because this
// per-frame context carries a runtime-only composition reference - device
// (TriDevice) - that does not exist in the Carbon schema and would be dropped
// on every regeneration. The schema
// scan of EveUpdateContext.h also emitted assignment-statement and local-variable
// artifacts (time / manager / ps / deltaT / originNow / originDelta - deltaT is
// computed on demand in Carbon, and the origin temporaries are UpdateOrigin
// locals) and left every scalar as @type.unknown; both are fixed here.
// Reviewed tools-core output copies skip this class because a hand-maintained
// source with the same name already exists.
//
// Field types verified against Carbon EveUpdateContext.h. Per the engine field
// rules: only reference fields (rootRef) default to null; scalars default to
// 0 / false and fixed vectors to a zero vector.
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { TriFrustum } from "../core/view/TriFrustum.js";
import { CcpTime } from "../../blue/CcpTime.js";

/**
 * Carries per-frame Eve timing, LOD, origin-rebasing, visibility, and runtime-composition state shared across scene updates.
 *
 * @carbon
 */
@meta.define({ name: "EveUpdateContext",
  notOwned: [
    "dataTextureManager",
    "gpuParticleSystem",
    "ballpark"
  ]
})
export class EveUpdateContext
{

  /**
   * m_currentTime (Be::Time, 100ns ticks)
   *
   * @carbon
   */
  @type.float64
  currentTime = 0;

  /**
   * m_lastTime (Be::Time, 100ns ticks)
   *
   * @carbon
   */
  @type.float64
  lastTime = 0;

  /**
   * m_visibilityThreshold (float)
   *
   * @carbon
   */
  @type.float32
  visibilityThreshold = 0;

  /**
   * m_highDetailThreshold (float)
   *
   * @carbon
   */
  @type.float32
  highDetailThreshold = 0;

  /**
   * m_mediumDetailThreshold (float)
   *
   * @carbon
   */
  @type.float32
  mediumDetailThreshold = 0;

  /**
   * m_lowDetailThreshold (float)
   *
   * @carbon
   */
  @type.float32
  lowDetailThreshold = 0;

  /**
   * m_lodFactor (float)
   *
   * @carbon
   */
  @type.float32
  lodFactor = 0;

  /**
   * m_invLodFactor (float)
   *
   * @carbon
   */
  @type.float32
  invLodFactor = 0;

  /**
   * m_raytracingEnabled (bool)
   *
   * @carbon
   */
  @type.boolean
  raytracingEnabled = false;

  /**
   * m_dataTextureManager (Tr2DataTextureManagerPtr)
   *
   * @carbon
   */
  @type.object.ref("Tr2DataTextureManager")
  dataTextureManager = null;

  /**
   * m_gpuParticleSystem (Tr2GpuParticleSystemPtr)
   *
   * @carbon
   */
  @type.object.ref("Tr2GpuParticleSystem")
  gpuParticleSystem = null;

  /**
   * m_ballpark (IEveBallparkPtr)
   *
   * @carbon
   */
  @type.object.ref("IEveBallpark")
  ballpark = null;

  /**
   * Borrowed Tr2ParallelTaskGroup* used during the scene update (EveUpdateContext.h:116-124,207).
   * @type {object|null} The scene-owned task group, cleared after its work completes.
   *
   * @carbon
   */
  taskGroup = null;

  /** m_frustum (TriFrustum) - Carbon holds one by value (EveUpdateContext.h:216), so a
   *
   * @carbon
   * context always has its own frustum; SetFrustum copies into it. */
  @type.object.embed("TriFrustum")
  frustum = new TriFrustum();

  /** m_origin (Vector3d) - double-precision world origin for camera-relative
   * rebasing. Carbon initializes it to UNINITIALIZED_ORIGIN (Infinity sentinel)
   *
   * @carbon
   * so the first UpdateOrigin produces no shift. */
  @type.vec3d
  origin = new Float64Array(3).fill(Infinity); // alloc: doubles; no math type holds a double vector

  /**
   * m_originShift (Vector3)
   *
   * @carbon
   */
  @type.vec3
  originShift = vec3.create();

  /**
   * m_originShiftRemainder (Vector3d)
   *
   * @carbon
   */
  @type.vec3d
  originShiftRemainder = new Float64Array(3); // alloc: doubles; no math type holds a double vector

  // --- Runtime composition (NOT in the Carbon schema) ---------------------
  // device -> TriDevice, swappable per pass; a reference field, default null.
  // The view is not here: it is the Tr2Renderer statics, as in Carbon.

  /** device (TriDevice) - GPU managers and command surface. */
  @type.rootRef("TriDevice")
  device = null;

  /**
   * Current frame time in raw 100ns ticks (Carbon EveUpdateContext::GetTime).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetTime()
  {
    return this.currentTime;
  }

  /**
   * Shifts the current time into lastTime and stores the new raw tick timestamp
   * (Carbon EveUpdateContext::SetTime).
   *
   * @implemented
   * @param {number} time Frame timestamp in 100ns ticks.
   * @carbon
   */
  SetTime(time)
  {
    this.lastTime = this.currentTime;
    this.currentTime = time;
  }

  /**
   * Seconds elapsed since the previous frame, computed on demand as Carbon does
   * (EveUpdateContext.h:51-58). The tick difference is narrowed to float seconds
   * through TimeAsFloat; the result is zero while the previous timestamp is zero.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetDeltaT()
  {
    return this.lastTime !== 0 ? CcpTime.timeAsFloat(this.currentTime - this.lastTime) : 0;
  }

  /**
   * Tracks the world origin from the ballpark's reference point and computes the
   * per-frame origin shift (Carbon EveUpdateContext::UpdateOrigin): the
   * double-precision delta is split into a float32 shift plus a double residual
   * carried into the next frame; no shift is produced on the first stamped frame
   * (origin still at the Infinity sentinel). Per our out-last convention its
   * reference-point read is
   * GetReferencePoint(time, outVector3d) (Carbon passes the out pointer first).
   *
   * @adapted no Vector3d type: the split runs per axis on Float64Array storage, and GetReferencePoint takes its out
   *   vector last. The ballpark is tested for null where Carbon casts it to IEveReferencePoint and tests the cast, and
   *   an undefined ballpark is stored as null.
   * @param {Object|null} ballpark
   * @carbon
   */
  UpdateOrigin(ballpark)
  {
    this.ballpark = ballpark ?? null;

    if (!ballpark)
    {
      return;
    }

    const originNow = EveUpdateContext._originScratch;
    ballpark.GetReferencePoint(this.currentTime, originNow);

    if (this.origin[0] !== Infinity)
    {
      // originDelta = originNow - m_origin + m_originShiftRemainder (double),
      // then split into float32 (originShift, negated) + double residual.
      for (let axis = 0; axis < 3; axis++)
      {
        const delta = originNow[axis] - this.origin[axis] + this.originShiftRemainder[axis];
        const deltaF = Math.fround(delta);
        this.originShiftRemainder[axis] = delta - deltaF;
        this.originShift[axis] = -deltaF;
      }
    }
    this.origin.set(originNow);
  }

  /**
   * World origin, or (0,0,0) while still uninitialized (Carbon
   * EveUpdateContext::GetOrigin).
   *
   * @adapted Carbon returns Vector3d by value; a new Float64Array copy stands in.
   * @returns {Float64Array}
   * @carbon
   */
  GetOrigin()
  {
    // Carbon returns Vector3d by value (h:107-114).
    return this.origin[0] !== Infinity ? new Float64Array(this.origin) : new Float64Array(3);
  }

  /**
   * Float32 origin shift for the current frame (Carbon
   * EveUpdateContext::GetOriginShift).
   *
   * @implemented
   * @returns {Float32Array}
   * @carbon
   */
  GetOriginShift()
  {
    // Carbon returns Vector3 by value (h:103-106).
    return vec3.clone(this.originShift);
  }

  /**
   * Carbon EveUpdateContext::GetDataTextureManager (h:61-64).
   *
   * @implemented
   * @returns {Object|null}
   * @carbon
   */
  GetDataTextureManager()
  {
    return this.dataTextureManager;
  }

  /**
   * Carbon EveUpdateContext::SetDataTextureManager (h:65-68).
   *
   * @implemented
   * @param {Object|null} manager
   * @carbon
   */
  SetDataTextureManager(manager)
  {
    this.dataTextureManager = manager ?? null;
  }

  /**
   * Carbon EveUpdateContext::GetGpuParticleSystem (h:70-73).
   *
   * @implemented
   * @returns {Object|null}
   * @carbon
   */
  GetGpuParticleSystem()
  {
    return this.gpuParticleSystem;
  }

  /**
   * Carbon EveUpdateContext::SetGpuParticleSystem (h:74-77).
   * Shared assignment never destroys the old system; JS callers explicitly Destroy
   * only when its final owner releases it, replacing Carbon shared-pointer destruction.
   *
   * @adapted no reference counting: assigning does not release the old system, its final owner destroys it. An
   *   undefined ps is stored as null.
   * @param {Object|null} ps
   * @carbon
   */
  SetGpuParticleSystem(ps)
  {
    this.gpuParticleSystem = ps ?? null;
  }

  /**
   * Carbon EveUpdateContext::GetBallpark (h:79-82) - stamped by UpdateOrigin.
   *
   * @implemented
   * @returns {Object|null}
   * @carbon
   */
  GetBallpark()
  {
    return this.ballpark;
  }

  /**
   * Carbon EveUpdateContext::SetTaskGroup (h:116-119).
   *
   * @implemented
   * @param {Object|null} taskGroup
   * @carbon
   */
  SetTaskGroup(taskGroup)
  {
    this.taskGroup = taskGroup ?? null;
  }

  /**
   * Carbon EveUpdateContext::GetTaskGroup (h:121-124).
   *
   * @implemented
   * @returns {Object|null}
   * @carbon
   */
  GetTaskGroup()
  {
    return this.taskGroup;
  }

  /**
   * Carbon EveUpdateContext::SetVisibilityThreshold (h:126-129).
   *
   * @implemented
   * @param {number} visibilityThreshold
   * @carbon
   */
  SetVisibilityThreshold(visibilityThreshold)
  {
    this.visibilityThreshold = visibilityThreshold;
  }

  /**
   * Carbon EveUpdateContext::GetVisibilityThreshold (h:131-134).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetVisibilityThreshold()
  {
    return this.visibilityThreshold;
  }

  /**
   * Carbon EveUpdateContext::SetHighDetailThreshold (h:136-139).
   *
   * @implemented
   * @param {number} highDetailThreshold
   * @carbon
   */
  SetHighDetailThreshold(highDetailThreshold)
  {
    this.highDetailThreshold = highDetailThreshold;
  }

  /**
   * Carbon EveUpdateContext::GetHighDetailThreshold (h:141-144).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetHighDetailThreshold()
  {
    return this.highDetailThreshold;
  }

  /**
   * Carbon EveUpdateContext::SetMediumDetailThreshold (h:146-149).
   *
   * @implemented
   * @param {number} mediumDetailThreshold
   * @carbon
   */
  SetMediumDetailThreshold(mediumDetailThreshold)
  {
    this.mediumDetailThreshold = mediumDetailThreshold;
  }

  /**
   * Carbon EveUpdateContext::GetMediumDetailThreshold (h:151-154).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetMediumDetailThreshold()
  {
    return this.mediumDetailThreshold;
  }

  /**
   * Carbon EveUpdateContext::SetLowDetailThreshold (h:156-159).
   *
   * @implemented
   * @param {number} lowDetailThreshold
   * @carbon
   */
  SetLowDetailThreshold(lowDetailThreshold)
  {
    this.lowDetailThreshold = lowDetailThreshold;
  }

  /**
   * Carbon EveUpdateContext::GetLowDetailThreshold (h:161-164).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetLowDetailThreshold()
  {
    return this.lowDetailThreshold;
  }

  /**
   * Carbon EveUpdateContext::SetLodFactor (h:166-170) - maintains the
   * invariant invLodFactor = 1 / lodFactor (no zero guard, matching Carbon).
   *
   * @implemented
   * @param {number} lodFactor
   * @carbon
   */
  SetLodFactor(lodFactor)
  {
    this.lodFactor = lodFactor;
    this.invLodFactor = 1 / lodFactor;
  }

  /**
   * Carbon EveUpdateContext::GetLodFactor (h:172-175).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetLodFactor()
  {
    return this.lodFactor;
  }

  /**
   * Carbon EveUpdateContext::GetInvLodFactor (h:177-180).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetInvLodFactor()
  {
    return this.invLodFactor;
  }

  /**
   * Carbon EveUpdateContext::SetFrustum (h:182-185): takes the frustum by
   * value and assigns it into the context's own.
   *
   * @implemented
   * @param {TriFrustum} frustum
   * @carbon
   */
  SetFrustum(frustum)
  {
    this.frustum.Copy(frustum);
  }

  /**
   * Carbon EveUpdateContext::GetFrustum (h:187-190).
   *
   * @implemented
   * @returns {TriFrustum}
   * @carbon
   */
  GetFrustum()
  {
    return this.frustum;
  }

  static _originScratch = new Float64Array(3); // alloc: doubles; no math type holds a double vector

}
