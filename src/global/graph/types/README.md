# Value handlers

A leaf value (a number, string, flag, vector, matrix, 64-bit integer, script object) has no handler: its row's
`BlueVariable` (`global/blueexposure/BlueVariable.js`), Carbon's per-VARTYPE `AreEqual`, `ConvertFromPython` and
`ConvertToPython` as values take them, converts and compares it. The graph reaches either through `CjsGraph.value*`
(`valueGet`, `valueSet`, `valueWrite`, `valueIsEqual`, `valueIsUnchanged`, `valueIsValid`). A set and a copy
always write and report a change by `AreEqual` (Carbon has no exact compare).

The handlers here are for what BlueVariable does not do for values: building, reading and referencing objects, and
lists, maps and vectors of values. `CjsGraph._handlerOf(row)` finds one by the row's type each time; a row holds no
handler. They go when E2 ports Carbon's own walks.

| Handler | Rows |
| --- | --- |
| `CjsGraphTypeObject`, `CjsGraphTypeIRoot` | IROOTPTR, IROOTWEAKREF; IROOT and RAWSTRUCT |
| `CjsGraphTypeList`, `CjsGraphTypeMap` | an IROOT list or structure list; an IROOT map of objects |
| `CjsGraphTypeValues`, `CjsGraphTypeValuesMap`, `CjsGraphTypeArray` | VALUES, VALUESMAP, STD_VECTOR (ours) |
| `CjsGraphTypeInvalid` | an IROOT set: describes and walks, and refuses every value operation |

Each takes the member: `Get(holder, key, member, options)`, `Set(holder, key, value, member, options)`,
`Write`, `IsEqual`, `IsUnchanged` and `IsValidValue`; a container's items go through `CjsGraph.value*`.
