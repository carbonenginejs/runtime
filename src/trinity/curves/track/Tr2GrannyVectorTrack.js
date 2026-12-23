// Source: trinity/trinity/Curves/Tr2GrannyVectorTrack.h
// Source: trinity/trinity/Curves/Tr2GrannyVectorTrack.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { CjsGrannyCurves } from "./CjsGrannyCurves.js";
import { Tr2GrannyTrack } from "./Tr2GrannyTrack.js";


/**
 * Granny track that samples a named one-dimensional vector track and exposes it
 * as a scalar value.
 */
@be.define({
  name: "Tr2GrannyVectorTrack",
  // Tr2GrannyVectorTrack.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ Tr2GrannyTrack ],
  // Tr2GrannyVectorTrack_Blue.cpp:10-13, in Carbon's order.
  members: [
    [ be.ATTR, "value", be.READ ]
  ],
  chainTo: Tr2GrannyTrack
})
export class Tr2GrannyVectorTrack extends Tr2GrannyTrack
{
  /** m_value (float) [READ] */
  @type.float32
  value = 0;

  /** @carbon */
  _valueCurve = null;

  /** Scratch for the sampled key value. */
  _valueScratch = [0];

  /**
   * Checks whether vector track handles are ready.
   *
   * @implemented
   * @returns {boolean} Whether the value curve is set.
   * @carbon
   */
  TracksReady()
  {
    return this._valueCurve !== null;
  }

  /**
   * Clears vector track handles.
   *
   * @implemented
   * @carbon
   */
  ResetTracks()
  {
    this._valueCurve = null;
  }

  /**
   * Applies vector track handles.
   *
   * @adapted the Granny SDK is not available in JavaScript: finds the vector track and decodes its curve through
   *   CjsGrannyCurves; when the curve does not decode it returns before setting the duration, where Carbon sets the
   *   duration and the curve pointer for any named track.
   * @param {object} group The track group to find the named vector track in.
   * @param {number} duration The animation's duration in seconds.
   * @param {number} _timeStep The animation's time step in seconds; unused.
   * @carbon
   */
  ApplyTracks(group, duration, _timeStep)
  {
    const track = CjsGrannyCurves.findVectorTrack(group, this.name);
    if (!track)
    {
      return;
    }
    const valueCurve = CjsGrannyCurves.decodeGrannyCurve(track.valueCurve, 1);
    if (!valueCurve)
    {
      return;
    }
    this.duration = duration;
    this._valueCurve = valueCurve;
    this.UpdateValue(0);
  }

  /**
   * Updates sampled vector value. A keyframed curve is read with Carbon's own
   * GetKeyFrameAtT, anything else with the Granny evaluator stand-in
   * (Tr2GrannyVectorTrack.cpp:21-32).
   *
   * @adapted the Granny SDK is not available in JavaScript: CjsGrannyCurves.sampleGrannyCurve stands in for
   *   GrannyEvaluateCurveAtT and is passed `cycle`, where Carbon passes false for each flag; passes the time as a
   *   double, where Carbon narrows it to float; getKeyFrameAtT clamps the end time to the last frame (CE-194).
   * @param {number} time Track-local time in seconds.
   * @carbon
   */
  UpdateValueImpl(time)
  {
    if (this._valueCurve.keyframed)
    {
      CjsGrannyCurves.getKeyFrameAtT(this._valueScratch, this._valueCurve, time, this.duration);
    }
    else
    {
      CjsGrannyCurves.sampleGrannyCurve(this._valueScratch, this._valueCurve, time, this.cycle, this.duration);
    }
    this.value = this._valueScratch[0];
  }
}
