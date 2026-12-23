import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Particle/Tr2CapsuleShapeAttributeGenerator.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2AttributeGenerator } from "./ITr2AttributeGenerator.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { bindParticleElement } from "../element/particleElementBinding.js";
import { Tr2ParticleElementDeclaration } from "../element/Tr2ParticleElementDeclaration.js";

/** Generates particle position and velocity offsets sampled within a capsule volume interpolated between a start and end transform. */
@be.define({
  name: "Tr2CapsuleShapeAttributeGenerator",
  // Tr2CapsuleShapeAttributeGenerator.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ ITr2AttributeGenerator ],
  // Tr2CapsuleShapeAttributeGenerator_Blue.cpp:11-38, in Carbon's order.
  interfaces: [ ITr2AttributeGenerator ],
  members: [
    [ be.PROP_RO, "name" ],
    [ be.ATTR, "positionStart", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "positionEnd", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationStart", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationEnd", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minPhi", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxPhi", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minTheta", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxTheta", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "controlVelocity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parentVelocityFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "valid", be.READ ]
  ]
})
export class Tr2CapsuleShapeAttributeGenerator extends ITr2AttributeGenerator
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

  /** m_controlVelocity (bool) [READWRITE, PERSIST] */
  @type.boolean
  controlVelocity = true;

  /** m_positionEnd (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  positionEnd = vec3.create();

  /** m_rotationStart (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotationStart = quat.create();

  /** m_rotationEnd (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotationEnd = quat.create();

  /** m_positionStart (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  positionStart = vec3.create();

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
   * (Tr2CapsuleShapeAttributeGenerator_Blue.cpp:15): the elements the generator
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
   * Resolves the position element, and the velocity element when velocity control is enabled, marking the generator valid only when both required elements resolve.
   * Carbon declaration: Tr2CapsuleShapeAttributeGenerator::Bind (trinity/trinity/Particle/Tr2CapsuleShapeAttributeGenerator.h:27).
   *
   * @implemented
   * @param {Tr2ParticleSystem} particleSystem The particle system whose elements are claimed.
   * @param {Set<string>} boundElements The element keys already claimed; each claimed key is added.
   * @returns {boolean} True when the position element, and the velocity element when controlled, resolved.
   * @carbon
   */
  Bind(particleSystem, boundElements)
  {
    this._positionElement = bindParticleElement(
      particleSystem,
      Tr2ParticleElementDeclaration.Type.POSITION,
      boundElements
    );
    this._velocityElement = this.controlVelocity
      ? bindParticleElement(
        particleSystem,
        Tr2ParticleElementDeclaration.Type.VELOCITY,
        boundElements
      )
      : null;
    this.valid = !!this._positionElement
      && (!this.controlVelocity || !!this._velocityElement);
    return this.valid;
  }

  /**
   * Samples a random cone direction and capsule interpolation point to write one particle's velocity and position offset from the parent transform.
   *
   * Uses the shared particle RNG for capsule sampling and interpolation.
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
    if (!this.valid)
    {
      return;
    }
    const phi = (this.minPhi + carbonRandom.particleRandFloat() * (this.maxPhi - this.minPhi)) * Math.PI / 180;
    const theta = (this.minTheta + carbonRandom.particleRandFloat() * (this.maxTheta - this.minTheta)) * Math.PI / 180;
    const direction = Tr2CapsuleShapeAttributeGenerator._direction;
    vec3.set(
      direction,
      Math.sin(phi) * Math.cos(theta),
      -Math.cos(phi),
      Math.sin(phi) * Math.sin(theta)
    );

    const amount = carbonRandom.particleRandFloat();
    const rotation = quat.slerp(
      Tr2CapsuleShapeAttributeGenerator._rotation,
      this.rotationStart,
      this.rotationEnd,
      amount
    );
    vec3.transformQuat(direction, direction, rotation);

    // Bug (Tr2CapsuleShapeAttributeGenerator.cpp:95, 97-99, 108, 116; Carbon known defect CE-432): four-float loads of
    // the three-float parent vectors and four-float stores into the three-float elements write one float past each
    // element. Not reproduced: the fourth lane holds whatever follows those vectors in memory, which JavaScript cannot
    // read.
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

    const radius = this.minRadius + carbonRandom.particleRandFloat() * (this.maxRadius - this.minRadius);
    const position = vec3.lerp(
      Tr2CapsuleShapeAttributeGenerator._position,
      this.positionStart,
      this.positionEnd,
      amount
    );
    const offset = this._positionElement.startOffset + index * this._positionElement.instanceStride;
    for (let component = 0; component < 3; component++)
    {
      this._positionElement.buffer[offset + component] = direction[component] * radius
        + position[component]
        + (parentPosition ? parentPosition[component] : 0);
    }
  }

  /**
   * A label saying whether the generator controls position only, or position and velocity.
   *
   * @implemented
   * @returns {string} "POSITION + VELOCITY" or "POSITION".
   * @carbon
   */
  GetName()
  {
    return this.controlVelocity ? "POSITION + VELOCITY" : "POSITION";
  }

  /**
   * Copies the given start and end positions and rotations into the capsule endpoints.
   * Carbon declaration: Tr2CapsuleShapeAttributeGenerator::SetPositions (trinity/trinity/Particle/Tr2CapsuleShapeAttributeGenerator.h:31).
   *
   * @implemented
   * @param {vec3} startPosition The start position.
   * @param {quat} startRotation The start rotation.
   * @param {vec3} endPosition The end position.
   * @param {quat} endRotation The end rotation.
   * @carbon
   */
  SetPositions(startPosition, startRotation, endPosition, endRotation)
  {
    vec3.copy(this.positionStart, startPosition);
    quat.copy(this.rotationStart, startRotation);
    vec3.copy(this.positionEnd, endPosition);
    quat.copy(this.rotationEnd, endRotation);
  }

  static _direction = vec3.create();

  static _rotation = quat.create();

  static _position = vec3.create();

}
