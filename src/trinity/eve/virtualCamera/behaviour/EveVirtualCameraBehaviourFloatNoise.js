import { exposure as be } from "#be";
import { random } from "#math/random";
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { meta, type } from "#schema";
import { INotify, blue } from "#blue";
import { Tr2CurveScalar } from "../../../curves/curve/Tr2CurveScalar.js";
import { Tr2CurveExtrapolation } from "../../../curves/enums.js";
import { TriPerlinCurve } from "../../../curves/curve/TriPerlinCurve.js";
import { EveVirtualCameraBehaviourFloatBase } from "./EveVirtualCameraBehaviourFloatBase.js";


/**
 * Float behaviour that adds a Perlin-noise wobble to a scalar camera value such
 * as field of view or roll.
 */
@be.define({
  name: "EveVirtualCameraBehaviourFloatNoise",
  // EveVirtualCameraBehaviour.h:88-89: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourFloatBase ],
  // EveVirtualCameraBehaviour_Blue.cpp:54-60, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "perlineScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "octaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "magnitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "magnitudeCurve", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourFloatBase
})
export class EveVirtualCameraBehaviourFloatNoise extends EveVirtualCameraBehaviourFloatBase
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

  /** m_magnitude (float) [READWRITE, PERSIST] */
  @type.float32
  magnitude = 1;

  /** m_frequency (float) [READWRITE, PERSIST]: scales the perlin noise's time; higher is a higher frequency. */
  @type.float32
  perlineScale = 1;

  /** Ours: the noise's time offset, a per-instance count masked to 12 bits for Carbon's `uintptr_t( this ) & 0xfff` (cpp:174). */
  _phase = EveVirtualCameraBehaviourFloatNoise._allocatePhase();

  /**
   * Creates the default magnitude envelope curve and names the behaviour
   * "Shake".
   */
  constructor()
  {
    super();
    this.magnitudeCurve = EveVirtualCameraBehaviourFloatNoise._createMagnitudeCurve();
    this.SetName("Shake");
    random.triSrand(blue.os.GetCurrentFrameTime()); // Carbon constructor reseeds the shared stream.
  }

  /**
   * Sets the behaviour name and renames the owned magnitude curve to match.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:164-167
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
   * Returns the authored magnitude scaled by a 1D Perlin sample of the
   * phase-offset local time (rate set by perlineScale, detail by octaves) and by
   * the magnitude envelope at normalized timeline time.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:170-181
   *
   * @adapted the existing Perlin implementation and allocated instance phase replace native noise and pointer-derived phase.
   * @carbon
   * @param {EveVirtualCamera} camera Supplies the timeline length that normalizes the local time.
   * @param {number} _current The running value; unused.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {number} localElapsedTime The camera's local elapsed time in seconds, which samples the noise.
   * @returns {number} The noise value to add.
   */
  Update(camera, _current, _deltaTime, localElapsedTime)
  {
    let offset = this.magnitude * TriPerlinCurve.PerlinNoise1D(
      (localElapsedTime + this._phase) * this.perlineScale,
      2,
      2,
      this.octaves
    );
    if (this.magnitudeCurve)
    {
      const duration = camera.GetAnimationTimelineLength();
      const time = localElapsedTime / duration;
      offset *= this.magnitudeCurve.GetValue(time);
    }
    return offset;
  }

  /**
   * Builds the default envelope over normalized time: a near-instant ramp to
   * full magnitude by 0.1, then a linear fade to zero at the end of the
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
   * counter, keeping simultaneous noise behaviours from moving in lockstep.
   *
   * @returns {number} The phase, from 0 to 4095.
   */
  static _allocatePhase()
  {
    const phase = EveVirtualCameraBehaviourFloatNoise._nextPhase & 0xfff;
    EveVirtualCameraBehaviourFloatNoise._nextPhase++;
    return phase;
  }
}
