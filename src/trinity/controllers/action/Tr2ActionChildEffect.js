// Source: trinity/trinity/Controllers/Actions/Tr2ActionChildEffect.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionChildEffect.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionChildEffect_Blue.cpp
import { exposure as be } from "#be";
import * as CcpLog from "#logging";
import { blue, BlueClasses, BlueResManQueue, IBlueCallbackMan } from "#blue";
import { meta, type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";



/**
 * Carbon's BlueCastPtr: a silent QueryInterface for a class asked of Blue by
 * its Carbon name (BlueSmartPtr.h:289-301), so the controllers do not import
 * Eve; null for a null object. An unregistered class throws: Carbon's cast
 * target always exists.
 */
function CastTo(value, className)
{
  const registration = blue.classes.GetClassRegistration(className);
  if (!registration) throw new Error(`Tr2ActionChildEffect: class ${className} is not registered with Blue`);
  if (!value || typeof value !== "object") return null;
  return blue.classes.QueryThisInterface(value, registration.type, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
}


/**
 * Controller action that attaches a child effect loaded from a resource path to
 * its owner on start and detaches it on stop.
 */
@be.define({
  name: "Tr2ActionChildEffect",
  // Tr2ActionChildEffect.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "path", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "childName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "targetAnotherOwner", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "addOnStart", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "removeOnStop", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ActionChildEffect extends ITr2ControllerAction
{
  /** s_requestedPaths (Tr2ActionChildEffect.cpp:27): every path any action has asked for, so each is fetched once. @carbon */
  static _requestedPaths = new Set();

  /**
   * Opens a file, which brings it from the remote.
   * Carbon: PrefetchResFile (trinity/trinity/Controllers/Actions/Tr2ActionChildEffect.cpp:16-25).
   *
   * @adapted the file systems are read through BePaths, as Carbon's ResFile does; the read is asynchronous.
   * @param {string} path The file.
   * @returns {Promise<void>} Settles once it is here; the queue drops a failure, as Carbon does.
   */
  static async prefetchResFile(path)
  {
    await blue.paths.GetStreamFromPath(path);
  }

  /** Native m_path: std::string with file-path editor/transport semantics. */
  @type.path("object")
  @meta.ui({
    widget: "filepath",
    fileFilter: "redfile"
  })
  path = "";

  /** Native m_childName. */
  @type.string
  childName = "";

  /** Native m_targetAnotherOwner: BlueSharedString. */
  @type.sharedString
  targetAnotherOwner = "";

  /** Native m_addOnStart. */
  @type.boolean
  addOnStart = true;

  /** Native m_removeOnStop. */
  @type.boolean
  removeOnStop = true;

  /**
   * Native m_child: attached or preexisting child until Stop.
   *
   * @carbon
   */
  _child = null;

  /** Whether this action loaded the current child rather than borrowing it. */
  _ownsChild = false;

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /**
   * Fetches the child's file ahead of Start, once per path.
   * Carbon: Tr2ActionChildEffect::Link (trinity/trinity/Controllers/Actions/Tr2ActionChildEffect.cpp:36-65).
   *
   * @implemented
   * @param {object} _controller The action controller, which Carbon does not read either.
   * @returns {void}
   * @carbon
   */
  Link(_controller)
  {
    if (!this.path) return;

    if (Tr2ActionChildEffect._requestedPaths.has(this.path)) return;
    Tr2ActionChildEffect._requestedPaths.add(this.path);

    if (!blue.paths.FileExistsLocally(this.path))
    {
      blue.resMan.AddToQueue(BlueResManQueue.BRMQ_BACKGROUND, Tr2ActionChildEffect.prefetchResFile, this.path, IBlueCallbackMan.BCBF_URGENT);
    }
  }

  /**
   * Cancels a load still in flight: an owner that is being deleted unlinks its actions without stopping them
   * (Tr2StateMachineState.cpp:158-182).
   *
   * @adapted Carbon's is the empty base method; its synchronous LoadObject cannot outlive the owner.
   * @returns {void}
   * @carbon
   */
  Unlink()
  {
    this.CancelPendingLoad();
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
   * Carbon Start (Tr2ActionChildEffect.cpp:68-135): resolve the owner, look
   * up a child of childName on it, and load the path when there is none.
   *
   * @adapted the load is asynchronous (see _loadChild).
   * @param {object} controller The driving action controller; its owner gives the child's owner.
   * @carbon
   */
  Start(controller)
  {
    const resolved = this._ResolveOwner(controller);
    if (!resolved) return;
    const owner = resolved.owner;
    this._child = this.childName ? owner.GetEffectChildByName(this.childName) : null;
    this._ownsChild = false;
    if (!this.addOnStart || this._child || !this.path) return;
    this._loadChild(owner, controller.GetOwner(), resolved.rebind);
  }

  /**
   * Carbon Start's owner (Tr2ActionChildEffect.cpp:70-108): the controller
   * owner as an IEveEffectChildrenOwner, redirected to its effect child named
   * targetAnotherOwner. When that finds nothing and a target is named, a
   * multi-effect's parameter object or a stretch's source or destination
   * space object stands in, and the multi-effect is rebound once the child
   * is added.
   *
   * @param {object} controller The action controller.
   * @returns {{owner: object, rebind: boolean}|null} The owner, or null.
   */
  _ResolveOwner(controller)
  {
    const controllerOwner = controller.GetOwner();
    let owner = CastTo(controllerOwner, "IEveEffectChildrenOwner");
    if (owner && this.targetAnotherOwner)
    {
      owner = CastTo(owner.GetEffectChildByName(this.targetAnotherOwner), "IEveEffectChildrenOwner");
    }
    if (owner) return { owner, rebind: false };
    if (this.targetAnotherOwner)
    {
      owner = this._GetRedirectedOwner(controllerOwner);
    }
    return owner ? { owner, rebind: true } : null;
  }

  /**
   * The owner a named target redirects to when no effect child carries the
   * name (Tr2ActionChildEffect.cpp:79-102, :156-192): a multi-effect's
   * parameter object, or a stretch's source or destination space object.
   * Returns undefined, not null, when a multi-effect has no such parameter,
   * so Stop can return early as Carbon's does (cpp:161-164).
   *
   * @param {object} controllerOwner The controller's owner.
   * @returns {object|null|undefined} The owner as an IEveEffectChildrenOwner.
   */
  _GetRedirectedOwner(controllerOwner)
  {
    const multiEffect = CastTo(controllerOwner, "EveMultiEffect");
    if (multiEffect)
    {
      const parameter = multiEffect.GetParameterByName(this.targetAnotherOwner);
      if (!parameter) return undefined;
      return CastTo(parameter.GetParameterObject(), "IEveEffectChildrenOwner");
    }
    const stretch = CastTo(controllerOwner, "EveStretch3");
    if (!stretch) return null;
    if (this.targetAnotherOwner === "SourceSpaceObject") return CastTo(stretch.GetSourceSpaceObject(), "IEveEffectChildrenOwner");
    if (this.targetAnotherOwner === "DestSpaceObject") return CastTo(stretch.GetDestSpaceObject(), "IEveEffectChildrenOwner");
    return null;
  }

  /**
   * Carbon Start's load (Tr2ActionChildEffect.cpp:115-134): LoadObject the
   * path as an EveSpaceObjectChild; only when that succeeds, name it, add it
   * to the owner and start its controllers; then rebind a redirected owner.
   * A failed load adds nothing.
   *
   * @adapted the JS resource manager resolves asynchronously, so this runs
   *   when the file arrives; a child whose load was cancelled, or whose owner
   *   ended first, is ended instead.
   * @param {object} owner The effect-children owner the loaded child is added to.
   * @param {object} controllerOwner The controller's owner; rebound when it is a multi-effect and rebind is set.
   * @param {boolean} rebind Whether the owner was redirected, so the multi-effect is rebound after the load.
   */
  _loadChild(owner, controllerOwner, rebind)
  {
    this.CancelPendingLoad();
    const loadCbId = this._loadCbId;
    const path = this.path;
    Promise.resolve(blue.resMan.LoadObject(path)).then(object =>
    {
      if (loadCbId !== this._loadCbId || owner.IsDestructed())
      {
        if (object) object.Destruct();
        return;
      }
      const child = CastTo(object, "EveSpaceObjectChild");
      if (child)
      {
        if (this.childName) child.SetName(this.childName);
        owner.AddToEffectChildrenList(child);
        child.StartControllers();
        this._child = child;
        this._ownsChild = true;
      }
      else
      {
        this._ReleaseChildDeviceResources(object, owner);
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Tr2ActionChildEffect: ${path} is not an Eve child`);
      }
      if (rebind)
      {
        const effect = CastTo(controllerOwner, "EveMultiEffect");
        if (effect) effect.Rebind(true);
      }
    });
  }

  /**
   * Carbon Stop (Tr2ActionChildEffect.cpp:138-199): with removeOnStop, remove
   * the child from the owner Start would resolve; a multi-effect without the
   * named parameter returns before the child is forgotten, as Carbon's does.
   *
   * @adapted invalidates a pending asynchronous load, and releases the device
   *   resources of a child this action loaded.
   * @param {object} controller The driving action controller; its owner gives the child's owner.
   * @carbon
   */
  Stop(controller)
  {
    this.CancelPendingLoad();
    const child = this._child;
    if (child && this.removeOnStop)
    {
      const controllerOwner = controller.GetOwner();
      let owner = CastTo(controllerOwner, "IEveEffectChildrenOwner");
      if (owner && this.targetAnotherOwner)
      {
        owner = CastTo(owner.GetEffectChildByName(this.targetAnotherOwner), "IEveEffectChildrenOwner");
      }
      if (!owner && this.targetAnotherOwner)
      {
        owner = this._GetRedirectedOwner(controllerOwner);
        if (owner === undefined) return;
      }
      if (owner)
      {
        owner.RemoveFromEffectChildrenList(child);
        if (this._ownsChild) this._ReleaseChildDeviceResources(child, owner);
        // Carbon's m_child is the last holder, dropped below.
        child.Destruct();
      }
    }
    this._child = null;
    this._ownsChild = false;
  }

  /**
   * Release the device resources of an action-owned child graph after its
   * removal (Tr2ParticleSystem.cpp:89-101,
   * EveChildBehaviorSystem.cpp:63-65 and its two AL buffer members). JS
   * device registration is strong, so dropping the graph alone cannot call
   * their destructors. Collect before destroying a mesh, which detaches its
   * shared instance provider. Ours: the owner's and the child's `Traverse` walk them over every kind of
   * row, our members included; what the child reaches and the owner does not
   * is destroyed. The walk follows owned members only, as reference counts do,
   * so what the child holds through a member it does not own is left to its
   * owner; it does not enter a resource, so canonical geometry and texture
   * resources survive.
   *
   * @adapted Carbon has no walk: m_child's reference count releases the child graph with its last owner (Tr2ActionChildEffect.cpp:152-196).
   * @param {object|null} child The child graph whose device resources are released.
   * @param {object} owner The owner; what it still reaches is kept.
   */
  _ReleaseChildDeviceResources(child, owner)
  {
    if (!child) return;

    // Resolve nominal types at use time, as _loadChild does: importing the
    // renderer-backed classes here closes the controller/device module cycle.
    const particleType = getRegisteredConstructor("Tr2ParticleSystem");
    const meshType = getRegisteredConstructor("Tr2InstancedMesh");
    const behaviorType = getRegisteredConstructor("EveChildBehaviorSystem");

    const retained = new Set();
    owner.Traverse(model => { retained.add(model); });

    const resources = [];
    child.Traverse(model =>
    {
      if (!retained.has(model)
        && ((particleType && BeClasses.DynamicCast(model, particleType)) || (meshType && BeClasses.DynamicCast(model, meshType))
          || (behaviorType && BeClasses.DynamicCast(model, behaviorType))))
      {
        resources.push(model);
      }
    });
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      resource.Destruct();
    }
  }
}

// Native exposure ends at this concrete table (Tr2ActionChildEffect_Blue.cpp:12-13,26).
