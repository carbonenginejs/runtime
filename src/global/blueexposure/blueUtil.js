// Source: blueexposure/include/BlueUtil.h:39-50 (BeMapMemberOffset, BLUEMAPMEMBEROFFSET, BLUEMAPMEMBER)
// Source: blueexposure/BlueUtil.cpp:70-82 (BeMapMemberOffset)
//
// Carbon's BlueUtil helpers that the readers, writers and copier share. Only BeMapMemberOffset is ported; the rest of
// BlueUtil (the debug repr, BeTimer) has no caller here.

/**
 * Where a member's value is stored in an object: Carbon's `BeMapMemberOffset(obj, var, typeinfo, xtraoffs)`, which
 * adds the row's `mOffset` to the object's root address and returns the member as a `Be::Var*`. Read and write the
 * value as `holder[entry.slot]`.
 *
 * Carbon: BeMapMemberOffset (blueexposure/BlueUtil.cpp:70-82)
 *
 * @adapted JavaScript has no offsets, so `typeinfo` and `xtraoffs` go: a member is found by its row's key, and an
 *   element row (`index` 0 or more) by its index in the array member it names. It returns the object that holds the
 *   value, and the row's `slot` is the key in it. The object is its own root: JavaScript has no interface offsets
 *   (`GetRootObject`).
 * @param {object} object The object.
 * @param {import("./VarEntry.js").VarEntry} entry The member's row.
 * @returns {*} The holder of the member's value: the object, or for an element row the array member.
 */
export function beMapMemberOffset(object, entry)
{
  return entry.index < 0 ? object : object[entry.key];
}
