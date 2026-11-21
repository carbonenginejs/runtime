// Source: blueexposure/include/BlueMemberIterator.h:18-57 (BlueMemberIterator)
// Source: blueexposure/BlueMemberIterator.cpp:18-222
import { EDITFLAGS } from "../consts/blue.js";
import { beMapMemberOffset } from "./blueUtil.js";
import { ClassInfo } from "./ClassInfo.js";

/**
 * Iterates over the persisted members of a Blue class: the class's own member table, then each exposure parent's,
 * as Carbon's writers and copier walk them. Every row is visited, a name the chain repeats included.
 *
 * Carbon: BlueMemberIterator (blueexposure/include/BlueMemberIterator.h:18-57)
 *
 * @adapted `mEntry` is an index into `mType.memberTable`, where Carbon steps a pointer to the table's null-named end;
 *   `mOffs` goes, since JavaScript has no offsets. The rows walked are those of `allowedOrigins` (ours; Carbon's rows
 *   alone by default), as every walk of ours picks rows by origin.
 */
export class BlueMemberIterator
{
  /**
   * Carbon: BlueMemberIterator(IRoot* object = 0) (blueexposure/BlueMemberIterator.cpp:18-33).
   *
   * @adapted `allowedOrigins` is ours: which rows the walk visits, of `ClassInfo.Origin`.
   * @param {?object} [object=null] The object whose members are walked.
   * @param {string[]} [allowedOrigins=ClassInfo.blueOrigins] The rows visited, by origin.
   */
  constructor(object = null, allowedOrigins = ClassInfo.blueOrigins)
  {
    this._allowedOrigins = allowedOrigins;
    if (object !== null) this.Reset__Object(object);
  }

  /**
   * `mPersist_only`: always true; Carbon sets it in both constructors and it is const (:19, :36).
   *
   * @type {boolean}
   */
  _persist_only = true;

  /**
   * `mRead`: always false (:20, :37), so a member is interesting when it has PERSIST.
   *
   * @type {boolean}
   */
  _read = false;

  /**
   * `mObject`: the object walked, or null for a walk of a class.
   *
   * @type {?object}
   */
  _object = null;

  /**
   * `mType`: the class whose table the walk is in.
   *
   * @type {?ClassInfo}
   */
  _type = null;

  /**
   * `mEntry`, as the row's index in `_type.memberTable`; -1 at the end (Carbon's null `mEntry`).
   *
   * @type {number}
   */
  _entry = -1;

  /**
   * Ours: the rows visited, by origin.
   *
   * @type {string[]}
   */
  _allowedOrigins = ClassInfo.blueOrigins;

  /**
   * Carbon: BlueMemberIterator(const Be::ClassInfo* clsInfo) (blueexposure/BlueMemberIterator.cpp:35-42): a walk of a
   * class, with no object.
   *
   * @implemented
   * @param {ClassInfo} clsInfo The class.
   * @param {string[]} [allowedOrigins=ClassInfo.blueOrigins] The rows visited, by origin (ours).
   * @returns {BlueMemberIterator} The iterator, at the class's first persisted member.
   */
  static create__ClassInfo(clsInfo, allowedOrigins = ClassInfo.blueOrigins)
  {
    const iterator = new BlueMemberIterator(null, allowedOrigins);
    iterator._type = clsInfo;
    iterator.Reset();
    return iterator;
  }

  /**
   * Carbon: BlueMemberIterator(const BlueMemberIterator &other) (blueexposure/BlueMemberIterator.cpp:44-49).
   *
   * @implemented
   * @param {BlueMemberIterator} other The iterator copied.
   * @returns {BlueMemberIterator} A copy at the same row.
   */
  static create__Other(other)
  {
    const iterator = new BlueMemberIterator(null, other._allowedOrigins);
    iterator.Copy(other);
    return iterator;
  }

  /**
   * Re-points the iterator at another object and resets it, so a walk that recurses keeps one iterator per depth and
   * allocates none per object.
   *
   * @adapted Carbon constructs a new iterator on the stack for each object (IRootWriter.cpp:37); JavaScript would
   *   allocate one per object written.
   * @param {object} object The object whose members are walked.
   * @returns {boolean} Whether it stands on a member.
   */
  Reset__Object(object)
  {
    this._object = object;
    this._type = ClassInfo.ready(ClassInfo.exposeToBlue(object.constructor));
    return this.Reset();
  }

  /**
   * Carbon: BlueMemberIterator::Eof (blueexposure/BlueMemberIterator.cpp:53-56).
   *
   * @implemented
   * @returns {boolean} Whether the walk has ended.
   */
  Eof()
  {
    return this._entry < 0;
  }

  /**
   * Carbon: BlueMemberIterator::Reset (blueexposure/BlueMemberIterator.cpp:59-74): back to the first interesting
   * member of `mType`.
   *
   * quirk After a walk `mType` is the last parent visited, so Reset restarts there, not at the object's class
   *   (BlueMemberIterator.cpp:62 against :112-114); reproduced. `Reset__Object` starts from the object's class.
   *
   * @implemented
   * @returns {boolean} Whether it stands on a member.
   */
  Reset()
  {
    this._entry = 0;
    if (this._type.memberTable.length === 0 && !this._NextParent()) return false;
    if (!this._IsInteresting()) return this.Next();
    return true;
  }

