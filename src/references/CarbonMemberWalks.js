// Carbon's walks of a class's member rows, ported line for line as references. The library never imports this file;
// tests do, to check ClassInfo.GetEntries and GetEntry against each walk (scripts/lib/unshipped-source.js).
//
// Each function takes a class record (`ClassInfo`) where Carbon takes `obj->ClassType()` or a `ClassInfo*`, and
// gives the rows the walk acts on, in the order it visits them, or the row a search finds. What Carbon then does with
// a row's value (writes it, copies it, wraps it for Python) is left out: these are the row selections only.
//
// Carbon's `type->mMemberTable` is the class's own rows; ours also holds rows Carbon does not have (BLUE_IMPOSTER,
// CJS), so `MemberTable` keeps the BLUE rows, in declaration order. The table's end row (`mName` null, `mType`
// INVALID) is the end of the array. `entry->mGetProperty` is `getProperty`, set on a MAP_PROPERTY* row only.

import { EDITFLAGS, VARTYPE } from "#consts/blue";

/**
 * Carbon's `type->mMemberTable` of a record: its BLUE rows, in declaration order.
 *
 * @param {object} type The class record.
 * @returns {object[]} The rows.
 */
export function MemberTable(type)
{
  return type.memberTable.filter(entry => entry.origin === "BLUE");
}

/**
 * Carbon: BlueMemberIterator (blueexposure/BlueMemberIterator.cpp:18-176). Both constructors set `mPersist_only`
 * true and `mRead` false (:18-42), so `IsInteresting` keeps the PERSIST rows (:151-176).
 */
export class BlueMemberIterator
{
  /**
   * Carbon: BlueMemberIterator::BlueMemberIterator( const Be::ClassInfo* clsInfo ) (BlueMemberIterator.cpp:34-41).
   *
   * @param {object} clsInfo The class record.
   */
  constructor(clsInfo)
  {
    this.mPersist_only = true;
    this.mRead = false;
    this.mType = clsInfo;
    this.mTable = null;
    this.mEntry = 0;
    this.Reset();
  }

  /**
   * Carbon: BlueMemberIterator::Eof (BlueMemberIterator.cpp:52-55).
   *
   * @returns {boolean} True when the walk has no table left, that is, it has passed the last row.
   */
  Eof()
  {
    return this.mTable === null;
  }

  /**
   * The current row, `mEntry`.
   *
   * @returns {object} The row at `mEntry` in the current table.
   */
  Entry()
  {
    return this.mTable[this.mEntry];
  }

  /**
   * Carbon: BlueMemberIterator::Reset (BlueMemberIterator.cpp:58-72).
   *
   * Restarts the walk at the first interesting row of the starting class or its parents.
   *
   * @returns {boolean} True when the walk stands on an interesting row, false when it has reached the end.
   */
  Reset()
  {
    this.mTable = MemberTable(this.mType);
    this.mEntry = 0;

    if (this.mEntry >= this.mTable.length && !this.NextParent())
    {
      return false;
    }

    if (!this.IsInteresting())
    {
      return this.Next();
    }
    return true;
  }

  /**
   * Carbon: BlueMemberIterator::Next (BlueMemberIterator.cpp:75-95).
   *
   * Moves forward by `n` interesting rows, climbing to the parent class each time a table runs out.
   *
   * @param {number} [n=1] How many interesting rows to move forward.
   * @returns {boolean} True when the walk stands on a row, false when it has reached the end.
   */
  Next(n = 1)
  {
    if (this.Eof())
    {
      return false;
    }

    for (let i = 0; i < n; i++)
    {
      do
      {
        this.mEntry++;
        if (this.mEntry >= this.mTable.length && !this.NextParent())
        {
          return false;
        }
      } while (!this.IsInteresting());
    }

    return true;
  }

  /**
   * Carbon: BlueMemberIterator::NextParent (BlueMemberIterator.cpp:99-117).
   *
   * Moves to the nearest parent class whose table has rows and points at its first row; sets the table to null when
   * no parent is left.
   *
   * @returns {boolean} True when a parent with rows was found, false when the walk has ended.
   */
  NextParent()
  {
    do
    {
      const parentType = this.mType.parentClassInfo;
      if (!parentType)
      {
        this.mTable = null;
        return false;
      }

      this.mType = parentType;
      this.mTable = MemberTable(this.mType);
      this.mEntry = 0;
    } while (this.mEntry >= this.mTable.length);

    return true;
  }

