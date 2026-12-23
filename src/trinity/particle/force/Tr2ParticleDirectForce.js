// Source: trinity/trinity/Particle/Tr2ParticleDirectForce.h
// Source: trinity/trinity/Particle/Tr2ParticleDirectForce.cpp
// Source: trinity/trinity/Particle/Tr2ParticleDirectForce_Blue.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITr2ParticleForce } from "./ITr2ParticleForce.js";
import { type } from "#schema";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_ORIGIN = vec3.create();
const DEBUG_P0 = vec3.create();
const DEBUG_P1 = vec3.create();


/** Constant particle force vector, applied identically to every particle. */
@be.define({
  name: "Tr2ParticleDirectForce",
  // Tr2ParticleDirectForce.h:18: the C++ base list, in Carbon's order.
  inherit: [ ITr2ParticleForce ],
  // Tr2ParticleDirectForce_Blue.cpp:10-14, in Carbon's order.
  interfaces: [ ITr2ParticleForce ],
  members: [
    [ be.ATTR, "force", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ParticleDirectForce extends ITr2ParticleForce
{
  /** m_force (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  force = vec3.fromValues(1, 1, 1);

  /**
   * Copies the authored constant force into caller-owned output.
   *
   * @adapted no XMVECTOR value returns: copies the force into the caller's out vector.
   * @param {vec3} _position The particle position; not read.
   * @param {vec3} _velocity The particle velocity; not read.
   * @param {number} _dt Frame time; not read.
   * @param {number} _mass The particle mass; not read.
   * @param {vec3} out Receives the force.
   * @returns {vec3} out.
   * @carbon
   */
  GetForce(_position, _velocity, _dt, _mass, out)
  {
    return vec3.copy(out, this.force);
  }

  /**
   * Nothing to advance per frame: the force vector is authored and never
   * changes.
   *
   * @implemented
   * @param {number} _dt Frame time; not read.
   * @carbon
   */
  Update(_dt)
  {
  }

  /**
   * Carbon Tr2ParticleDirectForce::RenderDebugInfo (Particle/Tr2ParticleDirectForce.cpp:40-46):
   * a 10-segment wireframe arrow from the world-space origin to the force
   * vector taken as a world-space point, radius max(length * 0.1, 0.1), head
   * 0.4 of its length, in 0xffaaaa00.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} worldTransform The owning particle system's world transform.
   * @param {box3} _aabb The particle system's bounds, packed min/max.
   * @carbon
   */
  RenderDebugInfo(renderer, worldTransform, _aabb)
  {
    const f = Math.fround;
    const p0 = vec3.transformMat4(DEBUG_P0, DEBUG_ORIGIN, worldTransform);
    const p1 = vec3.transformMat4(DEBUG_P1, this.force, worldTransform);
    const len = f(vec3.distance(p0, p1));
    // std::max( a, b ) returns b only when a < b.
    const scaled = f(len * f(0.1));
    const radius = scaled < f(0.1) ? f(0.1) : scaled;

    renderer.DrawArrow(
      Tr2DebugObjectReference.create__Object(this),
      p0,
      p1,
      radius,
      f(0.4),
      10,
      ITr2DebugRenderer2.Effect.Wireframe,
      Tr2DebugColor.create__Uint32(0xffaaaa00));
  }
}
