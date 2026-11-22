// Source: blue/src/AllReferences.h:8-60
// Source: blue/src/AllReferences.cpp:20-313
// Source: blue/src/AllReferences_Blue.cpp:7-52
//
// An index of everything reachable from one root, built a time slice at a time. Update walks the graph with a stack
// kept across calls and stops at its deadline. Each object it reaches is recorded under every interface its class
// maps, and each child under every place that holds it, stamped with the pass's generation. When a pass ends it swaps
// the by-interface table in, then cleans, also a slice at a time: a reference the pass did not stamp is dropped, and
// an object with none left is forgotten. GetReferences and FindInterface answer from the last finished pass.
//
// Lists. Carbon's list is an object of its own, held by an attribute and holding its items by index, so its tuples
// name the list as an item's parent. JavaScript holds a list as a member's array, which CjsGraph.enumerateChildren
// gives with each item; the index keeps Carbon's two steps by recording the array under its owner's member, then the
// item under the array, as FindRoute's steps do. An array is not an object of the graph: it is not walked, has no
// interfaces, and is recorded only while it holds an item.
//
// Lifetime. Carbon Locks each object it records and Unlocks it when it forgets it, so the index keeps what it lists
// alive. IRoot's Lock and Unlock are not supported here (garbage collection has no count to add to), so they are not
// called; the index's own Map keys and stack hold the objects strongly instead, until a clean forgets them or
// SetRoot(null) clears the index.
//
// NOTE ON DECORATORS: this folder cannot use `@` syntax (see CcpTime.js), so the declarations are made imperatively
// at the bottom of the file.
import { exposure as be } from "#be";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { IRoot } from "../exposure/IRoot.js";
import { AllReferencesReference } from "./AllReferencesReference.js";
import { AllReferencesReferences } from "./AllReferencesReferences.js";
import { BlueOS } from "./BlueOS.js";

/** Carbon's two-argument EnumerateChildren passes no filter (Find.h:140-147): every row. */
const ACCEPT_EVERY_ROW = () => true;

/**
 * `AllReferences` - maintains reference information (attributes, list indices) between the objects reachable from
 * one root (AllReferences_Blue.cpp:11).
 *
 * Carbon: AllReferences (blue/src/AllReferences.h:8-58)
 */
export class AllReferences extends IRoot
{
  /**
   * Carbon's private `AllReferences::Reference` (AllReferences.h:23-35).
   *
   * @carbon
   */
  static Reference = AllReferencesReference;

  /**
   * Carbon's private `AllReferences::References` (AllReferences.h:37-42).
   *
   * @carbon
   */
  static References = AllReferencesReferences;

  /**
   * `m_root`: the object every query is relative to.
   *
   * @carbon
   * @type {?object}
   */
  _root = null;

  /**
   * `m_stack`: objects found but not yet walked, kept across Update calls.
   *
   * @carbon
   * @type {object[]}
   */
  _stack = [];

  /**
   * `m_newByType`: the pass in progress, objects by interface name.
   *
   * @carbon
   * @adapted keyed by the IID's name, which our interface tables hold, where Carbon keys by the IID's hash.
   * @type {Map<string, object[]>}
   */
  _newByType = new Map();

  /**
   * `m_currentByType`: the last finished pass, objects by interface name.
   *
   * @carbon
   * @adapted keyed by the IID's name, as `_newByType` is.
   * @type {Map<string, object[]>}
   */
  _currentByType = new Map();

  /**
   * `m_references`: every recorded object, with the places that hold it.
   *
   * @carbon
   * @type {Map<object, AllReferencesReferences>}
   */
  _references = new Map();

  /**
   * `m_clearReferencesIt`: the clean's position in `_references`, kept across Update calls.
   *
   * @carbon
   * @adapted a JavaScript iterator cannot be read without advancing it, so Carbon's one iterator is this Map iterator
   *   and `_clearReferencesAt`, the entry it points at.
   * @type {?Iterator<Array<*>>}
   */
  _clearReferencesIt = null;

  /**
   * The entry `_clearReferencesIt` points at: the half of Carbon's `m_clearReferencesIt` that is dereferenced and
   * compared with `end`. Ours, with that field.
   *
   * @type {?IteratorResult<Array<*>>}
   */
  _clearReferencesAt = null;

  /**
   * `m_generation`: the pass in progress; starts at 1.
   *
   * @carbon
   * @type {number}
   */
  _generation = 1;

