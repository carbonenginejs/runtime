import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Particle/Tr2SphereShapeAttributeGenerator.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2AttributeGenerator } from "./ITr2AttributeGenerator.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { bindParticleElement } from "../element/particleElementBinding.js";
import { Tr2ParticleElementDeclaration } from "../element/Tr2ParticleElementDeclaration.js";

/** Generates particle position and velocity offsets sampled within a rotated spherical cone and radius range. */
@be.define({
  name: "Tr2SphereShapeAttributeGenerator",
  // Tr2SphereShapeAttributeGenerator.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ ITr2AttributeGenerator ],
  // Tr2SphereShapeAttributeGenerator_Blue.cpp:11-42, in Carbon's order.
  interfaces: [ ITr2AttributeGenerator ],
  members: [
    [ be.PROP_RO, "name" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minPhi", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxPhi", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minTheta", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxTheta", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distributionExponent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "controlPosition", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "controlVelocity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parentVelocityFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "valid", be.READ ]
  ]
})
export class Tr2SphereShapeAttributeGenerator extends ITr2AttributeGenerator
{

  /** @carbon */
  _positionElement = null;

  /** @carbon */
  _velocityElement = null;

  /** m_minPhi (float) [READWRITE, PERSIST] */
  @type.float32
  minPhi = 0;

  /** m_maxPhi (float) [READWRITE, PERSIST] */
  @type.float32
  maxPhi = 360;

  /** m_minTheta (float) [READWRITE, PERSIST] */
  @type.float32
  minTheta = 0;

  /** m_maxTheta (float) [READWRITE, PERSIST] */
  @type.float32
  maxTheta = 360;

  /** m_distributionExponent (float) [READWRITE, PERSIST] */
  @type.float32
  distributionExponent = 1;

  /** m_controlPosition (bool) [READWRITE, PERSIST] */
  @type.boolean
  controlPosition = true;

  /** m_controlVelocity (bool) [READWRITE, PERSIST] */
  @type.boolean
  controlVelocity = true;

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_parentVelocityFactor (float) [READWRITE, PERSIST] */
  @type.float32
  parentVelocityFactor = 1;

  /** m_maxSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  maxSpeed = 0;

  /** m_minSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  minSpeed = 0;

  /** m_maxRadius (float) [READWRITE, PERSIST] */
  @type.float32
  maxRadius = 0;

  /** m_minRadius (float) [READWRITE, PERSIST] */
  @type.float32
  minRadius = 0;

  /** m_valid (bool) [READ] */
  @type.boolean
  valid = false;

  /**
   * Carbon MAP_PROPERTY_READONLY "name" over GetName
   * (Tr2SphereShapeAttributeGenerator_Blue.cpp:15): the elements the generator
   * writes. Carbon's description reuses the element-name wording.
   *
   * @implemented
   * @returns {string} The label of the elements the generator controls.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Resolves the position and velocity elements according to the control flags, marking the generator valid only when every required element resolves.
   * Carbon declaration: Tr2SphereShapeAttributeGenerator::Bind (trinity/trinity/Particle/Tr2SphereShapeAttributeGenerator.h:27).
   *
   * @implemented
   * @param {Tr2ParticleSystem} particleSystem The particle system whose elements are claimed.
   * @param {Set<string>} boundElements The element keys already claimed; each claimed key is added.
   * @returns {boolean} True when every element the control flags need resolved.
   * @carbon
   */
  Bind(particleSystem, boundElements)
  {
    this._positionElement = this.controlPosition
      ? bindParticleElement(
        particleSystem,
        Tr2ParticleElementDeclaration.Type.POSITION,
        boundElements
      )
      : null;
    this._velocityElement = this.controlVelocity
      ? bindParticleElement(
        particleSystem,
        Tr2ParticleElementDeclaration.Type.VELOCITY,
        boundElements
      )
      : null;
    this.valid = (!this.controlPosition || !!this._positionElement)
      && (!this.controlVelocity || !!this._velocityElement);
    return this.valid;
  }

  /**
   * Samples a direction within the configured cone and radius range to write one particle's position and velocity offset.
   *
   * Uses the shared particle RNG for cone sampling, rotation and distribution-exponent order.
   *
   * @adapted no particle pointers: takes the particle's index and writes through the bound elements' typed arrays.
   *   Writes three components where Carbon stores four lanes, one float past each element: JavaScript cannot read the
   *   memory after a vector that fills Carbon's fourth lane (CE-432).
   * @param {?vec3} parentPosition The spawn position, added to the position written; zero when null.
   * @param {?vec3} parentVelocity The spawn velocity, scaled by parentVelocityFactor and added to the velocity
   *   written; zero when null.
   * @param {number} index The particle whose element slots are written.
   * @carbon
   */
  Generate(parentPosition, parentVelocity, index)
  {
    if (!this.valid || (!this.controlPosition && !this.controlVelocity))
    {
      return;
    }
    const phi = (this.minPhi + carbonRandom.particleRandFloat() * (this.maxPhi - this.minPhi)) * Math.PI / 180;
    const theta = (this.minTheta + carbonRandom.particleRandFloat() * (this.maxTheta - this.minTheta)) * Math.PI / 180;
    const direction = Tr2SphereShapeAttributeGenerator._direction;
    vec3.set(
      direction,
      Math.sin(phi) * Math.cos(theta),
      -Math.cos(phi),
      Math.sin(phi) * Math.sin(theta)
    );
    // Carbon's XMQuaternionMultiply(XMQuaternionMultiply(conj(q), v), q)
    // (Tr2SphereShapeAttributeGenerator.cpp:87-89) is the standard active
    // rotation q * v * q^-1 - exactly vec3.transformQuat.
    vec3.transformQuat(direction, direction, this.rotation);
    // Bug (Tr2SphereShapeAttributeGenerator.cpp:99, 101-103, 113, 117-120; Carbon known defect CE-432): four-float loads
    // of the three-float parent vectors and m_position, and four-float stores into the three-float elements, write one
    // float past each element. Not reproduced: the fourth lane holds whatever follows those vectors in memory, which
    // JavaScript cannot read.
    if (this.controlVelocity && this._velocityElement)
    {
      const speed = this.minSpeed + carbonRandom.particleRandFloat() * (this.maxSpeed - this.minSpeed);
      const offset = this._velocityElement.startOffset + index * this._velocityElement.instanceStride;
      for (let component = 0; component < 3; component++)
      {
        this._velocityElement.buffer[offset + component] = direction[component] * speed
          + (parentVelocity ? parentVelocity[component] : 0) * this.parentVelocityFactor;
      }
    }
    if (this.controlPosition && this._positionElement)
    {
      // frand(min, max, exponent) = min + (max - min) * pow(rand, exponent)
      // (Tr2SphereShapeAttributeGenerator.cpp:21-24).
      const radius = this.minRadius
        + (this.maxRadius - this.minRadius) * Math.pow(carbonRandom.particleRandFloat(), this.distributionExponent);
      const offset = this._positionElement.startOffset + index * this._positionElement.instanceStride;
      for (let component = 0; component < 3; component++)
      {
        this._positionElement.buffer[offset + component] = direction[component] * radius
          + this.position[component]
          + (parentPosition ? parentPosition[component] : 0);
      }
    }
  }

  /**
   * A label saying whether the generator controls position, velocity, both, or neither.
   *
   * @implemented
   * @returns {string} "POSITION + VELOCITY", "POSITION", "VELOCITY" or "NONE".
   * @carbon
   */
  GetName()
  {
    return this.controlPosition
      ? this.controlVelocity ? "POSITION + VELOCITY" : "POSITION"
      : this.controlVelocity ? "VELOCITY" : "NONE";
  }

  /** Carbon returns via reference arguments (Tr2SphereShapeAttributeGenerator.cpp:215-219). */
  /**
   * Writes the generator's current position and rotation into the caller's vector and quaternion.
   *
   * @adapted Carbon's paired reference outputs become caller-provided out arguments.
   * @param {vec3} outPosition Receives the position.
   * @param {quat} outRotation Receives the rotation.
   * @carbon
   */
  GetTransform(outPosition, outRotation)
  {
    vec3.copy(outPosition, this.position);
    quat.copy(outRotation, this.rotation);
  }

  /**
   * Copies the given position and rotation into the generator's transform.
   *
   * @implemented
   * @param {vec3} position The position.
   * @param {quat} rotation The rotation.
   * @carbon
   */
  SetTransform(position, rotation)
  {
    vec3.copy(this.position, position);
    quat.copy(this.rotation, rotation);
  }

  static _direction = vec3.create();

}
