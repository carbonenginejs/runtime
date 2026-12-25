import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/EveTransform.h
// Source: trinity/trinity/Eve/EveTransform.cpp
// Source: trinity/trinity/Eve/EveTransform_Blue.cpp
import "#consts/trinity";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { EveUpdateContext } from "../EveUpdateContext.js";
import { IEveTransform } from "../IEveTransform.js";
import { isNumber } from "#utils/is";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { box3 } from "#math/box3";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { color } from "#math/color";
import { meta, type } from "#schema";
import { TriBatchType } from "#consts/graphics";
import { EveBasicPerObjectData } from "../../core/rawData/perObjectData/EveBasicPerObjectData.js";
import { Tr2Transform } from "../../core/Tr2Transform.js";
import { EveLODHelper, Tr2Lod } from "../EveLODHelper.js";
import { TR2_PICK_TYPE_DEFAULT, Tr2PickType } from "#consts/graphics/tr2PickType";
import { ITr2BoundingBox } from "../../core/ITr2BoundingBox.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TriDebugFont } from "../../core/TriDebugTextRenderer.js";
import { IWorldPosition } from "../../core/IWorldPosition.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { CcpTime } from "../../../blue/CcpTime.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { ITr2GenericEmitterUpdateArguments } from "../../particle/ITr2GenericEmitter/index.js";
import { BlueList } from "#blue";
import { Tr2ParticleSystem } from "../../particle/Tr2ParticleSystem.js";
import { TriObserverLocal } from "../../core/variable/TriObserverLocal.js";
import { ITr2GenericEmitter } from "../../particle/ITr2GenericEmitter/ITr2GenericEmitter.js";

// Static scratch for the singular-world patch fixup (allocation rules: hot
// per-object path, copy-into, never allocate per call).
const INVERSE_PATCH_SCRATCH = mat4.create();


/**
 * A placeable node in an Eve scene graph: local SRT placement, an optional mesh,
 * particle systems and emitters, curve sets, observers and child transforms,
 * with its own frustum and LOD visibility pass.
 */
