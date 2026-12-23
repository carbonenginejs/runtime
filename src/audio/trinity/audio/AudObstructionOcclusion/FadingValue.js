import { meta } from "#schema";
// Source: audio/src/AudObstructionOcclusion.h + AudObstructionOcclusion.cpp
// Headless behavior port. The host supplies blockage; this class performs no
// ray casting and leaves the audible obstruction/occlusion law to the backend.

// Nested AudObstructionOcclusion::FadingValue, split for class findability.
function ClampUnit(value)
{
  return Math.max(0, Math.min(1, Number(value)));
}

/** One obstruction or occlusion value fading towards an authored target. */
@meta.define({"name":"AudObstructionOcclusion::FadingValue","carbon":"AudObstructionOcclusion::FadingValue"})
export class FadingValue
{
  /** currentValue (float) */
  currentValue = 0;

  /** targetValue (float) */
  targetValue = 0;

  /**
   * Clamps and stores the next fade target.
   *
   * @implemented
   * @param {number} target The target, clamped to 0..1.
   */
  SetTarget(target)
  {
    this.targetValue = ClampUnit(target);
  }

  /**
   * Advances linearly by one clock delta and reports a live-value change.
   *
   * @adapted clamps to the target only; std::clamp's old-value bound (cpp:379, 383) acts only on a negative step.
   * @param {number} deltaSeconds The elapsed time in seconds.
   * @param {number} fadeRate The fade speed in value units per second; 0 or less snaps to the target.
   * @returns {boolean} Whether the current value changed.
   */
  Advance(deltaSeconds, fadeRate)
  {
    if (this.currentValue === this.targetValue)
    {
      return false;
    }
    if (fadeRate <= 0)
    {
      this.currentValue = this.targetValue;
      return true;
    }

    const previous = this.currentValue;
    const step = fadeRate * deltaSeconds;

    if (previous > this.targetValue)
    {
      this.currentValue = Math.max(this.targetValue, previous - step);
    }
    else
    {
      this.currentValue = Math.min(this.targetValue, previous + step);
    }
    return this.currentValue !== previous;
  }

  /**
   * Applies the target immediately for a newly tracked emitter.
   *
   * @implemented
   */
  SnapToTarget()
  {
    this.currentValue = this.targetValue;
  }
}
