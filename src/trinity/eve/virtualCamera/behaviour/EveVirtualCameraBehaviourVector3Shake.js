// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { INotify } from "#blue";
import { Tr2CurveScalar } from "../../../curves/curve/Tr2CurveScalar.js";
import { Tr2CurveExtrapolation } from "../../../curves/enums.js";
import { TriPerlinCurve } from "../../../curves/curve/TriPerlinCurve.js";
import { EveVirtualCameraBehaviourVector3Base } from "./EveVirtualCameraBehaviourVector3Base.js";


/**
 * Vector3 behaviour that shakes the camera with independent per-axis Perlin
 * noise applied along the camera's own right, up and forward axes.
 */
@be.define({
  name: "EveVirtualCameraBehaviourVector3Shake",
  // EveVirtualCameraBehaviour.h:308-309: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourVector3Base ],
  // EveVirtualCameraBehaviour_Blue.cpp:187-194, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "perlineScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "octaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "magnitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "magnitudeCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaleByView", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourVector3Base
})
export class EveVirtualCameraBehaviourVector3Shake extends EveVirtualCameraBehaviourVector3Base
{
  static _nextPhase = 0;

  /** m_octaves (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    min: 1,
    max: 16
  })
  octaves = 8;

  /** m_magnitudeCurve (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  magnitudeCurve = null;

  /** m_magnitude (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  magnitude = vec3.fromValues(1, 0.6, 0.2);

  /** m_frequency (float) [READWRITE, PERSIST]: scales the perlin noise's time; higher is a higher frequency. */
  @type.float32
  perlineScale = 1;

  /** m_scaleByView (bool) [READWRITE, PERSIST] */
  @type.boolean
  scaleByView = true;

  /** Ours: the noise's time offset, a per-instance count masked to 12 bits for Carbon's `uintptr_t( this ) & 0xfff` (cpp:514-516). */
  _phase = EveVirtualCameraBehaviourVector3Shake._allocatePhase();

  /**
   * Creates the default magnitude envelope curve and names the behaviour
   * "Shake".
   */
  constructor()
  {
    super();
    this.magnitudeCurve = EveVirtualCameraBehaviourVector3Shake._createMagnitudeCurve();
    this.SetName("Shake");
  }

  /**
   * Sets the behaviour name and renames the owned magnitude curve to match.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:504-507
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    super.SetName(name);
    this.magnitudeCurve.SetName(`${this.name} - Magnitude Curve`);
  }

  /**
   * Returns the shake offset for this frame: the authored per-axis magnitude
   * scaled by three decorrelated Perlin samples and by the magnitude envelope at
   * normalized timeline time, optionally compressed through atan and scaled by
   * the camera-to-interest distance when scaleByView is set, then mapped onto
   * the camera's right, up and forward axes.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:510-530
   *
   * @adapted gl-matrix writes the output vector; existing noise and allocated phase replace native noise and pointer-derived phase.
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the timeline length, the view distance and the camera axes.
   * @param {vec3} _current The running value; unused.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds, which samples the noise.
   * @param {vec3} _anchorPosition The anchor centre; unused.
   * @param {number} _anchorRadius The anchor radius; unused.
   * @param {vec3} _anchorForwardDirection The anchor forward direction; unused.
   * @param {vec3} out Receives the offset.
   * @returns {vec3} `out`.
   */
  Update(camera, _current, _deltaTime, localElapsedTime, _anchorPosition, _anchorRadius, _anchorForwardDirection, out)
  {
    const offset = vec3.clone(this.magnitude);
    offset[0] *= EveVirtualCameraBehaviourVector3Shake._clampedNoise(localElapsedTime + this._phase + 1.1, this.perlineScale, this.octaves);
    offset[1] *= EveVirtualCameraBehaviourVector3Shake._clampedNoise(localElapsedTime + this._phase + 10.1, this.perlineScale, this.octaves);
    offset[2] *= EveVirtualCameraBehaviourVector3Shake._clampedNoise(localElapsedTime + this._phase + 18.3, this.perlineScale, this.octaves);

    if (this.magnitudeCurve)
    {
      const duration = camera.GetAnimationTimelineLength();
      const time = localElapsedTime / duration;
      vec3.scale(offset, offset, this.magnitudeCurve.GetValue(time));
    }
    if (this.scaleByView)
    {
      const distance = vec3.distance(camera.GetPointOfInterest(vec3.create()), camera.GetPosition(vec3.create()));
      offset[0] = Math.atan(offset[0]) * distance;
      offset[1] = Math.atan(offset[1]) * distance;
      offset[2] = Math.atan(offset[2]) * distance;
    }

    vec3.scale(out, camera.GetRightDirection(vec3.create()), offset[0]);
    vec3.scaleAndAdd(out, out, camera.GetUpDirection(vec3.create()), offset[1]);
    return vec3.scaleAndAdd(out, out, camera.GetForwardDirection(vec3.create()), offset[2]);
  }

  /**
   * Samples one axis of 1D Perlin noise at the given time offset scaled by
   * frequency, summing the configured number of octaves.
   *
   * @param {number} offset The time offset to sample at.
   * @param {number} frequency The scale applied to the offset.
   * @param {number} octaves The number of noise octaves.
   * @returns {number} The noise sample.
   */
  static _clampedNoise(offset, frequency, octaves)
  {
    return TriPerlinCurve.PerlinNoise1D(offset * frequency, 2, 2, octaves);
  }

  /**
   * Builds the default shake envelope over normalized time: an almost immediate
   * rise to full magnitude by 0.1, then a linear fade to zero at the end of the
   * timeline.
   *
   * @returns {Tr2CurveScalar} A new envelope curve.
   */
  static _createMagnitudeCurve()
  {
    const curve = new Tr2CurveScalar();
    curve.SetExtrapolation(Tr2CurveExtrapolation.LINEAR);
    curve.AddKey(0, 0);
    curve.AddKey(0.001, 0.8);
    curve.AddKey(0.1, 1);
    curve.AddKey(1, 0);
    return curve;
  }

  /**
   * Hands each new instance a distinct noise phase from a rolling 12-bit
   * counter, so shakes created together do not sample identical noise.
   *
   * @returns {number} The phase, from 0 to 4095.
   */
  static _allocatePhase()
  {
    const phase = EveVirtualCameraBehaviourVector3Shake._nextPhase & 0xfff;
    EveVirtualCameraBehaviourVector3Shake._nextPhase++;
    return phase;
  }
}
