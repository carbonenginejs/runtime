// Source: trinity/trinity/Controllers/Tr2ControllerReference.h
// Source: trinity/trinity/Controllers/Tr2ControllerReference.cpp
// Source: trinity/trinity/Controllers/Tr2ControllerReference_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, blue, INotify, IInitialize, BlueClasses } from "#blue";
import * as CcpLog from "#logging";
import { meta, type } from "#schema";
import { UnlinkReason } from "./enums.js";
import { ITr2Controller } from "./ITr2Controller/index.js";


/**
 * Stands in for a controller loaded from a resource path, forwarding the full
 * controller lifecycle to whichever controller the path resolves to.
 */
@be.define({
  name: "Tr2ControllerReference",
  boundaries: [
    "controller"
  ],
  // Tr2ControllerReference.h:7-10: the C++ base list, in Carbon's order.
  inherit: [ ITr2Controller, INotify, IInitialize ],
  // Tr2ControllerReference_Blue.cpp:10-42, in Carbon's order.
  interfaces: [ IInitialize, INotify, ITr2Controller ],
  members: [
    [ be.ATTR, "path", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "controller", be.READ ],
    [ be.METHOD, "Start", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.METHOD, "HandleEvent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class Tr2ControllerReference extends ITr2Controller
{
  /** Authored controller resource path; notifications reload the reference. */


  @type.path("object")
  @meta.ui({
    widget: "filepath",
    fileFilter: "redfile"
  })
  path = "";

  /** Runtime loaded controller, exposed read-only and not persisted. */
  @type.object.ref("ITr2Controller")
  controller = null;

  /**
   * Owner retained while an asynchronous load is pending.
   *
   * @carbon
   */
  _owner = null;

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /** Start/Stop intent retained while Carbon's synchronous load is pending in JS. */
  _isActive = false;

  /** Latest variable values delivered before the asynchronous controller arrives. */
  _pendingVariables = new Map();

  /**
   * Cancels a load still in flight, which Carbon's synchronous LoadObject cannot leave behind. Unlink
   * keeps the load, as Carbon's keeps m_controller for the next owner (Tr2ControllerReference.cpp:47-54).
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
   * Resolves a nonempty resource path, preserving an assigned controller otherwise.
   *
   * @adapted BeResMan is blue.resMan; its LoadObject completes asynchronously.
   * @returns {boolean} True after requesting any authored load.
   * @carbon
   */
  Initialize()
  {
    if (this.path)
    {
      this.ResolveController();
    }
    return true;
  }

  /**
   * Carbon OnModified (Tr2ControllerReference.cpp:21-36): a new path drops the
   * controller, loads the new one and links it to the owner, without starting
   * it. Start intent and values pending for the previous load do not carry over.
   *
   * @adapted the load is asynchronous (ResolveController), and links the owner
   *   when it arrives.
   * @param {string} propertyName Native exposed member name.
   * @returns {boolean} True after handling the notification.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "path"))
    {
      this._isActive = false;
      this._pendingVariables.clear();
      this.ResolveController();
    }
    return true;
  }

  /**
   * Links the referenced controller to the same owner.
   *
   * @adapted pending variables and start intent belong to one owner; reattachment
   *   clears them as the loaded controller would unlink before rebinding.
   * @param {object} owner Owner forwarded to the loaded controller.
   * @returns {void}
   * @carbon
   */
  Link(owner)
  {
    if (this._owner !== owner)
    {
      if (this._owner) this._isActive = false;
      this._pendingVariables.clear();
    }
    this._owner = owner;
    if (this.controller !== null) this.controller.Link(owner);
  }

  /**
   * Unlinks the referenced controller.
   *
   * @adapted discard pending owner variables and start intent so a late load
   *   cannot restart an owner that has already detached.
   * @param {number} [reason=UnlinkReason.UNLINKING] Native unlink reason.
   * @returns {void}
   * @carbon
   */
  Unlink(reason = UnlinkReason.UNLINKING)
  {
    this._owner = null;
    this._isActive = false;
    this._pendingVariables.clear();
    if (this.controller !== null) this.controller.Unlink(reason);
  }

  /**
   * Checks whether this reference is linked to an owner.
   *
   * @implemented
   * @returns {boolean} Whether an owner is retained.
   * @carbon
   */
  IsLinked()
  {
    return this._owner !== null;
  }

  /**
   * Starts the referenced controller.
   *
   * @adapted retain start intent until the asynchronous load is linked.
   * @returns {void}
   */
  @meta.ui({
    icon: "timeline/play.png",
    favorite: true
  })
  Start()
  {
    this._isActive = true;
    if (this.controller !== null) this.controller.Start();
  }

  /**
   * Stops the referenced controller.
   *
   * @adapted cancel pending start intent before the asynchronous load completes.
   * @returns {void}
   */
  @meta.ui({
    icon: "timeline/stop.png",
    favorite: true
  })
  Stop()
  {
    this._isActive = false;
    if (this.controller !== null) this.controller.Stop();
  }

  /**
   * Updates the referenced controller.
   *
   * @implemented
   * @param {number} [normalizedUpdateFrequency=0] Update frequency forwarded unchanged.
   * @returns {void}
   * @carbon
   */
  Update(normalizedUpdateFrequency = 0)
  {
    if (this.controller !== null) this.controller.Update(normalizedUpdateFrequency);
  }

  /**
   * Sets a variable on the referenced controller.
   *
   * @adapted retain the latest pending value and replay it after Link, before
   *   Start can execute one-shot actions on the asynchronously loaded controller.
   * @param {string} name Controller variable name.
   * @param {number} value Latest value to forward or replay.
   * @returns {void}
   * @carbon
   */
  SetVariable(name, value)
  {
    if (this.controller) this.controller.SetVariable(name, value);
    else this._pendingVariables.set(name, value);
  }

  /**
   * Handles an event on the referenced controller.
   *
   * @implemented
   * @param {string} eventName Event forwarded to the loaded controller.
   * @returns {void}
   */
  HandleEvent(eventName)
  {
    if (this.controller !== null) this.controller.HandleEvent(eventName);
  }

  /**
   * Gets the linked owner.
   *
   * @implemented
   * @returns {object|null} Current owner.
   */
  GetOwner()
  {
    return this._owner;
  }

  /**
   * Performs Initialize/OnModified's typed LoadObject and delayed attachment.
   * Custom: Carbon loads synchronously (Tr2ControllerReference.cpp:12-36).
   * JavaScript must end a controller whose load was cancelled and replay pending variables and
   * start intent after linking. Explicit Unlink retires the previous controller
   * because assigning null cannot destroy a reference-counted object in JS.
   * Load failures leave the reference empty and are reported through CcpLog.
   *
   * @returns {Promise<ITr2Controller|null>} The current loaded controller, or null.
   */
  async ResolveController()
  {
    this.CancelPendingLoad();
    const loadCbId = this._loadCbId;
    const path = this.path;
    if (this.controller !== null) this.controller.Unlink();
    this.controller = null;
    if (!path)
    {
      this._pendingVariables.clear();
      return null;
    }

    const object = await blue.resMan.LoadObject(path);
    if (loadCbId !== this._loadCbId || path !== this.path)
    {
      if (object) object.Destruct();
      return null;
    }
    // Native LoadObject<ITr2Controller> requires the exposed interface identity.
    const controller = object ? blue.classes.QueryThisInterface(object, ITr2Controller, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (!controller)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Resource ${path} is not an ITr2Controller.`);
      return null;
    }
    this.controller = controller;
    if (this._owner)
    {
      controller.Link(this._owner);
      for (const [ name, value ] of this._pendingVariables) controller.SetVariable(name, value);
      this._pendingVariables.clear();
      if (this._isActive) controller.Start();
    }
    return controller;
  }
}

// Native EXPOSURE_END: no primary-base table chain.