  /**
   * Carbon: BlueMemberIterator::IsInteresting (BlueMemberIterator.cpp:151-176).
   *
   * @returns {boolean} True when the walk keeps every row, or when the current row carries PERSIST (PERSIST or
   *   RPERSIST when reading).
   */
  IsInteresting()
  {
    if (!this.mPersist_only)
    {
      return true;
    }

    if (this.mRead)
    {
      if (this.Entry().editFlags & (EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST))
      {
        return true;
      }
    }
    else
    {
      if (this.Entry().editFlags & EDITFLAGS.PERSIST)
      {
        return true;
      }
    }

    return false;
  }
}

/**
 * The rows a BlueMemberIterator visits, start to end.
 *
 * @param {object} clsInfo The class record.
 * @returns {object[]} The rows.
 */
function Iterate(clsInfo)
{
  const rows = [];
  for (const it = new BlueMemberIterator(clsInfo); !it.Eof(); it.Next()) rows.push(it.Entry());
  return rows;
}

/**
 * W1. Carbon: IRootWriter::WriteMembers (blue/src/IRootWriter.cpp:37-68): `BlueMemberIterator it( instance )`, every
 * row it visits. SkipEquals (:41-44) and the BINARYBLOCK branch (:56-68) act on each row's value.
 *
 * @param {object} type The instance's class record.
 * @returns {object[]} The rows.
 */
export function WriteMembers(type)
{
  return Iterate(type);
}

/**
 * W2. Carbon: BlueClasses::GetPersistedClassesReport (blueexposure/BlueClasses.cpp:618-665): each class's
 * BlueMemberIterator rows; `Eof()` at the start leaves the class out.
 *
 * @param {object} clsInfo The class record.
 * @returns {object[]} The rows.
 */
export function GetPersistedClassesReport(clsInfo)
{
  return Iterate(clsInfo);
}

/**
 * W3. Carbon: IList_Thunk::PyFindByName (blueexposure/BluePythonThunkers.cpp:683-694): the first row the iterator
 * visits named "name" ends the search; it matches when it is not a property (and its value equals, not ported).
 *
 * @param {object} type The element's class record.
 * @returns {?object} The row, or null.
 */
export function PyFindByName(type)
{
  for (const it = new BlueMemberIterator(type); !it.Eof(); it.Next())
  {
    const entry = it.Entry();
    if (entry.name === "name")
    {
      if (!entry.getProperty)
      {
        return entry;
      }
      break;
    }
  }
  return null;
}

/**
 * W4. Carbon: IRootReaderBase::FindEntry (blue/src/IRootReader.cpp:304-321).
 *
 * @param {string} name The name.
 * @param {object} type The class record.
 * @returns {?object} The row, or null.
 */
export function IRootReaderBase_FindEntry(name, type)
{
  for (; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if ((entry.editFlags & EDITFLAGS.PERSIST) && entry.name === name)
      {
        return entry;
      }
    }
  }

  return null;
}

/**
 * W5. Carbon: DictReader::FindEntry (blue/src/DictReader.cpp:687-716).
 *
 * @param {string} name The name.
 * @param {object} type The class record.
 * @param {boolean} persistedAttributesOnly `m_persistedAttributesOnly`, true by default (DictReader.cpp:16).
 * @returns {?object} The row, or null.
 */
export function DictReader_FindEntry(name, type, persistedAttributesOnly)
{
  for (; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (entry.name === name)
      {
        if (persistedAttributesOnly)
        {
          if (entry.editFlags & EDITFLAGS.PERSIST)
          {
            return entry;
          }
        }
        else
        {
          if ((entry.editFlags & EDITFLAGS.PERSIST) || ((entry.editFlags & EDITFLAGS.WRITE) && !entry.getProperty))
          {
            return entry;
          }
        }
      }
    }
  }

  return null;
}

