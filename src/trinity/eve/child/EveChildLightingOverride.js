// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride.cpp
import { exposure as be } from "#be";
import { ITr2DebugRenderable, ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
import { mat4 } from "#math/mat4";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { EveChildTransform } from "./EveChildTransform.js";
import { EveComponentType } from "../EntityComponents.js";
import { Priority } from "../../generated/postProcess/enums.js";
import { IEveLightingOverride } from "./IEveLightingOverride.js";
import { BlueList } from "#blue";
import { IEveVolume } from "../volume/IEveVolume.js";
import "../../postProcess/Tr2PostProcessAttributes.js";

const DEBUG_TRANSFORM = mat4.create();


/**
 * Space-object child that overrides scene sun, background and reflection
 * lighting, its blend strength driven by how deeply the camera sits inside the
 * volumes it owns.
 */
@be.define({
  name: "EveChildLightingOverride",
  // EveChildLightingOverride.h:39-45: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, IEveLightingOverride, IInitialize, ITr2DebugRenderable, EveChildTransform, EveEntity ],
  // EveChildLightingOverride_Blue.cpp:14-62, in Carbon's order.
  interfaces: [ EveEntity, EveSpaceObjectChild, IEveSpaceObjectChild, IEveLightingOverride, IInitialize, ITr2DebugRenderable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "priority", be.READWRITE | be.PERSIST | be.ENUM, "trinity.PostProcessEnums.Priority" ],
    [ be.ATTR, "intensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sunColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sunIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backgroundIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reflectionIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "volumes", be.READ | be.PERSIST ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildLightingOverride extends EveChildTransform
{
  _overrideIntensity = 0;
  /** @carbon */
  _boundingSphere = { center: vec3.create(), radius: 0, initialized: false };

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride_Blue.cpp:23); chooser Tr2PostProcessPriorityChooser (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:9). */
  @type.int32
  @type.enum("trinity.PostProcessEnums.Priority")
  priority = 2;

  @type.string
  name = "";

  @type.float32
  backgroundIntensity = 1;

  @type.float32
  intensity = 1;

  @type.float32
  reflectionIntensity = 1;

  @type.float32
  sunIntensity = 1;

  @type.color
  sunColor = vec4.fromValues(1, 1, 1, 1);

  @type.list("IEveVolume")
  volumes = new BlueList(IEveVolume);

  /**
   * Carbon EveChildLightingOverride::RegisterComponents (cpp:47-50):
   * unconditional EveLightingOverride leaf self-registration.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.EveLightingOverride, this);
    }
  }

  /**
   * Carbon EveChildLightingOverride::UnRegisterComponents (cpp:52-55):
   * removes the EveLightingOverride component. Reached from
   * EveEntity::UnRegister (EveEntity.cpp:81-94) after UnRegisterAllComponents
   * has already removed it, so there the removal finds nothing; Carbon does it
   * anyway.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    this.GetComponentRegistry().UnRegisterComponent(EveComponentType.EveLightingOverride, this);
  }

  /**
   * Returns this child's contribution to the lighting system: its priority, the
   * blend intensity resolved by the last async update, and the sun
   * colour/intensity plus background and reflection intensities to blend toward.
   *
   * @implemented
   * @carbon
   */

  GetOverrides()
  {
    return {
      priority: this.priority,
      intensity: this._overrideIntensity,
      value: {
        sunColor: vec4.clone(this.sunColor),
        sunIntensity: this.sunIntensity,
        backgroundIntensity: this.backgroundIntensity,
        reflectionIntensity: this.reflectionIntensity
      }
    };
  }

  /**
   * The authored name, persisted with the override and used to identify it in
   * the parent graph.
   *
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored override name, coercing nullish to the empty string.
   *
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Copies the cached local-space bounding sphere into out and always reports success, even before any volume has contributed.
   *
   * @adapted
   * @param {Float32Array} out - caller-owned; receives (x, y, z, radius)
   * @returns {Boolean} always true
   * @carbon
   */

  GetBoundingSphere(out)
  {
    vec4.set(out, this._boundingSphere.center[0], this._boundingSphere.center[1], this._boundingSphere.center[2], this._boundingSphere.radius);
    return true;
  }

  /**
   * No-op: a lighting override carries no sync-side frame work.
   *
   * @implemented
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Rebuilds the world transform and bounding sphere, then resolves the override
   * strength for the frame: with no volumes the authored intensity applies
   * directly; otherwise the camera is moved into local space and, only while it
   * is inside the bounding sphere, the strongest volume intensity there
   * (short-circuiting at 1) is scaled by the authored intensity - a camera
   * outside leaves the strength at zero.
   *
   * @adapted
   * @carbon
   */

  UpdateAsyncronous(updateContext, params = {})
  {
    this.UpdateTransform(params.localToWorldTransform ?? mat4.create());
    this._RebuildBoundingSphere();

    if (this.volumes.length === 0)
    {
      this._overrideIntensity = this.intensity;
      return;
    }

    this._overrideIntensity = 0;
    // EveChildLightingOverride.cpp:115-116.
    const viewPosition = Tr2Renderer.GetViewPosition();
    const inverse = mat4.invert(mat4.create(), this.worldTransform);
    if (!inverse || !this._boundingSphere.initialized) return;
    const localView = vec3.transformMat4(vec3.create(), viewPosition, inverse);
    if (vec3.distance(localView, this._boundingSphere.center) > this._boundingSphere.radius) return;

    for (const volume of this.volumes)
    {
      this._overrideIntensity = Math.max(this._overrideIntensity, Number(volume.GetIntensity(localView)) || 0);
      if (this._overrideIntensity >= 1) break;
    }
    this._overrideIntensity *= this.intensity;
  }

  /**
   * Copies the child's world transform, as rebuilt by the last async update.
   * @param {Float32Array} out - caller-owned
   * @returns {Float32Array} out
   * @carbon
   */

  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Applies the authored scale/rotation/translation through the shared child
   * transform setup.
   *
   * @carbon
   */

  Setup(scale, rotation, translation, lowestLodVisible)
  {
    return super.Setup(scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Returns true unconditionally - a lighting override reports itself as always
   * on.
   *
   * @carbon
   */

  IsAlwaysOn()
  {
    return true;
  }

  /**
   * Builds the initial bounding sphere from the authored volumes so the first
   * frame can already reject an outside camera.
   *
   * @carbon
   */

  Initialize()
  {
    this._RebuildBoundingSphere();
    return true;
  }

  /**
   * Carbon EveChildLightingOverride::GetDebugOptions (cpp:157-161).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */

  GetDebugOptions(options)
  {
    options.add("Volumes");
    options.add("Bounding Sphere");
  }

  /**
   * Carbon EveChildLightingOverride::RenderDebugInfo (cpp:163-177): every
   * volume under the world transform with "Volumes", then the bounding sphere
   * placed at its centre under the world transform with "Bounding Sphere".
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */

  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Volumes"))
    {
      for (const volume of this.volumes)
      {
        volume.RenderDebugInfo(renderer, this.worldTransform);
      }
    }

    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      // Carbon (row-vector): TranslationMatrix( m_boundingSphere.center ) * m_worldTransform.
      const transform = mat4.translate(DEBUG_TRANSFORM, this.worldTransform, this._boundingSphere.center);
      renderer.DrawSphere__TransformRadius(
        Tr2DebugObjectReference.create__Object(this),
        transform,
        this._boundingSphere.radius,
        10,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff333333));
    }
  }

  /**
   * No-op: a lighting override is not renderable and keeps no visibility state.
   *
   * @implemented
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * No-op: a lighting override contributes settings, never renderables.
   *
   * @implemented
   */
  GetRenderables(_renderables)
  {
  }

  /**
   * No-op: a lighting override has no LOD levels.
   *
   * @implemented
   */
  ChangeLOD(_lod)
  {
  }

  static Priority = Priority;

  /**
   * Recomputes the cached bounding sphere as the union of the child volumes'
   * spheres, skipping volumes with a missing centre or a non-finite/negative
   * radius, and records whether any volume contributed.
   *
   * @carbon
   */

  _RebuildBoundingSphere()
  {
    const target = this._boundingSphere;
    vec3.set(target.center, 0, 0, 0);
    target.radius = 0;
    target.initialized = false;

    for (const volume of this.volumes)
    {
      const sphere = volume.GetBoundingSphere();
      if (!sphere?.center || !Number.isFinite(sphere.radius) || sphere.radius < 0) continue;
      if (!target.initialized)
      {
        vec3.copy(target.center, sphere.center);
        target.radius = sphere.radius;
        target.initialized = true;
        continue;
      }
      EveChildLightingOverride._UnionSphere(target, sphere);
    }
  }

  /**
   * Grows the target sphere in place so it also encloses the given sphere,
   * short-circuiting when either already contains the other and handling
   * coincident centres.
   */
  static _UnionSphere(target, sphere)
  {
    const delta = vec3.subtract(vec3.create(), sphere.center, target.center);
    const distance = vec3.length(delta);
    if (distance + sphere.radius <= target.radius) return;
    if (distance + target.radius <= sphere.radius)
    {
      vec3.copy(target.center, sphere.center);
      target.radius = sphere.radius;
      return;
    }
    if (distance === 0)
    {
      target.radius = Math.max(target.radius, sphere.radius);
      return;
    }
    const radius = (target.radius + sphere.radius + distance) * 0.5;
    vec3.scaleAndAdd(target.center, target.center, delta, (radius - target.radius) / distance);
    target.radius = radius;
  }
}

// EveChildLightingOverride_Blue.cpp: native exposure.