  /**
   * `m_cleaningReferences`: a pass has finished walking and is cleaning.
   *
   * @carbon
   * @type {boolean}
   */
  _cleaningReferences = false;

  /**
   * `~AllReferences` (AllReferences.cpp:20-23): lets go of the root and everything recorded.
   *
   * Carbon: ~AllReferences (blue/src/AllReferences.cpp:20-23).
   * @implemented
   */
  _Destructor()
  {
    this.SetRoot(null);
  }

  /**
   * `Update` (AllReferences.cpp:25-131): one time slice of a pass. It walks from the stack until the stack is empty
   * or the deadline passes, then swaps the by-interface table in and cleans until the clean is done or the deadline
   * passes. Users call it in a loop until it returns true.
   *
   * @adapted the clock is Blue's host monotonic clock, `BlueOS.monotonic()`, in milliseconds, where Carbon counts
   *   `CcpGetTimestamp()` ticks; `GetRootObject` is the object itself and Lock is not supported, so neither is called.
   *   A list item is recorded under its array, and the array under its owner's member (head comment).
   * @param {number} sec The most time, in seconds, this call may run; a C++ float.
   * @returns {boolean} True when a new generation of references is available; false while the pass is unfinished.
   */
  Update(sec)
  {
    if (!this._root)
    {
      return true;
    }

    const startTime = BlueOS.monotonic();
    const endTime = startTime + Math.fround(sec) * 1000;

    if (this._stack.length === 0 && !this._cleaningReferences)
    {
      this._stack.push(this._root);
    }

    // Carbon's per-child lambda (AllReferences.cpp:61-121), made once per call rather than per object. `walk` is
    // false for an array, which is not an object of the graph and is not pushed.
    const reference = new AllReferencesReference();
    let obj = null;
    const onChild = (parent, child, entry, index, walk) =>
    {
      // child = child->GetRootObject(): the object itself here.
      reference.parent = parent;
      reference.generation = this._generation;
      if (entry)
      {
        reference.isAttribute = true;
        reference.attr = entry;
        reference.index = 0;
      }
      else
      {
        reference.isAttribute = false;
        reference.attr = null;
        reference.index = index;
      }

      // m_references[child] default-constructs a missing record.
      let refs = this._references.get(child);
      if (refs === undefined)
      {
        refs = new AllReferencesReferences();
        this._references.set(child, refs);
      }

      if (!refs.first.parent)
      {
        // child->Lock() is not called: IRoot.Lock is not supported; this Map's key holds the child (head comment).
        refs.first.Copy(reference);
        refs.generation = this._generation;
        if (walk && child !== this._root)
        {
          this._stack.push(child);
        }
      }
      else
      {
        if (refs.generation !== this._generation)
        {
          refs.generation = this._generation;
          if (walk && child !== this._root)
          {
            this._stack.push(child);
          }
        }
        if (refs.first.NotEquals(reference))
        {
          const rest = refs.rest;
          let found = 0;
          while (found < rest.length && rest[found].NotEquals(reference)) found++;
          if (found === rest.length)
          {
            rest.push(new AllReferencesReference().Copy(reference));
          }
          else
          {
            rest[found].generation = this._generation;
          }
        }
        else
        {
          refs.first.generation = this._generation;
        }
      }
    };
    const onAttribute = (child, _type, entry) => onChild(obj, child, entry, 0, true);
    const onItem = (child, index, entry, collection) =>
    {
      onChild(obj, collection, entry, 0, false);
      onChild(collection, child, null, index, true);
    };

    while (this._stack.length !== 0)
    {
      if (BlueOS.monotonic() > endTime)
      {
        return false;
      }
      obj = this._stack.pop();

      // Carbon quirk, reproduced (bug, AllReferences.cpp:52-58): the loop walks the parent classes (`other`) but
      // reads the object's own class's `mInterfaceTable` every time, so the object is recorded under its own class's
      // interfaces once per class in its exposure chain, and never under an interface only a parent maps.
      const type = ClassInfo.exposeToBlue(obj.constructor);
      for (let other = type; other; other = other.parentClassInfo)
      {
        for (const iid of type.interfaceTable)
        {
          let objects = this._newByType.get(iid);
          if (objects === undefined)
          {
            objects = [];
            this._newByType.set(iid, objects);
          }
          objects.push(obj);
        }
      }

      CjsGraph.enumerateChildren(obj, onAttribute, onItem, onItem, ACCEPT_EVERY_ROW);
    }
    obj = null;

    if (!this._cleaningReferences)
    {
      const swap = this._newByType;
      this._newByType = this._currentByType;
      this._currentByType = swap;
      for (const objects of this._newByType.values())
      {
        objects.length = 0;
      }
      this._clearReferencesIt = this._references.entries();
      this._clearReferencesAt = this._clearReferencesIt.next();
      this._cleaningReferences = true;
    }

    if (!this._CleanReferences(endTime))
    {
      return false;
    }
    this._cleaningReferences = false;
    ++this._generation;

    return true;
  }

