// BlueDict (blueexposure/include/BlueDict.h), Carbon's dictionary of
// objects by name, registered as Dict. EveTransform stands for the objects it holds.
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import assert from "node:assert/strict";
import test from "node:test";
import * as BlueExports from "../../npm/dist/blue/index.js";
const { BlueDict } = BlueExports;
import { IBlueDict } from "../../npm/dist/blue/exposure/IBlueDict.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/interfaces/ICopierCustomAssignment.js";
import "../../npm/dist/blue/exposure/Copier.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

/** An EveTransform told apart by its visibility threshold. */
function transform(threshold)
{
  const object = BeClasses.CreateInstance("EveTransform");
  object.visibilityThreshold = threshold;
  return object;
}

test("Dict is registered at load, created by name, and answers IBlueDict and ICopierCustomAssignment", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  assert.equal(dict.constructor, BlueDict);
  assert.equal(dict.ClassType().classId, "Dict");

  assert.equal(BeClasses.QueryThisInterface(dict, IBlueDict, dict.constructor, BEQI_SILENT), dict);
  assert.equal(BeClasses.QueryThisInterface(dict, ICopierCustomAssignment, dict.constructor, BEQI_SILENT), dict);
  assert.equal(BeClasses.QueryThisInterface(dict, IRoot, dict.constructor, BEQI_SILENT), dict);

  const other = transform(1);
  assert.equal(BeClasses.QueryThisInterface(other, IBlueDict, other.constructor, BEQI_SILENT), null);

  // MAP_METHOD rows, in Carbon's order (BlueDict.h:287-325). Each maps Python glue, so each lands on its exposed name.
  assert.deepEqual(dict.ClassType().pyMethodTable.map(method => [ method.name, method.key ]), [
    [ "clear", "clear" ], [ "iterkeys", "iterkeys" ], [ "get", "get" ],
    [ "items", "items" ], [ "keys", "keys" ], [ "values", "values" ]
  ]);
});

test("AssignSubscript inserts, replaces, and removes with null; Subscript and GetLength read it", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1);
  const b = transform(2);

  assert.equal(dict.GetLength(), 0);
  assert.equal(dict.empty(), true);
  assert.equal(dict.AssignSubscript("a", a), true);
  assert.equal(dict.GetLength(), 1);
  assert.equal(dict.size(), 1);
  assert.equal(dict.Subscript("a"), a);
  assert.equal(dict.Get("a"), a);
  assert.equal(dict.Subscript("missing"), null);
  assert.equal(dict.GetLength(), 1, "Subscript adds nothing for a missing name");

  assert.equal(dict.AssignSubscript("a", b), true);
  assert.equal(dict.GetLength(), 1);
  assert.equal(dict.Subscript("a"), b);

  assert.equal(dict.AssignSubscript("a", null), true);
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict.Subscript("a"), null);

  // Carbon erases end() here, which is undefined behaviour (BlueDict.h:117-134); nothing is removed.
  dict.AssignSubscript("b", b);
  assert.equal(dict.AssignSubscript("absent", null), true);
  assert.equal(dict.GetLength(), 1);
});

test("find and insert keep std::unordered_map's results; insert adds only a missing key", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1);
  const b = transform(2);

  assert.equal(dict.find("a"), dict.end());
  assert.deepEqual(dict.insert([ "a", a ]), [ [ "a", a ], true ]);
  const [ entry, inserted ] = dict.insert([ "a", b ]);
  assert.equal(inserted, false);
  assert.equal(entry[1], a);
  assert.equal(dict.Subscript("a"), a);
  assert.deepEqual(dict.find("a"), [ "a", a ]);
  assert.deepEqual(Array.from(dict.begin()), [ [ "a", a ] ]);
});