  /**
   * Carbon: BlueMemberIterator::Type (blueexposure/BlueMemberIterator.cpp:219-222).
   *
   * @implemented
   * @returns {?ClassInfo} The class whose table the current row is in.
   */
  Type()
  {
    return this._type;
  }

  /**
   * Carbon: BlueMemberIterator::Entry (blueexposure/BlueMemberIterator.cpp:180-183).
   *
   * @implemented
   * @returns {?import("./VarEntry.js").VarEntry} The current row, or null at the end.
   */
  Entry()
  {
    return this._entry < 0 ? null : this._type.memberTable[this._entry];
  }

  /**
   * Carbon: BlueMemberIterator::Var (blueexposure/BlueMemberIterator.cpp:209-217): the current member of the given
   * object, else of the iterator's own; null when there is neither.
   *
   * @adapted Returns the holder `beMapMemberOffset` gives; the value is `holder[Entry().slot]`.
   * @param {?object} [object=null] The object, or null for the iterator's.
   * @returns {*} The member's holder, or null.
   */
  Var(object = null)
  {
    if (object === null && this._object === null) return null;
    return beMapMemberOffset(object ?? this._object, this.Entry());
  }

  /**
   * Carbon: BlueMemberIterator::Next (blueexposure/BlueMemberIterator.cpp:77-96): moves `n` interesting members on.
   *
   * @implemented
   * @param {number} [n=1] How many members.
   * @returns {boolean} False at the end.
   */
  Next(n = 1)
  {
    if (this.Eof()) return false;

    for (let i = 0; i < n; i++)
    {
      do
      {
        this._entry++;
        if (this._entry >= this._type.memberTable.length && !this._NextParent()) return false;
      } while (!this._IsInteresting());
    }

    return true;
  }

  /**
   * Carbon: BlueMemberIterator::NextParent (blueexposure/BlueMemberIterator.cpp:100-118): the next exposure parent
   * with a member, or the end.
   *
   * @implemented
   * @returns {boolean} False at the end.
   */
  _NextParent()
  {
    do
    {
      const parentType = this._type.parentClassInfo;
      if (parentType === null)
      {
        this._entry = -1;
        return false;
      }
      this._type = parentType;
      this._entry = 0;
    } while (this._type.memberTable.length === 0);

    return true;
  }

  /**
   * Carbon: BlueMemberIterator::SkipEquals (blueexposure/BlueMemberIterator.cpp:121-140): skips the members equal to
   * the same member of `def`.
   *
   * @implemented
   * @param {?object} def The object compared against, a spare of the class.
   * @returns {number} How many members were skipped.
   */
  SkipEquals(def)
  {
    if (def === null) return 0;

    let skipcount = 0;
    while (!this.Eof())
    {
      if (!this._IsEqual(def)) break;
      skipcount++;
      this.Next();
    }

    return skipcount;
  }

  /**
   * Carbon: BlueMemberIterator::IsEqual (blueexposure/BlueMemberIterator.cpp:143-148): the row's variable compares
   * the iterator's member with the other object's.
   *
   * @adapted Takes the other object and compares the two values, where Carbon takes its member's `Var*`.
   * @param {object} other The object compared against.
   * @returns {boolean} Whether they are equal.
   */
  _IsEqual(other)
  {
    const entry = this.Entry(), slot = entry.slot;
    return entry.variable.AreEqual(entry, this.Var()[slot], beMapMemberOffset(other, entry)[slot]);
  }

  /**
   * Carbon: BlueMemberIterator::IsInteresting (blueexposure/BlueMemberIterator.cpp:151-176): with `mPersist_only`
   * and not `mRead`, a member with PERSIST.
   *
   * @adapted Also a row of an allowed origin (ours).
   * @returns {boolean} Whether the current row is visited.
   */
  _IsInteresting()
  {
    const entry = this._type.memberTable[this._entry];
    if (!this._allowedOrigins.includes(entry.origin)) return false;
    if (!this._persist_only) return true;
    // A row of ours carries its flags in the graph's word too, as entriesWithOurs reads them (ClassInfo.js).
    const flags = entry.origin === ClassInfo.Origin.BLUE ? entry.editFlags : entry.editFlags | entry.flags;
    if (this._read) return (flags & (EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST)) !== 0;
    return (flags & EDITFLAGS.PERSIST) !== 0;
  }

  /**
   * Carbon: BlueMemberIterator::operator= (blueexposure/BlueMemberIterator.cpp:200-207).
   *
   * @renamed operator= JavaScript has no operator overloading.
   * @param {BlueMemberIterator} other The iterator copied.
   * @returns {BlueMemberIterator} This iterator.
   */
  Copy(other)
  {
    this._object = other._object;
    this._type = other._type;
    this._entry = other._entry;
    return this;
  }

  /** Stable class identity. */
  static className = "BlueMemberIterator";
}