  /**
   * `GetReferences` (AllReferences.cpp:173-209): every place, from the last finished pass, that holds an object.
   * Each is `[parent, type, index]`: type 0 is an attribute, named by its member's name; type 1 is a list or dict
   * item, with its index or key. While a clean runs, references it has not re-stamped are left out.
   *
   * Carbon quirk, reproduced: a dict item is type 1, as a list item is (AllReferences.cpp:188), although the
   * exposure's documentation gives dicts 2 (AllReferences_Blue.cpp:24-26).
   *
   * @adapted Carbon returns a Python list of tuples; this returns an array of three-element arrays. A list or dict
   *   item's parent is the array or Map that holds it, as Carbon's is the list object.
   * @param {object} obj The object held.
   * @returns {Array<Array<*>>} Its references; empty for an object not recorded.
   */
  GetReferences(obj)
  {
    const found = this._references.get(obj);

    const result = [];

    const AddRef = rec =>
    {
      if (rec.isAttribute)
      {
        result.push([ rec.parent, 0, rec.attr.name ]);
      }
      else
      {
        result.push([ rec.parent, 1, rec.index ]);
      }
    };

    if (found !== undefined && !this._IsOutdated__References(found))
    {
      AddRef(found.first);
      for (const rec of found.rest)
      {
        if (!this._IsOutdated(rec))
        {
          AddRef(rec);
        }
      }
    }
    return result;
  }

  /**
   * `FindInterface` (AllReferences.cpp:211-239): every object from the last finished pass at or below `obj` that maps
   * the interface. From the root it is the recorded list as it stands, an object once per class in its exposure
   * chain (the quirk in Update); from any other object it is each recorded object with a route up to `obj`, once.
   *
   * @adapted the interface is matched by name, where Carbon hashes `Be::IID( iidName )`.
   * @param {object} obj The object to search below.
   * @param {string} iidName The interface's name.
   * @returns {object[]} The objects found.
   */
  FindInterface(obj, iidName)
  {
    const result = [];
    const found = this._currentByType.get(iidName);

    if (found !== undefined)
    {
      if (obj === this._root)
      {
        for (const child of found) result.push(child);
      }
      else
      {
        const seen = new Map();
        for (const child of found)
        {
          if (!result.includes(child) && this._HasRoute(obj, child, seen))
          {
            result.push(child);
          }
        }
      }
    }
    return result;
  }

  /**
   * `SetRoot` (AllReferences.cpp:241-261): sets the root for every query and drops everything recorded, so the
   * update cycle starts again. Setting the current root changes nothing.
   *
   * Carbon defect, reproduced: a clean in progress is not stopped (`m_cleaningReferences` and the iterator stay), so
   * the next Update finishes that clean over the emptied table before a new pass starts. In C++ the iterator is
   * invalidated by the `clear`; a JavaScript Map iterator ends instead.
   *
   * @adapted `GetRootObject` is the object itself, and Unlock is not supported, so neither is called; clearing the
   *   Map releases what the index held (head comment).
   * @param {?object} root The new root, or null.
   * @returns {void}
   */
  SetRoot(root)
  {
    if (root === this._root)
    {
      return;
    }
    this._root = root;
    this._newByType.clear();
    this._currentByType.clear();
    this._stack.length = 0;
    // Carbon Unlocks every recorded object here (AllReferences.cpp:255-258).
    this._references.clear();
    this._generation = 1;
  }

  /**
   * `GetRoot` (AllReferences.cpp:263-266).
   *
   * @implemented
   * @returns {?object} The root.
   */
  GetRoot()
  {
    return this._root;
  }

