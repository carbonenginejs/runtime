import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildParticleSystem.h
import { IsMatch, BlueList } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import "#consts/graphics/trinityEnums";
import { meta, type } from "#schema";
import { quat } from "#math/quat";
import { EveChildTransform, applyTransformModifiers } from "./EveChildTransform.js";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ReflectionMode, TriBatchType } from "#consts/graphics";
import { Tr2Lod } from "../EveLODHelper.js";
import { EveComponentType, EntityComponents } from "../EntityComponents.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { ITr2GenericEmitterUpdateArguments } from "../../particle/ITr2GenericEmitter/index.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { IEveChildTransformModifier } from "./modifiers/IEveChildTransformModifier.js";
import { Tr2ParticleSystem } from "../../particle/Tr2ParticleSystem.js";
import { ITr2GenericEmitter } from "../../particle/ITr2GenericEmitter/ITr2GenericEmitter.js";

/** A child that hosts particle systems and emitters, driving their transforms, LOD-based particle budgets, and per-frame visibility and render submission. */
@be.define({
  name: "EveChildParticleSystem",
  // EveChildParticleSystem.h:27-34: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2Renderable, IInitialize, ITr2DebugRenderable, INotify, EveEntity ],
  // EveChildParticleSystem_Blue.cpp:10-76, in Carbon's order.
  interfaces: [ EveEntity, EveSpaceObjectChild, IEveSpaceObjectChild, ITr2Renderable, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "particleEmitters", be.READ | be.PERSIST ],
    [ be.ATTR, "particleSystems", be.READ | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transformModifiers", be.READ | be.PERSIST ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.EntityComponents.ReflectionMode" ],
    [ be.ATTR, "useDynamicLod", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lodClampLow", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lodFactorLow", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lodFactorMedium", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lodSphereRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentScreenSize", be.READ ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildParticleSystem extends EveSpaceObjectChild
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

  /**
   * m_reflectionMode (EntityComponents::ReflectionMode - enum ReflectionMode) [READWRITE, PERSIST, NOTIFY, ENUM]
   *
   * Reflection policy controlling registration for cubemap rendering.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildParticleSystem_Blue.cpp:35); chooser ReflectionModeChooser (trinity/trinity/Eve/EveEntity_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.EntityComponents.ReflectionMode")
  reflectionMode = 3;

  /**
   * m_particleEmitters (PITr2GenericEmitterVector) [READ, PERSIST]
   *
   * Emitters updated with this child's world transform and emission factor.
   * @type {ITr2GenericEmitter[]}
   */
  @type.list("ITr2GenericEmitter")
  particleEmitters = new BlueList();

  /**
   * m_particleSystems (PTr2ParticleSystemVector) [READ, PERSIST]
   *
   * Particle systems whose transforms, budgets, visibility and simulation this child updates.
   * @type {Tr2ParticleSystem[]}
   */
  @type.list("Tr2ParticleSystem")
  particleSystems = new BlueList();

  /**
   * m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST]
   *
   * Modifiers applied to the child transform during asynchronous updates.
   * @type {IEveChildTransformModifier[]}
   */
  @type.list("IEveChildTransformModifier")
  transformModifiers = new BlueList();

  /**
   * m_display (bool) [READWRITE, PERSIST, NOTIFY]
   *
   * Whether the child participates in visibility and render submission.
   * @type {boolean}
   */


  @type.boolean
  display = true;

  /**
   * m_name (BlueSharedString) [READWRITE, PERSIST]
   *
   * Authored name returned by GetName.
   * @type {string}
   */
  @type.sharedString
  name = "";

  /**
   * m_mesh (Tr2InstancedMeshPtr) [READWRITE, PERSIST]
   *
   * Instanced mesh supplying particle geometry and local bounds.
   * @type {Tr2InstancedMesh|null}
   */
  @type.object.ref("Tr2InstancedMesh")
  mesh = null;

  /**
   * m_lodClampLow (uint32_t) [READWRITE, PERSIST]
   *
   * Maximum particle count allowed per system at low LOD.
   * @type {number}
   */
  @type.uint32
  @meta.ui({
    group: "LOD"
  })
  lodClampLow = 5;

  /**
   * m_lodSphereRadius (float) [READWRITE, PERSIST]
   *
   * Local radius of the sphere used to estimate screen size for LOD visibility.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  lodSphereRadius = 0;

  /**
   * m_useDynamicLod (bool) [READWRITE, PERSIST]
   *
   * Whether LOD changes adjust each system's maximum particle count.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "LOD"
  })
  useDynamicLod = false;

  /**
   * m_lodFactorLow (float) [READWRITE, PERSIST]
   *
   * Fraction of each system's original particle budget used at low LOD before clamping.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  lodFactorLow = 0.125;

  /**
   * m_lodFactorMedium (float) [READWRITE, PERSIST]
   *
   * Fraction of each system's original particle budget used at medium LOD.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  lodFactorMedium = 0.25;

  /**
   * m_minScreenSize (float) [READWRITE, PERSIST]
   *
   * Minimum projected size for visibility, scaled by the update context's LOD factor.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  minScreenSize = 0;

  /**
   * m_currentScreenSize (float) [READ]
   *
   * Most recent projected LOD-sphere size, or -1 when the initial visibility gate rejects the child.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  currentScreenSize = -1;

  /**
   * m_boundingSphere (Vector4) - world-space mesh bound, radius -1 until built.
   *
   * World-space sphere used for visibility and bounding-sphere queries.
   * @type {vec4}
   * @carbon
   */
  _boundingSphere = vec4.fromValues(0, 0, 0, -1);

  /**
   * m_lodSphere (Vector4) - world-space LOD probe, radius -1 while lodSphereRadius is unset.
   *
   * World-space sphere used to estimate projected size for LOD visibility.
   * @type {vec4}
   * @carbon
   */
  _lodSphere = vec4.fromValues(0, 0, 0, -1);

  /**
   * m_worldTransformLast (Matrix) - previous frame's world transform.
   *
   * Previous world matrix supplied to the per-object rendering record.
   * @type {mat4}
   * @carbon
   */
  _worldTransformLast = mat4.create();

  /**
   * m_isVisible (bool) - result of the last UpdateVisibility pass.
   *
   * Cached visibility result used when collecting renderables.
   * @type {boolean}
   * @carbon
   */
  _isVisible = true;

  /**
   * m_hasUpdated (bool) - until an update ran, the object cannot be rendered.
   *
   * Whether an asynchronous update has completed, permitting visibility.
   * @type {boolean}
   * @carbon
   */
  _hasUpdated = false;

  /**
   * Rebuilds static local transforms (EveChildParticleSystem.cpp:43-50).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (this.staticTransform)
    {
      this.RebuildLocalTransform();
    }
    return true;
  }

  /**
   * Carbon re-registers the renderable component when m_reflectionMode or
   * m_display change (EveChildParticleSystem.cpp:71-78).
   *
   * @param {*} value The changed member, matched against "reflectionMode" and "display" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value)
  {
    if (IsMatch(value, "reflectionMode") || IsMatch(value, "display"))
    {
      this.ReRegister();
    }
    return true;
  }

  /**
   * The particle system child's name.
   *
   * @returns {string} The child name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the particle system child's name, coercing the value to a string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon EveChildParticleSystem::Setup (EveChildParticleSystem.cpp:85-88): applies the SRT values through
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
   * Frustum/screen-size visibility against the mesh bound and the LOD probe
   * sphere, then per-system view-dependent updates
   * (EveChildParticleSystem.cpp:100-121).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum and LOD factor.
   * @param {mat4} _parentTransform Parent-to-world transform; unused.
   * @param {number} _parentLod LOD of the owner space object; unused.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, _parentTransform, _parentLod)
  {
    const frustum = updateContext.GetFrustum();
    this._isVisible = this.display && this._hasUpdated && frustum.IsSphereVisible(this._boundingSphere);
    if (this._isVisible)
    {
      this.currentScreenSize = frustum.GetPixelSizeAccrossEst(this._lodSphere);
      this._isVisible = this._isVisible && this.currentScreenSize >= this.minScreenSize * updateContext.GetLodFactor();
    }
    else
    {
      this.currentScreenSize = -1;
    }
    if (this._isVisible)
    {
      for (let i = 0; i < this.particleSystems.length; i++)
      {
        const system = this.particleSystems[i];
        system.UpdateViewDependentData(frustum, this.worldTransform);
      }
    }
  }

  /**
   * Stateless visibility probe used by the entity layer
   * (EveChildParticleSystem.cpp:123-127).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum and LOD factor.
   * @returns {boolean} True when the bounding sphere is in the frustum and the LOD sphere is large enough on screen.
   * @implemented
   * @carbon
   */
  IsVisible(updateContext)
  {
    const frustum = updateContext.GetFrustum();
    return frustum.IsSphereVisible(this._boundingSphere) &&
      frustum.GetPixelSizeAccrossEst(this._lodSphere) >= this.minScreenSize * updateContext.GetLodFactor();
  }

  /**
   * Sorts particles and publishes this child as a renderable when visible
   * (EveChildParticleSystem.cpp:130-143).
   *
   * @param {Array} renderables Receives this child while it is visible.
   * @returns {Array} The same renderables array.
   * @adapted returns the caller-owned array for JS chaining; Carbon returns void.
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (!this._isVisible)
    {
      return renderables;
    }
    for (let i = 0; i < this.particleSystems.length; i++)
    {
      const system = this.particleSystems[i];
      system.SortParticles();
    }
    renderables.push(this);
    return renderables;
  }

  /**
   * Copies the world-space mesh bound when built (EveChildParticleSystem.cpp:145-153).
   *
   * @param {vec4} out Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} False before the sphere is built, otherwise true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    if (this._boundingSphere[3] === -1)
    {
      return false;
    }
    vec4.copy(out, this._boundingSphere);
    return true;
  }

  /**
   * Whether the assigned mesh has transparent areas, when the child is displayed and a mesh is set.
   *
   * @returns {boolean} True when displayed and the mesh has transparent areas.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    if (this.display && this.mesh)
    {
      return this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length > 0;
    }
    return false;
  }

  /**
   * Delegates the selected mesh areas at Carbon's maximum screen size, reversing
   * winding for reflection renders (EveChildParticleSystem.cpp:155-161).
   *
   * @param {object} batches The batch accumulator, passed to the mesh.
   * @param {number} batchType The TriBatchType whose mesh areas are drawn.
   * @param {object} perObjectData Per-object data, passed to the mesh.
   * @param {number} [reason] The Tr2RenderReason; reflection reverses the winding.
   * @returns {boolean} Whether the mesh committed a batch.
   * @adapted Returns whether JavaScript mesh delegation committed a batch; Carbon's void
   *   method exposes no result.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (!this.display || !this.mesh)
    {
      return false;
    }

    const areas = this.mesh.GetAreas(batchType);
    if (!areas.length)
    {
      return false;
    }

    return this.mesh.GetBatches(
      batches,
      areas,
      perObjectData,
      Infinity,
      reason === Tr2RenderReason.TR2RENDERREASON_REFLECTION
    ) === true;
  }

  /**
   * Distance from the view position to the world translation (EveChildParticleSystem.cpp:163-168).
   *
   * @returns {number} Distance from the view position to the world translation.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const x = viewPosition[0] - this.worldTransform[12];
    const y = viewPosition[1] - this.worldTransform[13];
    const z = viewPosition[2] - this.worldTransform[14];
    return Math.sqrt(x * x + y * y + z * z);
  }

  /**
   * Carbon method GetPerObjectData (EveChildParticleSystem.cpp:170-185).
   *
   * @param {object} accumulator The batch accumulator the record is allocated from.
   * @returns {object} The filled EveBasicPerObjectData record.
   * @adapted the accumulator allocates the record by its layout name, where Carbon allocates the type (cpp:172).
   *   world and worldLast are written with SetAndTranspose, as Carbon transposes them (cpp:180-181); worldInverse
   *   is the inverse of world written the same way, which equals Carbon's Inverse of the transposed world (cpp:182).
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    const data = accumulator.Alloc("EveBasicPerObjectData");

    data.SetAndTranspose("world", this.worldTransform);
    data.SetAndTranspose("worldLast", this._worldTransformLast);

    const inverse = mat4.create();
    if (!mat4.invert(inverse, this.worldTransform)) mat4.identity(inverse);
    data.SetAndTranspose("worldInverse", inverse);

    return data;
  }

  /**
   * Carbon's synchronous pass is empty (EveChildParticleSystem.cpp:187-189).
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} _params EveChildUpdateParams; unused.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Per-frame async update (EveChildParticleSystem.cpp:201-280): rebuild the
   * world transform, fold the transform modifiers, rebuild the bounding and
   * LOD spheres, then drive the particle systems and emitters.
   * Adapted: Renderer-global frustum state is read from the update context, and
   * emitter/system updates use the backend-neutral argument record.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum and time.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform and the bones.
   * @adapted the existing JS particle update-argument record uses seconds.
   *   Convert the raw context ticks only at that boundary; GetTime retains its
   *   native tick contract. Native consumers instead convert the tick difference
   *   (Tr2DynamicEmitter.cpp:119; Tr2ParticleSystem.cpp:527).
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    mat4.copy(this._worldTransformLast, this.worldTransform);
    this.UpdateTransform(params.localToWorldTransform);
    applyTransformModifiers(this, params.boneCount, params.bones);

    if (this.mesh && this.mesh.GetBoundingBox(EveChildParticleSystem._boundsMin, EveChildParticleSystem._boundsMax))
    {
      sph3.fromBounds(EveChildParticleSystem._localSphere, EveChildParticleSystem._boundsMin, EveChildParticleSystem._boundsMax);
      sph3.transformMat4(this._boundingSphere, EveChildParticleSystem._localSphere, this.worldTransform);
    }

    if (this.lodSphereRadius > 0)
    {
      vec4.set(this._lodSphere, 0, 0, 0, this.lodSphereRadius);
      sph3.transformMat4(this._lodSphere, this._lodSphere, this.worldTransform);
    }
    else
    {
      this._lodSphere[3] = -1;
    }

    for (let i = 0; i < this.particleSystems.length; i++)
    {
      const system = this.particleSystems[i];
      system.UpdateTransform(this.worldTransform);
    }

    const time = updateContext.GetTime();
    const gpuParticleSystem = updateContext.GetGpuParticleSystem();
    const originShift = updateContext.GetOriginShift();

    if (this.particleEmitters.length)
    {
      let emitCountFactor = 1;
      if (!params.isVisible || !this.display) // EveChildParticleSystem.cpp:230
      {
        emitCountFactor = 0;
      }
      else if (this.minScreenSize > 0 && this.lodSphereRadius > 0 && this.reflectionMode === EveChildParticleSystem.ReflectionMode.REFLECT_NEVER)
      {
        // Carbon derives a scratch frustum from the Tr2Renderer view globals
        // here (EveChildParticleSystem.cpp:246-254); the relocated camera
        // state is the context frustum.
        const frustum = updateContext.GetFrustum();
        if (frustum.GetPixelSizeAccrossEst(this._lodSphere) < this.minScreenSize * updateContext.GetLodFactor())
        {
          emitCountFactor = 0;
        }
      }
      const args = EveChildParticleSystem._emitterArgs;
      args.time = time;
      args.system = gpuParticleSystem;
      mat4.copy(args.parentTransform, this.worldTransform);
      vec3.copy(args.originShift, originShift);
      args.emitCountFactor = emitCountFactor;
      for (let i = 0; i < this.particleEmitters.length; i++)
      {
        const emitter = this.particleEmitters[i];
        emitter.Update(args);
      }
    }

    if (this.particleSystems.length)
    {
      // Carbon passes IdentityMatrix() for the systems' own update
      // (EveChildParticleSystem.cpp:267-278).
      const args = EveChildParticleSystem._systemArgs;
      args.time = time;
      args.system = gpuParticleSystem;
      mat4.copy(args.parentTransform, EveChildParticleSystem._identity);
      vec3.copy(args.originShift, originShift);
      args.emitCountFactor = 1;
      for (let i = 0; i < this.particleSystems.length; i++)
      {
        const system = this.particleSystems[i];
        system.Update(args);
      }
    }

    this._hasUpdated = true;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildParticleSystem.cpp:286-289): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Clamps each system's particle budget when the parent's LOD changed
   * (EveChildParticleSystem.cpp:295-318).
   *
   * @param {number} lod The owner's new LOD.
   * @implemented
   * @carbon
   */
  ChangeLOD(lod)
  {
    if (!this.useDynamicLod)
    {
      return;
    }
    const particleSystems = this.particleSystems;
    for (let i = 0; i < particleSystems.length; i++)
    {
      const system = particleSystems[i];
      const original = Number(system.GetOriginalMaxParticles()) >>> 0;
      let particleCount = original;
      if (lod === Tr2Lod.TR2_LOD_LOW)
      {
        particleCount = Math.min(this.lodClampLow, Math.trunc(original * this.lodFactorLow));
      }
      else if (lod === Tr2Lod.TR2_LOD_MEDIUM)
      {
        particleCount = Math.trunc(original * this.lodFactorMedium);
      }
      system.SetMaxParticleCount(particleCount);
    }
  }

  /**
   * Carbon EveChildParticleSystem::GetDebugOptions
   * (Eve/SpaceObject/Children/EveChildParticleSystem.cpp:310-320): the mesh's
   * options when there is a mesh, then every particle system's.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    if (this.mesh)
    {
      this.mesh.GetDebugOptions(options);
    }
    const particleSystems = this.particleSystems;
    for (let i = 0; i < particleSystems.length; i++)
    {
      const ps = particleSystems[i];
      ps.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveChildParticleSystem::RenderDebugInfo
   * (Eve/SpaceObject/Children/EveChildParticleSystem.cpp:322-332): the mesh
   * under the world transform when displayed, then every particle system,
   * which draws regardless of display.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (this.display && this.mesh)
    {
      this.mesh.RenderDebugInfo(this.worldTransform, renderer);
    }
    const particleSystems = this.particleSystems;
    for (let i = 0; i < particleSystems.length; i++)
    {
      const ps = particleSystems[i];
      ps.RenderDebugInfo(renderer, this.worldTransform);
    }
  }

  /**
   * Carbon method AddTransformModifier (EveChildParticleSystem.cpp:344-347).
   *
   * @param {object} modifier The transform modifier to append.
   * @implemented
   * @carbon
   */
  AddTransformModifier(modifier)
  {
    this.transformModifiers.push(modifier);
  }

  /**
   * Carbon EveChildParticleSystem::RegisterComponents (cpp:58-68):
   * ReflectionRenderable leaf self-registration behind ShouldReflect (Carbon
   * redundantly re-checks m_display inside the outer display gate).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      if (EntityComponents.shouldReflect(this.reflectionMode) && this.display)
      {
        registry.RegisterComponent(EveComponentType.ReflectionRenderable, this);
      }
    }
  }

  /**
   * Reflection-policy constants exposed for configuring particle children.
   * @type {typeof ReflectionMode}
   */
  static ReflectionMode = ReflectionMode;

  /**
   * LOD constants used to select particle budgets.
   * @type {typeof Tr2Lod}
   */
  static Tr2Lod = Tr2Lod;

  /**
   * Shared output scratch for the mesh bounding box minimum.
   * @type {vec3}
   */
  static _boundsMin = vec3.create();

  /**
   * Shared output scratch for the mesh bounding box maximum.
   * @type {vec3}
   */
  static _boundsMax = vec3.create();

  /**
   * Shared local bounding sphere scratch before transformation to world space.
   * @type {vec4}
   */
  static _localSphere = vec4.create();

  /**
   * Shared identity matrix retained by the particle-child helper.
   * @type {mat4}
   */
  static _identity = mat4.create();

  // Reusable emitter/system argument records (backend-neutral mirror of
  // ITr2GenericEmitter::UpdateArguments); child updates run sequentially, so
  // the shared records are non-reentrant by design.
  /**
   * Shared update arguments populated before emitter updates.
   * @type {ITr2GenericEmitterUpdateArguments}
   */
  static _emitterArgs = new ITr2GenericEmitterUpdateArguments();

  /**
   * Shared update arguments populated before particle-system updates.
   * @type {ITr2GenericEmitterUpdateArguments}
   */
  static _systemArgs = new ITr2GenericEmitterUpdateArguments();


  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildParticleSystem
   * inherits it unchanged.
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
   * the SRT values when useSRT is set. EveChildParticleSystem inherits it unchanged.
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
   * sets up. EveChildParticleSystem inherits it unchanged.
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
   * sets up. EveChildParticleSystem inherits it unchanged.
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
   * parent's for this frame. EveChildParticleSystem inherits it unchanged.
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
   * Override point where a subclass releases the components it published; nothing by default.
   * Carbon: EveEntity::UnRegisterComponents (EveEntity.h:49), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegisterComponents
   */
  UnRegisterComponents()
  {
    return EveEntity.prototype.UnRegisterComponents.call(this);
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

// EveChildParticleSystem_Blue.cpp: native exposure.
