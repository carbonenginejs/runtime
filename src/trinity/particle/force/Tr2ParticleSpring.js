// Source: trinity/trinity/Particle/Tr2ParticleSpring.h
// Source: trinity/trinity/Particle/Tr2ParticleSpring.cpp
// Source: trinity/trinity/Particle/Tr2ParticleSpring_Blue.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITr2ParticleForce } from "./ITr2ParticleForce.js";
import { type } from "#schema";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_CENTER = vec3.create();
const DEBUG_FROM = vec3.create();
const DEBUG_TO = vec3.create();


/**
 * Linear spring pulling particles toward a fixed position with a force
 * proportional to displacement.
 */
@be.define({
  name: "Tr2ParticleSpring",
  // Tr2ParticleSpring.h:19: the C++ base list, in Carbon's order.
  inherit: [ ITr2ParticleForce ],
  // Tr2ParticleSpring_Blue.cpp:10-15, in Carbon's order.
  interfaces: [ ITr2ParticleForce ],
  members: [
    [ be.ATTR, "springConstant", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ParticleSpring extends ITr2ParticleForce
{
  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_springConstant (float) [READWRITE, PERSIST] */
  @type.float32
  springConstant = 0;

  /**
   * Applies Carbon's linear spring force toward the configured origin.
   *
   * @adapted no XMVECTOR value returns: writes the force into the caller's out vector.
   * @param {vec3} position The particle position.
   * @param {vec3} _velocity The particle velocity; not read.
   * @param {number} _dt Frame time; not read.
   * @param {number} _mass The particle mass; not read.
   * @param {vec3} out Receives the force.
   * @returns {vec3} out.
   * @carbon
   */
  GetForce(position, _velocity, _dt, _mass, out)
  {
    vec3.subtract(out, position, this.position);
    return vec3.scale(out, out, -this.springConstant);
  }

  /**
   * Nothing to advance per frame: the spring force depends only on each
   * particle's current position.
   *
   * @implemented
   * @param {number} _dt Frame time; not read.
   * @carbon
   */
  Update(_dt)
  {
  }

  /**
   * Carbon Tr2ParticleSpring::RenderDebugInfo (Particle/Tr2ParticleSpring.cpp:42-50): a star of
   * four 20-unit diagonals through the world-space position, in 0xffaaaa00.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} worldTransform The owning particle system's world transform.
   * @param {box3} _aabb The particle system's bounds, packed min/max.
   * @carbon
   */
  RenderDebugInfo(renderer, worldTransform, _aabb)
  {
    const center = vec3.transformMat4(DEBUG_CENTER, this.position, worldTransform);
    const size = 10;
    const owner = Tr2DebugObjectReference.create__Object(this);
    const color = Tr2DebugColor.create__Uint32(0xffaaaa00);
    const from = DEBUG_FROM;
    const to = DEBUG_TO;

    renderer.DrawLine(owner, vec3.subtract(from, center, vec3.set(from, size, size, size)), vec3.add(to, center, vec3.set(to, size, size, size)), color);
    renderer.DrawLine(owner, vec3.subtract(from, center, vec3.set(from, -size, size, size)), vec3.add(to, center, vec3.set(to, -size, size, size)), color);
    renderer.DrawLine(owner, vec3.subtract(from, center, vec3.set(from, size, -size, size)), vec3.add(to, center, vec3.set(to, size, -size, size)), color);
    renderer.DrawLine(owner, vec3.subtract(from, center, vec3.set(from, size, size, -size)), vec3.add(to, center, vec3.set(to, size, size, -size)), color);
  }
}
