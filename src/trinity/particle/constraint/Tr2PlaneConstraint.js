import * as CcpLog from "#logging";
import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Particle/Tr2PlaneConstraint.h
import { IsMatch, BlueList, IListNotify, INotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2GenericEmitter } from "../ITr2GenericEmitter/ITr2GenericEmitter.js";
import { ITr2GenericParticleConstraint } from "./ITr2GenericParticleConstraint.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { ITr2AttributeGenerator } from "../attribute/ITr2AttributeGenerator.js";
import { Tr2ParticleElementDeclaration } from "../element/Tr2ParticleElementDeclaration.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_AXIS = vec3.create();
const DEBUG_TRANSLATION = mat4.create();
const DEBUG_BASIS = mat4.create();
const DEBUG_LOCAL = mat4.create();
const DEBUG_INVERSE_LOCAL = mat4.create();
const DEBUG_WORLD = mat4.create();
const DEBUG_CENTER = vec3.create();
const DEBUG_P0 = vec3.create();
const DEBUG_P1 = vec3.create();

/** A collision constraint that keeps particles on one side of a plane, reflecting velocity with elasticity, friction and noise, and triggering generators and emitters on contact. */
@be.define({
  name: "Tr2PlaneConstraint",
  // Tr2PlaneConstraint.h:23-27: the C++ base list, in Carbon's order.
  inherit: [ ITr2GenericParticleConstraint, INotify, IInitialize, IListNotify ],
  // Tr2PlaneConstraint_Blue.cpp:10-34, in Carbon's order.
  interfaces: [ ITr2GenericParticleConstraint, INotify, IInitialize ],
  members: [
    [ be.ATTR, "plane", be.READWRITE | be.PERSIST | be.NOTIFY ],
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
export class Tr2PlaneConstraint extends ITr2GenericParticleConstraint
{

  /**
   * Releases this class's native destructor obligations.
   * Carbon: ~Tr2PlaneConstraint, implicit: m_onCollisionEmitters (trinity/trinity/Particle/Tr2PlaneConstraint.h:91).
   * @adapted Explicit observer detach replaces implicit BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204), retaining authored content.
   * @returns {void}
   */
  _Destructor()
  {
    this.onCollisionEmitters.SetNotify(null);
  }


  /**
   * Installs the collision-emitter observer, as Tr2PlaneConstraint.cpp:39 does.
   */
  constructor()
  {
    super();
    this.onCollisionEmitters.SetNotify(this);
  }

  /** @carbon */
  _normalizedPlane = vec4.fromValues(0, 1, 0, 0);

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

  /** m_plane (Vector4) [READWRITE, PERSIST, NOTIFY] */


  @type.vec4
  plane = vec4.fromValues(0, 1, 0, 0);

  /** m_elasticity (float) [READWRITE, PERSIST] */
  @type.float32
  elasticity = 1;

  /** m_friction (float) [READWRITE, PERSIST] */
  @type.float32
  friction = 1;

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
   * Normalises the constraint plane and propagates the thread-safe flag to the on-collision emitters.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this._normalizePlane();
    for (let i = 0; i < this.onCollisionEmitters.length; i++)
    {
      const emitter = this.onCollisionEmitters[i];
      emitter.SetThreadSafeFlag();
    }
    return true;
  }

  /**
   * Renormalises the cached plane whenever the plane property changes.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member names, matched with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "plane"))
    {
      this._normalizePlane();
    }
    return true;
  }

  /**
   * Disables multithreaded updates on emitters inserted outside loading.
   * Carbon declaration: Tr2PlaneConstraint::OnListModified (trinity/trinity/Particle/Tr2PlaneConstraint.h:47).
   *
   * @implemented
   * @param {number} event A `BLUELISTEVENT` value.
   * @param {number} _key The index acted on; unused.
   * @param {number} _key2 The second index; unused.
   * @param {*} value The item inserted, removed or moved.
   * @param {BlueList} list The list that changed; only onCollisionEmitters is handled.
   * @carbon
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if (!(event & BLUELISTEVENT.BELIST_LOADING)
      && (event & BLUELISTEVENT.BELIST_EVENTMASK) === BLUELISTEVENT.BELIST_INSERTED
      && list === this.onCollisionEmitters && value)
    {
      const emitter = BeClasses.DynamicCast(value, ITr2GenericEmitter);
      if (emitter) emitter.SetThreadSafeFlag();
    }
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
      CcpLog.CCP_LOGERR("Tr2PlaneConstraint needs POSITION particle element in the system");
      return false;
    }
    this._positionElement = position;

    this._velocityElement = particleSystem.GetElement(Tr2ParticleElementDeclaration.Type.VELOCITY);

    if (this.particleRadiusComponent)
    {
      const radius = particleSystem.GetElement(this.particleRadiusComponent);
      if (!radius)
      {
        CcpLog.CCP_LOGERR("Tr2PlaneConstraint can not find particle size component \"%s\" in thesystem", this.particleRadiusComponent);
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
   * Pushes particles that crossed the plane back to its surface, reflects their velocity with elasticity, friction and noise, and fires the generators and on-collision emitters.
   *
   * @adapted no particle pointers: tests each particle in the bound elements' buffers and makes views of a colliding
   *   one, in place of particles and strides; returns the collision count. The reflection noise draws z, y, x, an
   *   order C++ leaves unspecified.
   * @param {object} arguments_ Arguments for the on-collision emitters.
   * @param {Array<Float32Array>} _buffers Particle data, one array per element; not read, the bound element views are
   *   used.
   * @param {Array<number>} _strides Floats per particle in each array; not read.
   * @param {number} count Number of particles.
   * @param {number} _dt Frame time; not read.
   * @returns {number} The number of collisions, or 0 while invalid.
   * @carbon
   */
  ApplyConstraint(arguments_, _buffers, _strides, count, _dt)
  {
    if (!this.isValid)
    {
      return 0;
    }
    const normal = this._normalizedPlane;
    const positionElement = this._positionElement, velocityElement = this._velocityElement;
    const positionBuffer = positionElement.buffer;
    let collisions = 0;
    for (let index = 0; index < count; index++)
    {
      const p = positionElement.startOffset + index * positionElement.instanceStride;
      const radius = this._radiusElement
        ? this._dotRadius(index)
        : 0;
      const distance = normal[0] * positionBuffer[p] + normal[1] * positionBuffer[p + 1]
        + normal[2] * positionBuffer[p + 2] + normal[3] - radius;
      let velocityDot = -1;
      if (velocityElement)
      {
        const v = velocityElement.startOffset + index * velocityElement.instanceStride;
        const velocityBuffer = velocityElement.buffer;
        velocityDot = velocityBuffer[v] * normal[0] + velocityBuffer[v + 1] * normal[1] + velocityBuffer[v + 2] * normal[2];
      }
      if (!(distance <= 0 && velocityDot < 0))
      {
        continue;
      }
      // A colliding particle's views stand for Carbon's pointers, so the generators and emitters see every write.
      const position = this._view(positionElement, index);
      const velocity = velocityElement ? this._view(velocityElement, index) : null;
      collisions++;
      if (this.affectPosition)
      {
        position[0] -= normal[0] * distance;
        position[1] -= normal[1] * distance;
        position[2] -= normal[2] * distance;
      }
      if (this.affectVelocity && velocity)
      {
        const bounceScale = -velocityDot * this.elasticity;
        const slideX = (velocity[0] - normal[0] * velocityDot) * this.friction;
        const slideY = (velocity[1] - normal[1] * velocityDot) * this.friction;
        const slideZ = (velocity[2] - normal[2] * velocityDot) * this.friction;
        velocity[0] = normal[0] * bounceScale + slideX;
        velocity[1] = normal[1] * bounceScale + slideY;
        velocity[2] = normal[2] * bounceScale + slideZ;
        this._addReflectionNoise(velocity, normal);
      }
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
    return collisions;
  }

  /**
   * Carbon Tr2PlaneConstraint::RenderDebugInfo (Particle/Tr2PlaneConstraint.cpp:257-280):
   * nothing while invalid; otherwise an 11 x 11 grid of lines in the plane,
   * centred on the system bounds' centre projected into plane space, half-size
   * max(10, |aabb size| / 4), in 0xffff4444.
   *
   * The bounds centre and size are taken straight from the packed min/max as
   * CcpMath::AxisAlignedBox::Center/Size do (AxisAlignedBox_inline.h:63-71),
   * not through box3.getCenter/getSize, which return zero for an inverted box
   * where Carbon does not check.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} worldTransform The owning particle system's world transform.
   * @param {box3} aabb The particle system's bounds, packed min/max.
   * @carbon
   */
  RenderDebugInfo(renderer, worldTransform, aabb)
  {
    if (!this.isValid)
    {
      return;
    }

    const f = Math.fround;
    const plane = this._normalizedPlane;
    const translation = mat4.fromTranslation(DEBUG_TRANSLATION, vec3.set(DEBUG_AXIS, 0, 0, -plane[3]));
    const basis = mat4.orthoNormalBasisZCarbon(DEBUG_BASIS, vec3.set(DEBUG_AXIS, plane[0], plane[1], plane[2]));
    // Carbon (row-vector): TranslationMatrix( 0, 0, -d ) * OrthoNormalBasisZ( a, b, c ).
    const local = mat4.multiply(DEBUG_LOCAL, basis, translation);
    // Carbon (row-vector): local * worldTransform.
    const world = mat4.multiply(DEBUG_WORLD, worldTransform, local);

    const center = vec3.set(
      DEBUG_CENTER,
      f(f(aabb[0] + aabb[3]) * 0.5),
      f(f(aabb[1] + aabb[4]) * 0.5),
      f(f(aabb[2] + aabb[5]) * 0.5));
    vec3.transformMat4(center, center, mat4.invert(DEBUG_INVERSE_LOCAL, local));
    center[2] = 0;

    const sx = f(aabb[3] - aabb[0]);
    const sy = f(aabb[4] - aabb[1]);
    const sz = f(aabb[5] - aabb[2]);
    const sizeLength = f(f(Math.sqrt(f(f(f(sx * sx) + f(sy * sy)) + f(sz * sz)))) * 0.25);
    // std::max( 10.f, x ) returns 10 unless 10 < x (a NaN length gives 10).
    const radius = 10 < sizeLength ? sizeLength : 10;
    const step = f(radius * f(0.2));

    const owner = Tr2DebugObjectReference.create__Object(this);
    const color = Tr2DebugColor.create__Uint32(0xffff4444);
    const p0 = DEBUG_P0;
    const p1 = DEBUG_P1;

    for (let i = -5; i <= 5; ++i)
    {
      vec3.add(p0, vec3.set(p0, f(i * step), -radius, 0), center);
      vec3.add(p1, vec3.set(p1, f(i * step), radius, 0), center);
      renderer.DrawLine(owner, vec3.transformMat4(p0, p0, world), vec3.transformMat4(p1, p1, world), color);
    }

    for (let i = -5; i <= 5; ++i)
    {
      vec3.add(p0, vec3.set(p0, -radius, f(i * step), 0), center);
      vec3.add(p1, vec3.set(p1, radius, f(i * step), 0), center);
      renderer.DrawLine(owner, vec3.transformMat4(p0, p0, world), vec3.transformMat4(p1, p1, world), color);
    }
  }

  /**
   * Recomputes the cached unit-normal plane (Tr2PlaneConstraint.cpp:50, :69).
   *
   * Fix (Tr2PlaneConstraint.cpp:50, :69, Plane_inline.h:112-120; Carbon known defect CE-454): Carbon's Normalize divides
   * by the normal's length unguarded, so a zero plane becomes NaN and the constraint never acts; here a zero normal
   * gives the up plane, the default.
   */
  _normalizePlane()
  {
    const length = Math.sqrt(this.plane[0] * this.plane[0] + this.plane[1] * this.plane[1] + this.plane[2] * this.plane[2]);
    if (length > 0)
    {
      vec4.scale(this._normalizedPlane, this.plane, 1 / length);
    }
    else
    {
      vec4.set(this._normalizedPlane, 0, 1, 0, 0);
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
   * Fix (Tr2PlaneConstraint.cpp:122, 130; Carbon known defect CE-434): Carbon reads four floats whatever the element's dimension, so a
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

  /**
   * Carbon adds tangential noise scaled by the post-bounce speed to the
   * reflected velocity (Tr2PlaneConstraint.cpp:154-165).
   *
   * @param {Float32Array} velocity The reflected velocity, changed in place.
   * @param {vec4} normal The unit plane; its first three components are the normal.
   */
  _addReflectionNoise(velocity, normal)
  {
    if (this.reflectionNoise <= 0)
    {
      return;
    }
    const noise = Tr2PlaneConstraint._noise;
    // MSVC evaluates the native vector-constructor arguments right to left.
    for (let axis = 2; axis >= 0; axis--)
    {
      noise[axis] = carbonRandom.particleRandFloat() * 2 - 1;
    }
    vec3.scale(noise, noise, this.reflectionNoise);
    vec3.scaleAndAdd(noise, noise, normal, -vec3.dot(noise, normal));
    vec3.scaleAndAdd(velocity, velocity, noise, vec3.length(velocity));
  }

  static _noise = vec3.create();

}
