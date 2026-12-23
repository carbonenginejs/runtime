// Source: trinity/trinity/Controllers/ITr2ControllerOwner.h
//
// THIS FILE WAS `export {};` UNTIL 2026-09-05, and that is worth recording. It
// existed, it was re-exported from the barrel, and it was listed in
// `src/trinity/generated/summary.json` - so every file-level inventory reported
// this interface as ported while it declared nothing at all. A file existing
// is not evidence that a header was ported.
//
// The cost was 50 call sites that hedged the METHOD as well as the receiver,
// against a contract that had been named but never written.
//
// EVERY METHOD HERE HAS A DEFAULT BODY IN CARBON. Not one is pure virtual,
// which makes this a drop-in: an owner that does not care about controllers
// inherits six harmless defaults, and a caller can simply call.
//
// TWO SIGNATURES ARE ADAPTED, both following adaptations this runtime already
// made in the concrete classes:
//
// - `GetControllerValueByName` is `bool( const char*, float& )` in Carbon. The
//   bool-plus-out-param pair collapses to value-or-null, as
//   `EveChildContainer.js` already does, so the default returns null where
//   Carbon returns false.
// - `GetBindingRoots` defaults to `variables["Owner"] = GetRootObject()`.
//   `GetRootObject` is Blue's reference-counted object root, which a
//   garbage-collected runtime does not have, so the default is `out.Owner =
//   this` - the same thing once the indirection is gone.

import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";


/** Contract for an object that owns controllers and answers their variables. */
export class ITr2ControllerOwner extends IRoot
{

  /**
   * Sets one named controller variable on every controller this object owns.
   *
   * @implemented
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   */
  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Reads one named controller variable.
   *
   * @adapted no reference out-parameters: Carbon's bool and float& pair is the value, or null.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   */
  GetControllerValueByName(_name)
  {
    return null;
  }

  /**
   * Delivers one named controller event.
   *
   * @implemented
   * @param {string} _name The event's name.
   * @carbon
   */
  HandleControllerEvent(_name)
  {
  }

  /**
   * Starts every controller this object owns.
   *
   * @implemented
   * @carbon
   */
  StartControllers()
  {
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted the unordered_map is a plain object, also returned; one object identity, so `this` is the root object.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   */
  GetBindingRoots(out)
  {
    out.Owner = this;

    return out;
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   */
  AddController(_controller)
  {
  }
}



be.interface({
  name: "ITr2ControllerOwner",
  inherit: [ IRoot ]
})(ITr2ControllerOwner);
