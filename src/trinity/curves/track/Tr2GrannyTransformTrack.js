// Source: trinity/trinity/Curves/Tr2GrannyTransformTrack.h
// Source: trinity/trinity/Curves/Tr2GrannyTransformTrack.cpp
import { exposure as be } from "#be";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { CjsGrannyCurves } from "./CjsGrannyCurves.js";
import { Tr2GrannyTrack } from "./Tr2GrannyTrack.js";


/**
 * Granny track that samples a bone's position, orientation and scale-shear
 * curves together, exposing them as a translation vector, rotation quaternion
 * and scale vector.
 */
@be.define({
  name: "Tr2GrannyTransformTrack",
  // Tr2GrannyTransformTrack.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ Tr2GrannyTrack ],
  // Tr2GrannyTransformTrack_Blue.cpp:10-21, in Carbon's order.
  members: [
    [ be.ATTR, "translation", be.READ ],
    [ be.ATTR, "rotation", be.READ ],
    [ be.ATTR, "scale", be.READ ],
    [ be.ATTR, "compressCurves", be.READWRITE ]
  ],
  chainTo: Tr2GrannyTrack
})
export class Tr2GrannyTransformTrack extends Tr2GrannyTrack
{
  /** m_compressCurves (bool) [READWRITE] */
  @type.boolean
  compressCurves = false;

  /** m_rotation (Quaternion) [READ] */
  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READ] */
  @type.vec3
  translation = vec3.create();

  /** m_scale (Vector3) [READ] */
  @type.vec3
  scale = vec3.create();

  /** @carbon */
  _positionCurve = null;

  /** @carbon */
  _orientationCurve = null;

  /** @carbon */
  _scaleCurve = null;

  /** Scratch for the sampled 3x3 scale-shear. */
  _scaleShearScratch = new Array(9).fill(0);

  /**
   * Checks whether transform track handles are ready.
   *
   * @implemented
   * @returns {boolean} Whether the position, orientation and scale curves are all set.
   * @carbon
   */
  TracksReady()
  {
    return this._positionCurve !== null && this._orientationCurve !== null && this._scaleCurve !== null;
  }

  /**
   * Clears transform track handles.
   *
   * @implemented
   * @carbon
   */
  ResetTracks()
  {
    this._positionCurve = null;
    this._orientationCurve = null;
    this._scaleCurve = null;
  }

  /**
   * Applies transform track handles.
   *
   * @adapted the Granny SDK is not available in JavaScript: decodes the three curves through CjsGrannyCurves and never
   *   recompresses them (CompressCurve), so compressCurves is not read and a keyframed scale-shear curve stays
   *   keyframed; when any curve does not decode it returns before setting the duration or a curve, where Carbon sets
   *   the duration first and then each curve.
   * @param {object} group The track group to find the named transform track in.
   * @param {number} duration The animation's duration in seconds.
   * @param {number} _timeStep The animation's time step in seconds; unused.
   * @carbon
   */
  ApplyTracks(group, duration, _timeStep)
  {
    const track = CjsGrannyCurves.findTransformTrack(group, this.name);
    if (!track)
    {
      return;
    }
    const positionCurve = CjsGrannyCurves.decodeGrannyCurve(track.position, 3);
    const orientationCurve = CjsGrannyCurves.decodeGrannyCurve(track.orientation, 4);
    const scaleCurve = CjsGrannyCurves.decodeGrannyCurve(track.scaleShear, 9);
    if (!positionCurve || !orientationCurve || !scaleCurve)
    {
      return;
    }
    this.duration = duration;
    this._positionCurve = positionCurve;
    this._orientationCurve = orientationCurve;
    this._scaleCurve = scaleCurve;
    this.UpdateValue(0);
  }

  /**
   * Updates sampled transform values. A keyframed position or orientation curve
   * is read with Carbon's own GetKeyFrameAtT, everything else with the Granny
   * evaluator stand-in; the scale curve always uses the evaluator
   * (Tr2GrannyTransformTrack.cpp:27-53).
   *
   * @adapted the Granny SDK is not available in JavaScript: CjsGrannyCurves.sampleGrannyCurve stands in for
   *   GrannyEvaluateCurveAtT and is passed `cycle`, where Carbon passes false for each flag; normalizes the rotation,
   *   which Carbon does not; passes the time as a double, where Carbon narrows it to float; getKeyFrameAtT clamps the
   *   end time to the last frame (CE-194).
   * @param {number} time Track-local time in seconds.
   * @carbon
   */
  UpdateValueImpl(time)
  {
    if (this._positionCurve.keyframed)
    {
      CjsGrannyCurves.getKeyFrameAtT(this.translation, this._positionCurve, time, this.duration);
    }
    else
    {
      CjsGrannyCurves.sampleGrannyCurve(this.translation, this._positionCurve, time, this.cycle, this.duration);
    }
    if (this._orientationCurve.keyframed)
    {
      CjsGrannyCurves.getKeyFrameAtT(this.rotation, this._orientationCurve, time, this.duration);
    }
    else
    {
      CjsGrannyCurves.sampleGrannyCurve(this.rotation, this._orientationCurve, time, this.cycle, this.duration);
    }
    quat.normalize(this.rotation, this.rotation);
    const scaleShear = CjsGrannyCurves.sampleGrannyCurve(this._scaleShearScratch, this._scaleCurve, time, this.cycle, this.duration);
    this.scale[0] = Math.sqrt(scaleShear[0] * scaleShear[0] + scaleShear[1] * scaleShear[1] + scaleShear[2] * scaleShear[2]);
    this.scale[1] = Math.sqrt(scaleShear[3] * scaleShear[3] + scaleShear[4] * scaleShear[4] + scaleShear[5] * scaleShear[5]);
    this.scale[2] = Math.sqrt(scaleShear[6] * scaleShear[6] + scaleShear[7] * scaleShear[7] + scaleShear[8] * scaleShear[8]);
  }
}
