import { IRoot } from "../IRoot.js";
// Source: blueexposure/include/INotify.h:16-39
//
// One method. Carbon's own comment states the calling rule precisely, and it is
// worth keeping because it is what separates this from an event system:
//
//   "Called when a member of an instance is modified. Usually it's Python or
//    Jennifer which calls this function. This function is only called for
//    members that are flagged with Be::NOTIFY in the members mapping."
//
// So it fires when something OUTSIDE the object edits a mapped member - a tool,
// a reader, a script - and the object then sorts itself out. It is not a
// broadcast and it has one implementor per class: no listener is told.
// The exposure gate above is not universal: explicit callers such as Copier
// have their own selection rules. Keep those rules at the calling site.
//
// A reader calls this OR IInitialize, never both: DictReader.cpp:164-169 casts
// for each and, finding IInitialize, nulls the notify pointer with the comment
// "If IInitialize is provided, don't do individual notifications."

import { meta } from "#schema";
import { exposure as be } from "#be";

/** `INotify` - a mapped member of this instance was modified from outside. */
export class INotify extends IRoot
{
  /**
   * `OnModified` - a Be::NOTIFY member changed; re-derive whatever depended on
   * it. Editor settlement retains dirty state when this returns false.
   *
   * @abstract
   * @param {string|string[]|null} _propertyName The changed member's name in JavaScript.
   * @returns {boolean} False to halt the caller.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_propertyName) {}
}

meta.decorateMethod(INotify, "_OnNotifyMember", meta.abstract);

be.interface("INotify")(INotify);


/**
 * `IsMatch` - whether the modified member is the one named.
 *
 * Carbon has nine overloads of this (INotify.h:42-83) and they all do one
 * thing: compare the `Be::Var*` against the ADDRESS of a member, taking the
 * inner member for smart pointers and strings so the wrapper's address is never
 * compared by mistake. The overloads exist only to reach that inner member for
 * each wrapper type.
 *
 * @impl.reason C++ compares member addresses; JavaScript has no address to
 * take, so the port identifies the member by NAME instead of a pointer.
 * That collapses all nine overloads into one comparison and removes the trap
 * the overloads exist to prevent, since a name has no wrapper to look past.
 *
 * @param {string|null} propertyName The argument `OnModified` received.
 * @param {string} name The member being tested for.
 * @returns {boolean} True when that member is the one that changed.
 */
export function IsMatch(propertyName, name)
{
  return propertyName === name;
}
