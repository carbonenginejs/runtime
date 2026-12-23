import { meta } from "#schema";
// Source: audio/src/AudObstructionOcclusion.h + AudObstructionOcclusion.cpp
// Nested AudObstructionOcclusion::EmitterState.
// Headless behavior port. The host supplies blockage; this class performs no
// ray casting and leaves the audible obstruction/occlusion law to the backend.

import { FadingValue } from "./FadingValue.js";

/** Obstruction/occlusion fade state retained for one registered emitter. */
@meta.define({"name":"AudObstructionOcclusion::EmitterState","carbon":"AudObstructionOcclusion::EmitterState"})
export class AudObstructionOcclusionEmitterState
{
  /** obstruction (FadingValue) */
  obstruction = new FadingValue();

  /** occlusion (FadingValue) */
  occlusion = new FadingValue();

  /** needsSend (bool) */
  needsSend = true;

  /**
   * Carbon EmitterState::SetTargets (AudObstructionOcclusion.h:117-129): aims both fades at the targets. A snap jumps
   * straight to them and marks the entry for sending, since Update() only sends what a fade changed.
   *
   * @implemented
   * @param {number} obstructionTarget The obstruction target.
   * @param {number} occlusionTarget The occlusion target.
   * @param {boolean} snap Whether to jump to the targets at once.
   */
  SetTargets(obstructionTarget, occlusionTarget, snap)
  {
    this.obstruction.SetTarget(obstructionTarget);
    this.occlusion.SetTarget(occlusionTarget);
    if (snap)
    {
      this.obstruction.SnapToTarget();
      this.occlusion.SnapToTarget();
      this.needsSend = true;
    }
  }

  /**
   * Carbon EmitterState::IsClear (AudObstructionOcclusion.h:131-136): both values are 0 and not fading.
   *
   * @implemented
   * @returns {boolean} Whether obstruction and occlusion are both at and aimed at 0.
   */
  IsClear()
  {
    return this.obstruction.currentValue === 0 && this.obstruction.targetValue === 0
      && this.occlusion.currentValue === 0 && this.occlusion.targetValue === 0;
  }
}
