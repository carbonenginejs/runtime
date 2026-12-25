import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildRef.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildRef.cpp
import { exposure as be } from "#be";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { EveEntity } from "../EveEntity.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import * as CcpLog from "#logging";
import { IsMatch, blue, BlueClasses } from "#blue";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { IEveInheritPropertiesOwner } from "../IEveInheritPropertiesOwner.js";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";

/**
 * A child that loads another space-object child from a red/black file by path
 * and forwards the child interface to it (EveChildRef.cpp).
 *
 * One divergence, forced: Carbon's BeResMan->LoadObject returns the object
 * synchronously; the JS resource manager resolves it asynchronously, so the
 * child joins (registered and forwarded to) once the file has loaded. Calls
 * that change the child wait for it meanwhile, and the ref has a load state.
 */
@be.define({
  name: "EveChildRef",
  // A fresh copy of resPath, loaded by this ref alone (EveChildRef.cpp:349; BlueResMan.cpp:766-775).
  boundaries: [
    "child"
  ],
  // EveChildRef.h:18-28: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  // EveChildRef_Blue.cpp:11-68, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "child", be.READ ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "loadChildAutomatically", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "Reload", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
@meta.ui({
  icon: "alicorn",
  iconColor: [ 123, 28, 212 ]
})
export class EveChildRef extends EveSpaceObjectChild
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
   * Detaches the referenced child's parent and owner pointers.
   * Carbon: ~EveChildRef (trinity/trinity/Eve/SpaceObject/Children/EveChildRef.cpp:17-20).
   * @adapted also cancels a load still in flight; Carbon's synchronous LoadObject cannot outlive the ref.
   * @returns {void}
   */
  _Destructor()
  {
    this.CancelPendingLoad();
    this.UnregisterChild(this.child);
  }

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_loadChildAutomatically (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  loadChildAutomatically = true;

  /** m_resPath (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.path("object")
  resPath = "";

  /** m_child (IEveSpaceObjectChildPtr) [READ] */
  @type.object.ref("IEveSpaceObjectChild")
  @meta.ui({
    hidden: true
  })
  child = null;

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /**
   * Ours: the calls made while the child loads, in order, to be made once it has joined; null when none is loading.
   * Carbon's load returns before anyone can call the ref, ours does not.
   */
  _pendingChildCalls = null;

  /**
   * Ours: how far the child's load is, an `EveChildRef.LoadState`. Carbon's load returns before anyone can ask, ours
   * does not.
   */
  _loadState = EveChildRef.LoadState.UNINITIALIZED;

  /**
   * Scratch for Carbon's local `newParams` (cpp:185, 200), the by-value copy of the caller's params handed to the
   * child. Per instance, not class scratch: a ref can reach another ref through a container, so one class-level
   * record would be overwritten while that container still reads it as its params.
   */
  _newParams = new EveChildUpdateParams();

  /**
   * Carbon EveChildRef::GetResPath (cpp:22-25).
   *
   * @returns {string} The resource path of the referenced child.
   * @implemented
   * @carbon
   */
  GetResPath()
  {
    return this.resPath;
  }

  /**
   * Carbon EveChildRef::SetResPath (cpp:27-37): set, then load when automatic.
   *
   * @param {string} resPath The resource path; null or undefined stores an empty string.
   * @implemented
   * @carbon
   */
  SetResPath(resPath)
  {
    this.resPath = String(resPath ?? "");
    this.OnModified("resPath");
  }

  /**
   * Carbon EveChildRef::Reload (cpp:39-45).
   *
   * @param {boolean} [bypassAutoLoadBlocker] Load even when automatic loading is blocked.
   * @implemented
   */
  Reload(bypassAutoLoadBlocker = false)
  {
    if (this.loadChildAutomatically || bypassAutoLoadBlocker) this.LoadChild();
  }

  /**
   * Carbon EveChildRef::SetAutoLoadBlocker (cpp:47-50).
   *
   * @param {boolean} shouldBlockAutoLoad Whether automatic loading is blocked.
   * @implemented
   * @carbon
   */
  SetAutoLoadBlocker(shouldBlockAutoLoad)
  {
    this.loadChildAutomatically = !shouldBlockAutoLoad;
  }

  /**
   * Carbon EveChildRef::Initialize (cpp:52-60).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (this.loadChildAutomatically) this.LoadChild();
    return true;
  }

  /**
   * Carbon EveChildRef::OnModified (cpp:62-76).
   *
   * @param {*} [propertyName] The changed member, matched against "resPath" and "display" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName = null)
  {
    if (IsMatch(propertyName, "resPath") && this.loadChildAutomatically) this.LoadChild();
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Ours: how far the child's load is. Carbon's load returns before anyone can ask, ours does not.
   *
   * @returns {number} An `EveChildRef.LoadState`.
   */
  GetLoadState()
  {
    return this._loadState;
  }

  /**
   * Ours: whether the child's load has ended, with a child or without one. Carbon's load returns before anyone can
   * ask, ours does not.
   *
   * @returns {boolean} True when loaded or failed; false before a load and during one.
   */
  IsComplete()
  {
    return this._loadState === EveChildRef.LoadState.LOADED || this._loadState === EveChildRef.LoadState.FAILED;
  }

  /**
   * Drops a load still in flight and the calls waiting for its child; what it built is ended when it arrives.
   * Modelled on: BlueAsyncRes::CancelPendingLoad (blue/src/BlueAsyncRes.cpp:234-255)
   *
   * @adapted the number is this object's own counter and only goes up; Carbon's comes from its queue and returns to 0.
   * @returns {void}
   */
  CancelPendingLoad()
  {
    this._loadCbId++;
    this._pendingChildCalls = null;
    if (this._loadState === EveChildRef.LoadState.LOADING) this._loadState = EveChildRef.LoadState.UNINITIALIZED;
  }

  /**
   * Carbon EveChildRef::LoadChild (cpp:342-360): drops the old child, loads
   * the file as an EveSpaceObjectChild, registers it.
   *
   * @adapted the load resolves later (see the class note), so it returns nothing; once the child has joined, the
   *   calls that waited for it are made. A failure logs as Carbon's does and drops them.
   * @returns {void}
   * @carbon
   */
  LoadChild()
  {
    this.UnRegisterComponents();
    this.UnregisterChild(this.child);
    this.child = null;

    this.CancelPendingLoad();
    this._pendingChildCalls = [];
    this._loadState = EveChildRef.LoadState.LOADING;
    const loadCbId = this._loadCbId;
    const path = this.resPath;

    Promise.resolve(blue.resMan.LoadObject(path)).then(object =>
    {
      if (loadCbId !== this._loadCbId)
      {
        if (object) object.Destruct();
        return;
      }
      const pending = this._pendingChildCalls;
      this._pendingChildCalls = null;

      const child = BeClasses.DynamicCast(object, EveSpaceObjectChild);
      if (!child)
      {
        this._loadState = EveChildRef.LoadState.FAILED;
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Red file ${path} is invalid or not an Eve Child type.`);
        return;
      }
      this.child = child;
      this._loadState = EveChildRef.LoadState.LOADED;
      this.RegisterChild(child);
      this.RegisterComponents();

      for (let i = 0; i < pending.length; i++)
      {
        const call = pending[i];
        call();
      }
    });
  }

  /**
   * Carbon EveChildRef::RegisterComponents (cpp:78-87): the child registers
   * through Carbon's BlueCastPtr<EveEntity> (cpp:82), a silent QueryThisInterface.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    if (this.IsInRegistry() && this.child !== null && this.display)
    {
      const entity = BeClasses.QueryThisInterface(this.child, EveEntity, this.child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildRef::UnRegisterComponents (cpp:89-98): the child unregisters
   * through Carbon's BlueCastPtr<EveEntity> (cpp:93), a silent QueryThisInterface.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    if (this.IsInRegistry() && this.child !== null)
    {
      const entity = BeClasses.QueryThisInterface(this.child, EveEntity, this.child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildRef::GetEffectChildByName (cpp:100-107).
   *
   * @param {string} name The child name to find.
   * @returns {EveSpaceObjectChild|null} The referenced child's answer, or null when it owns no effect children.
   * @implemented
   * @carbon
   */
  GetEffectChildByName(name)
  {
    const owner = BeClasses.DynamicCast(this.child, IEveEffectChildrenOwner);
    return owner === null ? null : owner.GetEffectChildByName(name);
  }

  /**
   * Carbon EveChildRef::AddToEffectChildrenList (cpp:109-115).
   *
   * @param {EveSpaceObjectChild} child The child, passed to the referenced child; queued while it loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  AddToEffectChildrenList(child)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.AddToEffectChildrenList(child));
      return;
    }
    const owner = BeClasses.DynamicCast(this.child, IEveEffectChildrenOwner);
    if (owner) owner.AddToEffectChildrenList(child);
  }

  /**
   * Carbon EveChildRef::RemoveFromEffectChildrenList (cpp:117-123).
   *
   * @param {EveSpaceObjectChild} child The child, passed to the referenced child; queued while it loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  RemoveFromEffectChildrenList(child)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.RemoveFromEffectChildrenList(child));
      return;
    }
    const owner = BeClasses.DynamicCast(this.child, IEveEffectChildrenOwner);
    if (owner) owner.RemoveFromEffectChildrenList(child);
  }

  /**
   * Carbon EveChildRef::SetProceduralContainerVariable (cpp:125-131).
   *
   * @param {string} name Procedural container variable name.
   * @param {number} value Procedural container variable value; queued while the child loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  SetProceduralContainerVariable(name, value)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.SetProceduralContainerVariable(name, value));
      return;
    }
    if (this.child !== null) this.child.SetProceduralContainerVariable(name, value);
  }

  /**
   * Carbon EveChildRef::UpdateVisibility (cpp:133-143).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the referenced child.
   * @param {mat4} parentTransform Parent-to-world transform, passed to the referenced child.
   * @param {number} parentLod LOD of the owner space object, passed to the referenced child.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    if (!this.display) return;
    if (this.child !== null) this.child.UpdateVisibility(updateContext, parentTransform, parentLod);
  }

  /**
   * Carbon EveChildRef::GetRenderables (cpp:145-151).
   *
   * @param {Array} renderables Receives the referenced child's renderables while displayed.
   * @implemented
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (this.display && this.child) this.child.GetRenderables(renderables);
  }

  /**
   * Carbon EveChildRef::GetBoundingSphere (cpp:153-163): the child's normal
   * bounds, whatever query was asked.
   *
   * @param {vec4} sphere Receives the referenced child's bounding sphere.
   * @param {number} _query The bounding-sphere query type; unused, the normal query is passed.
   * @returns {boolean} The referenced child's answer, or false without a child.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(sphere, _query)
  {
    return this.child ? this.child.GetBoundingSphere(sphere, 0) === true : false;
  }

  /**
   * Carbon EveChildRef::RegisterWithQuadRenderer (cpp:165-171).
   *
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to the referenced child; queued while it loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.RegisterWithQuadRenderer(quadRenderer));
      return;
    }
    if (this.child !== null) this.child.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Carbon EveChildRef::AddQuadsToQuadRenderer (cpp:173-179).
   *
   * @param {object} frustum The TriFrustum, passed to the referenced child.
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to the referenced child.
   * @implemented
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (this.display && this.child) this.child.AddQuadsToQuadRenderer(frustum, quadRenderer);
  }

  /**
   * Carbon EveChildRef::UpdateSyncronous (cpp:181-192).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the referenced child.
   * @param {object} params EveChildUpdateParams, rebased for the referenced child.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (!this.child) return;
    this.child.UpdateSyncronous(updateContext, this._ChildParams(params));
  }

  /**
   * Carbon EveChildRef::UpdateAsyncronous (cpp:194-209): the transform first, then the child.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the referenced child.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform and is rebased for the referenced
   *   child.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    this.UpdateTransform(params.localToWorldTransform);
    if (this.child) this.child.UpdateAsyncronous(updateContext, this._ChildParams(params));
  }

  /**
   * The params the child gets: a copy of the caller's, visible only if this is displayed, parented and placed here
   * (cpp:185-188, 200-203).
   *
   * @param {EveChildUpdateParams} params The caller's params, read only.
   * @returns {EveChildUpdateParams} This ref's params scratch, filled for the child.
   */
  _ChildParams(params)
  {
    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (cpp:186, 201)
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);
    return newParams;
  }

  /**
   * Carbon EveChildRef::GetLocalToWorldTransform (cpp:211-214).
   *
   * @param {mat4} transform Receives the world transform.
   * @returns {mat4} The transform matrix.
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(transform)
  {
    transform.set(this.worldTransform);
    return transform;
  }

  /**
   * Carbon EveChildRef::PlayCurveSet (cpp:216-222).
   *
   * @param {string} name Name of the curve sets to play.
   * @param {string} [rangeName] Name of the range to play; empty plays the whole set.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  PlayCurveSet(name, rangeName = "")
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.PlayCurveSet(name, rangeName));
      return;
    }
    const owner = BeClasses.DynamicCast(this.child, ITr2CurveSetOwner);
    if (owner) owner.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon EveChildRef::StopCurveSet (cpp:224-230).
   *
   * @param {string} name Name of the curve sets to stop.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  StopCurveSet(name)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.StopCurveSet(name));
      return;
    }
    const owner = BeClasses.DynamicCast(this.child, ITr2CurveSetOwner);
    if (owner) owner.StopCurveSet(name);
  }

  /**
   * Carbon EveChildRef::UpdateCurveSet (cpp:232-238).
   *
   * @param {string} name Name of the curve sets to sample.
   * @param {number} time The time to sample at.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  UpdateCurveSet(name, time)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.UpdateCurveSet(name, time));
      return;
    }
    const owner = BeClasses.DynamicCast(this.child, ITr2CurveSetOwner);
    if (owner) owner.UpdateCurveSet(name, time);
  }

  /**
   * Carbon EveChildRef::GetCurveSetDuration (cpp:240-247). Quirk, ported as
   * written: Carbon calls the child and discards its result, so this is
   * always 0.
   *
   * @param {string} name Name of the curve sets, passed to the referenced child.
   * @returns {number} Always 0.
   * @implemented
   * @carbon
   */
  GetCurveSetDuration(name)
  {
    const owner = BeClasses.DynamicCast(this.child, ITr2CurveSetOwner);
    if (owner) owner.GetCurveSetDuration(name);
    return 0;
  }

  /**
   * Carbon EveChildRef::GetRangeDuration (cpp:249-256). Same quirk: always 0.
   *
   * @param {string} name Name of the curve sets, passed to the referenced child.
   * @param {string} rangeName Name of the range, passed to the referenced child.
   * @returns {number} Always 0.
   * @implemented
   * @carbon
   */
  GetRangeDuration(name, rangeName)
  {
    const owner = BeClasses.DynamicCast(this.child, ITr2CurveSetOwner);
    if (owner) owner.GetRangeDuration(name, rangeName);
    return 0;
  }

  /**
   * Carbon EveChildRef::PlayAllCurveSets (cpp:258-264).
   *
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  PlayAllCurveSets()
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.PlayAllCurveSets());
      return;
    }
    const owner = BeClasses.DynamicCast(this.child, ITr2CurveSetOwner);
    if (owner) owner.PlayAllCurveSets();
  }

  /**
   * Carbon EveChildRef::SetShaderOption (cpp:266-272).
   *
   * @param {string} name Shader option name.
   * @param {string} value Shader option value; queued while the child loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.SetShaderOption(name, value));
      return;
    }
    if (this.child !== null) this.child.SetShaderOption(name, value);
  }

  /**
   * Carbon EveChildRef::Setup (EveChildRef.cpp:274-277): applies the SRT values through EveChildTransform's Setup,
   * qualified.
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
   * Carbon EveChildRef::ChangeLOD (cpp:279-285).
   *
   * @param {number} lod The owner's new LOD, passed to the referenced child; queued while it loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  ChangeLOD(lod)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.ChangeLOD(lod));
      return;
    }
    if (this.child !== null) this.child.ChangeLOD(lod);
  }

  /**
   * Carbon EveChildRef::SetControllerVariable (cpp:287-293).
   *
   * @param {string} name Controller variable name.
   * @param {number} value Controller variable value; queued while the child loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   */
  @meta.ui({
    hidden: true
  })
  SetControllerVariable(name, value)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.SetControllerVariable(name, value));
      return;
    }
    if (this.child !== null) this.child.SetControllerVariable(name, value);
  }

  /**
   * Carbon EveChildRef::HandleControllerEvent (cpp:295-301).
   *
   * @param {string} name Controller event name, passed to the referenced child; queued while it loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   */
  @meta.ui({
    hidden: true
  })
  HandleControllerEvent(name)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.HandleControllerEvent(name));
      return;
    }
    if (this.child !== null) this.child.HandleControllerEvent(name);
  }

  /**
   * Carbon EveChildRef::SetInheritProperties (cpp:303-312).
   *
   * @param {object} colorSet The color set, passed to the referenced child; queued while it loads.
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  SetInheritProperties(colorSet)
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.SetInheritProperties(colorSet));
      return;
    }
    const owner = this.child ? BeClasses.DynamicCast(this.child, IEveInheritPropertiesOwner) : null;
    if (owner) owner.SetInheritProperties(colorSet);
  }

  /**
   * Carbon EveChildRef::StartControllers (cpp:314-320).
   *
   * @adapted kept for the child while it loads: Carbon's load returns before anyone can call, ours does not.
   */
  @meta.ui({
    hidden: true
  })
  StartControllers()
  {
    if (this._pendingChildCalls !== null)
    {
      this._pendingChildCalls.push(() => this.StartControllers());
      return;
    }
    if (this.child !== null) this.child.StartControllers();
  }

  /**
   * Carbon EveChildRef::FindSoundEmitter (cpp:362-369).
   *
   * @param {string} name The emitter name to find.
   * @returns {object|null} The referenced child's emitter, or null.
   * @implemented
   * @carbon
   */
  FindSoundEmitter(name)
  {
    const owner = BeClasses.DynamicCast(this.child, ITr2SoundEmitterOwner);
    return owner === null ? null : owner.FindSoundEmitter(name);
  }

  /**
   * Carbon EveChildRef::SetOwner (cpp:371-381).
   *
   * @param {object|null} owner The owner space object.
   * @implemented
   * @carbon
   */
  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    if (this.child) this.child.SetOwner(owner);
  }

  /**
   * Carbon EveChildRef::SetPartTag (cpp:383-393).
   *
   * @param {number} tag The part tag, stored as an unsigned 32-bit value.
   * @implemented
   * @carbon
   */
  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    EveSpaceObjectChild.prototype.SetPartTag.call(this, next);
    if (this.child) this.child.SetPartTag(next);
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

  /**
   * Leaves observer attachment to owners that override this native default.
   *
   * @implemented
   * @param {object} _observer The TriObserverLocal supplied by the caller.
   * @returns {void}
   * @carbon
   * @delegates ITr2SoundEmitterOwner#AddObserver
   */
  AddObserver(_observer)
  {
    return ITr2SoundEmitterOwner.prototype.AddObserver.call(this, _observer);
  }

  /**
   * Collects the referenced child's debug options.
   *
   * Carbon: EveChildRef::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/EveChildRef.cpp:322-328).
   *
   * @adapted BeClasses.DynamicCast supplies the native dynamic_cast; options use the existing JavaScript Set.
   * @param {Set<string>} options Caller-owned debug options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    const renderable = BeClasses.DynamicCast(this.child, ITr2DebugRenderable);
    if (renderable) renderable.GetDebugOptions(options);
  }

  /**
   * Draws the referenced child's debug information while this container is displayed.
   *
   * Carbon: EveChildRef::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/EveChildRef.cpp:330-340).
   *
   * @adapted BeClasses.DynamicCast supplies Carbon's dynamic_cast.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display) return;
    const renderable = BeClasses.DynamicCast(this.child, ITr2DebugRenderable);
    if (renderable) renderable.RenderDebugInfo(renderer);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildRef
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
   * the SRT values when useSRT is set. EveChildRef inherits it unchanged.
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
   * sets up. EveChildRef inherits it unchanged.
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
   * sets up. EveChildRef inherits it unchanged.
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
   * parent's for this frame. EveChildRef inherits it unchanged.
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

  /**
   * Ours: the states of the child's load (`GetLoadState`). Carbon's load returns before anyone can ask, ours does not.
   */
  static LoadState = {
    /** No load has started, or the last one was cancelled. */
    UNINITIALIZED: 0,

    /** The file is being read; calls that change the child wait for it. */
    LOADING: 1,

    /** The child has joined. */
    LOADED: 2,

    /** The file could not be read, or holds no child. */
    FAILED: 3
  };
}

// EveChildRef_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
