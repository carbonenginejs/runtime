// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride.cpp
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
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
export class EveChildLightingOverride extends EveSpaceObjectChild
{
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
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

  /** m_overrides.intensity (float): the blended intensity UpdateAsyncronous computes. @carbon */
  _overrideIntensity = 0;
  /** @carbon */
  _boundingSphere = { center: vec3.create(), radius: 0, initialized: false };

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride_Blue.cpp:23); chooser Tr2PostProcessPriorityChooser (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:9). */
  @type.int32
  @type.enum("trinity.PostProcessEnums.Priority")
  priority = 2;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_overrides.value.backgroundIntensity [READWRITE, PERSIST] */
  @type.float32
  backgroundIntensity = 1;

  /** m_intensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    min: 0,
    max: 1
  })
  intensity = 1;

  /** m_overrides.value.reflectionIntensity [READWRITE, PERSIST] */
  @type.float32
  reflectionIntensity = 1;

  /** m_overrides.value.sunIntensity [READWRITE, PERSIST] */
  @type.float32
  sunIntensity = 1;

  /** m_overrides.value.sunColor [READWRITE, PERSIST] */
  @type.color
  sunColor = vec4.fromValues(1, 1, 1, 1);

  /** m_volumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  volumes = new BlueList();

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
   * @returns {{priority: number, intensity: number, value: object}} The priority, the resolved intensity and the sun,
   *   background and reflection values.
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
   * @returns {string} The override name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored override name, coercing nullish to the empty string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Copies the cached local-space bounding sphere into out and always reports success, even before any volume has contributed.
   *
   * @implemented
   * @param {Float32Array} out - caller-owned; receives (x, y, z, radius)
   * @returns {boolean} always true
   * @carbon
   */
  GetBoundingSphere(out)
  {
    vec4.set(out, this._boundingSphere.center[0], this._boundingSphere.center[1], this._boundingSphere.center[2], this._boundingSphere.radius);
    return true;
  }

  /**
   * Rebuilds the world transform and bounding sphere, then resolves the override
   * strength for the frame: with no volumes the authored intensity applies
   * directly; otherwise the camera is moved into local space and, only while it
   * is inside the bounding sphere, the strongest volume intensity there
   * (short-circuiting at 1) is scaled by the authored intensity - a camera
   * outside leaves the strength at zero (EveChildLightingOverride.cpp:101-134).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform.
   * @adapted the bound is a { center, radius, initialized } record; a singular world transform or an empty bound keeps the override off
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    this.UpdateTransform(params.localToWorldTransform);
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

    const volumes = this.volumes;
    for (let i = 0; i < volumes.length; i++)
    {
      const volume = volumes[i];
      this._overrideIntensity = Math.max(this._overrideIntensity, Number(volume.GetIntensity(localView)) || 0);
      if (this._overrideIntensity >= 1) break;
    }
    this._overrideIntensity *= this.intensity;
  }

  /**
   * Carbon EveChildLightingOverride::GetLocalToWorldTransform (EveChildLightingOverride.cpp:136-138): writes nothing.
   *
   * Bug (EveChildLightingOverride.cpp:136-138; Carbon known defect CE-283): Carbon's body is empty, so the caller's
   * matrix is left as it was, not set to the child's world transform. Reproduced.
   *
   * @implemented
   * @param {Float32Array} out - caller-owned, left unchanged
   * @returns {Float32Array} out
   */
  GetLocalToWorldTransform(out)
  {
    return out;
  }

  /**
   * Carbon EveChildLightingOverride::Setup (EveChildLightingOverride.cpp:140-143): applies the SRT values through
   * EveChildTransform's Setup, qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Returns true unconditionally - a lighting override reports itself as always
   * on.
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

  /** PostProcessEnums::Priority (Tr2PostProcessEnums.h:58), the type of priority. */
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

    const volumes = this.volumes;
    for (let i = 0; i < volumes.length; i++)
    {
      const volume = volumes[i];
      const sphere = volume.GetBoundingSphere();
      if (!sphere.center || !Number.isFinite(sphere.radius) || sphere.radius < 0) continue;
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
   *
   * @param {{center: vec3, radius: number}} target The sphere grown in place.
   * @param {{center: vec3, radius: number}} sphere The sphere to enclose.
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

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform.
   * EveChildLightingOverride inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveChildLightingOverride inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveChildLightingOverride inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveChildLightingOverride inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveChildLightingOverride inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }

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

// EveChildLightingOverride_Blue.cpp: native exposure.