test("GetKey gives the keys in insertion order from a cache that AssignSubscript and clear drop", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  for (const key of [ "x", "y", "z" ])
  {
    dict.AssignSubscript(key, transform(0));
  }

  assert.equal(dict._iteratorsValid, false);
  assert.deepEqual([ 0, 1, 2, 3 ].map(i => dict.GetKey(i)), [ "x", "y", "z", null ]);
  assert.equal(dict._iteratorsValid, true);
  assert.equal(dict._iterators.length, 3);

  // insert leaves the cache, so GetKey does not see the new key until something drops it.
  dict.insert([ "w", transform(0) ]);
  assert.equal(dict.GetLength(), 4);
  assert.equal(dict.GetKey(3), null);

  // Replacing a value keeps its place; removing and adding again moves it to the end.
  dict.AssignSubscript("x", transform(5));
  assert.equal(dict._iteratorsValid, false);
  assert.equal(dict._iterators.length, 0);
  assert.deepEqual([ 0, 1, 2, 3 ].map(i => dict.GetKey(i)), [ "x", "y", "z", "w" ]);
  dict.AssignSubscript("y", null);
  dict.AssignSubscript("y", transform(0));
  assert.deepEqual([ 0, 1, 2, 3 ].map(i => dict.GetKey(i)), [ "x", "z", "w", "y" ]);

  dict.clear();
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict._iteratorsValid, false);
  assert.equal(dict.GetKey(0), null);
});

test("FinalDelete runs the explicit native BlueDict destructor and clears once", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  dict.AssignSubscript("a", transform(1));
  dict.GetKey(0);
  const manager = new CjsBlueDesMan();
  manager.FinalDelete(dict);
  assert.equal(dict.IsDestructed(), true);
  manager.FinalDelete(dict);
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict._iteratorsValid, false);
});

test("AssignTo gives the destination a copy of every object, through Blue's copier", () =>
{
  const shared = transform(1);
  const source = BeClasses.CreateInstance("Dict");
  source.AssignSubscript("a", shared);
  source.AssignSubscript("b", transform(2));
  source.AssignSubscript("c", shared);

  const copy = BeClasses.CopyTo(source, null);
  assert.equal(copy.constructor, BlueDict);
  assert.notEqual(copy, source);
  assert.deepEqual(copy.keys(), [ "a", "b", "c" ]);
  assert.notEqual(copy.Subscript("a"), shared);
  assert.deepEqual(copy.values().map(value => value.visibilityThreshold), [ 1, 2, 1 ]);
  // One copy keeps the topology: an object under two names is copied once (Copier.cpp:72-94).
  assert.equal(copy.Subscript("c"), copy.Subscript("a"));

  // Straight through ICopierCustomAssignment: the destination's own entries go first.
  const dest = BeClasses.CreateInstance("Dict");
  dest.AssignSubscript("old", transform(9));
  dest.GetKey(0);
  assert.equal(source.AssignTo(dest, BeClasses.CreateInstance("Copier")), true);
  assert.deepEqual(dest.keys(), [ "a", "b", "c" ]);
  assert.equal(dest.Subscript("old"), null);
});

test("The script methods take and give plain JavaScript values", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1);
  const b = transform(2);
  dict.AssignSubscript("a", a);
  dict.AssignSubscript("b", b);

  assert.deepEqual(dict.keys(), [ "a", "b" ]);
  assert.deepEqual(dict.values(), [ a, b ]);
  assert.deepEqual(dict.items(), [ [ "a", a ], [ "b", b ] ]);
  assert.deepEqual(Array.from(dict.iterkeys()), [ "a", "b" ]);

  assert.equal(dict.get("a"), a);
  assert.equal(dict.get("a", 5), a);
  assert.equal(dict.get("missing"), null);
  assert.equal(dict.get("missing", 5), 5);

  dict.clear();
  assert.equal(dict.GetLength(), 0);
  assert.deepEqual(dict.items(), []);
  assert.deepEqual(Array.from(dict.iterkeys()), []);
});

test("existing class creation and the exact IBlueDict interface dependency work before promotion", () =>
{
  const value = transform(6);
  assert.equal(value.visibilityThreshold, 6);
  assert.equal(value.QueryInterface(IRoot), value);
  assert.equal(value.QueryInterface(IBlueDict, BEQI_SILENT), null);
  assert.throws(() => IBlueDict.prototype.GetLength.call(value));
});