@be.define({
  name: "EveTransform",
  // EveTransform.h:33-42: the C++ base list, in Carbon's order.
  inherit: [ Tr2Transform, IEveTransform, IEveSpaceObject2, ITr2Pickable, IWorldPosition, IInitialize, ITr2CurveSetOwner, ITr2BoundingBox, ITr2DebugRenderable ],
  // EveTransform_Blue.cpp:12-88, in Carbon's order.
  interfaces: [ IEveTransform, IEveSpaceObject2, ITr2Pickable, IWorldPosition, IInitialize, ITr2BoundingBox ],
  members: [
    [ be.ATTR, "hideOnLowQuality", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "visibilityThreshold", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "children", be.READ | be.PERSIST ],
    [ be.ATTR, "particleEmitters", be.READ | be.PERSIST ],
    [ be.ATTR, "particleSystems", be.READ | be.PERSIST ],
    [ be.ATTR, "observers", be.READ | be.PERSIST ],
    [ be.ATTR, "useLodLevel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lodLevel", be.READ ],
    [ be.ATTR, "meshLod", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "overrideBoundsMin", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "overrideBoundsMax", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2Transform
})
export class EveTransform extends Tr2Transform
{

  /**
   * m_meshLod (Tr2MeshBasePtr) [READWRITE, PERSIST]
   *
   * Fallback mesh adopted during initialization when the primary mesh is unset.
   * @type {Tr2MeshBase|null}
   */
  @type.object.ref("Tr2MeshBase")
  @meta.ui({
    hidden: true
  })
  meshLod = null;

  /**
   * m_children (PIEveTransformVector) [READ, PERSIST]
   *
   * Child transforms visited for updates, visibility, bounds and render submission.
   * @type {IEveTransform[]}
   */
  @type.list("IEveTransform")
  children = new BlueList();

  /**
   * m_overrideBoundsMin (Vector3) [READWRITE, PERSIST]
   *
   * Local minimum of the override bounds, enabled when it differs from overrideBoundsMax.
   * @type {vec3}
   */
  @type.vec3
  overrideBoundsMin = vec3.create();

  /**
   * m_overrideBoundsMax (Vector3) [READWRITE, PERSIST]
   *
   * Local maximum of the override bounds, enabled when it differs from overrideBoundsMin.
   * @type {vec3}
   */
  @type.vec3
  overrideBoundsMax = vec3.create();

  /**
   * m_particleEmitters (PITr2GenericEmitterVector) [READ, PERSIST]
   *
   * Emitters advanced with the node's world transform and current update context.
   * @type {ITr2GenericEmitter[]}
   */
  @type.list("ITr2GenericEmitter")
  particleEmitters = new BlueList();

  /**
   * m_particleSystems (PTr2ParticleSystemVector) [READ, PERSIST]
   *
   * Particle systems updated, sorted and transformed with this node.
   * @type {Tr2ParticleSystem[]}
   */
  @type.list("Tr2ParticleSystem")
  particleSystems = new BlueList();

  /**
   * m_lodLevel (Tr2Lod - enum Tr2Lod) [READ]
   *
   * Current LOD selected by visibility testing and merged with the children's LOD levels.
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lodLevel = Tr2Lod.TR2_LOD_LOW;

  /**
   * m_hideOnLowQuality (bool) [READWRITE, PERSIST]
   *
   * Whether low-quality rendering suppresses this node's visibility.
   * @type {boolean}
   */
  @type.boolean
  hideOnLowQuality = false;

  /**
   * m_visibilityThreshold (float) [READWRITE, PERSIST]
   *
   * Projected mesh-size threshold for visibility; a negative value bypasses sphere rejection.
   * @type {number}
   */
  @type.float32
  visibilityThreshold = 2;

  /**
   * m_observers (PTriObserverLocalVector) [READ, PERSIST]
   *
   * Observers updated from the node's world transform during view-dependent updates.
   * @type {TriObserverLocal[]}
   */
  @type.list("TriObserverLocal")
  observers = new BlueList();

  /**
   * m_useLodLevel (bool) [READWRITE, PERSIST]
   *
   * Whether curve-set updates are throttled according to the current LOD.
   * @type {boolean}
   */
  @type.boolean
  useLodLevel = true;

  /**
   * Cached visibility result controlling submission of this node's mesh.
   * @type {boolean}
   * @carbon
   */
  _isVisible = true;
  /**
   * Accumulated update delta used to decide when LOD-throttled curve sets advance.
   * @type {number}
   * @carbon
   */
  _lastCurveUpdateDelta = EveLODHelper.lowUpdateRate;
  /**
   * The context delta seen by the last asynchronous update, in seconds.
   * @type {number}
   * @carbon
   */
  _lastDeltaTime = 0;

  /**
   * Adopts an authored meshLod as the node's mesh when no mesh was set, so a
   * graph that only authored the LOD mesh still renders.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    if (!this.mesh)
    {
      this.mesh = this.meshLod;
      this.meshLod = null;
    }
    return true;
  }

  /**
   * Rebuilds the local matrix from rotation, translation and scaling and composes it with the parent to refresh worldTransform, keeping the previous world transform for motion vectors, then pushes the new transform to the particle systems and observers (EveTransform.cpp:162-176).
   *
   * @implemented
   * @param {TriFrustum} frustum The update context's frustum.
   * @param {mat4} [parentTransform] The parent's world transform.
   * @returns {mat4} The node's live worldTransform, valid until the next update.
   * @carbon
  */
  UpdateViewDependentData(frustum, parentTransform = EveTransform._identity)
  {
    super.UpdateViewDependentData(frustum, parentTransform);
    for (let i = 0; i < this.particleSystems.length; i++)
    {
      const system = this.particleSystems[i];
      system.UpdateViewDependentData(frustum, this.worldTransform);
    }
    for (let i = 0; i < this.observers.length; i++)
    {
      const observer = this.observers[i];
      observer.Update(this.worldTransform);
    }
    return this.worldTransform;
  }

  /**
   * Carbon's `Update( const EveUpdateContext& )` (EveTransform.h:55): runs the
   * synchronous pass then the asynchronous pass, in Carbon's order.
   *
   * @implemented
   * @param {EveUpdateContext} context
   * @carbon
   */
  Update__UpdateContext(context)
  {
    this.UpdateSyncronous(context);
    this.UpdateAsyncronous(context);
  }

  /**
   * Carbon's two Update overloads under the bare name: EveTransform's
   * `Update( const EveUpdateContext& )` (h:55) and Tr2Transform's
   * `Update( Be::Time )`, kept by `using Tr2Transform::Update` (h:143). A
   * number is a Be::Time and goes to Update__Time; anything else is the update
   * context.
   *
   * @implemented
   * @param {number|EveUpdateContext} timeOrContext
   * @returns {void} Neither overload returns a value.
   * @carbon
   */
  Update(timeOrContext)
  {
    if (isNumber(timeOrContext))
    {
      return this.Update__Time(timeOrContext);
    }
    return this.Update__UpdateContext(timeOrContext);
  }

  /**
   * Does nothing: EveTransform performs all of its per-frame work in
   * UpdateAsyncronous.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _context Unused.
   */
  UpdateSyncronous(_context)
  {
  }

  /**
   * Carbon EveTransform::UpdateAsyncronous (EveTransform.cpp:108-158). Skipped
   * entirely for a hideOnLowQuality node under low quality; m_update is not
   * consulted here (only Tr2Transform::Update reads it, and this class
   * overrides that). Curve sets accrue the frame delta and advance at the LOD
   * rate with the context's Blue ticks converted to seconds; children update;
   * particle systems take the world transform; emitters update against the
   * world transform and particle systems against identity, both with the
   * context's GPU particle system and origin shift.
   *
   * @adapted the emitter and system argument records are the JavaScript mirror
   *   of Carbon's ITr2GenericEmitter::UpdateArguments, one reused static object
   *   each, rather than stack-constructed structures (cpp:145, 153).
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the time, delta time, GPU particle system and origin shift.
   */
  UpdateAsyncronous(context)
  {
    if (this.hideOnLowQuality && Tr2Renderer.IsLowQuality()) return;

    const time = context.GetTime();
    this._lastDeltaTime = context.GetDeltaT();

    if (this.curveSets.length)
    {
      this._lastCurveUpdateDelta += this._lastDeltaTime;
      if (!this.useLodLevel || EveLODHelper.ShouldUpdate(this.lodLevel, this._lastCurveUpdateDelta))
      {
        this._lastCurveUpdateDelta = 0;
        for (let i = 0; i < this.curveSets.length; i++)
        {
          const curveSet = this.curveSets[i];
          curveSet.Update(CcpTime.timeAsDouble(time));
        }
      }
    }

    for (let i = 0; i < this.children.length; i++)
    {
      const child = this.children[i];
      child.Update__UpdateContext(context);
    }

    for (let i = 0; i < this.particleSystems.length; i++)
    {
      const system = this.particleSystems[i];
      system.UpdateTransform(this.worldTransform);
    }
    if (this.particleEmitters.length)
    {
      const args = EveTransform._emitterArgs;
      args.time = time;
      args.system = context.GetGpuParticleSystem();
      mat4.copy(args.parentTransform, this.worldTransform);
      vec3.copy(args.originShift, context.GetOriginShift());
      args.emitCountFactor = 1;
      for (let i = 0; i < this.particleEmitters.length; i++)
      {
        const emitter = this.particleEmitters[i];
        emitter.Update(args);
      }
    }
    if (this.particleSystems.length)
    {
      const args = EveTransform._systemArgs;
      args.time = time;
      args.system = context.GetGpuParticleSystem();
      mat4.identity(args.parentTransform);
      vec3.copy(args.originShift, context.GetOriginShift());
      args.emitCountFactor = 1;
      for (let i = 0; i < this.particleSystems.length; i++)
      {
        const system = this.particleSystems[i];
        system.Update(args);
      }
    }
  }

  /**
   * Refreshes the world transform, then derives visibility and LOD from the mesh bounding sphere: the sphere is frustum-tested and its on-screen size in pixels is compared against the context's medium and low detail thresholds for the LOD level and against visibilityThreshold for visibility; a node with no mesh is always visible, any particle system forces high LOD, and children's LOD levels are merged in.
   *
   * @implemented
   * @param {EveUpdateContext} context The frame's update context; supplies the frustum and detail thresholds.
   * @param {mat4} parentTransform The parent's world transform; identity by default.
   * @returns {boolean} Whether this node itself is visible.
   * @carbon
   */
  UpdateVisibility(context, parentTransform = EveTransform._identity)
  {
    this.lodLevel = Tr2Lod.TR2_LOD_LOW;
    this._isVisible = false;
    if (this.hideOnLowQuality && Tr2Renderer.IsLowQuality()) return false;
    if (!this.display) return false;

    const frustum = context.GetFrustum();
    this.UpdateViewDependentData(frustum, parentTransform);
    if (this.mesh)
    {
      // An invalid sphere leaves the transform invisible, as Carbon's nested ifs do.
      if (this.GetBoundingSphere(EveTransform._sphere))
      {
        if (frustum.IsSphereVisible(EveTransform._sphere) || this.visibilityThreshold < 0)
        {
          const size = frustum.GetPixelSizeAccross(EveTransform._sphere);
          this.mesh.UseWithScreenSize(size, EveTransform._sphere[3]);
          if (size >= context.GetMediumDetailThreshold()) this.lodLevel = Tr2Lod.TR2_LOD_HIGH;
          else if (size >= context.GetLowDetailThreshold()) this.lodLevel = Tr2Lod.TR2_LOD_MEDIUM;
          if (size > this.visibilityThreshold) this._isVisible = true;
        }
      }
    }
    else
    {
      this._isVisible = true;
    }
    if (this.particleSystems.length) this.lodLevel = Tr2Lod.TR2_LOD_HIGH;
    for (let i = 0; i < this.children.length; i++)
    {
      const child = this.children[i];
      child.UpdateVisibility(context, this.worldTransform);
      this.lodLevel = EveLODHelper.MergeLOD(this.lodLevel, child.GetLODLevel());
    }
    return this._isVisible;
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @returns {Array} out
   */
  GetRenderables(out)
  {
    return this.GetRenderables__Impostors(out, null);
  }

  /**
   * Sorts the particle systems, appends this node when it is visible and has a
   * mesh, then recurses into the children; nothing is appended while display is
   * off.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @param {object|null} _impostors The impostor manager; unused.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    if (!this.display) return out;
    for (let i = 0; i < this.particleSystems.length; i++)
    {
      const system = this.particleSystems[i];
      system.SortParticles();
    }
    if (this._isVisible && this.mesh) out.push(this);
    for (let i = 0; i < this.children.length; i++)
    {
      const child = this.children[i];
      child.GetRenderables(out);
    }
    return out;
  }

  // Carbon EveTransform::GetPerObjectData (EveTransform.cpp:49-77): fills the
  // EveBasicPerObjectData constant record. Trinity owns the catalogued layout;
  // SetAndTranspose writes each LOGICAL matrix into its canonical stored form.
  // Carbon's worldInverse = Inverse(transposed world) equals the transpose of
  // the logical inverse, so the port passes Inverse(world) to that encoder.

  /**
   * Allocates an EveBasicPerObjectData record from the accumulator and fills it with the world, previous-world and inverse-world matrices, patching the first all-zero basis of a singular world matrix with a 0.1 diagonal before inverting, as Carbon does.
   *
   * @adapted Trinity allocates the catalogued record and encodes its matrix
   *   fields into the canonical stored layout; the engine owns GPU allocation,
   *   upload, and binding.
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the record is allocated from.
   * @returns {object} The allocated record, owned by the accumulator.
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    const record = EveBasicPerObjectData.alloc(accumulator);
    const data = record.vs;

    data.SetAndTranspose("world", this.worldTransform);
    data.SetAndTranspose("worldLast", this.lastWorldTransform);

    if (!mat4.invert(INVERSE_PATCH_SCRATCH, this.worldTransform))
    {
      // Carbon singular fixup (EveTransform.cpp:66-75): patch the first
      // all-zero basis of the LOGICAL world (its column [0,1,2]/[4,5,6]/
      // [8,9,10] equals Carbon's transposed-world row test on the shared
      // layout) with a 0.1 diagonal, then invert that.
      const patched = INVERSE_PATCH_SCRATCH;
      mat4.copy(patched, this.worldTransform);
      if (patched[0] === 0 && patched[1] === 0 && patched[2] === 0) patched[0] = 0.1;
      else if (patched[4] === 0 && patched[5] === 0 && patched[6] === 0) patched[5] = 0.1;
      else if (patched[8] === 0 && patched[9] === 0 && patched[10] === 0) patched[10] = 0.1;
      if (!mat4.invert(INVERSE_PATCH_SCRATCH, patched)) mat4.identity(INVERSE_PATCH_SCRATCH);
    }

    data.SetAndTranspose("worldInverse", INVERSE_PATCH_SCRATCH);
    return record;
  }

  /**
   * Carbon EveTransform::GetPickingBatches (EveTransform.cpp:?): collects the
   * geometry a pick pass should test, by mask.
   *
   * Simpler than the hull's version in two ways that are deliberate: there are
   * no decals or overlay effects to pull into the opaque bit, and the
   * transparent bit goes through this class's own `GetBatches` rather than
   * reaching into the mesh's areas - so a hidden transform contributes nothing
   * at all, instead of suppressing only its transparent pass.
   *
   * Inherited by `EveMissileWarhead` and `EveRootTransform`, which is how
   * Carbon gives them a pickable surface without declaring one.
   *
   * @implemented
   * @param {Object} batches - the picking accumulator
   * @param {number} pickTypes - a Tr2PickType mask
   * @param {Object} perObjectData - this transform's per-object record
   * @returns {boolean} Always true.
   * @carbon
   */
  GetPickingBatches(batches, pickTypes = TR2_PICK_TYPE_DEFAULT, perObjectData = null)
  {
    if (pickTypes & Tr2PickType.PICK_TYPE_PICKING)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    }

    if (pickTypes & Tr2PickType.PICK_TYPE_OPAQUE)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    }

    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }

    return true;
  }

  /**
   * Carbon EveTransform::GetID (EveTransform.h:83-86): a picked area resolves
   * to this transform, so the area index is deliberately ignored.
   *
   * @implemented
   * @param {number} [_areaID] - the picked area, unused by this class
   * @returns {EveTransform} this
   * @carbon
   */
  GetID(_areaID = 0)
  {
    return this;
  }

  /**
   * Writes the override bounds, or the displayed mesh's local bounds when no override exists.
   *
   * @implemented
   * @carbon
   * @param {vec3} min Receives the box minimum.
   * @param {vec3} max Receives the box maximum.
   * @returns {boolean} True when override bounds exist or the mesh gives a box.
   */
  GetLocalBoundingBox(min, max)
  {
    if (!vec3.equals(this.overrideBoundsMin, this.overrideBoundsMax))
    {
      vec3.copy(min, this.overrideBoundsMin);
      vec3.copy(max, this.overrideBoundsMax);
      return true;
    }
    return this.mesh ? this.mesh.GetBoundingBox(min, max) : false;
  }

  /**
   * Writes the direct local bounds transformed by the current world matrix.
   *
   * @implemented
   * @param {vec3} min Receives the box minimum.
   * @param {vec3} max Receives the box maximum.
   * @returns {boolean} False when there are no local bounds; otherwise true.
   */
  GetWorldBoundingBox(min, max)
  {
    if (!this.GetLocalBoundingBox(min, max)) return false;
    const bounds = EveTransform._worldBounds;
    box3.fromBounds(bounds, min, max);
    box3.transformMat4(bounds, bounds, this.worldTransform);
    vec3.set(min, bounds[0], bounds[1], bounds[2]);
    vec3.set(max, bounds[3], bounds[4], bounds[5]);
    return true;
  }

  /**
   * Reports whether override or mesh bounds are currently available.
   *
   * @implemented
   * @carbon
   * @returns {boolean} What GetLocalBoundingBox returns.
   */
  IsBoundingBoxReady()
  {
    return this.GetLocalBoundingBox(EveTransform._boundsMin, EveTransform._boundsMax);
  }

  /**
   * Writes the world-space bounding sphere, taken from the override bounds when they differ and otherwise from the mesh bounding box, and unions in the children's spheres when a query is passed.
   *
   * @implemented
   * @param {vec4} out Caller-owned sphere; left untouched when no source produced one.
   * @param {number} query The bounding sphere query; non-zero also unions the children's spheres.
   * @returns {boolean} Whether a sphere was written.
   * @carbon
   */
  GetBoundingSphere(out, query = 0)
  {
    let valid = false;
    if (!vec3.equals(this.overrideBoundsMin, this.overrideBoundsMax))
    {
      sph3.fromBounds(EveTransform._localSphere, this.overrideBoundsMin, this.overrideBoundsMax);
      sph3.transformMat4(out, EveTransform._localSphere, this.worldTransform);
      valid = true;
    }
    else if (this.mesh && this.mesh.GetBoundingBox(EveTransform._boundsMin, EveTransform._boundsMax))
    {
      sph3.fromBounds(EveTransform._localSphere, EveTransform._boundsMin, EveTransform._boundsMax);
      sph3.transformMat4(out, EveTransform._localSphere, this.worldTransform);
      valid = true;
    }
    if (query)
    {
      for (let i = 0; i < this.children.length; i++)
      {
        const child = this.children[i];
        if (child.GetBoundingSphere(EveTransform._childSphere, query))
        {
          if (valid) sph3.union(out, out, EveTransform._childSphere);
          else vec4.copy(out, EveTransform._childSphere);
          valid = true;
        }
      }
    }
    return valid;
  }

  /**
   * Writes the world translation into a caller-owned vector.
   *
   * @implemented
   * @param {Float32Array} out Caller-owned position.
   * @returns {Float32Array} out
   * @carbon
   */
  GetWorldPosition(out)
  {
    return vec3.set(out, this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
  }

  /**
   * Returns the node's local rotation quaternion; called without an out
   * parameter it returns the live field rather than a copy.
   *
   * @implemented
   * @carbon
   * @param {quat} [out] Receives the rotation when given.
   * @returns {quat} out, or the live rotation field when out is not given.
   */
  GetWorldRotation(out)
  {
    return out ? quat.copy(out, this.rotation) : this.rotation;
  }

  /**
   * Carbon EveTransform::GetDebugOptions (EveTransform.cpp:178-193): the three
   * transform options, then each observer's, then the mesh's.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Bounding Box");
    options.add("Bounding Sphere");
    options.add("Names");

    for (let i = 0; i < this.observers.length; i++)
    {
      const observer = this.observers[i];
      observer.GetDebugOptions(options);
    }

    if (this.mesh)
    {
      this.mesh.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveTransform::RenderDebugInfo (EveTransform.cpp:195-262). Nothing is
   * drawn for a hideOnLowQuality node under low quality or an invisible node.
   * Otherwise the observers draw first; "Bounding Box" draws the override
   * bounds, else the mesh bounds (both white), else a blue unit box, under the
   * world transform; "Bounding Sphere" draws the world bounding sphere;
   * "Names" draws the name as text at the mesh's local maximum corner; then the
   * mesh draws under the world transform, and every debug-renderable child
   * draws itself.
   *
   * Two Carbon quirks are reproduced. The sphere centre is
   * Vector3( sphere.x, sphere.x, sphere.x ) (cpp:236), so it is drawn off its
   * real centre unless x, y and z coincide. Carbon bug (CE-175), reproduced:
   * the name is placed at the local maxBounds, never transformed into world
   * space (cpp:240-248).
   *
   * The text goes through renderer.DrawText as Carbon's does; the renderer
   * decides whether it can draw it.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    // is this one here enabled?
    if (this.hideOnLowQuality && Tr2Renderer.IsLowQuality())
    {
      return;
    }

    if (!this._isVisible)
    {
      return;
    }

    for (let i = 0; i < this.observers.length; i++)
    {
      const observer = this.observers[i];
      observer.RenderDebugInfo(renderer);
    }

    if (renderer.HasOption(this, "Bounding Box"))
    {
      const minBounds = vec3.set(EveTransform._debugMin, -0.5, -0.5, -0.5);
      const maxBounds = vec3.set(EveTransform._debugMax, 0.5, 0.5, 0.5);
      let boxColor = 0xff0000ff;
      if (this.overrideBoundsMax[0] !== this.overrideBoundsMin[0] || this.overrideBoundsMax[1] !== this.overrideBoundsMin[1] || this.overrideBoundsMax[2] !== this.overrideBoundsMin[2])
      {
        vec3.copy(minBounds, this.overrideBoundsMin);
        vec3.copy(maxBounds, this.overrideBoundsMax);
        boxColor = 0xffffffff;
      }
      else if (this.mesh && this.mesh.GetBoundingBox(minBounds, maxBounds))
      {
        boxColor = 0xffffffff;
      }
      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        this.worldTransform,
        minBounds,
        maxBounds,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(boxColor));
    }
    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      const sphere = EveTransform._debugSphere;
      if (this.GetBoundingSphere(sphere))
      {
        // Carbon quirk (EveTransform.cpp:236): the centre is Vector3( sphere.x, sphere.x, sphere.x ), reproduced.
        const center = vec3.set(EveTransform._debugCenter, sphere[0], sphere[0], sphere[0]);
        renderer.DrawSphere__CenterRadius(
          Tr2DebugObjectReference.create__Object(this),
          center,
          sphere[3],
          10,
          ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__Uint32(0xff808000));
      }
    }

    if (renderer.HasOption(this, "Names"))
    {
      const minBounds = vec3.set(EveTransform._debugMin, -0.5, -0.5, -0.5);
      const maxBounds = vec3.set(EveTransform._debugMax, 0.5, 0.5, 0.5);
      if (this.mesh)
      {
        this.mesh.GetBoundingBox(minBounds, maxBounds);
      }
      // Carbon bug (CE-175, EveTransform.cpp:240-249): mesh-space maxBounds as a world position, reproduced.
      renderer.DrawText(
        TriDebugFont.TRI_DBG_FONT_SMALL,
        maxBounds,
        color.fromARGB(EveTransform._debugTextColor, 0xffffffff),
        this.name);
    }

    if (this.mesh)
    {
      this.mesh.RenderDebugInfo(this.worldTransform, renderer);
    }

    for (let i = 0; i < this.children.length; i++)
    {
      const child = this.children[i];
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable)
      {
        renderable.RenderDebugInfo(renderer);
      }
    }
  }

  /**
   * Returns the LOD level chosen by the last visibility pass.
   *
   * @implemented
   * @carbon
   * @returns {number} A Tr2Lod value.
   */
  GetLODLevel()
  {
    return this.lodLevel;
  }

  /**
   * Turns rendering of this node and its subtree on or off.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether the node is displayed.
   */
  SetDisplay(value)
  {
    this.display = !!value;
  }

  /**
   * Starts playback on every curve set on this node.
   *
   * @implemented
   * @carbon
   */
  PlayCurveSets()
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Play();
    }
  }

  /**
   * Starts every curve set carrying the given name, playing a named time range
   * when one is supplied and otherwise resetting to the full range first.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {string} rangeName The time range to play; empty plays the whole set.
   */
  PlayCurveSet(name, rangeName = "")
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() !== name) continue;
      if (rangeName)
      {
        curveSet.PlayTimeRange(rangeName);
      }
      else
      {
        curveSet.ResetTimeRange();
        curveSet.Play();
      }
    }
  }

  /**
   * Stops every curve set carrying the given name.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   */
  StopCurveSet(name)
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) curveSet.Stop();
    }
  }

  /**
   * Returns the longest curve duration across the curve sets carrying the given
   * name, or 0 when none match.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @returns {number} The longest duration; 0 when nothing matches.
   */
  GetCurveSetDuration(name)
  {
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetMaxCurveDuration());
    }
    return duration;
  }

  /**
   * Returns the longest duration of a named time range across the curve sets
   * carrying the given name, or 0 when none match.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {string} rangeName The time range name.
   * @returns {number} The longest range duration; 0 when nothing matches.
   */
  GetRangeDuration(name, rangeName)
  {
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetRangeDuration(rangeName));
    }
    return duration;
  }

  /**
   * Carbon: UpdateModelCenterWorldPosition (trinity/trinity/Eve/EveTransform.cpp:434-441).
   * Adapts the native time constructor with the existing context fields and SetTime;
   * the context's JS default LOD factors are zero, while that native constructor sets one.
   *
   * @adapted JavaScript cannot overload constructors: the time constructor's fields are set on a default context.
   * @carbon
   * @param {vec3} position Receives the world translation.
   * @param {number} t The time to update to, in Blue ticks.
   */
  UpdateModelCenterWorldPosition(position, t)
  {
    const context = new EveUpdateContext();
    context.lodFactor = 1;
    context.invLodFactor = 1;
    context.SetTime(t);
    this.Update__UpdateContext(context);
    mat4.getTranslation(position, this.worldTransform);
  }

  /**
   * Carbon: GetModelCenterWorldPosition (trinity/trinity/Eve/EveTransform.cpp:453-456). Copies the current translation without updating.
   *
   * @implemented
   * @carbon
   * @param {vec3} position Receives the world translation.
   */
  GetModelCenterWorldPosition(position)
  {
    mat4.getTranslation(position, this.worldTransform);
  }

  /**
   * Carbon: GetLocalToWorldTransform (trinity/trinity/Eve/EveTransform.h:65-68). Copies the world matrix into caller storage.
   *
   * @implemented
   * @carbon
   * @param {mat4} transform Receives the world matrix.
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.copy(transform, this.worldTransform);
  }

  /**
   * LOD constants exposed for configuring and inspecting transform detail levels.
   * @type {typeof Tr2Lod}
   */
  static Tr2Lod = Tr2Lod;

  /**
   * Identity parent-transform fallback for visibility and view-dependent updates.
   * @type {mat4}
   */
  static _identity = mat4.create();
  /**
   * Zero origin-shift fallback for emitter updates.
   * @type {vec3}
   */
  static _zero = vec3.create();
  /**
   * Shared emitter update arguments (world transform); updates run
   * sequentially, so one record is reused.
   * @type {ITr2GenericEmitterUpdateArguments}
   */
  static _emitterArgs = new ITr2GenericEmitterUpdateArguments();
  /**
   * Shared particle-system update arguments (identity transform).
   * @type {ITr2GenericEmitterUpdateArguments}
   */
  static _systemArgs = new ITr2GenericEmitterUpdateArguments();
  /**
   * Shared world bounding sphere scratch for visibility and projected-size queries.
   * @type {vec4}
   */
  static _sphere = vec4.create();
  /**
   * Shared local bounding sphere scratch before transformation to world space.
   * @type {vec4}
   */
  static _localSphere = vec4.create();
  /**
   * Shared output scratch for a child's sphere before merging it into the parent bound.
   * @type {vec4}
   */
  static _childSphere = vec4.create();
  /**
   * Shared output scratch for local bounding box minima.
   * @type {vec3}
   */
  static _boundsMin = vec3.create();
  /**
   * Shared output scratch for local bounding box maxima.
   * @type {vec3}
   */
  static _boundsMax = vec3.create();
  /**
   * Shared bounding box scratch for transforming local bounds into world space.
   * @type {box3}
   */
  static _worldBounds = box3.create();

  // RenderDebugInfo scratch (debug drawing is single-threaded).
  static _debugMin = vec3.create();
  static _debugMax = vec3.create();
  static _debugCenter = vec3.create();
  static _debugSphere = vec4.create();
  static _debugTextColor = color.create();

  /**
   * Writes the object's world velocity; a static object writes zero.
   *
   * @implemented
   * @param {Float32Array} velocity Receives the velocity.
   * @carbon
   * @returns {void}
   * @delegates IEveSpaceObject2#GetWorldVelocity
   */
  GetWorldVelocity(velocity)
  {
    return IEveSpaceObject2.prototype.GetWorldVelocity.call(this, velocity);
  }

  /**
   * Registers this object and its attachments with the quad renderer.
   *
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#RegisterWithQuadRenderer
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
    return IEveSpaceObject2.prototype.RegisterWithQuadRenderer.call(this, _quadRenderer);
  }

  /**
   * Adds this object's quads for the frame; Carbon calls this in parallel.
   *
   * @param {object} _frustum The frame's frustum.
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#AddQuadsToQuadRenderer
   */
  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
    return IEveSpaceObject2.prototype.AddQuadsToQuadRenderer.call(this, _frustum, _quadRenderer);
  }

  /**
   * Fills the per-object VS and PS constant structs.
   *
   * @param {object} _vsData Receives EveSpaceObjectVSData.
   * @param {object} _psData Receives EveSpaceObjectPSData.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetPerObjectStructs
   */
  GetPerObjectStructs(_vsData, _psData)
  {
    return IEveSpaceObject2.prototype.GetPerObjectStructs.call(this, _vsData, _psData);
  }

  /**
   * Whether picking may hit this object.
   *
   * @implemented
   * @returns {boolean} True unless the object opts out.
   * @carbon
   * @delegates IEveSpaceObject2#IsPickable
   */
  IsPickable()
  {
    return IEveSpaceObject2.prototype.IsPickable.call(this);
  }

  /**
   * Whether this object occludes audio.
   *
   * @implemented
   * @returns {boolean} False unless the object opts in.
   * @carbon
   * @delegates IEveSpaceObject2#IsAudioOccluder
   */
  IsAudioOccluder()
  {
    return IEveSpaceObject2.prototype.IsAudioOccluder.call(this);
  }

  /**
   * Sets one named variable on the object's procedural containers.
   *
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#SetProceduralContainerVariable
   */
  SetProceduralContainerVariable(_name, _value)
  {
    return IEveSpaceObject2.prototype.SetProceduralContainerVariable.call(this, _name, _value);
  }

  /**
   * Fills the ParentData record passed down to children.
   *
   * @param {object} _parentData Receives the record.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetParentData
   */
  GetParentData(_parentData)
  {
    return IEveSpaceObject2.prototype.GetParentData.call(this, _parentData);
  }

  /**
   * Invalidates merged locator state after a structural change.
   *
   * @param {number} _reason A LocatorInvalidationReason.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#InvalidateMergedLocators
   */
  InvalidateMergedLocators(_reason)
  {
    return IEveSpaceObject2.prototype.InvalidateMergedLocators.call(this, _reason);
  }

  /**
   * Leaves explicit curve-set updates to owners that override this native default.
   *
   * @implemented
   * @param {string} _name The curve set name.
   * @param {number} _time The time supplied by the caller.
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#UpdateCurveSet
   */
  UpdateCurveSet(_name, _time)
  {
    return ITr2CurveSetOwner.prototype.UpdateCurveSet.call(this, _name, _time);
  }

  /**
   * Leaves starting all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#PlayAllCurveSets
   */
  PlayAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.PlayAllCurveSets.call(this);
  }

  /**
   * Leaves stopping all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#StopAllCurveSets
   */
  StopAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.StopAllCurveSets.call(this);
  }
}

// Supported native interfaces; ITr2Pickable has no runtime declaration yet.
// EveTransform_Blue.cpp:13-19,88 chains Tr2Transform explicitly.
