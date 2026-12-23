// Source: trinity/trinity/Particle/Tr2ParticleDragForce.h
// Source: trinity/trinity/Particle/Tr2ParticleDragForce.cpp
// Source: trinity/trinity/Particle/Tr2ParticleDragForce_Blue.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITr2ParticleForce } from "./ITr2ParticleForce.js";
import { type } from "#schema";


/** Linear particle drag: a force proportional to velocity and opposing it. */
@be.define({
  name: "Tr2ParticleDragForce",
  // Tr2ParticleDragForce.h:19: the C++ base list, in Carbon's order.
  inherit: [ ITr2ParticleForce ],
  // Tr2ParticleDragForce_Blue.cpp:10-14, in Carbon's order.
  interfaces: [ ITr2ParticleForce ],
  members: [
    [ be.ATTR, "drag", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ParticleDragForce extends ITr2ParticleForce
{
  /** m_dragConstant (float) [READWRITE, PERSIST] */
  @type.float32
  drag = 0.1;

  /**
   * Carbon's drag force is proportional and opposite to velocity.
   *
   * @adapted no XMVECTOR value returns: writes the force into the caller's out vector.
   * @param {vec3} _position The particle position; not read.
   * @param {vec3} velocity The particle velocity.
   * @param {number} _dt Frame time; not read.
   * @param {number} _mass The particle mass; not read.
   * @param {vec3} out Receives the force.
   * @returns {vec3} out.
   * @carbon
   */
  GetForce(_position, velocity, _dt, _mass, out)
  {
    return vec3.scale(out, velocity, -this.drag);
  }

  /**
   * Nothing to advance per frame: drag is computed from each particle's current
   * velocity.
   *
   * @implemented
   * @param {number} _dt Frame time; not read.
   * @carbon
   */
  Update(_dt)
  {
  }
}