test("replacement, removal and native clear call Unlock in the donor order", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1), b = transform(2), calls = [];
  a.Unlock = () =>
  {
    calls.push([ "a", dict.Subscript("a") ]);
  };
  b.Unlock = () =>
  {
    calls.push([ "b", dict.Subscript("a") ]);
  };
  dict.AssignSubscript("a", a);
  dict.AssignSubscript("a", b);
  assert.deepEqual(calls, [ [ "a", a ] ]);
  dict.AssignSubscript("a", null);
  assert.deepEqual(calls, [ [ "a", a ], [ "b", b ] ]);
  dict.AssignSubscript("a", a);
  dict.GetKey(0);
  const manager = new CjsBlueDesMan();
  manager.FinalDelete(dict);
  manager.FinalDelete(dict);
  assert.deepEqual(calls, [ [ "a", a ], [ "b", b ], [ "a", a ] ]);
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict.GetKey(0), null);
  assert.equal(a.IsDestructed(), false, "Unlock remains the existing native-root no-op; no subtree-ending claim");
});

test("AssignTo skips a failed child copy and clears the old destination first", () =>
{
  const source = BeClasses.CreateInstance("Dict"), dest = BeClasses.CreateInstance("Dict");
  const a = transform(1), b = transform(2), copied = transform(3), old = transform(4), calls = [];
  source.AssignSubscript("a", a);
  source.AssignSubscript("b", b);
  old.Unlock = () =>
  {
    calls.push("clear");
  };
  dest.AssignSubscript("old", old);
  const copier = {
    CopyTo(value, target)
    {
      assert.equal(target, null);
      calls.push(value);
      return value === a ? null : copied;
    }
  };
  assert.equal(source.AssignTo(dest, copier), true);
  assert.deepEqual(calls, [ "clear", a, b ]);
  assert.deepEqual(dest.items(), [ [ "b", copied ] ]);
});

test("CE-301: replacing a stored null throws after cache invalidation and before storing the object", () =>
{
  const dict = BeClasses.CreateInstance("Dict"), value = transform(7);
  dict.insert([ "nil", null ]);
  assert.equal(dict.GetKey(0), "nil");
  assert.equal(dict._iteratorsValid, true);
  assert.throws(() => dict.AssignSubscript("nil", value), TypeError);
  assert.deepEqual(dict.find("nil"), [ "nil", null ]);
  assert.equal(dict.GetLength(), 1);
  assert.equal(dict._iteratorsValid, false);
  assert.deepEqual(dict._iterators, []);
  assert.equal(dict.find("absent"), dict.end());
});

test("CE-301: null assignment to a stored null throws instead of deleting its key", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  dict.insert([ "nil", null ]);
  assert.deepEqual(dict.find("nil"), [ "nil", null ]);
  assert.throws(() => dict.AssignSubscript("nil", null), TypeError);
  assert.deepEqual(dict.find("nil"), [ "nil", null ]);
  assert.equal(dict.GetLength(), 1);
});

test("CE-301: clear releases the prefix then throws at null before releasing the suffix or clearing storage", () =>
{
  const dict = BeClasses.CreateInstance("Dict"), a = transform(1), b = transform(2), calls = [];
  a.Unlock = () =>
  {
    calls.push([ "a", dict.GetLength() ]);
  };
  b.Unlock = () =>
  {
    calls.push([ "b", dict.GetLength() ]);
  };
  dict.AssignSubscript("a", a);
  dict.insert([ "nil", null ]);
  dict.AssignSubscript("b", b);
  assert.equal(dict.GetKey(0), "a");
  const iterators = dict._iterators;
  assert.throws(() => dict.clear(), TypeError);
  assert.deepEqual(calls, [ [ "a", 3 ] ]);
  assert.equal(dict.GetLength(), 3);
  assert.deepEqual(dict.find("a"), [ "a", a ]);
  assert.deepEqual(dict.find("nil"), [ "nil", null ]);
  assert.deepEqual(dict.find("b"), [ "b", b ]);
  assert.equal(dict._iteratorsValid, true);
  assert.equal(dict._iterators, iterators);
  assert.deepEqual(dict._iterators, [ [ "a", a ], [ "nil", null ], [ "b", b ] ]);
});

test("CE-301: the native dictionary destructor propagates clear's stored-null throw", () =>
{
  const dict = BeClasses.CreateInstance("Dict"), value = transform(3), calls = [];
  value.Unlock = () =>
  {
    calls.push("value");
  };
  dict.insert([ "nil", null ]);
  dict.AssignSubscript("value", value);
  assert.throws(() => dict._Destructor(), TypeError);
  assert.deepEqual(calls, []);
  assert.equal(dict.GetLength(), 2);
  assert.deepEqual(dict.find("nil"), [ "nil", null ]);
  assert.equal(dict.Subscript("value"), value);
});
