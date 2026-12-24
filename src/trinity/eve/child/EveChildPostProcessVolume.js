import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPostProcessVolume.h
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { EveChildTransform } from "./EveChildTransform.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { color } from "#math/color";
import { Tr2PostProcessAttributes } from "../../postProcess/Tr2PostProcessAttributes.js";
import { ITr2PostProcessOwner } from "../../postProcess/ITr2PostProcessOwner.js";
import { EveComponentType } from "../EntityComponents.js";
import { BlueList } from "#blue";
import { IEveVolume } from "../volume/IEveVolume.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** A child that unions a set of inclusion and exclusion volumes into a bounding sphere and drives a post-process effect's intensity from the camera's position relative to them. */
@be.define({
  name: "EveChildPostProcessVolume",
  // EveChildPostProcessVolume.h:19-25: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, IInitialize, ITr2DebugRenderable, ITr2PostProcessOwner, EveEntity ],
  // EveChildPostProcessVolume_Blue.cpp:14-30, in Carbon's order.
  interfaces: [ ITr2PostProcessOwner, EveEntity, EveSpaceObjectChild, IEveSpaceObjectChild, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "intensityMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minimumTransitionTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingSphereCenter", be.READ ],
    [ be.ATTR, "boundingSphereRadius", be.READ ],
    [ be.ATTR, "volumes", be.READ | be.PERSIST ],
    [ be.ATTR, "exclusionVolumes", be.READ | be.PERSIST ],
    [ be.ATTR, "postProcessAttributes", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildPostProcessVolume extends EveSpaceObjectChild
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

  /** m_volumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  volumes = new BlueList();

  /** m_exclusionVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  exclusionVolumes = new BlueList();

  /** m_boundingSphere.center (CcpMath::Sphere) [READ] */
  @type.vec3
  boundingSphereCenter = vec3.create();

  /** m_boundingSphere.radius (CcpMath::Sphere) [READ] */
  @type.float32
  boundingSphereRadius = 0;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * m_enabled (bool) [READWRITE, PERSIST]: false drives the target intensity to zero, faded over
   * minimumTransitionTime. Carbon: EveChildPostProcessVolume.cpp:15, used at cpp:94-97.
   * @type {boolean}
   */
  @type.boolean
  enabled = true;

  /**
   * m_intensityMultiplier (float) [READWRITE, PERSIST]: scales the target intensity. Carbon:
   * EveChildPostProcessVolume.cpp:16, used at cpp:136,145.
   * @type {number}
   */
  @type.float32
  intensityMultiplier = 1;

  /**
   * m_minimumTransitionTime (float) [READWRITE, PERSIST]: seconds the intensity takes to move between its minimum and
   * maximum; zero or less jumps straight to the target. Carbon: EveChildPostProcessVolume.cpp:17, used at cpp:138-149.
   * @type {number}
   */
  @type.float32
  minimumTransitionTime = 0;

  /** m_postProcessAttributes (Tr2PostProcessAttributesPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PostProcessAttributes")
  postProcessAttributes = null;

  // m_boundingSphere (CcpMath::Sphere) working state as a packed vec4; the
  // Carbon constructor initializes it to center (0,0,0), radius 0
  // (EveChildPostProcessVolume.cpp:11-21). The read-only mirror fields above
  // are refreshed after every rebuild.
  /** @carbon */
  _boundingSphere = vec4.create();

  /**
   * Unions the volumes' bounding spheres into the object-space bound
   * (EveChildPostProcessVolume.cpp:27-63). The zeroed start sphere stays
   * "initialized" per CcpMath::Sphere semantics (radius >= 0,
   * Sphere_inline.h:33-36), so the result always includes the local origin -
   * matching Carbon exactly.
   *
   * @adapted Volume bounds use { center, radius } records instead of CcpMath::Sphere values;
   *   missing centres and negative or invalid radii are skipped.
   * @carbon
   */
  RebuildBoundingSphere()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveChildPostProcessVolume::RebuildBoundingSphere");
    const sphere = this._boundingSphere;
    vec4.set(sphere, 0, 0, 0, 0);
    const volumes = this.volumes;
    for (let i = 0; i < volumes.length; i++)
    {
      const volume = volumes[i];
      const volumeSphere = volume.GetBoundingSphere();
      const center = volumeSphere.center;
      const radius = Number(volumeSphere.radius);
      if (!center || !(radius >= 0))
      {
        // Sphere::IsInitialized is radius >= 0 (Sphere_inline.h:33-36).
        continue;
      }
      const dx = center[0] - sphere[0];
      const dy = center[1] - sphere[1];
      const dz = center[2] - sphere[2];
      const distanceSq = dx * dx + dy * dy + dz * dz;
      if (radius >= sphere[3] && distanceSq <= (radius - sphere[3]) * (radius - sphere[3]))
      {
        // volumeSphere.IsSphereInside(m_boundingSphere) - copy it (cpp:45-49).
        vec4.set(sphere, center[0], center[1], center[2], radius);
        continue;
      }
      if (sphere[3] >= radius && distanceSq <= (sphere[3] - radius) * (sphere[3] - radius))
      {
        // m_boundingSphere.IsSphereInside(volumeSphere) - no update (cpp:51-54).
        continue;
      }
      // Extend the sphere (cpp:56-61). The contains checks above exclude the
      // coincident-center case, so deltaLen > 0 here, as in Carbon.
      const deltaLen = Math.sqrt(distanceSq);
      const centerScale = 0.5 * (1 + (radius - sphere[3]) / deltaLen);
      sphere[0] += centerScale * dx;
      sphere[1] += centerScale * dy;
      sphere[2] += centerScale * dz;
      sphere[3] = 0.5 * (sphere[3] + radius + deltaLen);
    }
    this._MirrorBoundingSphere();
    TelemetryZone.end(zone);
  }

  /**
   * The volume's name.
   *
   * @returns {string} The volume name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the volume's name, coercing the value to a string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Copies the object-space bound (EveChildPostProcessVolume.cpp:78-84).
   *
   * @param {vec4} out Receives the object-space centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    vec4.copy(out, this._boundingSphere);
    return true;
  }

  /**
   * Per-frame async update (EveChildPostProcessVolume.cpp:86-150): refresh the transform and bound, resolve the
   * target intensity from enabled and the camera position against the inclusion and exclusion volumes, scale it by
   * intensityMultiplier, then move the attributes' intensity to it, at once when minimumTransitionTime is zero or
   * less, otherwise by at most the frame's delta over minimumTransitionTime times the lerp speed.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext This frame's update context; its GetDeltaT paces the transition.
   * @param {EveChildUpdateParams} params This frame's update params.
   * @returns {void}
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveChildPostProcessVolume::UpdateAsyncronous");
    this._UpdateTransformFromParent(params);
    this.RebuildBoundingSphere();
    const attributes = this._EnsureAttributes();

    let targetIntensity = this.enabled ? 1 : 0;

    // Global postprocess volumes have no volumes, so they are always on (cpp:96-97).
    if (this.enabled && this.volumes.length !== 0)
    {
      targetIntensity = 0;

      // Inverse( m_worldTransform ) (cpp:101), unconditional: a singular matrix comes back as itself.
      const inverseWorldTransform = mat4.inverseCarbon(EveChildPostProcessVolume._inverseWorld, this.worldTransform);

      // Transform( GetViewPosition(), inverseWorldTransform ).GetXYZ() (cpp:102; Matrix_inline.h:599-606): w is 1 and
      // nothing divides by the result's w.
      const viewPosition = Tr2Renderer.GetViewPosition();
      const transformed = vec4.set(EveChildPostProcessVolume._cameraTransformed, viewPosition[0], viewPosition[1], viewPosition[2], 1);
      vec4.transformMat4(transformed, transformed, inverseWorldTransform);
      const cameraInObjectSpace = vec3.set(EveChildPostProcessVolume._cameraInObjectSpace, transformed[0], transformed[1], transformed[2]);

      // Sphere::IsPointInside with radiusEpsilon 1e-4 (Sphere_inline.h:107-117).
      const sphere = this._boundingSphere;
      const dx = cameraInObjectSpace[0] - sphere[0];
      const dy = cameraInObjectSpace[1] - sphere[1];
      const dz = cameraInObjectSpace[2] - sphere[2];
      if (sphere[3] >= 0 && dx * dx + dy * dy + dz * dz <= sphere[3] * sphere[3] + 1e-4)
      {
        // Find the intensity within the volumes (cpp:107-116). std::max( a, b ) is ( a < b ) ? b : a, so a NaN
        // intensity keeps a.
        const volumes = this.volumes;
        for (let i = 0; i < volumes.length; i++)
        {
          const intensity = volumes[i].GetIntensity(cameraInObjectSpace);
          targetIntensity = targetIntensity < intensity ? intensity : targetIntensity;
          if (targetIntensity === 1)
          {
            break;
          }
        }

        if (targetIntensity !== 0)
        {
          // Subtract the exclusion volumes' intensity (cpp:118-132).
          let negativeIntensity = 0;
          const exclusionVolumes = this.exclusionVolumes;
          for (let i = 0; i < exclusionVolumes.length; i++)
          {
            const intensity = exclusionVolumes[i].GetIntensity(cameraInObjectSpace);
            negativeIntensity = negativeIntensity < intensity ? intensity : negativeIntensity;
            if (negativeIntensity === 1)
            {
              break;
            }
          }
          const remaining = targetIntensity - negativeIntensity;
          targetIntensity = 0 < remaining ? remaining : 0;
        }
      }
    }

    targetIntensity *= this.intensityMultiplier;

    // Rate-limited transition (cpp:138-149); max and min are std's (StdAfx.h:45-46), std::min( a, b ) being
    // ( b < a ) ? b : a.
    if (this.minimumTransitionTime <= 0)
    {
      attributes.intensity = targetIntensity;
    }
    else if (attributes.intensity !== targetIntensity)
    {
      let diff = targetIntensity - attributes.intensity;
      const absMultiplier = Math.abs(this.intensityMultiplier);
      const absDiff = Math.abs(diff);
      const fastest = absMultiplier < absDiff ? absDiff : absMultiplier;
      const lerpSpeed = fastest < 1 ? 1 : fastest;
      const maxDiff = updateContext.GetDeltaT() * (1 / this.minimumTransitionTime) * lerpSpeed;
      const upper = maxDiff < diff ? maxDiff : diff;
      diff = -maxDiff < upper ? upper : -maxDiff;
      attributes.intensity += diff;
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon's implementation is empty (EveChildPostProcessVolume.cpp:159-161): the argument is left as it was.
   *
   * @param {mat4|null} [_out] Left unchanged.
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(_out = null)
  {
  }

  /**
   * Carbon EveChildPostProcessVolume::Setup (EveChildPostProcessVolume.cpp:163-167): applies the SRT values through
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
   * Always true: the volume stays active regardless of where the camera is.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  IsAlwaysOn()
  {
    return true;
  }

  /**
   * Builds the initial bound (EveChildPostProcessVolume.cpp:176-180).
   *
   * @returns {boolean} Always true.
   * @adapted The Carbon constructor's attribute-instance creation (cpp:11-21) is deferred to
   *   first use because the generated field default stays null.
   * @carbon
   */
  Initialize()
  {
    this._EnsureAttributes();
    this.RebuildBoundingSphere();
    return true;
  }

  /**
   * Carbon EveChildPostProcessVolume::GetDebugOptions (cpp:185-190).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Volumes");
    options.add("ExclusionVolumes");
    options.add("Bounding Sphere");
  }

  /**
   * Carbon EveChildPostProcessVolume::RenderDebugInfo (cpp:192-214): the
   * inclusion volumes in white with "Volumes", the exclusion volumes in red
   * with "ExclusionVolumes", both under the world transform, then the
   * bounding sphere placed at its centre under the world transform with
   * "Bounding Sphere". Carbon passes the volume colours as packed words that
   * convert implicitly to IEveVolume's `const Color&`; JavaScript holds them
   * as converted Colors.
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
        volume.RenderDebugInfo(renderer, this.worldTransform, EveChildPostProcessVolume._debugVolumeColor);
      }
    }

    if (renderer.HasOption(this, "ExclusionVolumes"))
    {
      const exclusionVolumes = this.exclusionVolumes;
      for (let i = 0; i < exclusionVolumes.length; i++)
      {
        const volume = exclusionVolumes[i];
        volume.RenderDebugInfo(renderer, this.worldTransform, EveChildPostProcessVolume._debugExclusionColor);
      }
    }

    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      // Carbon (row-vector): TranslationMatrix( m_boundingSphere.center ) * m_worldTransform.
      const transform = mat4.translate(EveChildPostProcessVolume._debugTransform, this.worldTransform, this._boundingSphere);
      renderer.DrawSphere__TransformRadius(
        Tr2DebugObjectReference.create__Object(this),
        transform,
        this._boundingSphere[3],
        10,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff333333));
    }
  }

  /**
   * Carbon EveChildPostProcessVolume::RegisterComponents (cpp:65-68):
   * unconditional PostProcessOwner leaf self-registration.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.PostProcessOwner, this);
    }
  }

  /**
   * Carbon EveChildPostProcessVolume::UnRegisterComponents (cpp:70-73):
   * removes the PostProcessOwner component. Reached from EveEntity::UnRegister
   * (EveEntity.cpp:81-94) after UnRegisterAllComponents has already removed
   * it, so there the removal finds nothing; Carbon does it anyway.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    this.GetComponentRegistry().UnRegisterComponent(EveComponentType.PostProcessOwner, this);
  }

  /**
   * Returns the owned attribute record (EveChildPostProcessVolume.cpp:216-219).
   *
   * @returns {Tr2PostProcessAttributes} The owned attribute record, created on first use.
   * @implemented
   * @carbon
   */
  GetPostProcessAttributes()
  {
    return this._EnsureAttributes();
  }

  /**
   * Carbon EveChildPostProcessVolume::UpdateTransformFromParent (EveChildPostProcessVolume.cpp:152-157): rebuilds the
   * world transform from the parent's.
   *
   * @implemented
   * @param {EveChildUpdateParams} params This frame's update params.
   * @returns {void}
   * @carbon
   */
  _UpdateTransformFromParent(params)
  {
    this.UpdateTransform(params.localToWorldTransform);
  }

  /**
   * Lazily creates the attribute record the Carbon constructor allocates with
   * zero intensity (EveChildPostProcessVolume.cpp:11-21).
   *
   * @returns {Tr2PostProcessAttributes} The attribute record.
   */
  _EnsureAttributes()
  {
    if (!this.postProcessAttributes)
    {
      this.postProcessAttributes = new Tr2PostProcessAttributes();
      this.postProcessAttributes.intensity = 0;
    }
    return this.postProcessAttributes;
  }

  /**
   * Refreshes the schema's read-only center/radius mirrors from the packed bound.
   */
  _MirrorBoundingSphere()
  {
    vec3.set(this.boundingSphereCenter, this._boundingSphere[0], this._boundingSphere[1], this._boundingSphere[2]);
    this.boundingSphereRadius = this._boundingSphere[3];
  }

  static _inverseWorld = mat4.create();

  static _debugTransform = mat4.create();

  /** Color( 0xFFFFFFFF ) (cpp:198). */
  static _debugVolumeColor = color.fromARGB(color.create(), 0xFFFFFFFF);

  /** Color( 0xFFFF3333 ) (cpp:206). */
  static _debugExclusionColor = color.fromARGB(color.create(), 0xFFFF3333);

  static _cameraInObjectSpace = vec3.create();

  static _cameraTransformed = vec4.create();

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform.
   * EveChildPostProcessVolume inherits it unchanged.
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
   * the SRT values when useSRT is set. EveChildPostProcessVolume inherits it unchanged.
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
   * sets up. EveChildPostProcessVolume inherits it unchanged.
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
   * sets up. EveChildPostProcessVolume inherits it unchanged.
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
   * parent's for this frame. EveChildPostProcessVolume inherits it unchanged.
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

// EveChildPostProcessVolume_Blue.cpp: native exposure.