  /**
   * `CleanReferences` (AllReferences.cpp:133-171): drops every reference the pass did not stamp, from the clean's
   * position on, checking the clock every 100 entries. An object with no reference left is forgotten; one whose
   * first reference went takes its last other one as its first.
   *
   * @adapted Unlock is not supported and is not called; deleting the entry releases the object (head comment).
   * @param {number} endTime The deadline, in `BlueOS.monotonic()` milliseconds.
   * @returns {boolean} True when the clean is done; false at the deadline.
   */
  _CleanReferences(endTime)
  {
    let count = 0;
    while (!this._clearReferencesAt.done)
    {
      if (++count === 100)
      {
        if (BlueOS.monotonic() > endTime)
        {
          return false;
        }
        count = 0;
      }
      const [ object, refs ] = this._clearReferencesAt.value;
      const generation = this._generation;

      // remove_if, in place.
      const rest = refs.rest;
      let kept = 0;
      for (let i = 0; i < rest.length; i++)
      {
        if (rest[i].generation === generation) rest[kept++] = rest[i];
      }
      rest.length = kept;

      if (refs.first.generation !== generation)
      {
        if (rest.length === 0)
        {
          this._references.delete(object);
          this._clearReferencesAt = this._clearReferencesIt.next();
          continue;
        }
        else
        {
          refs.first.Copy(rest[rest.length - 1]);
          rest.pop();
        }
      }
      this._clearReferencesAt = this._clearReferencesIt.next();
    }
    return true;
  }

  /**
   * `HasRoute` (AllReferences.cpp:268-303): whether `to` is `from` or has a recorded holder that has a route to
   * `from`, memoised in `hasRoute`.
   *
   * Fixes CE-243: Carbon memoises an object only once its answer is known, so a recorded cycle not passing through
   * `from` recurses until the stack runs out; ours keeps the objects on the current path in `path`, answers false
   * for one met again, and memoises a false answer only when no such object decided it.
   *
   * @adapted the `path` record (CE-243).
   * @param {object} from The object searched below.
   * @param {object} to The object tested.
   * @param {Map<object, boolean>} hasRoute Answers so far.
   * @param {{objects: Set<object>, cycles: number}} [path] The objects being tested, and how many times one was met
   *   again.
   * @returns {boolean} True when there is a route.
   */
  _HasRoute(from, to, hasRoute, path = { objects: new Set(), cycles: 0 }) // alloc: one record per top-level query
  {
    if (from === to)
    {
      return true;
    }
    const seen = hasRoute.get(to);
    if (seen !== undefined)
    {
      return seen;
    }
    if (path.objects.has(to))
    {
      path.cycles++;
      return false;
    }

    const found = this._references.get(to);
    if (found === undefined || this._IsOutdated__References(found))
    {
      hasRoute.set(to, false);
      return false;
    }

    const cycles = path.cycles;
    path.objects.add(to);
    let result = this._HasRoute(from, found.first.parent, hasRoute, path);
    for (let i = 0; !result && i < found.rest.length; i++)
    {
      const ref = found.rest[i];
      result = !this._IsOutdated(ref) && this._HasRoute(from, ref.parent, hasRoute, path);
    }
    path.objects.delete(to);

    // A false answer that met an object already on the path may be true by another route; it is not kept.
    if (result || path.cycles === cycles) hasRoute.set(to, result);
    return result;
  }

  /**
   * `IsOutdated( const Reference& )` (AllReferences.cpp:305-308): a reference the running clean has not seen
   * re-stamped.
   *
   * @implemented
   * @param {AllReferencesReference} ref The reference.
   * @returns {boolean} True while a clean runs and the reference is from an older pass.
   */
  _IsOutdated(ref)
  {
    return this._cleaningReferences && ref.generation !== this._generation;
  }

  /**
   * `IsOutdated( const References& )` (AllReferences.cpp:310-313): an object the running clean has not seen
   * re-stamped.
   *
   * @implemented
   * @param {AllReferencesReferences} refs The object's references.
   * @returns {boolean} True while a clean runs and the object is from an older pass.
   */
  _IsOutdated__References(refs)
  {
    return this._cleaningReferences && refs.generation !== this._generation;
  }
}

// AllReferences_Blue.cpp:9-52: its own table maps no interface beyond IRoot and the class.
be.define({
  name: "AllReferences",
  // AllReferences.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.METHOD, "Update", be.WRAP ],
    [ be.METHOD, "GetReferences", be.WRAP ],
    [ be.METHOD, "FindInterface", be.WRAP ],
    [ be.METHOD, "SetRoot", be.WRAP ],
    [ be.METHOD, "GetRoot", be.WRAP ]
  ]
})(AllReferences);
