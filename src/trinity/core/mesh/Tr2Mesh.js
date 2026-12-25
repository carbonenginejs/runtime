// Source: trinity/trinity/Tr2Mesh.h
// Source: trinity/trinity/Tr2Mesh.cpp
// Source: trinity/trinity/Tr2Mesh_Blue.cpp
import * as CcpLog from "#logging";
import { exposure as be } from "#be";
import { type } from "#schema";
import { IsMatch, blue, BlueList, IInitialize, INotify } from "#blue";
import { Tr2MeshBase } from "./Tr2MeshBase.js";
import { Tr2SerializedMorphAnimation } from "./Tr2SerializedMorphAnimation.js";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { g_currentFrameCounter } from "../device/currentFrameCounter.js";


/**
 * A mesh backed by a geometry resource, adding the resource path plus the
 * morph-target weights and baked-morph state on top of Tr2MeshBase.
 * Carbon: Tr2Mesh (trinity/trinity/Tr2Mesh.h:31-104)
 * Blue maps the inherited area-list query as GetAreas (Tr2MeshBase.GetAreas).
 */
@be.define({
  name: "Tr2Mesh",
  // Tr2Mesh.h:31-35: the C++ base list, in Carbon's order.
  inherit: [ Tr2MeshBase, IInitialize, INotify, IBlueAsyncResNotifyTarget ],
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "geometry", be.READ ],
    [ be.ATTR_CHOOSER, "geometryResPath", be.READWRITE | be.NOTIFY | be.PERSIST, "blue.TriGR2Chooser" ],
    [ be.ATTR, "deferGeometryLoad", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.METHOD, "SetGeometryRes", be.WRAP, "PySetGeometryRes" ],
    [ be.METHOD, "GetAreas" ],
    [ be.METHOD, "GetAreasCount", be.WRAP ],
    [ be.ATTR, "serializedMorphAnimations", be.PERSISTONLY ]
  ],
  chainTo: Tr2MeshBase
})
export class Tr2Mesh extends Tr2MeshBase
{
  /** @carbon */
  _morphAnimations = new Map();

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2Mesh_Blue.cpp:64); chooser TriGR2Chooser (trinity/trinity/TriConstants.cpp:87). */
  @type.path("TriGeometryRes")
  geometryResPath = "";

  /** m_serializedMorphAnimations (PTr2SerializedMorphAnimationVector) [PERSISTONLY] */
  @type.list("Tr2SerializedMorphAnimation")
  serializedMorphAnimations = new BlueList();



  /** m_deferGeometryLoad (bool) [READWRITE, NOTIFY, PERSIST] */
  @type.boolean
  deferGeometryLoad = false;

  /**
   * m_geometryResource (TriGeometryResPtr) [READ]: the primary geometry.
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Tr2Mesh_Blue.cpp:63).
   */
  @type.object.ref("TriGeometryRes")
  geometry = null;

  /**
   * m_lowResGeometryResource (TriGeometryResPtr): the stand-in rendered while the
   * authored mesh loads. Not exposed to Blue.
   * Carbon: m_lowResGeometryResource (trinity/trinity/Tr2Mesh.h:93).
   */
  @type.object.ref("TriGeometryRes")
  lowResGeometry = null;

  /** Prevents a destroyed mesh from reacquiring expired resources. */
  _destroyed = false;

  /** Ours: the device frame (`GetCurrentFrameCounter`) GetGeometryResource last found the geometry good in, or -1. */
  _geometryGoodFrame = -1;

  /** Ours: the geometry GetGeometryResource found good in `_geometryGoodFrame`, or null. */
  _geometryGood = null;

  /**
   * Reads the mesh load fence through its native property target.
   * Source: trinity/trinity/Tr2Mesh_Blue.cpp:71-74; Tr2Mesh.cpp:222-225
   *
   * @returns {boolean} What `IsLoading` returns.
   */
  get isLoading()
  {
    return this.IsLoading();
  }

  /** Selected request tracked in place of the native queue-wide prepare fence. */
  _loadFenceResource = null;
  /** Whether _loadFenceResource has finished: the state of the native queue-wide prepare fence. */
  _loadFenceReached = true;


  /**
   * Whether the mesh's geometry load fence has not been reached yet.
   *
   * @adapted Carbon's fence covers all earlier manager jobs through preparation.
   *   JavaScript has no queue-wide fence; this owner observes completion of its
   *   selected request, including failure, and retains completion across purges.
   *   Low-detail fallback precedes the native fence; the primary request follows.
   * @returns {boolean} True until the selected load request completes.
   * @carbon
   */
  IsLoading()
  {
    return !this._loadFenceReached;
  }

  /**
   * Carbon Initialize (cpp:28-36): load the geometry unless the load is deferred.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (!this.deferGeometryLoad)
    {
      this.InitializeGeometryResource();
    }
    return true;
  }

  /**
   * Carbon InitializeGeometryResource (cpp:107-138): fetch the authored path
   * through the resource manager and bind the result. Adapted: resource-local
   * completion substitutes for Carbon's queue-wide load/prepare fence.
   *
   * An empty path is requested like any other (cpp:130-134) and the manager answers null for it. Carbon passes
   * m_geomResourceEx to GetResource, a member it never assigns (Tr2Mesh.h:95), so it is always empty and the path
   * alone is the same request.
   *
   * @adapted a browser load is asynchronous: the completion of the request Carbon puts its fence after stands in for
   *   the queue-wide load fence, so with no resource answered there is nothing to wait on and the fence is reached at
   *   once, and a generation count drops a completion that belongs to an earlier call
   * @carbon
   */
  InitializeGeometryResource()
  {
    this._loadFenceGeneration += 1;
    this._loadFenceResource = null;
    this._loadFenceReached = true;

    const request = path => blue.resMan.GetResource(path);

    // Carbon cpp:113-127: when the authored file is NOT there but a
    // <base>_lowdetail<ext> sibling is, take the low-detail one to render with
    // now and request the authored one behind it. The same question, to the
    // same service Carbon asks - BePaths->FileExistsLocally is
    // blue.paths.FileExistsLocally.
    let lowRes = null;
    if (this.geometryResPath !== "" && !blue.paths.FileExistsLocally(this.geometryResPath))
    {
      const lowResPath = Tr2Mesh._lowDetailPath(this.geometryResPath);
      if (lowResPath && blue.paths.FileExistsLocally(lowResPath)) lowRes = request(lowResPath);
    }

    const geometry = request(this.geometryResPath);
    // Tr2Mesh.cpp:123 puts the fence before requesting the primary when the
    // low-detail sibling exists. Capture that request even if it is later unbound.
    this._loadFenceResource = lowRes ?? geometry;
    this._loadFenceReached = !this._loadFenceResource;
    if (this._loadFenceResource)
    {
      const generation = this._loadFenceGeneration;
      const complete = () =>
      {
        if (generation !== this._loadFenceGeneration) return;
        this._loadFenceReached = true;
        this._loadFenceResource = null;
      };
      blue.resMan.Ready(this._loadFenceResource).then(complete, complete);
    }
    this.SetLowResGeometryRes(lowRes);
    this.SetGeometryRes(geometry);
  }

  /**
   * The low-detail sibling of a mesh path, `_lowdetail` inserted before the extension, as SetMeshResPath
   * builds it inline (Tr2Mesh.cpp:115-119).
   *
   * Carbon has no method for it; factored out of SetMeshResPath, its one caller.
   *
   * @param {string} path The authored mesh path.
   * @returns {string|null} The sibling path, or null for a path without an extension.
   */
  static _lowDetailPath(path)
  {
    const dot = String(path).lastIndexOf(".");
    if (dot === -1) return null;
    return `${path.slice(0, dot)}_lowdetail${path.slice(dot)}`;
  }

  /**
   * Carbon OnModified (cpp:38-58): three arms, dispatched on which member
   * changed - the path refetches, clearing the defer flag starts the load a
   * deferred mesh skipped, and the mesh index rebuilds the morph targets.
   *
   * @param {*} propertyName The changed member.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "geometryResPath"))
    {
      this.InitializeGeometryResource();
    }
    else if (IsMatch(propertyName, "deferGeometryLoad"))
    {
      if (!this.deferGeometryLoad && !this.geometry) this.Initialize();
    }
    if (IsMatch(propertyName, "meshIndex"))
    {
      this.InitializeMorphTargets();
    }
    return true;
  }

  /**
   * Carbon SetMeshResPath (cpp:99-105): assign, then fire the notification by
   * hand - "this will automatically be triggered when set through python".
   *
   * @param {string} path The geometry resource path; null or undefined stores "".
   * @implemented
   * @carbon
   */
  SetMeshResPath(path)
  {
    this.geometryResPath = String(path ?? "");
    this.OnModified("geometryResPath");
  }

  /**
   * Carbon: SetGeometryRes (trinity/trinity/Tr2Mesh.cpp:60-74). Binds the new
   * resource. Carbon also attaches with AddNotifyTarget, which rebuilds at once
   * when the resource is already prepared.
   *
   * Quirk (Tr2Mesh.cpp:60-74; Carbon known defect CE-485): the bounds are not
   * re-cached, so a mesh whose geometry is unset keeps its old box
   * (Tr2MeshBase.cpp:276) and Tr2Model's strict bounds stay true.
   *
   * @adapted Expiring manager links replace native per-resource target lists.
   * @param {TriGeometryRes|null} resource The geometry resource, or null.
   * @carbon
   */
  SetGeometryRes(resource)
  {
    const previous = this.geometry;
    if (previous) previous.RemoveNotifyTarget(this);
    this.geometry = resource ?? null;
    if (previous && this.lowResGeometry === previous)
      previous.AddNotifyTarget(this);
    if (this.geometry) this.geometry.AddNotifyTarget(this);
  }

  /**
   * Carbon RebuildCachedData (cpp:185-196): the dependency callback -
   * re-cache the bounds and the morph targets when the resource that finished
   * is one of ours, and drop the low-detail stand-in once the real one arrives.
   *
   * @param {object} resource The resource that finished loading.
   * @carbon
   */
  RebuildCachedData(resource)
  {
    // Two ifs, not an else: a low-detail resource finishing rebuilds the
    // targets and keeps its place; the authored one finishing also retires it.
    if (resource === this.geometry || resource === this.lowResGeometry)
    {
      this.CacheBounds();
      this.InitializeMorphTargets();
    }
    if (resource === this.geometry)
    {
      this.SetLowResGeometryRes(null);
    }
  }

  /**
   * Carbon SetLowResGeometryRes (cpp:76-90): binds the stand-in shown while the
   * authored mesh loads, as SetGeometryRes does.
   *
   * @adapted As SetGeometryRes, notification links belong to the manager.
   * @param {TriGeometryRes|null} resource The low-detail stand-in, or null.
   * @carbon
   */
  SetLowResGeometryRes(resource)
  {
    const previous = this.lowResGeometry;
    if (previous) previous.RemoveNotifyTarget(this);
    this.lowResGeometry = resource ?? null;
    if (previous && this.geometry === previous)
      previous.AddNotifyTarget(this);
    if (this.lowResGeometry) this.lowResGeometry.AddNotifyTarget(this);
  }

  /**
   * Carbon ReleaseCachedData (cpp:198-200): nothing cached to drop.
   *
   * @param {object} _resource The resource that released its data; ignored.
   * @implemented
   * @carbon
   */
  ReleaseCachedData(_resource)
  {
  }

  /**
   * Lets go of an expired geometry in every slot that holds it.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, and GetGeometryResource reacquires from geometryResPath.
   *
   * @param {TriGeometryRes} resource The expired geometry.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.geometry === resource) this.geometry = null;
    if (this.lowResGeometry === resource) this.lowResGeometry = null;
    if (this._geometryGood === resource)
    {
      this._geometryGood = null;
      this._geometryGoodFrame = -1;
    }
    // The link goes with the data, so a holder releases a resource in one place (Destruct and expiry alike).
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Removes both geometry notification links, the complete native destructor body.
   * Carbon: ~Tr2Mesh (trinity/trinity/Tr2Mesh.cpp:14-24).
   * @adapted Manager-owned links replace Carbon's per-resource notify targets.
   * @returns {void}
   * @adapted Preserves the prior explicit Destruct fences and cached-slot clearing; graph dispatch owns base cleanup.
   */
  _Destructor()
  {
    this._destroyed = true;
    this._loadFenceGeneration += 1;
    this._loadFenceResource = null;
    this._loadFenceReached = true;
    // Carbon ~Tr2Mesh (Tr2Mesh.cpp:14-24): RemoveNotifyTarget on both geometries.
    if (this.geometry) this.RemoveCachedData(this.geometry);
    if (this.lowResGeometry) this.RemoveCachedData(this.lowResGeometry);
  }

  /**
   * Carbon: PySetGeometryRes (trinity/trinity/Tr2Mesh.cpp:202-206).
   * Binding a resource by hand clears
   * the authored path first, so the next notification does not refetch it.
   *
   * @param {TriGeometryRes|null} resource The geometry resource to bind.
   * @implemented
   */
  PySetGeometryRes(resource)
  {
    this.SetMeshResPath("");
    this.SetGeometryRes(resource);
  }

  /**
   * Checks primary liveness before selecting the low-detail stand-in
   * (Tr2Mesh.cpp:213-219).
   *
   * It renews at most once a frame while the geometry is good, as Tr2Effect.IsGood does: the first ask in a frame that
   * finds it good renews both slots, and every later ask in that frame, while the mesh keeps that geometry, answers
   * it without renewing again. A released or replaced geometry is asked again, and a false answer is not kept. Frames
   * are the device's ticks, so with no device every ask renews.
   *
   * @adapted Both slots renew their manager links, once a frame. An expired
   *   path-owned geometry is reacquired on use unless loading is deferred.
   * @returns {TriGeometryRes|null} The geometry when good, else the low-detail stand-in, else the geometry; null once destroyed.
   * @carbon
   */
  GetGeometryResource()
  {
    if (this._destroyed) return null;
    if (!this.geometry && this.geometryResPath && !this._loadFenceResource && !this.deferGeometryLoad)
      this.InitializeGeometryResource();
    const geometry = this.geometry;

    // Frames are the device's ticks; before the first there are none, and every call renews.
    const frame = g_currentFrameCounter;
    if (frame !== -1 && this._geometryGoodFrame === frame && this._geometryGood === geometry) return geometry;

    const good = geometry ? geometry.IsGood(this) : false;
    if (this.lowResGeometry) this.lowResGeometry.IsGood(this);
    this._geometryGoodFrame = good ? frame : -1;
    this._geometryGood = good ? geometry : null;
    if (good) return geometry;
    return this.lowResGeometry ?? geometry;
  }

  /**
   * Returns the authored geometry resource path.
   *
   * @returns {string} The geometry resource path.
   * @implemented
   * @carbon
   */
  GetMeshResPath()
  {
    return this.geometryResPath;
  }

  /**
   * The fixed number of mesh-area lists a mesh carries (14).
   *
   * @returns {number} Always 14.
   * @implemented
   */
  GetAreasCount()
  {
    return 14;
  }

  /**
   * Carbon Tr2Mesh::InitializeMorphTargets (Tr2Mesh.cpp:140-183): rebuilds indexed morph state from LOD-0 target
   * names while preserving matching serialized weights.
   *
   * @returns {number} The number of morph targets, or 0 without geometry or LOD.
   * @adapted returns the count where Carbon returns void
   * @carbon
   */
  InitializeMorphTargets()
  {
    const names = this.GetMorphTargetNames();
    if (names === null)
    {
      this._morphAnimations.clear();
      return 0;
    }

    const serializedMatches = this.serializedMorphAnimations.length === names.length
      && names.every((name, index) => this.serializedMorphAnimations[index].name === name);

    if (!serializedMatches)
    {
      this.serializedMorphAnimations.Clear();
      for (const name of names)
      {
        const value = new Tr2SerializedMorphAnimation();
        value.name = name;
        value.weight = 0;
        this.serializedMorphAnimations.Append(value);
      }
    }

    this._morphAnimations.clear();

    // Carbon Tr2Mesh.cpp:178-181 assigns by name in source order: the last duplicate wins.
    // Keep every serialized slot and geometry index; authored names need not be unique.
    names.forEach((name, index) =>
    {
      this._morphAnimations.set(name, { index, weight: this.serializedMorphAnimations[index].weight });
    });

    return names.length;
  }

  /**
   * Carbon GetMorphTargetNames (Tr2Mesh.cpp:225-242): LOD 0's morph target names, as the geometry resource stored
   * them at load (less the exporter's "Shape" suffix).
   *
   * @returns {string[]|null} the live list, or null without geometry or LOD, as Carbon's nullptr
   * @implemented
   * @carbon
   */
  GetMorphTargetNames()
  {
    const lod = this._GetMorphLod();
    return lod ? lod.morphTargetNames : null;
  }

  /**
   * Carbon IsBakedMorph (Tr2Mesh.cpp:244-259): LOD 0's baked flag for one morph target.
   *
   * @implemented
   * @param {number} index
   * @returns {boolean}
   * @carbon
   */
  IsBakedMorph(index)
  {
    const lod = this._GetMorphLod();
    return lod ? lod.isBakedMorphTarget[index] : false;
  }

  /**
   * Sets one exact named morph target weight without clamping.
   *
   * @param {string} name The morph target name.
   * @param {number} value The weight; must be finite.
   * @returns {boolean} False when no target has the name.
   * @throws {TypeError} When the weight is not finite.
   * @implemented
   * @carbon
   */
  SetMorphTargetWeight(name, value)
  {
    const key = String(name ?? "");
    const weight = Number(value);
    const animation = this._morphAnimations.get(key);

    if (!Number.isFinite(weight))
    {
      throw new TypeError(`Tr2Mesh morph target "${key}" weight must be finite`);
    }

    if (!animation)
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2Mesh::SetMorphTargetWeight cannot find %s", key);
      return false;
    }

    animation.weight = weight;
    this.serializedMorphAnimations[animation.index].weight = weight;
    return true;
  }

  /**
   * Returns one exact named morph target weight, or the native zero fallback.
   *
   * @param {string} name The morph target name.
   * @returns {number} The weight, or 0 when no target has the name.
   * @implemented
   * @carbon
   */
  GetMorphTargetWeight(name)
  {
    const key = String(name ?? "");
    const animation = this._morphAnimations.get(key);
    if (animation !== undefined) return animation.weight;

    CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2Mesh::GetMorphTargetWeight cannot find %s", key);
    return 0;
  }

  /**
   * Carbon SetBakedMorphTarget (Tr2Mesh.cpp:291-312): sets LOD 0's baked flag for the target with this exact name.
   * The flag lives on the shared geometry, so every mesh drawing that LOD sees it.
   *
   * @implemented
   * @param {string} name
   * @param {boolean} isBaked
   * @carbon
   */
  SetBakedMorphTarget(name, isBaked)
  {
    const lod = this._GetMorphLod();
    if (!lod)
    {
      return;
    }

    const index = lod.morphTargetNames.indexOf(name);
    if (index !== -1)
    {
      lod.isBakedMorphTarget[index] = isBaked;
    }
  }

  /**
   * Carbon GetBakedMorphTarget (Tr2Mesh.cpp:314-335): LOD 0's baked flag for the target with this exact name.
   *
   * @implemented
   * @param {string} name
   * @returns {boolean}
   * @carbon
   */
  GetBakedMorphTarget(name)
  {
    const lod = this._GetMorphLod();
    if (!lod)
    {
      return false;
    }

    const index = lod.morphTargetNames.indexOf(name);
    return index !== -1 ? lod.isBakedMorphTarget[index] : false;
  }

  /**
   * Carbon GetAllBakedMorphTargetStates (Tr2Mesh.cpp:337-352): LOD 0's baked flags.
   *
   * @implemented
   * @returns {boolean[]|null} the live list, or null without geometry or LOD
   * @carbon
   */
  GetAllBakedMorphTargetStates()
  {
    const lod = this._GetMorphLod();
    return lod ? lod.isBakedMorphTarget : null;
  }

  /**
   * LOD 0 of this mesh, which Carbon's morph accessors each read inline (`GetMeshLod( GetMeshIndex(), 0 )`, the
   * lodIndex overload).
   *
   * Carbon has no method for it; factored out of the morph accessors that repeat the lookup.
   *
   * @returns {object|null} The LOD, or null without a geometry resource.
   */
  _GetMorphLod()
  {
    const geometry = this.GetGeometryResource();
    return geometry ? geometry.GetMeshLod__LodIndex(this.meshIndex, 0) : null;
  }

  /**
   * The indexed morph state by target name, as Carbon returns it by const reference (Tr2Mesh.h:80).
   *
   * @returns {Map<string, {index: number, weight: number}>} The live map; callers read it.
   * @implemented
   * @carbon
   */
  GetMorphAnimations()
  {
    return this._morphAnimations;
  }

  /** Distinguishes an older one-shot wait when a mesh rebinds the same handle. */
  _loadFenceGeneration = 0;


}

