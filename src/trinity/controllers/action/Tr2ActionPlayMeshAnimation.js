// Source: trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, BlueClasses } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { meta, type } from "#schema";
import { DestinationType, PlayAction, StopAction } from "../enums.js";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { Tr2BindingPoint } from "../expression/Tr2BindingPoint.js";
import { ITr2GrannyAnimationOwner } from "../../core/animation/ITr2GrannyAnimationOwner.js";


/**
 * Controller action that plays or enqueues a named geometry animation on a
 * destination object's animation controller when it starts, and stops or
 * enqueues a stop when it ends.
 */
@be.define({
  name: "Tr2ActionPlayMeshAnimation",
  // Tr2ActionPlayMeshAnimation.h:9-11: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction, INotify ],
  // Tr2ActionPlayMeshAnimation_Blue.cpp:32-79, in Carbon's order.
  interfaces: [ ITr2ControllerAction, INotify ],
  // The bound object is its graph holder's: Tr2BindingPoint's IRootPtr is a counted share (Tr2BindingPoint.h:22).
  notOwned: [
    "destination"
  ],
  members: [
    [ be.ATTR, "animation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mask", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "playAction", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2ActionPlayMeshAnimation.PlayAction" ],
    [ be.ATTR_CHOOSER, "stopAction", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2ActionPlayMeshAnimation.StopAction" ],
    [ be.ATTR, "loops", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "delay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "speed", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "destinationType", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.Tr2ActionPlayMeshAnimation.DestinationType" ],
    [ be.ATTR, "path", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destination", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "delayBinding", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "isBindingValid" ],
    [ be.METHOD, "GetDestination", be.WRAP ]
  ]
})
export class Tr2ActionPlayMeshAnimation extends ITr2ControllerAction
{
  /**
   * Name of the geometry animation to play or enqueue.
   * @type {string}
   */
  @type.string
  animation = "";

  /**
   * Animation track-mask and layer name; empty selects the default layer.
   * @type {string}
   */
  @type.string
  mask = "";

  /**
   * PlayAction enum selecting immediate or queued playback on Start.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp:39); chooser PlayActionChooser (trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp:11).
   */
  @type.int32
  @type.enum("trinity.Tr2ActionPlayMeshAnimation.PlayAction")
  playAction = PlayAction.ENQUEUE_PLAY;

  /**
   * StopAction enum selecting immediate stop, queued stop, or no stop.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp:40); chooser StopActionChooser (trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp:16).
   */
  @type.int32
  @type.enum("trinity.Tr2ActionPlayMeshAnimation.StopAction")
  stopAction = StopAction.ENQUEUE_STOP;

  /**
   * Signed loop count; native values at or below zero request infinite playback.
   * @type {number}
   */
  @type.int32
  loops = -1;

  /**
   * Delay before animation playback, in seconds (native float).
   * @type {number}
   */
  @type.float32
  delay = 0;

  /**
   * Animation playback speed multiplier (native float).
   * @type {number}
   */
  @type.float32
  speed = 1;

  /**
   * DestinationType enum selecting the controller owner or a bound child.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp:45); chooser DestinationTypeChooser (trinity/trinity/Controllers/Actions/Tr2ActionPlayMeshAnimation_Blue.cpp:22).
   */
  @type.int32
  @type.enum("trinity.Tr2ActionPlayMeshAnimation.DestinationType")
  @meta.ui({
    group: "Destination"
  })
  destinationType = DestinationType.OWNER;

  /**
   * Child binding path used by the flattened JavaScript destination adapter.
   * @type {string}
   */


  @type.string
  @meta.ui({
    group: "Destination"
  })
  path = "";

  /**
   * Explicit destination object in the JavaScript adapter for native embedded Tr2BindingPoint storage.
   * @type {IRoot|null}
   */


  @type.rootRef("IRoot")
  @meta.ui({
    group: "Destination"
  })
  destination = null;

  /**
   * Whether a nonempty destination path is resolved at action execution instead of Link.
   * @type {boolean}
   */


  @type.boolean
  @meta.ui({
    group: "Destination"
  })
  delayBinding = false;

  /**
   * Live binding validity: OWNER is valid; CHILD requires a cached destination.
   *
   * @implemented
   * @returns {boolean} Whether the binding is valid without resolving it.
   */
  @type.boolean
  @meta.ui({
    group: "Destination"
  })
  get isBindingValid()
  {
    return this.destinationType === DestinationType.OWNER || this._resolvedDestination !== null;
  }

  /** @carbon */
  _controller = null;

  /** The object m_destination resolves to when linked, or null. */
  _resolvedDestination = null;

  /**
   * Links the destination when this action does not use delayed binding.
   *
   * @adapted preserves the flattened JavaScript destination/cache adapter
   *   instead of Carbon's embedded Tr2BindingPoint.
   * @param {object} controller The driving action controller.
   * @carbon
   */
  Link(controller)
  {
    this._controller = controller;
    if (!this.HasDelayedBinding())
    {
      this.LinkDestination(controller);
    }
  }

  /**
   * Clears the resolved destination.
   *
   * @implemented
   * @carbon
   */
  Unlink()
  {
    this._resolvedDestination = null;
    this._controller = null;
  }

  /**
   * Plays the animation on the destination's animation controller when the destination casts to
   * ITr2GrannyAnimationOwner, on the mask's layer, which it adds first, or on the base layer without one (cpp:35-59).
   *
   * @adapted GetDestination's resolved object stands in for Carbon's embedded binding point
   * @param {object|null} [controller] The driving action controller; the linked one by default.
   * @carbon
   */
  Start(controller = this._controller)
  {
    if (!this.animation)
    {
      return;
    }
    const destination = this.GetDestination(controller);
    const owner = destination === null ? null : destination.QueryInterface(ITr2GrannyAnimationOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (owner === null)
    {
      return;
    }
    const ac = owner.GetAnimationController();
    if (ac === null)
    {
      return;
    }
    if (this.mask)
    {
      ac.AddAnimationLayerWithTrackMask(this.mask, this.mask);
    }
    ac.PlayLayerAnimationByName(this.mask ? this.mask : null, this.animation, this.playAction === PlayAction.PLAY, Math.max(this.loops, 0), this.delay, this.speed, false);
  }

  /**
   * Clears the mask's layer, or the base layer without one, or ends its animation after the current one, on the
   * destination's animation controller when the destination casts to ITr2GrannyAnimationOwner (cpp:61-95).
   *
   * @adapted GetDestination's resolved object stands in for Carbon's embedded binding point
   * @param {object|null} [controller] The driving action controller; the linked one by default.
   * @carbon
   */
  Stop(controller = this._controller)
  {
    if (!this.animation)
    {
      return;
    }
    const destination = this.GetDestination(controller);
    const owner = destination === null ? null : destination.QueryInterface(ITr2GrannyAnimationOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (owner === null)
    {
      return;
    }
    const ac = owner.GetAnimationController();
    if (ac === null)
    {
      return;
    }
    const layer = ac.GetAnimationLayer(this.mask ? this.mask : null);
    if (!layer)
    {
      return;
    }
    switch (this.stopAction)
    {
      case StopAction.STOP:
        layer.ClearAnimations();
        break;
      case StopAction.ENQUEUE_STOP:
        layer.EndAnimation();
        break;
      default:
        break;
    }
  }

  /**
   * Relinks after authored destination changes.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (this._controller && !this.HasDelayedBinding()
      && (IsMatch(propertyName, "destinationType") || IsMatch(propertyName, "path") || IsMatch(propertyName, "attribute")
        || IsMatch(propertyName, "destination") || IsMatch(propertyName, "delayBinding")))
    {
      this.LinkDestination(this._controller);
    }
    return true;
  }

  /**
   * Resolves and caches the destination object, returning it.
   *
   * @adapted stores the JavaScript resolved object instead of the native embedded
   *   binding. OWNER also retains this adapter's resolution rather than unlinking.
   * @param {object|null} [controller] The controller whose binding roots resolve the path; the linked one by default.
   * @returns {object|null} The resolved destination, or null.
   * @carbon
   */
  LinkDestination(controller = this._controller)
  {
    this._resolvedDestination = this.ResolveDestination(controller);
    return this._resolvedDestination;
  }

  /**
   * Gets the object whose animation controller is driven: the controller owner
   * for destinationType OWNER, otherwise the cached resolved destination,
   * re-resolved when it is missing or binding is delayed.
   *
   * @adapted preserves lazy resolution and explicit controller selection; native
   *   GetDestination only observes its linked controller or cached child.
   * @param {object|null} [controller] The controller whose owner, or binding roots, give the destination; the linked one
   *   by default.
   * @returns {object|null} The destination, or null.
   */
  GetDestination(controller = this._controller)
  {
    if (this.destinationType === DestinationType.OWNER)
    {
      return controller !== null ? controller.GetOwner() : null;
    }
    if (!this._resolvedDestination || this.HasDelayedBinding())
    {
      return this.LinkDestination(controller);
    }
    return this._resolvedDestination;
  }

  /**
   * Reports whether a nonempty binding path defers destination resolution.
   *
   * @implemented
   * @returns {boolean} Whether delayBinding is set and a path is authored.
   * @carbon
   */
  HasDelayedBinding()
  {
    return this.delayBinding && this.path.length !== 0;
  }

  /**
   * Checks whether a destination is reachable; destinationType OWNER is always
   * considered valid.
   *
   * @adapted the legacy method may resolve the child; the native READ property
   *   above observes only the cached destination and never triggers binding.
   * @returns {boolean} True for destinationType OWNER, otherwise whether a destination resolves.
   * @carbon
   */
  IsBindingValid()
  {
    if (this.destinationType === DestinationType.OWNER)
    {
      return true;
    }
    return !!this.GetDestination();
  }

  /**
   * Alias for IsBindingValid, kept for callers using Carbon's destination
   * wording.
   * Custom: retained JavaScript alias; Carbon names this query IsBindingValid.
   *
   * @returns {boolean} The IsBindingValid result.
   */
  IsDestinationValid()
  {
    return this.IsBindingValid();
  }

  /**
   * Resolves the destination from the directly assigned object, otherwise by
   * walking the authored path against the controller's binding roots.
   * Custom: retained JavaScript resolver extracted from the native embedded
   * binding. Direct destination precedence over path is an existing adaptation;
   * a supplied controller must implement its GetBindingPathRoots operation.
   *
   * @param {object|null} controller The controller whose binding roots the path is resolved against.
   * @returns {object|null} The assigned destination, the object the path resolves to, or null.
   */
  ResolveDestination(controller)
  {
    if (this.destination)
    {
      return this.destination;
    }
    if (this.path && controller)
    {
      return Tr2BindingPoint.ResolvePath(this.path, controller.GetBindingPathRoots());
    }
    return null;
  }

  /**
   * Numeric OWNER/CHILD choices exposed for destination selection.
   * @type {Object<string, number>}
   * @carbon
   */
  static DestinationType = DestinationType;

  /**
   * Numeric PLAY/ENQUEUE_PLAY choices exposed for playback selection.
   * @type {Object<string, number>}
   * @carbon
   */
  static PlayAction = PlayAction;

  /**
   * Numeric STOP/ENQUEUE_STOP/NONE choices exposed for stopping behavior.
   * @type {Object<string, number>}
   * @carbon
   */
  static StopAction = StopAction;

}

// Native exposure ends at this concrete table (Tr2ActionPlayMeshAnimation_Blue.cpp:33-35,80).
