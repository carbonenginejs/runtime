import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { ITr2Interior } from "./ITr2Interior.js";
import { ITr2InteriorDynamic } from "./ITr2InteriorDynamic.js";
import { ITr2Pickable } from "../../../trinity/core/ITr2Pickable.js";
import { ITr2BoundingBox } from "../../../trinity/core/ITr2BoundingBox.js";
// Source: trinity/trinity/Interior/Tr2InteriorPlaceable.h
// Source: trinity/trinity/Interior/Tr2InteriorPlaceable.cpp
// Source: trinity/trinity/Interior/Tr2InteriorPlaceable_Blue.cpp
import { type } from "#schema";
import { blue, CcpTime, IInitialize, INotify, IsMatch, BlueClasses } from "#blue";
import { Tr2VariableStore } from "../../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../../trinity/generated/trinityCore/enums.js";
import * as CcpLog from "#logging";
import { WodPlaceableRes } from "../wod/WodPlaceableRes.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { quat } from "#math/quat";
import { box3 } from "#math/box3";
import { sph3 } from "#math/sph3";
import { ITr2Renderable } from "../../../trinity/core/ITr2Renderable.js";
// The transform member is Carbon's PTriMatrix, whose class translates it on read and write.
import "../trinityCore/TriMatrix.js";
import { TriBatchType, Tr2PickType } from "#consts/graphics";

/** Carbon BoundingBoxInitialize's FLT_MAX (Utilities/BoundingBox.cpp:118-127). */
const FLT_MAX = 3.4028234663852886e38;

/** Interior placeable with typed resource loading and native uniqueness notifications. */
@be.define({
  name: "Tr2InteriorPlaceable",
  // Tr2InteriorPlaceable.h:41-46: the C++ base list, in Carbon's order.
  inherit: [ INotify, IInitialize, ITr2Renderable, ITr2Pickable, ITr2InteriorDynamic, ITr2BoundingBox ],
  interfaces: [ ITr2Interior, ITr2InteriorDynamic, INotify, IInitialize, ITr2Renderable, ITr2Pickable, ITr2BoundingBox ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "placeableResPath", be.READWRITE | be.PERSIST | be.NOTIFY, null ],
    [ be.ATTR, "isUnique", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "placeableRes", be.READ ],
    [ be.ATTR, "transform", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.PROP_RO, "boundingSphereCenter" ],
    [ be.ATTR_INDEX, "boundingSphereRadius", be.READ, 3, "boundingSphere" ],
    [ be.PROP, "translation" ],
    [ be.PROP, "rotation" ],
    [ be.PROP, "scaling" ],
    [ be.METHOD, "GetBoundingBoxInLocalSpace", be.WRAP ],
    [ be.METHOD, "GetBoundingBoxInWorldSpace", be.WRAP ],
    [ be.METHOD, "BoundingBoxReset", be.WRAP ],
    [ be.METHOD, "BoundingBoxOverride", be.WRAP ],
    [ be.ATTR, "variableStore", be.READ ],
    [ be.ATTR, "probeOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOffset", be.READWRITE | be.PERSIST ],
    // Incarna, trinity 24d033fa~1: Interior/Tr2InteriorPlaceable_Blue.cpp:31.
    [ be.ATTR, "isStatic", be.READWRITE | be.PERSIST ]
  ]
})
// Tr2InteriorPlaceable_Blue.cpp:15-22 (the interfaces), in Carbon's order.
export class Tr2InteriorPlaceable extends IRoot
{

  /** m_placeableResPath (std::string) [READWRITE, PERSIST, NOTIFY] */
  @type.path("object")
  placeableResPath = "";

  /**
   * m_transform (PTriMatrix) [READ, PERSIST, NOTIFY]: the placeable's world transform.
   * Carbon holds a PTriMatrix (a Blue object wrapping a Matrix); the port holds the
   * matrix itself as a mat4, and Black reads the embedded TriMatrix's _11.._44 into it.
   * Carbon's row-major Matrix has gl-matrix's byte layout, so no conversion is needed.
   * @type {mat4}
   */


  @type.mat4.wrapped("TriMatrix")
  transform = mat4.create();

  /** m_currentPosition (Vector3): the last position SetPosition applied (Tr2InteriorPlaceable.h:172). */
  _currentPosition = vec3.create();

  /** m_currentScaling (Vector3): the last scaling SetScaling applied (h:173). */
  _currentScaling = vec3.fromValues(1, 1, 1);

  /** m_currentRotation (Quaternion): the last rotation SetRotation applied (h:174). */
  _currentRotation = quat.create();

