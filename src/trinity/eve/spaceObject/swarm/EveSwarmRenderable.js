import { exposure as be } from "#be";
import { Tr2PerObjectDataStandard } from "../../../core/rawData/perObjectData/Tr2PerObjectDataStandard.js";
import { IShaderConfigurer } from "../../../shader/IShaderConfigurer.js";
import { ITr2Pickable } from "../../../core/ITr2Pickable.js";
// Source: trinity/trinity/Eve/SpaceObject/EveSwarm.h
// Source: trinity/trinity/Eve/SpaceObject/EveSwarm.cpp
import { IEveShadowCaster } from "../../IEveShadowCaster.js";
import { type } from "#schema";
import { EveEntity } from "../../EveEntity.js";
import { EveComponentType } from "../../EntityComponents.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { createChildPerObjectRecords, stampChildTransforms } from "../../perObjectData/childPerObjectRecords.js";
import { Tr2RenderReason } from "../../../generated/trinityCore/enums.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { Tr2PickType } from "#consts/graphics/tr2PickType";
import { EveSpaceObjectDecal } from "../../attachment/decal/EveSpaceObjectDecal.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { BlueList } from "#blue";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";

/** The vertex-stage clip fields SetShaderData copies from the swarm's data. */
const VS_CLIP_FIELDS = [ "clipData", "ellpsoidCenter", "ellpsoidRadii", "shipData" ];

/** The pixel-stage clip fields SetShaderData copies after clipSphereCenter. */
const PS_CLIP_FIELDS = [ "clipRadiusSq", "clipRadius2Sq", "impactDataOffset", "clipSphereFactor2", "clipSphereFactor" ];

