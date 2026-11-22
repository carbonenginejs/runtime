import { exposure as be } from "#be";
import { ITr2DebugRenderable, ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPostProcessVolume.h
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { EveChildTransform } from "./EveChildTransform.js";
import { mat4 } from "#math/mat4";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { color } from "#math/color";
import { Tr2PostProcessAttributes } from "../../postProcess/Tr2PostProcessAttributes.js";
import { ITr2PostProcessOwner } from "../../postProcess/ITr2PostProcessOwner.js";
import { EveComponentType } from "../EntityComponents.js";
import { BlueList } from "#blue";
import { IEveVolume } from "../volume/IEveVolume.js";

/** A child that unions a set of inclusion and exclusion volumes into a bounding sphere and drives a post-process effect's intensity from the camera's position relative to them. */
@be.define({
  name: "EveChildPostProcessVolume",
  // EveChildPostProcessVolume.h:19-25: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, IInitialize, ITr2DebugRenderable, ITr2PostProcessOwner, EveEntity ],
  // EveChildPostProcessVolume_Blue.cpp:14-30, in Carbon's order.
  interfaces: [ ITr2PostProcessOwner, EveEntity, EveSpaceObjectChild, IEveSpaceObjectChild, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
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
export class EveChildPostProcessVolume extends EveChildTransform
{

  /** m_volumes (PIEveVolumeVector) [READ, PERSIST] */

  @type.list("IEveVolume")
  volumes = new BlueList(IEveVolume);

  /** m_exclusionVolumes (PIEveVolumeVector) [READ, PERSIST] */

  @type.list("IEveVolume")
  exclusionVolumes = new BlueList(IEveVolume);

  /** m_boundingSphere.center (CcpMath::Sphere) [READ] */
  @type.vec3
  boundingSphereCenter = null;

  /** m_boundingSphere.radius (CcpMath::Sphere) [READ] */
  @type.float32
  boundingSphereRadius = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_postProcessAttributes (Tr2PostProcessAttributesPtr) [READWRITE, PERSIST] */

  @type.object.ref("Tr2PostProcessAttributes")
  postProcessAttributes = null;

  // m_boundingSphere (CcpMath::Sphere) working state as a packed vec4; the
  // Carbon constructor initializes it to center (0,0,0), radius 0
  // (EveChildPostProcessVolume.cpp:11-18). The read-only mirror fields above
  // are refreshed after every rebuild.
  /** @carbon */
  _boundingSphere = vec4.create();

  /**
   * Unions the volumes' bounding spheres into the object-space bound
   * (EveChildPostProcessVolume.cpp:24-60). The zeroed start sphere stays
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
    const sphere = this._boundingSphere;
    vec4.set(sphere, 0, 0, 0, 0);
    for (const volume of this.volumes)
    {
      const volumeSphere = volume.GetBoundingSphere();
      const center = volumeSphere?.center;
      const radius = Number(volumeSphere?.radius);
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
        // volumeSphere.IsSphereInside(m_boundingSphere) - copy it (cpp:42-46).
        vec4.set(sphere, center[0], center[1], center[2], radius);
        continue;
      }
      if (sphere[3] >= radius && distanceSq <= (sphere[3] - radius) * (sphere[3] - radius))
      {
        // m_boundingSphere.IsSphereInside(volumeSphere) - no update (cpp:48-51).
        continue;
      }
      // Extend the sphere (cpp:54-58). The contains checks above exclude the
      // coincident-center case, so deltaLen > 0 here, as in Carbon.
      const deltaLen = Math.sqrt(distanceSq);
      const centerScale = 0.5 * (1 + (radius - sphere[3]) / deltaLen);
      sphere[0] += centerScale * dx;
      sphere[1] += centerScale * dy;
      sphere[2] += centerScale * dz;
      sphere[3] = 0.5 * (sphere[3] + radius + deltaLen);
    }
    this._MirrorBoundingSphere();
  }

  /**
   * The volume's name.
   *
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the volume's name, coercing the value to a string.
   *
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon's visibility pass is empty (EveChildPostProcessVolume.cpp:84-86).
   *
   * @adapted
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * Post-process volumes publish no renderables (EveChildPostProcessVolume.h:40).
   *
   * @adapted
   */
  GetRenderables(renderables)
  {
    return renderables;
  }

  /**
   * Copies the object-space bound (EveChildPostProcessVolume.cpp:88-94).
   *
   * @implemented
   * @carbon
   */

  GetBoundingSphere(out, _query = 0)
  {
    vec4.copy(out, this._boundingSphere);
    return true;
  }

  /**
   * Carbon's synchronous pass is empty (EveChildPostProcessVolume.cpp:96-98).
   *
   * @adapted
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Per-frame async update (EveChildPostProcessVolume.cpp:100-151): refresh
   * the transform and bound, then resolve the post-process intensity from the
   * camera position against the inclusion and exclusion volumes.
   *
   * @adapted a singular world transform keeps the volume off for the frame,
   *   where Carbon inverts unconditionally (cpp:100).
   * @carbon
   */

  UpdateAsyncronous(updateContext, params)
  {
    this._UpdateTransformFromParent(params);
    this.RebuildBoundingSphere();
    const attributes = this._EnsureAttributes();

    // Global postprocess volumes have no volumes, so they are always on
    // (cpp:108-112).
    if (this.volumes.length === 0)
    {
      attributes.intensity = 1;
      return;
    }

    attributes.intensity = 0;
    const viewPosition = Tr2Renderer.GetViewPosition();
    if (!mat4.invert(EveChildPostProcessVolume._inverseWorld, this.worldTransform))
    {
      // JS-only guard: Carbon inverts unconditionally; a singular world
      // transform keeps the volume off for the frame.
      return;
    }
    const cameraInObjectSpace = vec3.transformMat4(EveChildPostProcessVolume._cameraInObjectSpace, viewPosition, EveChildPostProcessVolume._inverseWorld);

    // Sphere::IsPointInside with radiusEpsilon 1e-4 (Sphere_inline.h:107-117).
    const sphere = this._boundingSphere;
    const dx = cameraInObjectSpace[0] - sphere[0];
    const dy = cameraInObjectSpace[1] - sphere[1];
    const dz = cameraInObjectSpace[2] - sphere[2];
    if (!(sphere[3] >= 0) || dx * dx + dy * dy + dz * dz > sphere[3] * sphere[3] + 1e-4)
    {
      return;
    }

    // Find the intensity within the volumes (cpp:123-132).
    for (const volume of this.volumes)
    {
      attributes.intensity = Math.max(attributes.intensity, Number(volume.GetIntensity(cameraInObjectSpace)) || 0);
      if (attributes.intensity === 1)
      {
        break;
      }
    }

    if (attributes.intensity !== 0)
    {
      // Subtract the exclusion volumes' intensity (cpp:134-148).
      let negativeIntensity = 0;
      for (const volume of this.exclusionVolumes)
      {
        negativeIntensity = Math.max(negativeIntensity, Number(volume.GetIntensity(cameraInObjectSpace)) || 0);
        if (negativeIntensity === 1)
        {
          break;
        }
      }
      attributes.intensity = Math.max(0, attributes.intensity - negativeIntensity);
    }
  }

  /**
   * Carbon's implementation is empty (EveChildPostProcessVolume.cpp:143-145): the argument is left as it was.
   *
   * @adapted
   * @carbon
   */

  GetLocalToWorldTransform(_out = null)
  {
  }

  /**
   * Forwards to the base transform setup (EveChildPostProcessVolume.cpp:164-168).
   *
   * @implemented
   * @carbon
   */

  Setup(scale = null, rotation = null, translation = null, lowestLodVisible = null)
  {
    return super.Setup(scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Always true: the volume stays active regardless of where the camera is.
   *
   * @implemented
   * @carbon
   */

  IsAlwaysOn()
  {
    return true;
  }

  /**
   * Builds the initial bound (EveChildPostProcessVolume.cpp:177-181).
   *
   * @adapted The Carbon constructor's attribute-instance creation (cpp:11-18) is deferred to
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
   * Carbon EveChildPostProcessVolume::GetDebugOptions (cpp:169-174).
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
   * Carbon EveChildPostProcessVolume::RenderDebugInfo (cpp:176-198): the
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
      for (const volume of this.volumes)
      {
        volume.RenderDebugInfo(renderer, this.worldTransform, EveChildPostProcessVolume._debugVolumeColor);
      }
    }

    if (renderer.HasOption(this, "ExclusionVolumes"))
    {
      for (const volume of this.exclusionVolumes)
      {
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
   * Carbon EveChildPostProcessVolume::RegisterComponents (cpp:62-65):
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
   * Carbon EveChildPostProcessVolume::UnRegisterComponents (cpp:67-70):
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
   * Returns the owned attribute record (EveChildPostProcessVolume.cpp:217-220).
   *
   * @implemented
   * @carbon
   */

  GetPostProcessAttributes()
  {
    return this._EnsureAttributes();
  }

  /**
   * Rebuilds the world transform from the parent (EveChildPostProcessVolume.cpp:153-158).
   *
   * @carbon
   */
  _UpdateTransformFromParent(params)
  {
    const parentTransform = params?.localToWorldTransform;
    if (parentTransform && parentTransform.length === 16)
    {
      this.UpdateTransform(parentTransform);
    }
  }

  /**
   * Lazily creates the attribute record the Carbon constructor allocates with
   * zero intensity (EveChildPostProcessVolume.cpp:11-18).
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

  /** Refreshes the schema's read-only center/radius mirrors from the packed bound. */
  _MirrorBoundingSphere()
  {
    if (!this.boundingSphereCenter)
    {
      this.boundingSphereCenter = vec3.create();
    }
    vec3.set(this.boundingSphereCenter, this._boundingSphere[0], this._boundingSphere[1], this._boundingSphere[2]);
    this.boundingSphereRadius = this._boundingSphere[3];
  }

  static _inverseWorld = mat4.create();

  static _debugTransform = mat4.create();

  /** Color( 0xFFFFFFFF ) (cpp:182). */
  static _debugVolumeColor = color.fromARGB(color.create(), 0xFFFFFFFF);

  /** Color( 0xFFFF3333 ) (cpp:190). */
  static _debugExclusionColor = color.fromARGB(color.create(), 0xFFFF3333);

  static _cameraInObjectSpace = vec3.create();

}

// EveChildPostProcessVolume_Blue.cpp: native exposure.
