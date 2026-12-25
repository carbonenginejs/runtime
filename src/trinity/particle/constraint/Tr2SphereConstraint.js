import * as CcpLog from "#logging";
import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { BlueList, IListNotify, IInitialize } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2GenericEmitter } from "../ITr2GenericEmitter/ITr2GenericEmitter.js";
// Source: trinity/trinity/Particle/Tr2SphereConstraint.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2GenericParticleConstraint } from "./ITr2GenericParticleConstraint.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { ITr2AttributeGenerator } from "../attribute/ITr2AttributeGenerator.js";
import { Tr2ParticleElementDeclaration } from "../element/Tr2ParticleElementDeclaration.js";

/** A collision constraint that keeps particles outside or inside a sphere, reflecting velocity and triggering generators and emitters on contact. */
@be.define({
  name: "Tr2SphereConstraint",
  // Tr2SphereConstraint.h:23-26: the C++ base list, in Carbon's order.
  inherit: [ ITr2GenericParticleConstraint, IInitialize, IListNotify ],
  // Tr2SphereConstraint_Blue.cpp:10-34, in Carbon's order.
  interfaces: [ ITr2GenericParticleConstraint ],
  members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "invertSphere", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "affectPosition", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "affectVelocity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "friction", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "elasticity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reflectionNoise", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "particleRadiusComponent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "particleRadiusCoefficient", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "generators", be.READ | be.PERSIST ],
    [ be.ATTR, "onCollisionEmitters", be.READ | be.PERSIST ],
    [ be.ATTR, "isValid", be.READ ]
  ]
})
export class Tr2SphereConstraint extends ITr2GenericParticleConstraint
{

  /**
   * Releases this class's native destructor obligations.
   * Carbon: ~Tr2SphereConstraint, implicit: m_onCollisionEmitters (trinity/trinity/Particle/Tr2SphereConstraint.h:88).
   * @adapted Explicit observer detach replaces implicit BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204), retaining authored content.
   * @returns {void}
   */
  _Destructor()
  {
    this.onCollisionEmitters.SetNotify(null);
  }


  /**
   * Carbon Tr2SphereConstraint.cpp:68-80 prepares newly inserted collision emitters.
   * Carbon declaration: Tr2SphereConstraint::OnListModified (trinity/trinity/Particle/Tr2SphereConstraint.h:42).
   *
   * @implemented
   * @param {number} event A `BLUELISTEVENT` value.
   * @param {number} [_key=0] The index acted on; unused.
   * @param {number} [_key2=0] The second index; unused.
   * @param {*} [value=null] The item inserted, removed or moved.
   * @param {?BlueList} [list=null] The list that changed; only onCollisionEmitters is handled.
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (!(event & BLUELISTEVENT.BELIST_LOADING) && (event & BLUELISTEVENT.BELIST_EVENTMASK) === BLUELISTEVENT.BELIST_INSERTED && list === this.onCollisionEmitters && value)
    {
      const emitter = BeClasses.DynamicCast(value, ITr2GenericEmitter);
      if (emitter) emitter.SetThreadSafeFlag();
    }
  }

  /**
   * Installs Carbon's constructor-owned list observers.
   */
  constructor()
  {
    super();
    this.onCollisionEmitters.SetNotify(this);
  }


  /** @carbon */
  _positionElement = null;

  /** @carbon */
  _velocityElement = null;

  /** @carbon */
  _radiusElement = null;

  /** m_affectPosition (bool) [READWRITE, PERSIST] */
  @type.boolean
  affectPosition = true;

  /** m_affectVelocity (bool) [READWRITE, PERSIST] */
  @type.boolean
  affectVelocity = true;

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_radius (float) [READWRITE, PERSIST] */
  @type.float32
  radius = 1;

  /** m_elasticity (float) [READWRITE, PERSIST] */
  @type.float32
  elasticity = 1;

  /** m_friction (float) [READWRITE, PERSIST] */
  @type.float32
  friction = 1;

  /** m_invertSphere (bool) [READWRITE, PERSIST] */
  @type.boolean
  invertSphere = false;

  /** m_isValid (bool) [READ] */
  @type.boolean
  isValid = false;

  /** m_onCollisionEmitters (PITr2GenericEmitterVector) [READ, PERSIST] */
  @type.list("ITr2GenericEmitter")
  onCollisionEmitters = new BlueList();

  /** m_generators (PITr2AttributeGeneratorVector) [READ, PERSIST] */
  @type.list("ITr2AttributeGenerator")
  generators = new BlueList();

  /** m_particleRadiusComponent (std::string) [READWRITE, PERSIST] */
  @type.string
  particleRadiusComponent = "";

  /** m_reflectionNoise (float) [READWRITE, PERSIST] */
  @type.float32
  reflectionNoise = 0;