/** Carbon's EveSwarmRenderable (EveSwarm.h:20-95): one fighter of an EveSwarm, drawing the squad's shared mesh at its own world transform. */
@be.define({
  name: "EveSwarmRenderable",
  // EveSwarm.h:19-24: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable, ITr2Pickable, IShaderConfigurer, IEveShadowCaster, EveEntity ],
  // EveSwarm_Blue.cpp:9-12, in Carbon's order.
  interfaces: [ ITr2Pickable, EveEntity, IEveShadowCaster ],
  members: []
})
export class EveSwarmRenderable extends ITr2Renderable
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * m_mesh (Tr2MeshBasePtr)
   *
   * @carbon
   */
  @type.object.ref("Tr2MeshBase")
  mesh = null;

  /**
   * m_owner (BlueWeakRef<EveSwarm>)
   *
   * @carbon
   */
  @type.object.weak("EveSwarm")
  owner = null;

  /**
   * m_worldTransform (Matrix)
   *
   * @carbon
   */
  @type.mat4
  worldTransform = mat4.create();

  /**
   * m_decals (PEveSpaceObjectDecalVector)
   *
   * @carbon
   */
  @type.list("EveSpaceObjectDecal")
  decals = new BlueList();

  /**
   * m_perObjectDataVs (Tr2PersistentPerObjectData<EveSwarmRenderable>)
   *
   * @carbon
   */
  @type.rawStruct("Tr2PersistentPerObjectData")
  perObjectDataVs = null;

  /**
   * m_perObjectDataPs (Tr2PersistentPerObjectData<EveSwarmRenderable>)
   *
   * @carbon
   */
  @type.rawStruct("Tr2PersistentPerObjectData")
  perObjectDataPs = null;

  /** m_vsData / m_psData - this renderable PERSISTENT per-object pair. */
  _perObjectData = createChildPerObjectRecords();

  /** The previous LOGICAL world transform, for worldTransformLast. */
  _lastWorldTransform = mat4.create();

  /**
   * Drops the owner and mesh exactly as the native destructor does.
   * Carbon: ~EveSwarmRenderable (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:29-33).
   * @adapted Native persistent-buffer members (EveSwarm.h:83-84) are not acquired in JS; current per-object records are CPU data. The graph dispatches EveEntity teardown.
   * @returns {void}
   */
  _Destructor()
  {
    this.owner = null;
    this.mesh = null;
  }

  /**
   * Carbon InitializeRenderable (EveSwarm.cpp:109-113): binds this fighter to the swarm that owns it and the mesh it
   * draws with; RemoveSwarmer passes null for both.
   *
   * @implemented
   * @param {EveSwarm|null} owner - the owning swarm; also this renderable's pick ID
   * @param {Tr2MeshBase|null} mesh - the shared fighter mesh
   * @carbon
   */
  InitializeRenderable(owner, mesh)
  {
    this.mesh = mesh;
    this.owner = owner;
  }

  /**
   * Carbon EveSwarmRenderable::SetWorldTransform (EveSwarm.cpp:115-125): the
   * OUTGOING transform becomes worldTransformLast, then the new one is stamped
   * into both records.
   *
   * @implemented
   * @carbon
   * @param {mat4} transform The new world transform.
   */
  SetWorldTransform(transform)
  {
    // The previous LOGICAL transform is what stampChildTransforms needs, so it
    // is kept alongside rather than read back out of the record.
    mat4.copy(this._lastWorldTransform, this.worldTransform);
    mat4.copy(this.worldTransform, transform);
    stampChildTransforms(this._perObjectData, this.worldTransform, this._lastWorldTransform);
  }

  /**
   * This fighter's world placement, as last set by SetWorldTransform.
   *
   * @implemented
   * @returns {Float32Array} the live logical transform, not a copy
   * @carbon
   */
  GetWorldTransform()
  {
    return this.worldTransform;
  }

  /**
   * Carbon EveSwarm.cpp:132: the booster glow rides in shipData.x.
   *
   * @implemented
   * @carbon
   * @param {number} intensity The booster glow, written to shipData.x.
   */
  SetBoosterIntensity(intensity)
  {
    const shipData = this._perObjectData.ps.Get("shipData");
    shipData[0] = intensity;
  }

  /**
   * Carbon EveSwarmRenderable::SetShaderData (EveSwarm.cpp:135-152): copies the
   * hull values a swarm ship shares with its owner. shipData.x is NOT copied -
   * it is this renderable own booster glow.
   *
   * @implemented
   * @param {RawData} vsData - the owner EveSpaceObjectVSData record
   * @param {RawData} psData - the owner EveSpaceObjectPSData record
   * @carbon
   */
  SetShaderData(vsData, psData)
  {
    const vs = this._perObjectData.vs;
    const ps = this._perObjectData.ps;

    for (let i = 0; i < VS_CLIP_FIELDS.length; i++)
    {
      const name = VS_CLIP_FIELDS[i];
      vs.Set(name, vsData.Get(name));
    }
    ps.Set("clipSphereCenter", psData.Get("clipSphereCenter"));
    for (let i = 0; i < PS_CLIP_FIELDS.length; i++)
    {
      const name = PS_CLIP_FIELDS[i];
      ps.Set(name, psData.Get(name));
    }
    ps.Set("shLightingCoefficients", psData.Get("shLightingCoefficients"));

    // Carbon copies y/z/w only, leaving x (the booster glow) alone.
    const shipData = ps.Get("shipData");
    const owner = psData.Get("shipData");
    shipData[1] = owner[1];
    shipData[2] = owner[2];
    shipData[3] = owner[3];
  }

  /**
   * Carbon InitDecals (EveSwarm.cpp:154-164): appends this fighter's own copy of each of the squad's decals, so a
   * decal animating on one ship does not move on the rest.
   *
   * @implemented
   * @param {EveSpaceObjectDecal[]} decals - the owner's authored decals
   * @carbon
   */
  InitDecals(decals)
  {
    for (let i = 0; i < decals.length; i++)
    {
      const source = decals[i];
      const decal = new EveSpaceObjectDecal();
      decal.CopyFrom(source);
      this.decals.push(decal);
    }
  }

  /**
   * Carbon PushDecals (EveSwarm.cpp:166-180): this fighter's decal renderables against the shared mesh's geometry.
   *
   * @implemented
   * @param {ITr2Renderable[]} renderables - the frame's renderable list
   * @param {number} screensize - the owner's mesh screen size
   * @carbon
   */
  PushDecals(renderables, screensize)
  {
    const geometryRes = this.mesh.GetGeometryResource();
    if (geometryRes)
    {
      for (let i = 0; i < this.decals.length; i++)
      {
        const decal = this.decals[i];
        decal.GetRenderables(renderables, null, geometryRes, screensize);
      }
    }
  }

  /**
   * Carbon UpdateDecalVisibility (EveSwarm.cpp:182-202): this fighter's decals are placed at its own transform, with
   * the owner's bone palette when its animation is initialised.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext - the frame's update context
   * @param {IEveSpaceObject2ParentData} pd - the owner's parent data; its transform is overwritten
   * @param {Tr2GrannyAnimation|null} animationUpdater - the owner's animation
   * @carbon
   */
  UpdateDecalVisibility(updateContext, pd, animationUpdater)
  {
    const geometryRes = this.mesh.GetGeometryResource();
    if (geometryRes)
    {
      mat4.copy(pd.transform, this.worldTransform);
      for (let i = 0; i < this.decals.length; i++)
      {
        const decal = this.decals[i];
        if (animationUpdater && animationUpdater.GetMeshBoneCount() && animationUpdater.IsInitialized())
        {
          decal.SetBoneMatrix(animationUpdater.GetMeshBoneMatrixList(), animationUpdater.GetMeshBoneCount());
        }
        decal.UpdateVisibility(updateContext, pd);
      }
    }
  }

  /**
   * Carbon GetPickingBatches (EveSwarm.cpp:215-230): the mesh's picking, opaque, or transparent and additive areas.
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} batches - the accumulator
   * @param {number} pickTypes - Tr2PickType bits
   * @param {Tr2PerObjectData} perObjectData - this fighter's per-object data
   * @carbon
   */
  GetPickingBatches(batches, pickTypes, perObjectData)
  {
    if ((pickTypes & Tr2PickType.PICK_TYPE_PICKING) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    }
    if ((pickTypes & Tr2PickType.PICK_TYPE_OPAQUE) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    }
    if ((pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }

  /**
   * The pick identity of this fighter, which Carbon reports as its owning swarm.
   *
   * @implemented
   * @returns {Object} the owner, or null before InitializeRenderable
   * @carbon
   */
  GetID()
  {
    return this.owner;
  }

  /**
   * Forwards an authored shader option to the fighter mesh, if one is bound.
   *
   * @implemented
   * @param {string} name - option name
   * @param {string|number} value - option value
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this.mesh)
    {
      this.mesh.SetShaderOption(name, value);
    }
  }

  /**
   * Carbon EveSwarmRenderable::GetBatches (EveSwarm.cpp:35-52): emits ordinary
   * mesh areas directly and transparent areas back-to-front by their
   * world-space bounding-box centres.
   *
   * @adapted the transparent sort is written out here rather than through Carbon's
   *   GetSortedBatchesFromMeshAreaVector. Returns whether a batch was committed.
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType A TriBatchType value.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   * @param {number} _reason A Tr2RenderReason value; unused.
   * @returns {boolean} Whether a batch was committed; false without a mesh.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (!this.mesh)
    {
      return false;
    }

    const areas = this.mesh.GetAreas(batchType);
    if (batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT)
    {
      return this.mesh.GetBatches(batches, areas, perObjectData);
    }

    // vec3_0 is the area centre, vec3_1 and vec3_2 its box.
    const { vec3_0, vec3_1, vec3_2 } = EveSwarmRenderable.scratch;
    const viewPosition = Tr2Renderer.GetViewPosition();
    const geometry = this.mesh.GetGeometryResource();
    const meshIndex = this.mesh.GetMeshIndex();
    const lod = geometry ? geometry.GetMeshLod__ScreenSize(meshIndex, Number.MAX_VALUE) : null;
    const sorted = [];

    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      if (!area.GetDisplay())
      {
        continue;
      }

      vec3.set(vec3_0, 0, 0, 0);
      if (geometry && geometry.GetAreaBoundingBox(meshIndex, area.GetIndex(), vec3_1, vec3_2))
      {
        vec3.add(vec3_0, vec3_1, vec3_2);
        vec3.scale(vec3_0, vec3_0, 0.5);
      }
      vec3.transformMat4(vec3_0, vec3_0, this.worldTransform);
      sorted.push({ area, distance: vec3.squaredDistance(viewPosition, vec3_0) });
    }

    sorted.sort((a, b) => b.distance - a.distance);

    let committed = false;
    for (let i = 0; i < sorted.length; i++)
    {
      const entry = sorted[i];
      if (!entry.area.GetMaterialInterface())
      {
        continue;
      }
      const batch = this.mesh.CreateGeometryBatch(geometry, entry.area, perObjectData, false, lod, EveSwarmRenderable.scratch.batch_0);
      if (batch)
      {
        committed = batches.Commit(batch) || committed;
      }
    }
    return committed;
  }

  /**
   * Carbon reports whether the shared fighter mesh has transparent areas.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the mesh has transparent areas.
   */
  HasTransparentBatches()
  {
    return this.mesh !== null
      && this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length !== 0;
  }

  /**
   * Carbon GetSortValue (EveSwarm.cpp:54-59): distance from the view position to this fighter's translation.
   *
   * @implemented
   * @carbon
   * @returns {number} The distance from the view position to the fighter.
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
   * Carbon EveSwarmRenderable::RegisterComponents (EveSwarm.cpp:306-313): unconditional ShadowCaster leaf
   * self-registration.
   *
   * @adapted Carbon's RegisterComponent<IEveShadowCaster> template becomes the registry's explicit component type.
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.ShadowCaster, this);
    }
  }

  /**
   * Carbon EveSwarmRenderable::IsCastingShadow (EveSwarm.cpp:242-267): the
   * owner/reflection early-outs do NOT write the out-param (the scene hoists
   * the float outside its caster loop, so a stale previous value survives -
   * contract); the cull sphere is the OWNER's squad-wide sphere
   * (EveSwarm.cpp:801-808) with its center overwritten by THIS fighter's
   * world translation (cpp:257 - squad radius centered on the fighter);
   * threshold is > 15 (the turret uses 5) - so a swarm with 5 < size <= 15
   * casts volumetric/spot shadows (whose call sites ignore the return and
   * re-check > 5 themselves) but not cascades.
   *
   * @adapted Carbon's float& out-param becomes the optional trailing length-1 array; which paths write it is kept.
   * @carbon
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {IEveShadowFrustum} shadowFrustum The shadow frustum to test against.
   * @param {number} renderReason A Tr2RenderReason value; a reflection casts nothing.
   * @param {Array<number>|null} sizeInShadowOut Receives the pixel size in the shadow map.
   * @returns {boolean} True when the size is above 15.
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadowOut = null)
  {
    if (!this.owner)
    {
      return false;
    }
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION)
    {
      return false;
    }
    // vec4_0 is the cull sphere (x, y, z, radius).
    const { vec4_0 } = EveSwarmRenderable.scratch;
    if (!this.owner.GetBoundingSphere(vec4_0))
    {
      return false;
    }
    vec4_0[0] = this.worldTransform[12];
    vec4_0[1] = this.worldTransform[13];
    vec4_0[2] = this.worldTransform[14];

    let sizeInShadow = 0;
    if (sizeInShadowOut)
    {
      sizeInShadowOut[0] = 0;
    }
    if (shadowFrustum.IsVisible(cameraFrustum, vec4_0))
    {
      sizeInShadow = shadowFrustum.GetSizeInShadow(vec4_0);
      if (sizeInShadowOut)
      {
        sizeInShadowOut[0] = sizeInShadow;
      }
    }
    return sizeInShadow > 15;
  }

  /**
   * Carbon EveSwarmRenderable::GetShadowBatches (EveSwarm.cpp:269-298): the
   * mesh's OPAQUE areas only, per displayed area via CreateGeometryBatch -
   * exactly Tr2MeshBase.GetBatches restricted to OPAQUE (no per-area
   * IsCastingShadows filter; area display double-checked in Carbon). QUIRK:
   * unlike the turret, shadowPixelSize IS consumed here: it selects the LOD
   * (GetMeshLod( meshIx, shadowPixelSize ), cpp:282), passed as the mesh's
   * batch screen size.
   *
   * @adapted the geometry IsGood and GetMeshLod steps (cpp:276-286) run inside Tr2MeshBase.GetBatches rather than
   *   here, as for EveChildMesh. Returns whether any batch was committed; Carbon returns void.
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   * @param {number} shadowPixelSize The pixel size in the shadow map; selects the LOD.
   * @returns {boolean} Whether any batch was committed.
   */
  GetShadowBatches(batches, perObjectData, shadowPixelSize)
  {
    if (!this.mesh || this.mesh.display === false)
    {
      return false;
    }
    return this.mesh.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData, shadowPixelSize) === true;
  }

  /**
   * Carbon EveSwarmRenderable::GetPerObjectData (EveSwarm.cpp:61-71): a handle
   * over the two PERSISTENT records this class maintains through
   * SetWorldTransform and SetShaderData. No early-outs, unlike the turret gates.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator|null} _accumulator Unused.
   * @returns {Tr2PerObjectDataStandard} A handle over the two persistent records.
   */
  GetPerObjectData(_accumulator = null)
  {
    const data = new Tr2PerObjectDataStandard();
    data.vs = this._perObjectData.vs;
    data.ps = this._perObjectData.ps;
    return data;
  }

  /**
   * Carbon EveSwarmRenderable::GetShadowPerObjectData (EveSwarm.cpp:300-303):
   * pure forward to GetPerObjectData.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator|null} accumulator Handed to GetPerObjectData.
   * @returns {Tr2PerObjectDataStandard} What GetPerObjectData returns.
   */
  GetShadowPerObjectData(accumulator = null)
  {
    return this.GetPerObjectData(accumulator);
  }

  static scratch = {
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec4_0: vec4.create(),
    batch_0: new Tr2RenderBatch()
  };


  /**
   * Carbon's bare IsCastingShadow, for literal ports: routes on the second
   * argument, a Vector3 position selecting IsCastingShadow__PositionRadius and
   * anything else the shadow-frustum form IsCastingShadow__ShadowFrustum
   * (IEveShadowCaster.h:144-145). Engine code calls the specific names; this inspects its
   * argument only because JavaScript cannot overload.
   *
   * @adapted JavaScript overload dispatch selects the existing named shadow-frustum or position/radius implementation.
   * @returns {boolean}
   * @carbon
   * @param {TriFrustum} cameraFrustum Camera frustum.
   * @param {vec3|IEveShadowFrustum} second Position or shadow frustum selecting the overload.
   * @param {number} third Radius or render reason for the selected overload.
   * @param {number|Array<number>|null} fourth Render reason or shadow-size output for the selected overload.
   * @delegates IEveShadowCaster#IsCastingShadow
   */
  IsCastingShadow(cameraFrustum, second, third, fourth)
  {
    return IEveShadowCaster.prototype.IsCastingShadow.call(this, cameraFrustum, second, third, fourth);
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, position, radius, renderReason )
   * (IEveShadowCaster.h:145): false unless a caster overrides it.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   * @param {TriFrustum} _cameraFrustum Camera frustum.
   * @param {vec3} _position Light position.
   * @param {number} _radius Light radius.
   * @param {number} _renderReason Tr2RenderReason.
   * @delegates IEveShadowCaster#IsCastingShadow__PositionRadius
   */
  IsCastingShadow__PositionRadius(_cameraFrustum, _position, _radius, _renderReason)
  {
    return IEveShadowCaster.prototype.IsCastingShadow__PositionRadius.call(this, _cameraFrustum, _position, _radius, _renderReason);
  }

  /**
   * Carbon's PushRtGeometry (IEveShadowCaster.h:152): raytraced shadows; empty by default.
   *
   * @implemented
   * @carbon
   * @param {Tr2RaytracingManager} _raytracingManager Raytracing manager.
   * @returns {void}
   * @delegates IEveShadowCaster#PushRtGeometry
   */
  PushRtGeometry(_raytracingManager)
  {
    return IEveShadowCaster.prototype.PushRtGeometry.call(this, _raytracingManager);
  }

  /**
   * Carbon's MarkRtDirty (IEveShadowCaster.h:155): empty by default.
   *
   * @implemented
   * @carbon
   * @returns {void}
   * @delegates IEveShadowCaster#MarkRtDirty
   */
  MarkRtDirty()
  {
    return IEveShadowCaster.prototype.MarkRtDirty.call(this);
  }

  /**
   * Carbon's IsShadowCastingDirty (IEveShadowCaster.h:158): false by default.
   *
   * @implemented
   * @carbon
   * @returns {boolean} False for the base implementation.
   * @delegates IEveShadowCaster#IsShadowCastingDirty
   */
  IsShadowCastingDirty()
  {
    return IEveShadowCaster.prototype.IsShadowCastingDirty.call(this);
  }

  /**
   * Whether this entity currently belongs to a component registry.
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