  /** m_positionSet (bool): whether SetPosition has applied a position (h:175). */
  _positionSet = false;

  /** m_scalingSet (bool): whether SetScaling has applied a scaling (h:176). */
  _scalingSet = false;

  /** m_rotationSet (bool): whether SetRotation has applied a rotation (h:177). */
  _rotationSet = false;

  /** m_placeableRes (WodPlaceableResPtr) [READ] */
  @type.object.ref("WodPlaceableRes")
  placeableRes = null;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /**
   * m_boundingSphere (Vector4, private): the bounding sphere, centre in xyz and radius in w. The radius is exposed as its
   * element 3 (Tr2InteriorPlaceable_Blue.cpp:42); the centre through boundingSphereCenter.
   */
  @type.vec4
  boundingSphere = vec4.create();

  /** A view onto boundingSphere's xyz, made once; the sphere is written in place and never replaced. */
  _boundingSphereCenter = this.boundingSphere.subarray(0, 3);

  /** m_minBounds (h:189): the overriding box's minimum; BoundingBoxInitialize's empty box (cpp:49) until overridden. */
  _minBounds = vec3.fromValues(FLT_MAX, FLT_MAX, FLT_MAX);

  /** m_maxBounds (h:190): the overriding box's maximum; BoundingBoxInitialize's empty box (cpp:49) until overridden. */
  _maxBounds = vec3.fromValues(-FLT_MAX, -FLT_MAX, -FLT_MAX);

  /** m_isBoundingBoxModified (h:191, cpp:33): whether BoundingBoxOverride set the box. */
  _isBoundingBoxModified = false;

  /**
   * The bounding sphere's centre: the first three floats of boundingSphere.
   *
   * @adapted Stands in for Carbon's MAPFLOATARRAYSIZE( "boundingSphereCenter", m_boundingSphere, ..., 3 )
   *   (Tr2InteriorPlaceable_Blue.cpp:39) as a read-only property over the same floats.
   * @returns {Float32Array} The live view.
   */
  @type.vec3
  get boundingSphereCenter()
  {
    return this._boundingSphereCenter;
  }

  /** m_depthOffset (float) [READWRITE, PERSIST] */
  @type.float32
  depthOffset = 0;

  /** m_variableStore (Tr2VariableStorePtr) [READ] */
  @type.object.ref("Tr2VariableStore")
  variableStore = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_probeOffset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  probeOffset = vec3.create();

  /** m_isUniqueInstance (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  isUnique = false;

  /**
   * m_isStatic (bool) [READWRITE, PERSIST]. Carbon (Incarna, trinity 24d033fa~1):
   * Interior/Tr2InteriorPlaceable.h:184-186, cpp:29. Current Carbon dropped it; only IsStatic reads it now.
   */
  @type.boolean
  isStatic = false;

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /**
   * m_cellReflectionMaps[2] (TriTextureResPtr): the current and previous per-cell reflection maps (Tr2InteriorPlaceable.h).
   *
   * @carbon
   */
  _cellReflectionMaps = [ null, null ];

  /**
   * m_cellReflectionTime (float): seconds since the last per-cell reflection map change.
   *
   * @carbon
   */
  _cellReflectionTime = 0;

  /**
   * m_previousUpdateTime (Be::Time): the time of the previous PostPhysicsUpdate, in Blue ticks.
   *
   * @carbon
   */
  _previousUpdateTime = 0;

  /**
   * m_transitionFinished (bool): whether the one-second reflection swap has happened.
   *
   * @carbon
   */
  _transitionFinished = false;

