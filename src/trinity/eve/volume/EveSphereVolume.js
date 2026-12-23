import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/Volume/EveSphereVolume.h
// Source: trinity/trinity/Eve/Volume/EveSphereVolume.cpp
// Source: trinity/trinity/Eve/Volume/EveSphereVolume_Blue.cpp
import { IsMatch } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { color } from "#math/color";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { IEveVolume } from "./IEveVolume.js";
import { type } from "#schema";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_BASE_COLOR = color.create();
const DEBUG_COLOR = color.create();

// IEveVolume.h:18's default baseColor, Color( 0xFFFFFFFF ).
const DEFAULT_BASE_COLOR = color.fromARGB(color.create(), 0xFFFFFFFF);
// Carbon scales baseColor by the float literals 0.5f and 0.6f.
const OUTER_COLOR_SCALE = 0.5;
const INNER_COLOR_SCALE = Math.fround(0.6);

// Scratch for the TranslationMatrix temporary.
const DEBUG_TRANSLATION = mat4.create();


/**
 * Sphere of influence with a solid inner radius and a falloff out to the outer
 * radius, weighting points and seeding random ones inside it.
 */
@be.define({
  name: "EveSphereVolume",
  // EveSphereVolume.h:9-11: the C++ base list, in Carbon's order.
  inherit: [ IEveVolume, INotify ],
  // EveSphereVolume_Blue.cpp:9-18, in Carbon's order.
  interfaces: [ IEveVolume, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class EveSphereVolume extends IEveVolume
{
  /** m_outerSphere.center (Vector3) [READWRITE, PERSIST, NOTIFY]: the volume's centre. */
  @type.vec3
  position = vec3.create();

  /** m_outerSphere.radius (float) [READWRITE, PERSIST, NOTIFY]: where the falloff ends. */
  @type.float32
  radius = 1;

  /** m_innerSphere.radius (float) [READWRITE, PERSIST, NOTIFY]: the solid core, inside which the weight is full. */
  @type.float32
  innerRadius = 1;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_onChangeCallbacks (std::map<uint32_t, std::function<void()>>): the change callbacks by ID (`RegisterForChanges`). @carbon */
  _callbacks = new Map();

  /** m_nextCallbackID (uint32_t): the ID the next registration gets. @carbon */
  _nextCallbackId = 1;

  /**
   * Returns a fresh sphere centred on the volume position with its outer radius.
   *
   * @adapted Carbon returns CcpMath::Sphere by value; a new { center, radius } record stands in.
   * @carbon
   * @returns {{center: vec3, radius: number}} A new sphere record.
   */
  GetBoundingSphere()
  {
    return {
      center: vec3.clone(this.position),
      radius: this.radius
    };
  }

  /**
   * Returns the falloff weight for a point given in the volume's own space: 1
   * within the inner radius, 0 past the outer radius, and a ramp that is linear
   * in squared distance between them.
   *
   * @implemented
   * @carbon
   * @param {vec3} position The point, in the volume's own space.
   * @returns {number} The weight, from 0 to 1.
   */
  GetIntensity(position)
  {
    const distanceSq = vec3.squaredDistance(position, this.position);
    const outerRadiusSq = this.radius * this.radius;
    if (distanceSq > outerRadiusSq)
    {
      return 0;
    }
    const innerRadiusSq = this.innerRadius * this.innerRadius;
    if (distanceSq <= innerRadiusSq)
    {
      return 1;
    }
    const interpolationDistance = outerRadiusSq - innerRadiusSq;
    return interpolationDistance > 0 ? 1 - (distanceSq - innerRadiusSq) / interpolationDistance : 0;
  }

  /**
   * Appends random points expressed relative to the sphere centre rather than offset by its position, spread in direction uniformly over the sphere and in distance between the inner and outer radius as shaped by fallOffFactor.
   *
   * @adapted JavaScript has no C rand(): carbonRandom.triFloatRandom01 supplies the 0..1 draws; the count is truncated
   *   to a non-negative integer. Each point is a new vec3, and the arithmetic is in doubles with Math.PI where Carbon
   *   uses float TRI_2PI.
   * @param points Caller-owned array the new points are pushed onto.
   * @param {number} howManyToAdd How many points to append; truncated to an integer.
   * @param excludeInnerVolume Keeps every point outside the inner radius.
   * @param {number} fallOffFactor The bias that shapes the distance between the radii.
   * @carbon
   */
  GeneratePointsInVolume(points, howManyToAdd, excludeInnerVolume, fallOffFactor)
  {
    const count = Math.max(0, Math.trunc(howManyToAdd));
    const circleDiffRange = this.radius - this.innerRadius;

    if (excludeInnerVolume)
    {
      for (let i = 0; i < count; i++)
      {
        const dist = this.innerRadius + circleDiffRange * Math.pow(carbonRandom.triFloatRandom01(), 1 / 3);

        const a = Math.PI * 2 * carbonRandom.triFloatRandom01();
        const z = carbonRandom.triFloatRandom01() * 2 - 1;
        points.push(vec3.fromValues( // alloc: a point the caller's array keeps, as Carbon's vector copies one
          Math.sqrt(1 - z * z) * Math.cos(a) * dist,
          Math.sqrt(1 - z * z) * Math.sin(a) * dist,
          z * dist
        ));
      }
    }
    else
    {
      // EveSphereVolume.cpp:77-78: the outer volume is only half filled, so the difference is halved.
      const sizeDifference = this.innerRadius ** 2 / (this.innerRadius + 0.5 * circleDiffRange) ** 2;
      let dist = 0;

      for (let i = 0; i < count; i++)
      {
        if (carbonRandom.triFloatRandom01() < sizeDifference)
        {
          dist = this.innerRadius * Math.pow(carbonRandom.triFloatRandom01(), 1 / 3);
        }
        else
        {
          dist = this.innerRadius + circleDiffRange * Math.pow(carbonRandom.triFloatRandom01(), fallOffFactor);
        }

        const a = Math.PI * 2 * carbonRandom.triFloatRandom01();
        const z = carbonRandom.triFloatRandom01() * 2 - 1;
        points.push(vec3.fromValues( // alloc: a point the caller's array keeps, as Carbon's vector copies one
          Math.sqrt(1 - z * z) * Math.cos(a) * dist,
          Math.sqrt(1 - z * z) * Math.sin(a) * dist,
          z * dist
        ));
      }
    }
  }

  /**
   * Registers a callback fired whenever the volume changes, returning the id
   * needed to unregister it again.
   *
   * @implemented
   * @carbon
   * @param {Function} callback Called with no arguments after each change.
   * @returns {number} The id to unregister with.
   */
  RegisterForChanges(callback)
  {
    const id = this._nextCallbackId++;
    this._callbacks.set(id, callback);
    return id;
  }

  /**
   * Drops a change callback by the id RegisterForChanges returned.
   *
   * @implemented
   * @carbon
   * @param {number} callbackId The id RegisterForChanges returned.
   */
  UnregisterForChanges(callbackId)
  {
    this._callbacks.delete(callbackId);
  }

  /**
   * Clamps the radii so the outer radius stays non-negative and never smaller
   * than the inner one, then notifies every registered listener.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; "innerRadius" and "radius" are clamped.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "innerRadius") && this.innerRadius > this.radius)
    {
      this.radius = this.innerRadius;
    }
    if (IsMatch(propertyName, "radius"))
    {
      this.radius = Math.max(0, this.radius);
      if (this.innerRadius > this.radius)
      {
        this.innerRadius = this.radius;
      }
    }
    for (const callback of this._callbacks.values())
    {
      callback();
    }
    return true;
  }

  /**
   * Carbon EveSphereVolume::RenderDebugInfo (EveSphereVolume.cpp:20-24): the
   * outer and inner spheres as 20-segment wireframes translated to their
   * centres, at 0.5 and 0.6 of baseColor - Carbon's Color * float scales all
   * four channels, alpha included (Color_inline.h:125-128).
   *
   * Carbon's members are m_outerSphere and m_innerSphere (EveSphereVolume.h:38-39);
   * the exposed attributes map position, radius and innerRadius onto
   * m_outerSphere.center, m_outerSphere.radius and m_innerSphere.radius
   * (EveSphereVolume_Blue.cpp:16-18). m_innerSphere.center is zero from the
   * constructor (cpp:10) and nothing writes it, so Carbon's
   * TranslationMatrix( m_outerSphere.center + m_innerSphere.center ) is the
   * translation to position here.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} parentTransform The parent's world transform.
   * @param {vec4} [baseColor] Base colour, Carbon's `const Color&`; defaults to Color( 0xFFFFFFFF ).
   * @carbon
   */
  RenderDebugInfo(renderer, parentTransform, baseColor = DEFAULT_BASE_COLOR)
  {
    const owner = Tr2DebugObjectReference.create__Object(this);
    color.copy(DEBUG_BASE_COLOR, baseColor);

    // Carbon TranslationMatrix( m_outerSphere.center ) * parentTransform (row-vector).
    mat4.multiply(DEBUG_TRANSFORM, parentTransform, mat4.fromTranslation(DEBUG_TRANSLATION, this.position));
    color.scale(DEBUG_COLOR, DEBUG_BASE_COLOR, OUTER_COLOR_SCALE);
    renderer.DrawSphere__TransformRadius(owner, DEBUG_TRANSFORM, this.radius, 20,
      ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Color(DEBUG_COLOR));

    // Carbon TranslationMatrix( m_outerSphere.center + m_innerSphere.center ) * parentTransform
    // (row-vector); m_innerSphere.center is always zero, so the translation is unchanged.
    color.scale(DEBUG_COLOR, DEBUG_BASE_COLOR, INNER_COLOR_SCALE);
    renderer.DrawSphere__TransformRadius(owner, DEBUG_TRANSFORM, this.innerRadius, 20,
      ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Color(DEBUG_COLOR));
  }
}

// Exact native Blue exposure: only these identities participate in loading.
