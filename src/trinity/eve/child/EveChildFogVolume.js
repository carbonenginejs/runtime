import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume_Blue.cpp
import { meta, type } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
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
export class EveChildFogVolume extends EveSpaceObjectChild
{
  // Inherited from EveChildTransform (EveChildTransform.h:20-33); its constructor body is empty (EveChildTransform.cpp:6-17).

  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_settings.intensity (float): the blended intensity UpdateAsyncronous computes. @carbon */
  _fogIntensity = 0;

  /** m_settings (FroxelFogSettings), the record GetFroxelFogSettings refreshes from the members below. @carbon */
  _froxelFogSettings = createFroxelFogSettings();

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume_Blue.cpp:19); chooser Tr2PostProcessPriorityChooser (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:9). */
  @type.int32
  @type.enum("trinity.PostProcessEnums.Priority")
  priority = 2;

  /** m_volumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  volumes = new BlueList();

  /** m_boundingSphere.center (Vector3) [READ] */
  @type.vec3
  boundingSphereCenter = vec3.create();

  /** m_boundingSphere.radius (float) [READ] */
  @type.float32
  boundingSphereRadius = 0;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_intensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    min: 0,
    max: 1
  })
  intensity = 1;

  /** m_settings.thickness.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  thickness = 1;

  /** m_settings.thickness.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  thicknessEnabled = false;

  /** m_settings.lightDirectionality.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  lightDirectionality = 0.5;

  /** m_settings.lightDirectionality.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  lightDirectionalityEnabled = false;

  /** m_settings.environmentIntensity.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  environmentIntensity = 1;

  /** m_settings.environmentIntensity.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  environmentIntensityEnabled = false;

  /** m_settings.environmentDirectionality.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  environmentDirectionality = 0.75;

  /** m_settings.environmentDirectionality.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  environmentDirectionalityEnabled = false;

  /** m_settings.fogColor.value [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Froxel Fog"
  })
  fogColor = vec4.fromValues(1, 1, 1, 1);

  /** m_settings.fogColor.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  fogColorEnabled = false;

  /** m_settings.backgroundVisibility.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  backgroundVisibility = 0;

  /** m_settings.backgroundVisibility.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  backgroundVisibilityEnabled = false;

  /** m_settings.godRayNoiseIntensity.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseIntensity = 0;

  /** m_settings.godRayNoiseIntensity.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseIntensityEnabled = false;

  /** m_settings.godRayNoiseFrequency.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseFrequency = 15;

  /** m_settings.godRayNoiseFrequency.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseFrequencyEnabled = false;

  /** m_settings.godRayNoiseAnimationSpeed.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseAnimationSpeed = 0;

  /** m_settings.godRayNoiseAnimationSpeed.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseAnimationSpeedEnabled = false;

  /** m_settings.fogNoiseIntensity.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseIntensity = 0;

  /** m_settings.fogNoiseIntensity.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseIntensityEnabled = false;

  /** m_settings.fogNoiseFrequency.value [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseFrequency = 15;

  /** m_settings.fogNoiseFrequency.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseFrequencyEnabled = false;

  /** A colour multiplier for the fog's reflections; 1 is the realistic default (EveChildFogVolume.cpp:30). */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  reflectionIntensity = 1;

  /** m_settings.reflectionIntensity.enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  reflectionIntensityEnabled = false;

  /**
   * Carbon EveChildFogVolume::RebuildBoundingSphere (EveChildFogVolume.cpp:36-68): the union of the child volumes'
   * spheres, skipping a volume whose sphere is not initialized (a negative radius). With none, the sphere is a point
   * at the local origin.
   *
   * Fix (EveChildFogVolume.cpp:38, :51; Carbon known defect CE-439): Carbon starts the sphere as an initialized point
   * at the local origin, so it always encloses the origin and a volume away from it is merged with that point rather
   * than copied; the port copies the first contributing volume's sphere, so the sphere is the union of the volumes'
   * spheres only.
   *
   * @adapted fixes Carbon known defect CE-439: the sphere is the union of the volumes' spheres only
   * @carbon
   */
  RebuildBoundingSphere()
  {
    vec3.set(this.boundingSphereCenter, 0, 0, 0);
    this.boundingSphereRadius = 0;
    let contributed = false;

    const volumes = this.volumes;
    for (let i = 0; i < volumes.length; i++)
    {
      const volume = volumes[i];
      const volumeSphere = volume.GetBoundingSphere();
      if (!(volumeSphere.radius >= 0))
      {
        continue;
      }

      if (!contributed || EveChildFogVolume._IsSphereInside(volumeSphere.center, volumeSphere.radius, this.boundingSphereCenter, this.boundingSphereRadius))
      {
        vec3.copy(this.boundingSphereCenter, volumeSphere.center);
        this.boundingSphereRadius = volumeSphere.radius;
        contributed = true;
        continue;
      }
      if (EveChildFogVolume._IsSphereInside(this.boundingSphereCenter, this.boundingSphereRadius, volumeSphere.center, volumeSphere.radius))
      {
        continue;
      }

      const delta = vec3.subtract(UNION_DELTA, volumeSphere.center, this.boundingSphereCenter);
      const deltaLen = vec3.length(delta);
      vec3.scaleAndAdd(this.boundingSphereCenter, this.boundingSphereCenter, delta, 0.5 * (1 + (volumeSphere.radius - this.boundingSphereRadius) / deltaLen));
      this.boundingSphereRadius = 0.5 * (this.boundingSphereRadius + volumeSphere.radius + deltaLen);
    }
  }

  /**
   * CcpMath::Sphere::IsSphereInside (math/include/Sphere_inline.h:119-132): whether the second sphere lies in the first.
   *
   * @param {vec3} center The first sphere's centre.
   * @param {number} radius The first sphere's radius.
   * @param {vec3} otherCenter The second sphere's centre.
   * @param {number} otherRadius The second sphere's radius.
   * @returns {boolean} False when either sphere is uninitialized.
   */
  static _IsSphereInside(center, radius, otherCenter, otherRadius)
  {
    if (!(radius >= 0) || !(otherRadius >= 0))
    {
      return false;
    }
    if (radius < otherRadius)
    {
      return false;
    }
    return vec3.squaredDistance(otherCenter, center) <= (radius - otherRadius) * (radius - otherRadius);
  }

  /**
   * The authored name, persisted with the volume and used to identify it in the
   * parent graph.
   *
   * @returns {string} The volume name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored volume name, coercing nullish to the empty string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Copies the cached local-space bounding sphere into out and always reports success, even before any volume has contributed (in which case it is the zero-radius sphere at the origin).
   * @param {Float32Array} out - caller-owned; receives (x, y, z, radius)
   * @returns {boolean} always true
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
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} _params EveChildUpdateParams; unused.
   * @implemented
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Carbon UpdateTransformFromParent (EveChildFogVolume.cpp:126-131): the fog
   * volume ignores its own local offset chain and adopts the parent's world
   * matrix verbatim - the override that makes fog volumes track parents.
   *
   * @param {object} params EveChildUpdateParams; its localToWorldTransform becomes the world transform.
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
   * Carbon: EveChildFogVolume::UpdateAsyncronous (trinity/trinity/Eve/SpaceObject/Children/EveChildFogVolume.cpp:91-124).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    this.UpdateTransformFromParent(params);
    this.RebuildBoundingSphere();

    // Global postprocess volumes have no volumes, so they are always on.
    if (this.volumes.length === 0)
    {
      this._fogIntensity = this.intensity;
    }
    else
    {
      this._fogIntensity = 0;

      const inverse = mat4.inverseCarbon(INVERSE_WORLD, this.worldTransform);
      vec3.transformMat4(LOCAL_VIEW, Tr2Renderer.GetViewPosition(), inverse);

      // CcpMath::Sphere::IsPointInside (math/include/Sphere_inline.h:107-117): within the radius, squared, plus 1e-4.
      if (vec3.squaredDistance(LOCAL_VIEW, this.boundingSphereCenter) <= this.boundingSphereRadius * this.boundingSphereRadius + 1e-4)
      {
        const volumes = this.volumes;
        for (let i = 0; i < volumes.length; i++)
        {
          const volume = volumes[i];
          this._fogIntensity = Math.max(this._fogIntensity, volume.GetIntensity(LOCAL_VIEW));
          if (this._fogIntensity === 1) break;
        }
        this._fogIntensity *= this.intensity;
      }
    }
  }

  /**
   * Carbon's body is empty (EveChildFogVolume.cpp:133-135): the argument is left as it was.
   *
   * @param {mat4} _transform Left unchanged.
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(_transform)
  {
  }

  /**
   * Carbon EveChildFogVolume::Setup (cpp:137-141): calls EveChildTransform's
   * Setup, which applies the given scale, rotation and translation.
   *
   * @implemented
   * @param {Float32Array|null} scale
   * @param {Float32Array|null} rotation
   * @param {Float32Array|null} translation
   * @param {number} lowestLodVisible
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): Setup that also latches
   * useStaticRotation, so from then on UpdateTransform strips the parent's rotation.
   *
   * @implemented
   * @param {Float32Array|null} scale
   * @param {Float32Array|null} rotation
   * @param {Float32Array|null} translation
   * @param {number} lowestLodVisible
   * @returns {void}
   * @carbon
   * @delegates EveChildTransform#SetupWithStaticRotation
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): Setup that also latches
   * staticTransform, so from then on UpdateTransform reuses the local transform as-is.
   *
   * @implemented
   * @param {Float32Array|null} scale
   * @param {Float32Array|null} rotation
   * @param {Float32Array|null} translation
   * @param {number} lowestLodVisible
   * @returns {void}
   * @carbon
   * @delegates EveChildTransform#SetupWithStaticTransform
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): rebuilds the local matrix from
   * scale, rotation and translation when useSRT is set.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveChildTransform#RebuildLocalTransform
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): the local transform without
   * writing it: the stored one for a static or non-SRT child, otherwise composed from scale, rotation and translation.
   *
   * @implemented
   * @param {Float32Array} out - caller-owned
   * @returns {Float32Array} out
   * @carbon
   * @delegates EveChildTransform#ComputeLocalTransform
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): recomputes the world transform from the
   * parent's for this frame.
   *
   * @implemented
   * @param {Float32Array} parentTransform - borrowed, read only
   * @returns {void}
   * @carbon
   * @delegates EveChildTransform#UpdateTransform
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }

  /**
   * Returns true unconditionally - a fog volume reports itself as always on.
   *
   * @returns {boolean} Always true.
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
   * @returns {boolean} Always true.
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
      const volumes = this.volumes;
      for (let i = 0; i < volumes.length; i++)
      {
        const volume = volumes[i];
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
   * @returns {object} The refreshed froxel fog settings record.
   * @adapted JavaScript has no member addresses: the attributes are flat fields, copied into the settings record here.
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
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {mat4} _parentTransform Parent-to-world transform; unused.
   * @param {number} _parentLod LOD of the owner space object; unused.
   * @implemented
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * No-op: a fog volume contributes settings, never renderables.
   *
   * @param {Array} _renderables Renderables array; unused.
   * @implemented
   */
  GetRenderables(_renderables)
  {
  }

  /**
   * No-op: a fog volume has no LOD levels.
   *
   * @param {number} _lod The owner's new LOD; unused.
   * @implemented
   */
  ChangeLOD(_lod)
  {
  }

  /** PostProcessEnums::Priority (Tr2PostProcessEnums.h:58), the type of priority. */
  static Priority = Priority;

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}

// EveChildFogVolume_Blue.cpp: native exposure.
