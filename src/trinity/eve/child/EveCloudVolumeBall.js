
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume_Blue.cpp
// Hand-maintained after promotion from generated intake.
import { type } from "#schema";
import { INotify } from "#blue";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";

/** Runtime model for one editable cloud-volume ball. */
@be.define({
  name: "EveCloudVolumeBall",
  // EveCloudEditableVolume.h:22-23: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // EveCloudEditableVolume_Blue.cpp:10-18, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "selfIllumination", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "opacity", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "falloff", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class EveCloudVolumeBall extends INotify
{

  /** m_ballData.m_position (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  position = vec3.create();

  /** m_ballData.m_radius (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  radius = 0;

  /** m_ballData.m_opacity (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  opacity = 0;

  /** m_ballData.m_falloff (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  falloff = 1;

  /** m_ballData.m_selfIllumination (Color) [READWRITE, PERSIST, NOTIFY] */


  @type.color
  selfIllumination = vec4.create();

  /** @carbon */
  _owner = null;

  /**
   * Native cpp:26-33 forwards every edit; JavaScript WeakRef replaces BlueWeakRef ownership.
   *
   * @param {*} _names The changed member; unused, every change is forwarded to the owner.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_names)
  {
    // JavaScript WeakRef replaces BlueWeakRef without keeping the editor alive.
    const owner = this._owner !== null ? this._owner.deref() : undefined;
    if (owner) owner.OnVolumeModified();
    return true;
  }
}

