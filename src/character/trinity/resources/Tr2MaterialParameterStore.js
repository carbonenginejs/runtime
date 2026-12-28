// Source: trinity/trinity/Tr2MaterialParameterStore.h
// Source: trinity/trinity/Tr2MaterialParameterStore.cpp
// Source: trinity/trinity/Tr2MaterialParameterStore_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IsMatch, blue, IInitialize, INotify, BlueClasses, BlueDict } from "#blue";
import * as CcpLog from "#logging";

/** Local shader parameter overrides with an optional resource-loaded parent store. */
@be.define({
  name: "Tr2MaterialParameterStore",
  // Tr2MaterialParameterStore.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // Tr2MaterialParameterStore_Blue.cpp:10-19, in Carbon's order.
  interfaces: [ INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parentPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "parent", be.READ ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.METHOD, "FindParameter", be.WRAP ]
  ]
})
export class Tr2MaterialParameterStore extends IInitialize
{
  /**
   * Native m_name: authored material name.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Native m_parentPath string: resource address of the inherited material.
   * Retains the existing JavaScript path declaration for resource addressing.
   * @type {string}
   */


  @type.path("object")
  parentPath = "";

  /**
   * Native m_parentStore: loaded parent searched after local overrides.
   * @type {Tr2MaterialParameterStore|null}
   */
  @type.object.ref("Tr2MaterialParameterStore")
  parent = null;

  /**
   * Native m_parameters: named local effect parameters, including null shadows, an `ITriEffectParameterDict` the store
   * holds (PARENTLOCK, Tr2MaterialParameterStore.cpp:8-9).
   * @type {BlueDict}
   */
  @type.object.embed("IBlueDict")
  parameters = new BlueDict();

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /**
   * Cancels a load still in flight, which Carbon's synchronous LoadObject cannot leave behind.
   */
  OnDestruct()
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
   * Requests the authored parent after Blue finishes populating this store.
   *
   * @adapted the existing resource manager completes LoadObject asynchronously.
   * @returns {boolean} True after starting or clearing the parent request.
   * @carbon
   */
  Initialize()
  {
    this._LoadParentResource();
    return true;
  }

  /**
   * Reloads only when the notified native parentPath member changes.
   *
   * @param {string|null} propertyName Changed declaration name.
   * @returns {boolean} True after handling the notification.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "parentPath")) this._LoadParentResource();
    return true;
  }

  /**
   * Releases the old parent before the native typed LoadObject request.
   *
   * @adapted JavaScript drops the reference instead of unlocking a BluePtr.
   *   A parent whose load was cancelled is ended when it arrives; failures leave
   *   the parent empty and are logged. No resource-manager lifecycle is added.
   * @returns {Promise<Tr2MaterialParameterStore|null>} Accepted current parent.
   * @carbon
   */
  async _LoadParentResource()
  {
    this.CancelPendingLoad();
    const loadCbId = this._loadCbId;
    const path = this.parentPath;
    this.parent = null;
    if (!path) return null;

    let object;
    try
    {
      object = await blue.resMan.LoadObject(path);
    }
    catch (error)
    {
      if (loadCbId === this._loadCbId && path === this.parentPath)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Material parent ${path} failed to load: ${error.message}`);
      }
      return null;
    }
    if (loadCbId !== this._loadCbId || path !== this.parentPath)
    {
      if (object !== null) object.Destruct();
      return null;
    }
    const parent = object ? blue.classes.QueryThisInterface(object, Tr2MaterialParameterStore, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (!parent)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Resource ${path} is not a Tr2MaterialParameterStore.`);
      return null;
    }
    this.parent = parent;
    return parent;
  }

  /**
   * Looks a parameter up locally, then walks the parent chain.
   *
   * Carbon: Tr2MaterialParameterStore::FindParameter (trinity/trinity/Tr2MaterialParameterStore.cpp:55-70)
   *
   * @implemented
   * @param {string} name Parameter name.
   * @returns {object|null} First entry, including a local null shadow, or null.
   */
  FindParameter(name)
  {
    let currentStore = this;

    while (currentStore !== null)
    {
      const it = currentStore.parameters.find(name);

      if (it !== currentStore.parameters.end())
        return it[1];

      currentStore = currentStore.parent;
    }

    return null;
  }
}

