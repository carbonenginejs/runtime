// Source: trinity/trinity/Particle/Tr2ParticleTurbulenceForce.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2ParticleForce } from "./ITr2ParticleForce.js";
import { noise } from "#math/noise";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";

/** A time-evolving four-dimensional Perlin turbulence force applied to particle motion. */
@be.define({
  name: "Tr2ParticleTurbulenceForce",
  // Tr2ParticleTurbulenceForce.h:19: the C++ base list, in Carbon's order.
  inherit: [ ITr2ParticleForce ],
  // Tr2ParticleTurbulenceForce_Blue.cpp:10-17, in Carbon's order.
  interfaces: [ ITr2ParticleForce ],
  members: [
    [ be.ATTR, "amplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "frequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseLevel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseRatio", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ParticleTurbulenceForce extends ITr2ParticleForce
{

  /** @carbon */
  _time = 0;

  /** m_amplitude (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  amplitude = vec3.fromValues(1, 1, 1);

  /** m_frequency (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  frequency = vec4.fromValues(1, 1, 1, 1);

  /** m_noiseLevel (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  noiseLevel = 3;

  /** m_noiseRatio (float) [READWRITE, PERSIST] */
  @type.float32
  noiseRatio = 0.5;

  /**
   * Samples the four-dimensional turbulence field at a particle's position and time, scaled by the configured amplitude.
   *
   * Fix (Tr2ParticleTurbulenceForce.cpp:166; Carbon known defect CE-488): Carbon divides by noiseRatio, so a zero ratio
   * sends the position to infinity after the first level, and each later level's zero power times its NaN noise makes
   * the force NaN, so the particles vanish. We run only the first level when the ratio is zero: the later levels'
   * power is zero, so this is Carbon's force without the NaN, and the same as Carbon's with one level.
   *
   * @adapted fixes CE-488 (a zero noiseRatio runs the first level only); noise.turbulence ports Noise4D.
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
    vec3.set(out, 0, 0, 0);
    if (this.noiseLevel === 0)
    {
      return out;
    }
    const ratio = this.noiseRatio;
    const levels = ratio === 0 ? 1 : this.noiseLevel;
    let x = position[0] * this.frequency[0];
    let y = position[1] * this.frequency[1];
    let z = position[2] * this.frequency[2];
    let w = this._time * this.frequency[3];
    let sum = 0;
    let power = 0.5;
    const frequency = 1 / ratio;
    for (let level = 0; level < levels; level++)
    {
      noise.turbulence(out, x, y, z, w, power);
      sum += power;
      x *= frequency;
      y *= frequency;
      z *= frequency;
      w *= frequency;
      power *= ratio;
    }
    out[0] *= this.amplitude[0] * sum;
    out[1] *= this.amplitude[1] * sum;
    out[2] *= this.amplitude[2] * sum;
    return out;
  }

  /**
   * Advances the time accumulator that animates the turbulence field.
   *
   * @implemented
   * @param {number} dt Frame time, added to the field's time.
   * @carbon
   */
  Update(dt)
  {
    this._time += dt;
  }

}