  /** m_particleRadiusCoefficient (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  particleRadiusCoefficient = vec4.fromValues(1, 0, 0, 0);

  /**
   * Propagates the thread-safe flag to the on-collision emitters.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    for (let i = 0; i < this.onCollisionEmitters.length; i++)
    {
      const emitter = this.onCollisionEmitters[i];
      emitter.SetThreadSafeFlag();
    }
    return true;
  }

  /**
   * Resolves the position, velocity and radius elements and binds the attached generators, marking the constraint valid only when all of them resolve.
   *
   * @adapted element records stand for Carbon's copied structs, null for offset -1; returns the validity set in
   *   m_isValid. Resolves the radius component by map key, custom name or semantic name, where Carbon looks up a CUSTOM
   *   name.
   * @param {Tr2ParticleSystem} particleSystem The owning particle system.
   * @returns {boolean} True when the constraint is valid.
   * @carbon
   */
  Bind(particleSystem)
  {
    this.isValid = false;
    const position = particleSystem.GetElement(Tr2ParticleElementDeclaration.Type.POSITION);
    if (!position)
    {
      CcpLog.CCP_LOGERR("Tr2SphereConstraint needs POSITION particle element in the system");
      return false;
    }
    this._positionElement = position;

    this._velocityElement = particleSystem.GetElement(Tr2ParticleElementDeclaration.Type.VELOCITY);

    if (this.particleRadiusComponent)
    {
      const radius = particleSystem.GetElement(this.particleRadiusComponent);
      if (!radius)
      {
        CcpLog.CCP_LOGERR("Tr2SphereConstraint can not find particle size component \"%s\" in thesystem", this.particleRadiusComponent);
        return false;
      }
      this._radiusElement = radius;
    }
    else
    {
      this._radiusElement = null;
    }

    const boundElements = new Set();
    for (let i = 0; i < this.generators.length; i++)
    {
      const generator = this.generators[i];
      if (!generator.Bind(particleSystem, boundElements))
      {
        return false;
      }
    }
    this.isValid = true;
    return true;
  }

  /**
   * Carbon-faithful port of Tr2SphereConstraint::ApplyConstraint
   * (Tr2SphereConstraint.cpp:99-260) minus the TBB parallel-for wrapper:
   * inside-sphere response, swept segment-vs-sphere response, then generators
   * and on-collision emitters. Carbon only skips the generator/emitter block
   * via the swept branch's early continues - particles that neither collide
   * nor enter the swept test still fall through to it, and that control flow
   * is preserved.
   *
   * @adapted Runs single-threaded, testing each particle in the bound elements' buffers and making views of one that
   *   reaches the response, using the shared particle RNG.
   * @param {object} arguments_ Arguments for the on-collision emitters.
   * @param {Array<Float32Array>} _buffers Particle data, one array per element; not read, the bound element views are
   *   used.
   * @param {Array<number>} _strides Floats per particle in each array; not read.
   * @param {number} count Number of particles.
   * @param {number} dt Frame time; a swept hit later than this is ignored.
   * @returns {number} The number of particles that reached the generator and emitter block, or 0 while invalid.
   * @carbon
   */
  ApplyConstraint(arguments_, _buffers, _strides, count, dt)
  {
    if (!this.isValid)
    {
      return 0;
    }
    const invert = this.invertSphere ? -1 : 1;
    // Carbon compares against the CONSTRAINT radius (radiusCmp,
    // Tr2SphereConstraint.cpp:112); the per-particle radius only shifts the
    // projection target.
    const radiusCmp = this.radius * this.radius * invert;
    const offset = Tr2SphereConstraint._offset;
    const center = this.position;
    const positionElement = this._positionElement, velocityElement = this._velocityElement;
    const positionBuffer = positionElement.buffer;
    let processed = 0;
    for (let index = 0; index < count; index++)
    {
      const p = positionElement.startOffset + index * positionElement.instanceStride;
      let radius = this.radius;
      if (this._radiusElement)
      {
        const particleRadius = this._dotRadius(index);
        radius += this.invertSphere ? -particleRadius : particleRadius;
      }
      vec3.set(offset, positionBuffer[p] - center[0], positionBuffer[p + 1] - center[1], positionBuffer[p + 2] - center[2]);
      const distanceSquared = vec3.squaredLength(offset);
      const inside = distanceSquared * invert < radiusCmp;

      let time = 0;
      if (!inside && velocityElement)
      {
        // Swept segment-vs-sphere test (Tr2SphereConstraint.cpp:179-239).
        const v = velocityElement.startOffset + index * velocityElement.instanceStride;
        const velocityBuffer = velocityElement.buffer;
        const x = velocityBuffer[v], y = velocityBuffer[v + 1], z = velocityBuffer[v + 2];
        const a = x * x + y * y + z * z;
        const b = 2 * (x * offset[0] + y * offset[1] + z * offset[2]);
        const c = distanceSquared - this.radius * this.radius;
        const determinant = b * b - 4 * a * c;
        if (determinant < 0 || a === 0)
        {
          continue;
        }
        const root = Math.sqrt(determinant);
        time = this.invertSphere ? (-b + root) / (2 * a) : (-b - root) / (2 * a);
        if (time > dt || time < 0)
        {
          continue;
        }
      }

      // A responding particle's views stand for Carbon's pointers, so the generators and emitters see every write.
      const position = this._view(positionElement, index);
      const velocity = velocityElement ? this._view(velocityElement, index) : null;
      if (inside)
      {
        // Inside the prohibited space (Tr2SphereConstraint.cpp:142-178).
        if (this.affectPosition)
        {
          // Native cpp:146 retains 0 * Infinity at the center; do not invent a direction.
          vec3.scale(offset, offset, 1 / Math.sqrt(distanceSquared));
          vec3.scaleAndAdd(position, this.position, offset, radius);
          if (this.affectVelocity && velocity)
          {
            vec3.scale(offset, offset, invert);
            this._reflectVelocity(velocity, offset);
          }
        }
      }
      else if (velocity)
      {
        if (this.affectPosition)
        {
          vec3.scaleAndAdd(position, position, velocity, time);
          if (this.affectVelocity)
          {
            vec3.subtract(offset, position, this.position);
            vec3.normalize(offset, offset);
            vec3.scale(offset, offset, invert);
            this._reflectVelocity(velocity, offset);
          }
        }
      }

      processed++;
      for (let i = 0; i < this.generators.length; i++)
      {
        const generator = this.generators[i];
        generator.Generate(position, velocity, index);
      }
      for (let j = 0; j < this.onCollisionEmitters.length; j++)
      {
        const emitter = this.onCollisionEmitters[j];
        emitter.SpawnParticles(arguments_, position, velocity);
      }
    }
    return processed;
  }

