import { exposure as be } from "#be";
import { ITr2DebugRenderable, ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume_Blue.cpp
import { type } from "#schema";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
import { mat4 } from "#math/mat4";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";

import { ITr2FroxelFogSettings } from "./ITr2FroxelFogSettings.js";
import { EveComponentType } from "../EntityComponents.js";
import { Priority } from "../../generated/postProcess/enums.js";
import { BlueList } from "#blue";
import { IEveVolume } from "../volume/IEveVolume.js";
import { EveChildTransform } from "./EveChildTransform.js";
import "../../postProcess/Tr2PostProcessAttributes.js";


const INVERSE_WORLD = mat4.create();
const LOCAL_VIEW = vec3.create();
const UNION_DELTA = vec3.create();
const DEBUG_TRANSFORM = mat4.create();


function createAttribute(value)
{
  return { value, enabled: false };
}


function createFroxelFogSettings()
{
  return {
    priority: Priority.MEDIUM_PRIORITY,
    intensity: 0,
    thickness: createAttribute(0),
    lightDirectionality: createAttribute(0),
    environmentIntensity: createAttribute(0),
    environmentDirectionality: createAttribute(0),
    fogColor: createAttribute(vec4.create()),
    backgroundVisibility: createAttribute(0),
    godRayNoiseIntensity: createAttribute(0),
    godRayNoiseFrequency: createAttribute(0),
    godRayNoiseAnimationSpeed: createAttribute(0),
    fogNoiseIntensity: createAttribute(0),
    fogNoiseFrequency: createAttribute(0),
    fogNoiseMovementSpeed: createAttribute(vec3.create()),
    reflectionIntensity: createAttribute(1),
    logThickness: createAttribute(0)
  };
}


/**
 * Space-object child that contributes a prioritized froxel fog settings
 * override, its strength driven by how deeply the camera sits inside the volumes
 * it owns.
 */
@be.define({
  name: "EveChildFogVolume",
  // EveChildFogVolume.h:16-22: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, IInitialize, ITr2DebugRenderable, ITr2FroxelFogSettings, EveEntity ],
  // EveChildFogVolume_Blue.cpp:11-62, in Carbon's order.
  interfaces: [ ITr2FroxelFogSettings, EveEntity, EveSpaceObjectChild, IEveSpaceObjectChild, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "priority", be.READWRITE | be.PERSIST | be.ENUM, "trinity.PostProcessEnums.Priority" ],
    [ be.ATTR, "intensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "thicknessEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "thickness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightDirectionalityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightDirectionality", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "environmentIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "environmentIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "environmentDirectionalityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "environmentDirectionality", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogColorEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backgroundVisibilityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backgroundVisibility", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRayNoiseIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRayNoiseIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRayNoiseFrequencyEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRayNoiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRayNoiseAnimationSpeedEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRayNoiseAnimationSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogNoiseIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogNoiseIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogNoiseFrequencyEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogNoiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reflectionIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reflectionIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingSphereCenter", be.READ ],
    [ be.ATTR, "boundingSphereRadius", be.READ ],
    [ be.ATTR, "volumes", be.READ | be.PERSIST ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildFogVolume extends ITr2FroxelFogSettings
{
  _fogIntensity = 0;

  _froxelFogSettings = createFroxelFogSettings();

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume_Blue.cpp:19); chooser Tr2PostProcessPriorityChooser (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:9). */
  @type.int32
  @type.enum("trinity.PostProcessEnums.Priority")
  priority = 2;

  @type.list("IEveVolume")
  volumes = new BlueList(IEveVolume);

  @type.vec3
  boundingSphereCenter = vec3.create();

  @type.float32
  boundingSphereRadius = 0;

  @type.string
  name = "";

  @type.float32
  intensity = 1;

  @type.float32
  thickness = 1;

  @type.boolean
  thicknessEnabled = false;

  @type.float32
  lightDirectionality = 0.5;

  @type.boolean
  lightDirectionalityEnabled = false;

  @type.float32
  environmentIntensity = 1;

  @type.boolean
  environmentIntensityEnabled = false;

  @type.float32
  environmentDirectionality = 0.75;

  @type.boolean
  environmentDirectionalityEnabled = false;

  @type.color
  fogColor = vec4.fromValues(1, 1, 1, 1);

  @type.boolean
  fogColorEnabled = false;

  @type.float32
  backgroundVisibility = 0;

  @type.boolean
  backgroundVisibilityEnabled = false;

  @type.float32
  godRayNoiseIntensity = 0;

  @type.boolean
  godRayNoiseIntensityEnabled = false;

  @type.float32
  godRayNoiseFrequency = 15;

  @type.boolean
  godRayNoiseFrequencyEnabled = false;

  @type.float32
  godRayNoiseAnimationSpeed = 0;

  @type.boolean
  godRayNoiseAnimationSpeedEnabled = false;

  @type.float32
  fogNoiseIntensity = 0;

  @type.boolean
  fogNoiseIntensityEnabled = false;

  @type.float32
  fogNoiseFrequency = 15;

  @type.boolean
  fogNoiseFrequencyEnabled = false;

  /** A colour multiplier for the fog's reflections; 1 is the realistic default (EveChildFogVolume.cpp:30). */

  @type.float32
  reflectionIntensity = 1;

  @type.boolean
  reflectionIntensityEnabled = false;

  /**
   * Recomputes the local bounding sphere as the union of the child volumes'
   * spheres, skipping volumes with a missing centre or a non-finite/negative
   * radius; returns whether any volume contributed.
   *
   * @adapted
   * @carbon
   */

  RebuildBoundingSphere()
  {
    vec3.set(this.boundingSphereCenter, 0, 0, 0);
    this.boundingSphereRadius = 0;
    let initialized = false;
    for (const volume of this.volumes)
    {
      const sphere = volume.GetBoundingSphere();
      if (!Number.isFinite(sphere.radius) || sphere.radius < 0) continue;
      if (!initialized)
      {
        vec3.copy(this.boundingSphereCenter, sphere.center);
        this.boundingSphereRadius = sphere.radius;
        initialized = true;
        continue;
      }
      this._UnionSphere(sphere);
    }
    return initialized;
  }

  /**
   * The authored name, persisted with the volume and used to identify it in the
   * parent graph.
   *
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored volume name, coercing nullish to the empty string.
   *
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Copies the cached local-space bounding sphere into out and always reports success, even before any volume has contributed (in which case it is the zero-radius sphere at the origin).
   * @param {Float32Array} out - caller-owned; receives (x, y, z, radius)
   * @returns {Boolean} always true
   * @carbon
   */

  GetBoundingSphere(out)
  {
    vec4.set(out, this.boundingSphereCenter[0], this.boundingSphereCenter[1], this.boundingSphereCenter[2], this.boundingSphereRadius);
    return true;
  }

  /**
   * No-op: a fog volume carries no sync-side frame work.
   *
   * @implemented
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Carbon UpdateTransformFromParent (EveChildFogVolume.cpp:124-129): the fog
   * volume ignores its own local offset chain and adopts the parent's world
   * matrix verbatim - the override that makes fog volumes track parents.
   *
   * @implemented
   * @carbon
   */

  UpdateTransformFromParent(params)
  {
    this.UpdateTransform(params.localToWorldTransform);
  }

  /**
   * Rebuilds the world transform and bounding sphere, then resolves the fog
   * intensity for the frame: with no volumes the authored intensity applies
   * directly; otherwise the camera is moved into local space and, only while it
   * is inside the bounding sphere, the strongest volume intensity there
   * (short-circuiting at 1) is scaled by the authored intensity - a camera
   * outside leaves the intensity at zero.
   *
   * @adapted
   * @carbon
   */

  UpdateAsyncronous(updateContext, params)
  {
    this.UpdateTransform(params.localToWorldTransform);
    const initialized = this.RebuildBoundingSphere();
    if (this.volumes.length === 0)
    {
      this._fogIntensity = this.intensity;
      return;
    }

    this._fogIntensity = 0;
    const viewPosition = Tr2Renderer.GetViewPosition();
    // Inverse( m_worldTransform ) (EveChildFogVolume.cpp:105), unconditional.
    const inverse = mat4.inverseCarbon(INVERSE_WORLD, this.worldTransform);
    if (!initialized) return;
    vec3.transformMat4(LOCAL_VIEW, viewPosition, inverse);
    if (vec3.distance(LOCAL_VIEW, this.boundingSphereCenter) > this.boundingSphereRadius) return;
    for (const volume of this.volumes)
    {
      this._fogIntensity = Math.max(this._fogIntensity, volume.GetIntensity(LOCAL_VIEW));
      if (this._fogIntensity === 1) break;
    }
    this._fogIntensity *= this.intensity;
  }

  /**
   * Copies the child's world transform, as rebuilt by the last async update.
   * Carbon's body is empty; the JavaScript child contract must return the
   * transform because owned parent/FX consumers use this method as their
   * nominal transform boundary.
   *
   * @adapted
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
   * Returns true unconditionally - a fog volume reports itself as always on.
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
    this.RebuildBoundingSphere();
    return true;
  }

  /**
   * Carbon EveChildFogVolume::GetDebugOptions (cpp:158-162).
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
   * Carbon EveChildFogVolume::RenderDebugInfo (cpp:164-178): every volume
   * under the world transform with "Volumes", then the bounding sphere placed
   * at its centre under the world transform with "Bounding Sphere".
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
      const transform = mat4.translate(DEBUG_TRANSFORM, this.worldTransform, this.boundingSphereCenter);
      renderer.DrawSphere__TransformRadius(
        Tr2DebugObjectReference.create__Object(this),
        transform,
        this.boundingSphereRadius,
        10,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff333333));
    }
  }

  /**
   * Carbon EveChildFogVolume::RegisterComponents (cpp:71-74): unconditional
   * FroxelFogSettings leaf self-registration.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.FroxelFogSettings, this);
    }
  }

  /**
   * Carbon EveChildFogVolume::UnRegisterComponents (cpp:76-79): removes the
   * FroxelFogSettings component. Reached from EveEntity::UnRegister
   * (EveEntity.cpp:81-94) after UnRegisterAllComponents has already removed
   * it, so there the removal finds nothing; Carbon does it anyway.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    this.GetComponentRegistry().UnRegisterComponent(EveComponentType.FroxelFogSettings, this);
  }

  /**
   * Returns this child's stable contribution record. Values are refreshed in
   * place so per-frame fog blending neither allocates nor loses Carbon's
   * `fogNoiseMovementSpeed` and derived `logThickness` attributes.
   *
   * @adapted
   * @carbon
   */

  GetFroxelFogSettings()
  {
    const out = this._froxelFogSettings;
    out.priority = this.priority;
    out.intensity = this._fogIntensity;
    out.thickness.value = this.thickness;
    out.thickness.enabled = this.thicknessEnabled;
    out.lightDirectionality.value = this.lightDirectionality;
    out.lightDirectionality.enabled = this.lightDirectionalityEnabled;
    out.environmentIntensity.value = this.environmentIntensity;
    out.environmentIntensity.enabled = this.environmentIntensityEnabled;
    out.environmentDirectionality.value = this.environmentDirectionality;
    out.environmentDirectionality.enabled = this.environmentDirectionalityEnabled;
    vec4.copy(out.fogColor.value, this.fogColor);
    out.fogColor.enabled = this.fogColorEnabled;
    out.backgroundVisibility.value = this.backgroundVisibility;
    out.backgroundVisibility.enabled = this.backgroundVisibilityEnabled;
    out.godRayNoiseIntensity.value = this.godRayNoiseIntensity;
    out.godRayNoiseIntensity.enabled = this.godRayNoiseIntensityEnabled;
    out.godRayNoiseFrequency.value = this.godRayNoiseFrequency;
    out.godRayNoiseFrequency.enabled = this.godRayNoiseFrequencyEnabled;
    out.godRayNoiseAnimationSpeed.value = this.godRayNoiseAnimationSpeed;
    out.godRayNoiseAnimationSpeed.enabled = this.godRayNoiseAnimationSpeedEnabled;
    out.fogNoiseIntensity.value = this.fogNoiseIntensity;
    out.fogNoiseIntensity.enabled = this.fogNoiseIntensityEnabled;
    out.fogNoiseFrequency.value = this.fogNoiseFrequency;
    out.fogNoiseFrequency.enabled = this.fogNoiseFrequencyEnabled;
    out.reflectionIntensity.value = this.reflectionIntensity;
    out.reflectionIntensity.enabled = this.reflectionIntensityEnabled;
    return out;
  }

  /**
   * No-op: a fog volume is not renderable and keeps no visibility state.
   *
   * @implemented
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * No-op: a fog volume contributes settings, never renderables.
   *
   * @implemented
   */
  GetRenderables(_renderables)
  {
  }

  /**
   * No-op: a fog volume has no LOD levels.
   *
   * @implemented
   */
  ChangeLOD(_lod)
  {
  }

  static Priority = Priority;

  /**
   * Grows the accumulated bounding sphere so it also encloses the given sphere,
   * short-circuiting when either sphere already contains the other and handling
   * coincident centres.
   */
  _UnionSphere(sphere)
  {
    vec3.subtract(UNION_DELTA, sphere.center, this.boundingSphereCenter);
    const distance = vec3.length(UNION_DELTA);
    if (distance + sphere.radius <= this.boundingSphereRadius) return;
    if (distance + this.boundingSphereRadius <= sphere.radius)
    {
      vec3.copy(this.boundingSphereCenter, sphere.center);
      this.boundingSphereRadius = sphere.radius;
      return;
    }
    if (distance === 0)
    {
      this.boundingSphereRadius = Math.max(this.boundingSphereRadius, sphere.radius);
      return;
    }
    const radius = (this.boundingSphereRadius + sphere.radius + distance) * 0.5;
    vec3.scaleAndAdd(this.boundingSphereCenter, this.boundingSphereCenter, UNION_DELTA, (radius - this.boundingSphereRadius) / distance);
    this.boundingSphereRadius = radius;
  }
}

// EveChildFogVolume_Blue.cpp: native exposure.