/**
 * W6. Carbon: BlueRttiType::Init, its member loop (blueexposure/BlueClasses.cpp:100-125): the rows pushed into
 * `tmp`, in walk order. `mFullMap.insert` then keeps the first row of each name (:182-188).
 *
 * @param {object} ci The class record.
 * @returns {object[]} The rows.
 */
export function BlueRttiType_Init(ci)
{
  const tmp = [];
  for (let type = ci; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (entry.editFlags & EDITFLAGS.HIDDEN)
        continue;

      tmp.push(entry);
    }
  }
  return tmp;
}

/**
 * W6. Carbon: BlueRttiType::FindAttribute (blueexposure/BlueClasses.cpp:209-218) over the map Init fills: the first
 * row of the name in `tmp` (`unordered_map::insert` keeps the first).
 *
 * @param {object} ci The class record.
 * @param {string} name The name.
 * @returns {?object} The row, or null.
 */
export function BlueRttiType_FindAttribute(ci, name)
{
  const map = new Map();
  for (const entry of BlueRttiType_Init(ci)) if (!map.has(entry.name)) map.set(entry.name, entry);
  return map.get(name) ?? null;
}

/**
 * W7. Carbon: BlueWrapper::PyGetAttr for "__dict__" (blueexposure/BluePyWrap.cpp:653-664): every row not HIDDEN,
 * each set into the dict by name.
 *
 * @param {object} Type The wrapped object's class record.
 * @returns {object[]} The rows.
 */
export function BlueWrapper_PyGetAttr_dict(Type)
{
  const rows = [];
  for (let type = Type; type; type = type.parentClassInfo)
    for (const entry of MemberTable(type))
    {
      if (entry.editFlags & EDITFLAGS.HIDDEN)
        continue;
      rows.push(entry);
    }
  return rows;
}

/**
 * W8. Carbon: BlueRegisterPyMemberDefs (blueexposure/BlueUtil.cpp:391-416): one PyMemberDef per row, every row.
 *
 * @param {object} info The class record.
 * @returns {object[]} The rows.
 */
export function BlueRegisterPyMemberDefs(info)
{
  const memberDefs = [];
  for (let type = info; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      memberDefs.push(entry);
    }
  }
  return memberDefs;
}

/**
 * W9. Carbon: PyGetTypeInfo, its member loop (blueexposure/TypeInfo.cpp:108-160): every row, each written into
 * `dict3` by name, so a repeated name holds the last row written.
 *
 * @param {object} info The class record.
 * @returns {object[]} The rows, in the order written.
 */
export function PyGetTypeInfo(info)
{
  const rows = [];
  for (let i = info; i; i = i.parentClassInfo)
  {
    for (const variable of MemberTable(i))
    {
      rows.push(variable);
    }
  }
  return rows;
}

/**
 * W10. Carbon: Copier::CopyToInternal (blueexposure/Copier.cpp:150-189): dest's class, then its parents; the loop
 * ends on the INVALID row and skips a row without PERSIST. The compare and copy (:166-189) act on the value.
 *
 * @param {object} destType The destination's class record.
 * @returns {object[]} The rows.
 */
export function Copier_CopyToInternal(destType)
{
  const rows = [];
  for (let type = destType; type; type = type.parentClassInfo)
  {
    for (const memTable of MemberTable(type))
    {
      if (memTable.type === VARTYPE.INVALID)
        break;
      if (!(memTable.editFlags & EDITFLAGS.PERSIST))
        continue;

      rows.push(memTable);
    }
  }
  return rows;
}

/**
 * W11. Carbon: EnumerateChildren, its member rows (blueexposure/include/Find.h:66-98): a row with a size, typed IROOT
 * or IROOTPTR, that the filter passes. Each level's IList and IBlueDict items (:99-134) are not member rows.
 *
 * `entry->mSize` is `!getProperty`: a MAP_PROPERTY* row has none (BlueExposureMacrosPython.h:182-228), and an IROOT
 * or IROOTPTR attribute has one.
 *
 * @param {object} obj The object's class record.
 * @param {function(object): boolean} filter The caller's row test: PERSIST for FindSingle (Find.cpp:243), none for
 *   the others.
 * @returns {object[]} The rows.
 */