  /**
   * Carbon Tr2SphereConstraint::RenderDebugInfo (Particle/Tr2SphereConstraint.cpp:330-336):
   * nothing while invalid; otherwise the constraint sphere as a 20-segment
   * wireframe in 0xffff4444.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} worldTransform The owning particle system's world transform.
   * @param {box3} _aabb The particle system's bounds, packed min/max.
   * @carbon
   */
  RenderDebugInfo(renderer, worldTransform, _aabb)
  {
    if (!this.isValid)
    {
      return;
    }

    renderer.DrawSphere__TransformCenterRadius(
      Tr2DebugObjectReference.create__Object(this),
      worldTransform,
      this.position,
      this.radius,
      20,
      ITr2DebugRenderer2.Effect.Wireframe,
      Tr2DebugColor.create__Uint32(0xffff4444));
  }

  /**
   * Collision response (Tr2SphereConstraint.cpp:154-175): bounce/slide split
   * against the pre-normalized, invert-applied surface normal. When
   * reflectionNoise is set Carbon REPLACES the reflected velocity with
   * tangential noise scaled by the post-bounce speed (cpp:162-173) - unlike
   * the plane constraint, which adds it.
   *
   * @param {vec3} velocity The particle velocity, changed in place.
   * @param {vec3} normal The unit surface normal, inverted for an inverted sphere.
   */
  _reflectVelocity(velocity, normal)
  {
    const velocityDot = vec3.dot(velocity, normal);
    if (velocityDot >= 0)
    {
      return;
    }
    const bounce = Tr2SphereConstraint._bounce;
    vec3.scale(bounce, normal, -velocityDot);
    const slide = Tr2SphereConstraint._slide;
    vec3.add(slide, velocity, bounce);
    vec3.scale(bounce, bounce, this.elasticity);
    vec3.scale(slide, slide, this.friction);
    vec3.add(velocity, bounce, slide);
    if (this.reflectionNoise > 0)
    {
      const noise = Tr2SphereConstraint._noise;
      // MSVC evaluates the native vector-constructor arguments right to left.
      for (let axis = 2; axis >= 0; axis--)
      {
        noise[axis] = carbonRandom.particleRandFloat() * 2 - 1;
      }
      vec3.scale(noise, noise, this.reflectionNoise);
      vec3.scaleAndAdd(noise, noise, normal, -vec3.dot(noise, normal));
      vec3.scale(velocity, noise, vec3.length(velocity));
    }
  }

  /**
   * A typed-array view onto one particle's slot within a bound element's buffer.
   *
   * @param {object} element The bound element record.
   * @param {number} index The particle index.
   * @returns {Float32Array} The view, the element's dimension long.
   */
  _view(element, index)
  {
    const offset = element.startOffset + index * element.instanceStride;
    return element.buffer.subarray(offset, offset + element.dimension);
  }

  /**
   * The effective particle radius: the radius element's components dotted with the radius coefficient.
   *
   * Fix (Tr2SphereConstraint.cpp:117, 129, 133; Carbon known defect CE-434): Carbon reads four floats whatever the element's dimension, so a
   * smaller element takes in the floats after it; here only the element's own components are read.
   *
   * @param {number} index The particle.
   * @returns {number} The dot product of the element's components with particleRadiusCoefficient.
   */
  _dotRadius(index)
  {
    const element = this._radiusElement;
    const offset = element.startOffset + index * element.instanceStride;
    const coefficient = this.particleRadiusCoefficient;
    let radius = 0;
    for (let component = 0; component < element.dimension; component++)
    {
      radius += element.buffer[offset + component] * coefficient[component];
    }
    return radius;
  }

  static _bounce = vec3.create();

  static _noise = vec3.create();

  static _offset = vec3.create();

  static _slide = vec3.create();

}