  /**
   * Carbon: Tr2InteriorPlaceable::Tr2InteriorPlaceable (Tr2InteriorPlaceable.cpp:24-55): creates the local
   * variable store, with no parent, and registers the three per-cell reflection variables.
   *
   * @adapted The registrations state their TriVariableContentType, as Tr2VariableStore.RegisterVariableInternal
   *   requires (C++ deduces it from the argument type). The wodInteriorPlaceablesAlive statistic is not ported.
   */
  constructor()
  {
    super();
    this.variableStore = new Tr2VariableStore();
    this.variableStore.RegisterVariableInternal("CellReflectionMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    this.variableStore.RegisterVariableInternal("CellReflection2ndMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    this.variableStore.RegisterVariableInternal("CellReflectionInterpolation", TriVariableContentType.TRIVARIABLE_FLOAT, 0);
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2InteriorPlaceable::IsDirty (Interior/Tr2InteriorPlaceable.h:82).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented The native dirty state and its existing notification, placement and scene-entry updates are not ported.
   * @returns {boolean}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  IsDirty()
  {
    throw new Error("Tr2InteriorPlaceable.IsDirty is not implemented: The native dirty state and its existing notification, placement and scene-entry updates are not ported.");
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2InteriorPlaceable::SetDirtyFlag (Interior/Tr2InteriorPlaceable.h:83).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented The native dirty state and its existing notification, placement and scene-entry updates are not ported.
   * @param {boolean} isDirty The donor argument.
   * @returns {void}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  SetDirtyFlag(isDirty)
  {
    throw new Error("Tr2InteriorPlaceable.SetDirtyFlag is not implemented: The native dirty state and its existing notification, placement and scene-entry updates are not ported.");
  }

  /**
   * Carbon (Incarna, trinity 40395591~1): Tr2InteriorPlaceable::GetRedLightProbeMatrix (Interior/Tr2InteriorPlaceable.h:82).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented Historical SH storage initialization and its population path are unresolved; the donor getter returns that mutable storage.
   * @returns {mat4}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  GetRedLightProbeMatrix()
  {
    throw new Error("Tr2InteriorPlaceable.GetRedLightProbeMatrix is not implemented: Historical SH storage initialization and its population path are unresolved; the donor getter returns that mutable storage.");
  }

  /**
   * Carbon (Incarna, trinity 40395591~1): Tr2InteriorPlaceable::GetGreenLightProbeMatrix (Interior/Tr2InteriorPlaceable.h:83).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented Historical SH storage initialization and its population path are unresolved; the donor getter returns that mutable storage.
   * @returns {mat4}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  GetGreenLightProbeMatrix()
  {
    throw new Error("Tr2InteriorPlaceable.GetGreenLightProbeMatrix is not implemented: Historical SH storage initialization and its population path are unresolved; the donor getter returns that mutable storage.");
  }

  /**
   * Carbon (Incarna, trinity 40395591~1): Tr2InteriorPlaceable::GetBlueLightProbeMatrix (Interior/Tr2InteriorPlaceable.h:84).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented Historical SH storage initialization and its population path are unresolved; the donor getter returns that mutable storage.
   * @returns {mat4}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  GetBlueLightProbeMatrix()
  {
    throw new Error("Tr2InteriorPlaceable.GetBlueLightProbeMatrix is not implemented: Historical SH storage initialization and its population path are unresolved; the donor getter returns that mutable storage.");
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2InteriorPlaceable::TestCellIntersectionAndAdd (Interior/Tr2InteriorPlaceable.h:81).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented The existing world-bounds query and native reflection-map helpers are not implemented.
   * @param {Tr2InteriorCell} cell The donor argument.
   * @returns {boolean}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  TestCellIntersectionAndAdd(cell)
  {
    throw new Error("Tr2InteriorPlaceable.TestCellIntersectionAndAdd is not implemented: The existing world-bounds query and native reflection-map helpers are not implemented.");
  }

  /**
   * Carbon (Incarna, trinity 40395591~1): Tr2InteriorPlaceable::GetShProbePosition (Interior/Tr2InteriorPlaceable.h:79).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @notImplemented The existing world-bounds query is not implemented.
   * @param {vec3} position The donor argument.
   * @returns {boolean}
   * @throws {Error} Until the named native path is ported.
   * @carbon
   */
  GetShProbePosition(position)
  {
    throw new Error("Tr2InteriorPlaceable.GetShProbePosition is not implemented: The existing world-bounds query is not implemented.");
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2InteriorPlaceable::IsShadowCaster (Interior/Tr2InteriorPlaceable.cpp:310-317).
   * Queries the resource when present. Current Carbon dropped it; nothing calls it now.
   *
   * @implemented
   * @returns {boolean} Whether the resource casts shadows, or false without a resource.
   * @carbon
   */
  IsShadowCaster()
  {
    if (this.placeableRes)
    {
      return this.placeableRes.IsShadowCaster();
    }
    return false;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2InteriorPlaceable::IsStatic (Interior/Tr2InteriorPlaceable.cpp:775-778).
   * Current Carbon dropped it; nothing calls it now.
   *
   * @implemented
   * @returns {boolean} Whether the placeable was authored as static.
   * @carbon
   */
  IsStatic()
  {
    return this.isStatic;
  }

  /**
   * Carbon: Tr2InteriorPlaceable::PrePhysicsUpdate (Tr2InteriorPlaceable.cpp:143-145): empty.
   *
   * @implemented
   * @param {number} _time Blue time in ticks.
   * @returns {void}
   * @carbon
   */
  PrePhysicsUpdate(_time) {}

  /**
   * Carbon: Tr2InteriorPlaceable::PostPhysicsUpdate (Tr2InteriorPlaceable.cpp:147-170): updates the resource's
   * curve sets, then the per-cell reflection blend. After one second the pair swaps once, so a placeable settles on
   * one map, and the three variables are republished into the local store.
   *
   * @implemented
   * @param {number} time Blue time in ticks.
   * @param {CjsCharacterClothScene|null} _clothScene The cloth scene; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  PostPhysicsUpdate(time, _clothScene)
  {
    if (this.placeableRes)
    {
      const curveSets = this.placeableRes.GetCurveSets();
      for (let i = 0; i < curveSets.length; i++) curveSets[i].Update(CcpTime.timeAsDouble(time));
    }

    this._cellReflectionTime += CcpTime.timeAsFloat(time - this._previousUpdateTime);
    if (this._cellReflectionTime > 1.0)
    {
      // cpp:159: one reflection map per placeable.
      if (!this._transitionFinished)
      {
        const maps = this._cellReflectionMaps;
        [ maps[0], maps[1] ] = [ maps[1], maps[0] ];
        this._transitionFinished = true;
      }
    }
    const store = this.variableStore;
    store.RegisterVariableInternal("CellReflectionMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._cellReflectionMaps[0]);
    store.RegisterVariableInternal("CellReflection2ndMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._cellReflectionMaps[1]);
    store.RegisterVariableInternal("CellReflectionInterpolation", TriVariableContentType.TRIVARIABLE_FLOAT, this._cellReflectionTime);
    this._previousUpdateTime = time;
  }

  /**
   * Starts the native resource load after persisted fields have been populated, as Carbon's Initialize does
   * (Interior/Tr2InteriorPlaceable.cpp:287-291); the load is `LoadPlaceableRes`'s.
   *
   * @implemented
   * @returns {boolean} Always true; the load completes later.
   * @carbon
   */
  Initialize()
  {
    this.LoadPlaceableRes();
    return true;
  }

  /**
   * Reloads the path or clones the current resource when uniqueness is enabled.
   *
   * @adapted changed declaration names replace native member addresses; the path
   *   branch retains precedence when a single notification contains both names.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @param {string} propertyName The modified member, by exposed name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "placeableResPath"))
    {
      this.LoadPlaceableRes();
    }
    else if (IsMatch(propertyName, "isUnique"))
    {
      if (this.placeableRes && this.isUnique)
      {
        this.CancelPendingLoad();
        const copy = blue.classes.CloneTo(this.placeableRes, null);
        this.placeableRes = copy ? blue.classes.QueryThisInterface(copy, WodPlaceableRes, copy.constructor) : null;
      }
      else
      {
        this.LoadPlaceableRes();
      }
    }
    return true;
  }

  /**
   * Drops a load still in flight; what it built is ended when it arrives.
   * Modelled on: BlueAsyncRes::CancelPendingLoad (blue/src/BlueAsyncRes.cpp:234-255)
   *
   * @adapted the number is this object's own counter and only goes up; Carbon's comes from its queue and returns to 0.
   * @returns {void}
   */
  CancelPendingLoad()
  {
    this._loadCbId++;
  }

  /**
   * Releases the previous object and requests a fresh typed placeable graph.
   *
   * @adapted LoadObject is asynchronous in JavaScript. Request identity and path
   *   checks end the resource of a load that was cancelled; current errors
   *   are logged and leave the resource empty, matching failed native loads.
   * @returns {Promise<WodPlaceableRes|null>} The current accepted resource.
   * @carbon
   */
  async LoadPlaceableRes()
  {
    this.CancelPendingLoad();
    const loadCbId = this._loadCbId;
    const path = this.placeableResPath;
    this.placeableRes = null;
    if (!path) return null;
    const object = await blue.resMan.LoadObject(path);
    if (loadCbId !== this._loadCbId || path !== this.placeableResPath)
    {
      if (object) object.Destruct();
      return null;
    }
    if (!object || blue.classes.QueryThisInterface(object, WodPlaceableRes, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Resource ${path} is not a WodPlaceableRes.`);
      return null;
    }
    this.placeableRes = object;
    return object;
  }

  /**
   * Returns the authored resource path.
   *
   * @implemented
   * @returns {string} The placeable resource path.
   * @carbon
   */
  GetPlaceableResPath()
  {
    return this.placeableResPath;
  }

  /**
   * Assigns the path and starts loading, as the native direct setter does (Interior/Tr2InteriorPlaceable.cpp:404-408).
   *
   * @implemented
   * @param {string} path The placeable resource path.
   * @returns {void}
   * @carbon
   */
  SetPlaceableResPath(path)
  {
    this.placeableResPath = path;
    this.LoadPlaceableRes();
  }

  /**
   * Reports whether the loaded visual model contains transparent areas.
   *
   * @implemented
   * @returns {boolean} The resource's `HasTransparency`; false while no resource is loaded.
   * @carbon
   */
  HasTransparentBatches()
  {
    return this.placeableRes ? this.placeableRes.HasTransparency() : false;
  }

  /**
   * Adapted native destruction: release the object reference and invalidate any
   * pending JavaScript load so a retired owner cannot publish its result.
   *
   * Carbon: ~Tr2InteriorPlaceable (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:59-62).
   * @adapted cancels a load still in flight and releases the resource; native destruction only updates statistics.
   */
  _Destructor()
  {
    this.CancelPendingLoad();
    this.placeableRes = null;
  }

  /**
   * Carbon GetBoundingBoxInLocalSpace (cpp:615-620): the local box, zero when there is none.
   *
   * @adapted a min/max pair stands for Carbon's AxisAlignedBoundingBox, returned by value.
   * @returns {{ min: vec3, max: vec3 }} A new box.
   */
  GetBoundingBoxInLocalSpace()
  {
    const result = { min: vec3.create(), max: vec3.create() }; // alloc: Carbon returns the box by value
    this.GetLocalBoundingBox(result.min, result.max);
    return result;
  }

  /**
   * Carbon GetBoundingBoxInWorldSpace (cpp:629-634): the world box, zero when there is none.
   *
   * @adapted a min/max pair stands for Carbon's AxisAlignedBoundingBox, returned by value.
   * @returns {{ min: vec3, max: vec3 }} A new box.
   */
  GetBoundingBoxInWorldSpace()
  {
    const result = { min: vec3.create(), max: vec3.create() }; // alloc: Carbon returns the box by value
    this.GetWorldBoundingBox(result.min, result.max);
    return result;
  }

  /**
   * Carbon BoundingBoxOverride (cpp:105-112): the given box stands for the placeable's own.
   *
   * @implemented
   * @param {vec3} min The box's minimum.
   * @param {vec3} max The box's maximum.
   * @returns {void}
   */
  BoundingBoxOverride(min, max)
  {
    vec3.copy(this._minBounds, min);
    vec3.copy(this._maxBounds, max);
    this._isBoundingBoxModified = true;

    this.RebuildVolume();
  }

  /**
   * Carbon GetLocalBoundingBox (cpp:81-96): the overriding box, else the placeable resource's once it is ready.
   *
   * @implemented
   * @param {vec3} min Receives the minimum.
   * @param {vec3} max Receives the maximum.
   * @returns {boolean} Whether a box was written.
   * @carbon
   */
  GetLocalBoundingBox(min, max)
  {
    if (this._isBoundingBoxModified)
    {
      vec3.copy(min, this._minBounds);
      vec3.copy(max, this._maxBounds);
      return true;
    }
    if (this.placeableRes !== null && this.placeableRes.IsReady())
    {
      this.placeableRes.GetBoundingBox(min, max);
      return true;
    }
    return false;
  }

  /**
   * Carbon CalculateBoundingBox (cpp:496-501): grows the given bounds by the local box.
   *
   * @implemented
   * @param {vec3} minBounds The bounds' minimum, grown in place.
   * @param {vec3} maxBounds The bounds' maximum, grown in place.
   * @returns {void}
   * @carbon
   */
  CalculateBoundingBox(minBounds, maxBounds)
  {
    const { vec3_2, vec3_3 } = Tr2InteriorPlaceable.scratch;
    this.GetLocalBoundingBox(vec3_2, vec3_3);
    box3.bounds.union(minBounds, maxBounds, minBounds, maxBounds, vec3_2, vec3_3);
  }

  /**
   * Carbon RebuildVolume (cpp:503-521): works out the placeable's box, from the override or its resource, and fills
   * boundingSphere, behind boundingSphereRadius and boundingSphereCenter, from it as BoundingSphereFromBox does
   * (Utilities/BoundingSphere.cpp:182-197).
   *
   * @adapted the sphere is filled from the box, or set back to the zero sphere a placeable starts with (cpp:32) when there
   *   is no box yet; Carbon's keeps the box in locals and nothing else (CE-383).
   * @returns {void}
   * @carbon
   */
  RebuildVolume()
  {
    // Carbon's minBounds and maxBounds locals.
    const { vec3_0, vec3_1 } = Tr2InteriorPlaceable.scratch;
    vec3.set(vec3_0, FLT_MAX, FLT_MAX, FLT_MAX);
    vec3.set(vec3_1, -FLT_MAX, -FLT_MAX, -FLT_MAX);

    if (!this.IsBoundingBoxReady())
    {
      vec4.set(this.boundingSphere, 0, 0, 0, 0);
      return;
    }

    if (this._isBoundingBoxModified)
    {
      vec3.copy(vec3_0, this._minBounds);
      vec3.copy(vec3_1, this._maxBounds);
    }
    else
    {
      this.CalculateBoundingBox(vec3_0, vec3_1);
    }
    sph3.fromBounds(this.boundingSphere, vec3_0, vec3_1);
  }

  /**
   * Carbon BoundingBoxReset (cpp:118-124): drops the override; the placeable resource's box is used again.
   *
   * @implemented
   * @returns {void}
   */
  BoundingBoxReset()
  {
    this._isBoundingBoxModified = false;
    vec3.set(this._minBounds, FLT_MAX, FLT_MAX, FLT_MAX);
    vec3.set(this._maxBounds, -FLT_MAX, -FLT_MAX, -FLT_MAX);

    this.RebuildVolume();
  }


  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Returns this placeable as the picking identity for every area.
   *
   * Carbon: Tr2InteriorPlaceable::GetID (trinity/trinity/Interior/Tr2InteriorPlaceable.h:109-112).
   *
   * @adapted The JavaScript object is its own raw root.
   * @param {number} _areaId Area index; unused.
   * @returns {Tr2InteriorPlaceable}
   * @carbon
   */
  GetID(_areaId)
  {
    return this;
  }

  /**
   * Preserves the native empty scene-removal hook.
   *
   * Carbon: Tr2InteriorPlaceable::RemoveFromScene (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:77-79).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  RemoveFromScene()
  {

  }

  /**
   * Preserves the native empty LOD-selection hook.
   *
   * Carbon: Tr2InteriorPlaceable::SetLOD (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:242-245).
   *
   * @implemented
   * @param {TriFrustum} _frustum View frustum; unused.
   * @returns {void}
   * @carbon
   */
  SetLOD(_frustum)
  {

  }

  /**
   * Requests picking, opaque, transparent and additive batches in Carbon's order.
   *
   * Carbon: Tr2InteriorPlaceable::GetPickingBatches (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:647-662).
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} batches Batch destination.
   * @param {number} pickTypes Tr2PickType mask.
   * @param {Tr2PerObjectData} perObjectData Per-object data.
   * @returns {void}
   * @carbon
   */
  GetPickingBatches(batches, pickTypes, perObjectData)
  {
    if (pickTypes & Tr2PickType.PICK_TYPE_PICKING) this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    if (pickTypes & Tr2PickType.PICK_TYPE_OPAQUE) this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }

  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: Tr2InteriorPlaceable::GetBatches (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:302).
   *
   * @notImplemented The native per-mesh allocation, material and sorted batch path is not ported.
   * @param {ITriRenderBatchAccumulator} batches Batch destination.
   * @param {number} batchType TriBatchType.
   * @param {Tr2PerObjectData} perObjectData Per-object data.
   * @param {number} reason Tr2RenderReason.
   * @returns {void}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, reason)
  {
    throw new Error("Tr2InteriorPlaceable.GetBatches is not implemented: The native per-mesh allocation, material and sorted batch path is not ported.");
  }

  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: Tr2InteriorPlaceable::GetSortValue (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:389).
   *
   * @notImplemented The native CalculateCameraDistance helper is not ported.
   * @returns {number}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  GetSortValue()
  {
    throw new Error("Tr2InteriorPlaceable.GetSortValue is not implemented: The native CalculateCameraDistance helper is not ported.");
  }

  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: Tr2InteriorPlaceable::GetPerObjectData (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:394).
   *
   * @notImplemented The native GetPerObjectDataWithLightSet helper and interior light-set state are not ported.
   * @param {ITriRenderBatchAccumulator} accumulator Batch allocator.
   * @returns {Tr2PerObjectData}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    throw new Error("Tr2InteriorPlaceable.GetPerObjectData is not implemented: The native GetPerObjectDataWithLightSet helper and interior light-set state are not ported.");
  }

  /**
   * Carbon GetWorldBoundingBox (cpp:126-137): the local box through the transform's eight corners.
   *
   * @implemented
   * @param {vec3} min Receives the world minimum.
   * @param {vec3} max Receives the world maximum.
   * @returns {boolean} Whether a local box was there.
   * @carbon
   */
  GetWorldBoundingBox(min, max)
  {
    if (!this.GetLocalBoundingBox(min, max)) return false;

    box3.bounds.boundingBoxTransformCarbon(min, max, this.transform);
    return true;
  }

  /**
   * Carbon IsBoundingBoxReady (cpp:149-152): whether a box is overriding or the placeable resource is ready.
   *
   * @implemented
   * @returns {boolean} Whether the placeable has a box.
   * @carbon
   */
  IsBoundingBoxReady()
  {
    return this._isBoundingBoxModified || (this.placeableRes !== null && this.placeableRes.IsReady());
  }

  /**
   * Carbon AddToScene (cpp:65-75): refuses until the placeable has a box, then works out its volume.
   *
   * @implemented
   * @param {CjsCharacterClothScene|null} _clothScene The cloth scene; unused, as in Carbon.
   * @returns {boolean} Whether the placeable joined.
   * @carbon
   */
  AddToScene(_clothScene)
  {
    if (!this.IsBoundingBoxReady()) return false;

    this.RebuildVolume();
    return true;
  }

  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: Tr2InteriorPlaceable::GetPerObjectDataWithPerInstanceLighting (trinity/trinity/Interior/Tr2InteriorPlaceable.cpp:538).
   *
   * @notImplemented The native GetPerObjectDataWithLightSet helper is not ported.
   * @param {ITriRenderBatchAccumulator} accumulator Batch allocator.
   * @param {Tr2InteriorLightSet} lightSet Per-instance lighting.
   * @param {mat4} objectToWorld Instance transform.
   * @returns {Tr2PerObjectData}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  GetPerObjectDataWithPerInstanceLighting(accumulator, lightSet, objectToWorld)
  {
    throw new Error("Tr2InteriorPlaceable.GetPerObjectDataWithPerInstanceLighting is not implemented: The native GetPerObjectDataWithLightSet helper is not ported.");
  }

  /**
   * Carbon IsInFrustum (cpp:636-645): tests the world box, writing the transform only when there is a box.
   *
   * @implemented
   * @param {TriFrustum} frustum The frustum to test against.
   * @param {mat4} objectToWorld Receives the transform.
   * @returns {boolean} Whether the box is visible.
   * @carbon
   */
  IsInFrustum(frustum, objectToWorld)
  {
    const scratch = Tr2InteriorPlaceable.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1;
    if (!this.GetWorldBoundingBox(vec3_0, vec3_1)) return false;

    mat4.copy(objectToWorld, this.transform);
    return frustum.IsBoxVisible__BoundsMinMax(vec3_0, vec3_1);
  }

  /**
   * Returns the transform's translation storage.
   *
   * Carbon: Tr2InteriorPlaceable::GetPosition (Tr2InteriorPlaceable.h:128-131).
   *
   * @adapted A typed-array view represents the Vector3 reference into the matrix.
   * @returns {Float32Array} A view of the transform's translation.
   * @carbon
   */
  GetPosition()
  {
    return this.transform.subarray(12, 15); // alloc: the caller holds Carbon's reference into the matrix.
  }

  /**
   * Writes the transform's translation when it differs from the last one applied, or none was.
   *
   * Carbon: Tr2InteriorPlaceable::SetPosition (Tr2InteriorPlaceable.cpp:410-421).
   *
   * @implemented
   * @param {vec3} pos The position.
   * @returns {void}
   * @carbon
   */
  SetPosition(pos)
  {
    if (!vec3.exactEquals(this._currentPosition, pos) || !this._positionSet)
    {
      vec3.copy(this._currentPosition, pos);
      this._positionSet = true;
      this.transform[12] = pos[0];
      this.transform[13] = pos[1];
      this.transform[14] = pos[2];
    }
  }

  /**
   * Returns the rotation from the transform's decomposition.
   *
   * Carbon: Tr2InteriorPlaceable::GetRotation (Tr2InteriorPlaceable.cpp:423-432).
   *
   * @adapted A fresh quaternion array represents Carbon's by-value result; the other outputs use scratch storage.
   * @returns {quat} The decomposed rotation.
   * @carbon
   */
  GetRotation()
  {
    const result = quat.create(); // alloc: the caller owns Carbon's by-value rotation result.
    const { vec3_2, vec3_3 } = Tr2InteriorPlaceable.scratch;
    mat4.decomposeCarbon(this.transform, result, vec3_3, vec3_2);
    return result;
  }

  /**
   * Rebuilds the transform with a new rotation, keeping its scale and translation, when it differs from the last one
   * applied, or none was.
   *
   * Carbon: Tr2InteriorPlaceable::SetRotation (Tr2InteriorPlaceable.cpp:434-448).
   *
   * @implemented
   * @param {quat} rotQuat The rotation.
   * @returns {void}
   * @carbon
   */
  SetRotation(rotQuat)
  {
    if (!quat.exactEquals(this._currentRotation, rotQuat) || !this._rotationSet)
    {
      quat.copy(this._currentRotation, rotQuat);
      this._rotationSet = true;
      const { vec3_2, vec3_3, quat_0 } = Tr2InteriorPlaceable.scratch;
      mat4.decomposeCarbon(this.transform, quat_0, vec3_3, vec3_2);
      // Carbon TransformationMatrix( tmpScale, rotQuat, tmpTranslation ) on the shared byte layout.
      mat4.fromRotationTranslationScale(this.transform, rotQuat, vec3_3, vec3_2);
    }
  }

  /**
   * Returns the scale from the transform's decomposition.
   *
   * Carbon: Tr2InteriorPlaceable::GetScaling (Tr2InteriorPlaceable.cpp:450-459).
   *
   * @implemented
   * @param {vec3} out Receives the scale.
   * @returns {vec3} out
   * @carbon
   */
  GetScaling(out)
  {
    const { vec3_3, quat_0 } = Tr2InteriorPlaceable.scratch;
    mat4.decomposeCarbon(this.transform, quat_0, vec3_3, out);
    return out;
  }

  /**
   * Rebuilds the transform with a new scale, keeping its rotation and translation, when it differs from the last one
   * applied, or none was.
   *
   * Carbon: Tr2InteriorPlaceable::SetScaling (Tr2InteriorPlaceable.cpp:461-475).
   *
   * @implemented
   * @param {vec3} scaleVec The scale.
   * @returns {void}
   * @carbon
   */
  SetScaling(scaleVec)
  {
    if (!vec3.exactEquals(this._currentScaling, scaleVec) || !this._scalingSet)
    {
      vec3.copy(this._currentScaling, scaleVec);
      this._scalingSet = true;
      const { vec3_2, vec3_3, quat_0 } = Tr2InteriorPlaceable.scratch;
      mat4.decomposeCarbon(this.transform, quat_0, vec3_3, vec3_2);
      // Carbon TransformationMatrix( scaleVec, tmpRotation, tmpTranslation ) on the shared byte layout.
      mat4.fromRotationTranslationScale(this.transform, quat_0, vec3_3, scaleVec);
    }
  }

  /**
   * MAP_PROPERTY "translation" (Tr2InteriorPlaceable_Blue.cpp:45): GetPosition and SetPosition.
   *
   * @type {vec3}
   * @returns {Float32Array} A view of the transform's translation.
   */
  @type.vec3
  get translation()
  {
    return this.GetPosition();
  }

  /**
   * Moves the object, through SetPosition.
   *
   * @param {vec3} value The position.
   */
  set translation(value)
  {
    this.SetPosition(value);
  }

  /**
   * MAP_PROPERTY "rotation" (Tr2InteriorPlaceable_Blue.cpp:46): GetRotation and SetRotation.
   *
   * @type {quat}
   * @returns {quat} The decomposed rotation.
   */
  @type.quat
  get rotation()
  {
    return this.GetRotation();
  }

  /**
   * Turns the object, through SetRotation.
   *
   * @param {quat} value The rotation.
   */
  set rotation(value)
  {
    this.SetRotation(value);
  }

  /**
   * MAP_PROPERTY "scaling" (Tr2InteriorPlaceable_Blue.cpp:47): GetScaling and SetScaling.
   *
   * @type {vec3}
   * @returns {vec3} A new vector holding the scale.
   */
  @type.vec3
  get scaling()
  {
    return this.GetScaling(vec3.create()); // alloc: Carbon's by-value scale
  }

  /**
   * Scales the object, through SetScaling.
   *
   * @param {vec3} value The scale.
   */
  set scaling(value)
  {
    this.SetScaling(value);
  }

  /** Scratch slots, written before they are read. */
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(), vec3_3: vec3.create(), quat_0: quat.create() };
}