export function EnumerateChildren(obj, filter = () => true)
{
  const rows = [];
  for (let type = obj; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (!entry.getProperty && (entry.type === VARTYPE.IROOT || entry.type === VARTYPE.IROOTPTR) && filter(entry))
      {
        rows.push(entry);
      }
    }
  }
  return rows;
}

/**
 * W12. Carbon: PyValidate_Rec, its member loop (blueexposure/BluePythonThunkers.cpp:136-155): every row typed IROOT
 * or IROOTPTR; no size, property or flag test.
 *
 * @param {object} obj The object's class record.
 * @returns {object[]} The rows.
 */
export function PyValidate_Rec(obj)
{
  const rows = [];
  for (let type = obj; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (entry.type === VARTYPE.IROOTPTR || entry.type === VARTYPE.IROOT)
      {
        rows.push(entry);
      }
    }
  }
  return rows;
}

/**
 * W13. Carbon: EveChildExplosion::FindSharedObjects, its member loop
 * (trinity/trinity/Eve/SpaceObject/Children/EveChildExplosion.cpp:341-362): a PERSIST row typed IROOT or IROOTPTR.
 *
 * @param {object} obj The object's class record.
 * @returns {object[]} The rows.
 */
export function EveChildExplosion_FindSharedObjects(obj)
{
  const rows = [];
  for (let type = obj; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if ((entry.editFlags & EDITFLAGS.PERSIST) && (entry.type === VARTYPE.IROOT || entry.type === VARTYPE.IROOTPTR))
      {
        rows.push(entry);
      }
    }
  }
  return rows;
}

/**
 * W14. Carbon: FindEntry in Tr2BindingPoint.cpp (trinity/trinity/Controllers/Tr2BindingPoint.cpp:9-29).
 *
 * @param {object} type The object's class record.
 * @param {string} name The name.
 * @returns {?object} The row, or null.
 */
export function Tr2BindingPoint_FindEntry(type, name)
{
  for (; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (!entry.getProperty && entry.name === name)
      {
        return entry;
      }
    }
  }
  return null;
}

/**
 * W15. Carbon: FindEntry in Tr2DynamicBinding.cpp (trinity/trinity/Tr2DynamicBinding.cpp:12-32).
 *
 * @param {object} type The object's class record.
 * @param {string} name The name.
 * @returns {?object} The row, or null.
 */
export function Tr2DynamicBinding_FindEntry(type, name)
{
  for (; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (!entry.getProperty && entry.name === name)
      {
        return entry;
      }
    }
  }
  return null;
}

/**
 * W16. Carbon: FindEntry in Tr2ExternalParameter.cpp (trinity/trinity/Tr2ExternalParameter.cpp:11-26).
 *
 * @param {string} name The name.
 * @param {object} type The class record.
 * @returns {?object} The row, or null.
 */
export function Tr2ExternalParameter_FindEntry(name, type)
{
  for (; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (!entry.getProperty && entry.name === name)
      {
        return entry;
      }
    }
  }

  return null;
}

/**
 * W17. Carbon: TriValueBinding::FindEntry (trinity/trinity/TriValueBinding.cpp:308-324).
 *
 * @param {string} name The name.
 * @param {object} type The class record.
 * @returns {?object} The row, or null.
 */
export function TriValueBinding_FindEntry(name, type)
{
  for (; type; type = type.parentClassInfo)
  {
    for (const entry of MemberTable(type))
    {
      if (!entry.getProperty && entry.name === name)
      {
        return entry;
      }
    }
  }

  return null;
}

/**
 * W18. Carbon: GetAttributeName (trinity/trinity/PostProcess/Tr2PostProcessAttributes.cpp:63-75): the own table of
 * `Tr2PostProcessAttributes::ClassType_()` only, the attribute row of the member. Carbon finds the member by offset;
 * a JavaScript member is its key.
 *
 * @param {object} rtti Tr2PostProcessAttributes's class record.
 * @param {string} attribute The member's key.
 * @returns {string} The row's name, or "unknown".
 */
export function GetAttributeName(rtti, attribute)
{
  for (const entry of MemberTable(rtti))
  {
    if (!entry.getProperty && entry.key === attribute)
    {
      return entry.name;
    }
  }
  return "unknown";
}
