// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { INotify } from "#blue";
import { Tr2CurveScalar } from "../../../curves/curve/Tr2CurveScalar.js";
import { Tr2CurveExtrapolation, Tr2CurveInterpolation, Tr2CurveTangentType } from "../../../curves/enums.js";
import { EveVirtualCameraBehaviourFloatBase } from "./EveVirtualCameraBehaviourFloatBase.js";


/**
 * Float behaviour that adds an authored constant, optionally shaped across the
 * timeline by a scale curve.
 */
@be.define({
  name: "EveVirtualCameraBehaviourFloatAdd",
  // EveVirtualCameraBehaviour.h:64-65: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraBehaviourFloatBase ],
  // EveVirtualCameraBehaviour_Blue.cpp:40-44, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaleCurve", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveVirtualCameraBehaviourFloatBase
})
export class EveVirtualCameraBehaviourFloatAdd extends EveVirtualCameraBehaviourFloatBase
{
  @type.object.ref("Tr2CurveScalar")
  scaleCurve = null;

  @type.float32
  value = 0;

  /**
   * Creates Carbon's constant scale curve and names the behaviour "Add".
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:30-35,106-113
   */
  constructor()
  {
    super();
    this.scaleCurve = new Tr2CurveScalar();
    this.scaleCurve.SetExtrapolation(Tr2CurveExtrapolation.LINEAR);
    this.scaleCurve.AddKey(0, 1, Tr2CurveInterpolation.HERMITE, 0, 0, Tr2CurveTangentType.AUTO_CLAMP);
    this.scaleCurve.AddKey(1, 1, Tr2CurveInterpolation.HERMITE, 0, 0, Tr2CurveTangentType.AUTO_CLAMP);
    this.SetName("Add");
  }

  /**
   * Sets the behaviour name and renames the owned scale curve to match.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:119-122
   *
   * @implemented
   * @carbon
   */

  SetName(name)
  {
    super.SetName(name);
    this.scaleCurve.SetName(`${this.name} - Scale Curve`);
  }

  /**
   * Returns the authored value, scaled by the scale curve at normalized timeline
   * time when one is set, and returned as-is when it is not.
   * Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraBehaviour.cpp:125-134
   *
   * @implemented
   * @carbon
   */

  Update(camera, _current, _deltaTime, localElapsedTime)
  {
    if (!this.scaleCurve)
    {
      return this.value;
    }
    const duration = camera.GetAnimationTimelineLength();
    const time = localElapsedTime / duration;
    return this.value * this.scaleCurve.GetValue(time);
  }
}
