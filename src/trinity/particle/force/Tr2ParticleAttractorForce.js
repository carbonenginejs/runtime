// Source: trinity/trinity/Particle/Tr2ParticleAttractorForce.h
// Source: trinity/trinity/Particle/Tr2ParticleAttractorForce.cpp
// Source: trinity/trinity/Particle/Tr2ParticleAttractorForce_Blue.cpp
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
 * Particle force of constant magnitude pointing at a fixed position, regardless
 * of distance.
 */
@be.define({
  name: "Tr2ParticleAttractorForce",
  // Tr2ParticleAttractorForce.h:19: the C++ base list, in Carbon's order.
  inherit: [ ITr2ParticleForce ],
  // Tr2ParticleAttractorForce_Blue.cpp:10-15, in Carbon's order.
  interfaces: [ ITr2ParticleForce ],
  members: [
    [ be.ATTR, "magnitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ParticleAttractorForce extends ITr2ParticleForce
{
  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_magnitude (float) [READWRITE, PERSIST] */
  @type.float32
  magnitude = 1;

  /**
   * Applies a constant-magnitude force toward the configured origin.
   *
   * @adapted no XMVECTOR value returns: writes the force into the caller's out vector; Math.fround keeps Carbon's float
   *   steps. No RSQRTPS: the reciprocal length estimate is read from vec3.reciprocalLengthEstSse's captured table.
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
    const f = Math.fround;
    let x = f(f(this.position[0]) - f(position[0]));
    let y = f(f(this.position[1]) - f(position[1]));
    let z = f(f(this.position[2]) - f(position[2]));
    vec3.set(out, x, y, z);
    const reciprocal = vec3.reciprocalLengthEstSse(out);
    const magnitude = f(this.magnitude);
    // Carbon selects zero only for a +infinity reciprocal, then scales.
    // Keep normalization and magnitude as separate float32 multiplies.
    return reciprocal === Infinity
      ? vec3.set(out, f(0 * magnitude), f(0 * magnitude), f(0 * magnitude))
      : vec3.set(out, f(f(x * reciprocal) * magnitude), f(f(y * reciprocal) * magnitude), f(f(z * reciprocal) * magnitude));
  }

  /**
   * Nothing to advance per frame: the force depends only on the authored
   * position and magnitude.
   *
   * @implemented
   * @param {number} _dt Frame time; not read.
   * @carbon
   */
  Update(_dt)
  {
  }

  /**
   * Carbon Tr2ParticleAttractorForce::RenderDebugInfo (Particle/Tr2ParticleAttractorForce.cpp:45-53): a star of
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
