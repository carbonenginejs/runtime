import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { BlueList, LIST_NOINSERT, LIST_NOREMOVE, LIST_NOSWAP, LIST_READONLY, IList } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { type } from "../../npm/dist/blue/exposure/index.js";

// A list declared once, by its member row: `type.list` tells each new BlueList its owner's class and key as the
// owner is made, and the list finds its row from them.

const blueUrl = new URL("../../npm/dist/blue/index.js", import.meta.url).href;
const beUrl = new URL("../../npm/dist/blue/exposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../npm/dist/blue/exposure/index.js", import.meta.url).href;

/** Compiles decorated source as the build does (2023-11 decorators) and imports it. */
function load(source)
{
  const header = `import { IRoot, BlueList, LIST_NOREMOVE, LIST_NOSWAP, LIST_READONLY } from ${JSON.stringify(blueUrl)};
import { exposure as be } from ${JSON.stringify(beUrl)}; import { type } from ${JSON.stringify(schemaUrl)};\n`;
  const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { ListMemberLeaf, ListMemberOwner, ListMemberDerived, ListMemberUnchained, IListMemberShape, ListMemberShape, ListMemberBare, ListMemberReadOnly } = await load(`
  @be.define({ name: "ListMemberLeaf", inherit: [ IRoot ], members: [] })
  export class ListMemberLeaf extends IRoot {}

  @be.define({ name: "ListMemberOwner", inherit: [ IRoot ],
    members: [ [ be.ATTR, "shown", be.READ | be.PERSIST, "items" ] ] })
  export class ListMemberOwner extends IRoot
  {
    @type.list("ListMemberLeaf", LIST_NOREMOVE | LIST_NOSWAP)
    items = new BlueList();

    @type.list("ListMemberLeaf")
    _hidden = new BlueList();

    @type.list("ListMemberLeaf")
    plain = [];
  }

  @be.define({ name: "ListMemberDerived", inherit: [ ListMemberOwner ], chainTo: ListMemberOwner, members: [] })
  export class ListMemberDerived extends ListMemberOwner {}

  @be.define({ name: "ListMemberUnchained", inherit: [ ListMemberOwner ], members: [] })
  export class ListMemberUnchained extends ListMemberOwner {}

  @be.interface({ name: "IListMemberShape", inherit: [ IRoot ] })
  export class IListMemberShape extends IRoot {}

  @be.define({ name: "ListMemberShape", inherit: [ IListMemberShape ], interfaces: [ IListMemberShape ], members: [] })
  export class ListMemberShape extends IListMemberShape {}

  @be.define({ name: "ListMemberBare", inherit: [ IRoot ],
    members: [ [ be.ATTR, "leaves", be.READ ], [ be.ATTR, "shapes", be.READ ] ] })
  export class ListMemberBare extends IRoot
  {
    @type.list("ListMemberLeaf", LIST_NOREMOVE)
    leaves = new BlueList();

    @type.list("IListMemberShape")
    shapes = new BlueList();
  }

  @be.define({ name: "ListMemberReadOnly", inherit: [ IRoot ], members: [ [ be.ATTR, "items", be.READ ] ] })
  export class ListMemberReadOnly extends IRoot
  {
    @type.list("ListMemberLeaf", LIST_READONLY)
    items = new BlueList();
  }
`);

test("Carbon's LISTOPS names are exported beside BlueList", () =>
{
  assert.deepEqual([ LIST_NOINSERT, LIST_NOREMOVE, LIST_NOSWAP, LIST_READONLY ], [ 0x1, 0x2, 0x4, 0x7 ]);
  assert.equal(LIST_READONLY, IList.LISTOPS.LIST_READONLY);
});

test("a declared list is told its owner's class and key, and finds its exposed row", () =>
{
  const owner = new ListMemberOwner();
  const row = owner.items._GetRow();

  assert.equal(owner.items._ownerClass, ListMemberOwner);
  assert.equal(row.key, "items");
  assert.equal(row.name, "shown");
  assert.equal(row.origin, ClassInfo.Origin.BLUE);
  assert.equal(row.listOps, LIST_NOREMOVE | LIST_NOSWAP);
  assert.equal(owner.items._GetRow(), row, "found once");
});

test("a list member with no exposure finds its unexposed (CJS) row; listOps default to 0", () =>
{
  const row = new ListMemberOwner()._hidden._GetRow();

  assert.equal(row.key, "_hidden");
  assert.equal(row.origin, ClassInfo.Origin.CJS);
  assert.equal(row.listOps, 0);
});

test("a derived owner tells its lists the class that declares them", () =>
{
  const owner = new ListMemberDerived();

  assert.equal(owner.items._ownerClass, ListMemberOwner);
  assert.equal(owner.items._GetRow().key, "items");
});

test("a list declared by a class the owner's define does not chain to still finds its row", () =>
{
  const owner = new ListMemberUnchained();

  assert.equal(owner.items._ownerClass, ListMemberOwner);
  assert.equal(owner.items._GetRow().name, "shown");
  assert.equal(owner._hidden._GetRow().origin, ClassInfo.Origin.CJS);
});

test("a list member held as a plain array takes nothing", () =>
{
  assert.equal(new ListMemberOwner().plain.constructor, Array);
});

test("a declaration applied after the fact has no initializer, so its list is not told", () =>
{
  class Later
  {
    items = new BlueList();
  }
  assert.equal(type.list("ListMemberLeaf")(Later.prototype, "items"), undefined);
  assert.equal(new Later().items._ownerClass, null);
});

test("a bare list a member holds takes its item type, class name and flags from the row", () =>
{
  const list = new ListMemberBare().leaves;
  const info = {};

  assert.equal(list.Append(new ListMemberLeaf()), true);
  assert.equal(list.length, 1);
  list.GetInfo(info);
  assert.equal(info.iid, ListMemberLeaf);
  assert.equal(info.clsid, "ListMemberLeaf", "a class item type gives its name");
  assert.equal(info.listOps, LIST_NOREMOVE);
});

test("an interface item type gives no class name", () =>
{
  const list = new ListMemberBare().shapes;
  const info = {};

  list.GetInfo(info);
  assert.equal(info.iid, IListMemberShape);
  assert.equal(info.clsid, null);
  assert.equal(info.listOps, 0);
  assert.equal(list.Append(new ListMemberShape()), true);
});

test("two lists of the same member are the same list type", () =>
{
  const source = new ListMemberBare().leaves;
  const dest = new ListMemberBare().leaves;

  source.Append(new ListMemberLeaf());
  dest.AssignFrom(source);
  assert.equal(dest.length, 1);
  assert.throws(() => new ListMemberBare().shapes.AssignFrom(source), /same configured list type/u);
});

test("the Array-named methods refuse what the member's flags refuse, with Carbon's script messages", () =>
{
  const list = new ListMemberReadOnly().items;
  const refused = (name, message) => ({ name, message });

  assert.equal(list.Append(new ListMemberLeaf()), true, "Append is the C++ method, which Carbon does not check");
  assert.throws(() => list.push(new ListMemberLeaf()), refused("Error", "No appends allowed on this list."));
  assert.throws(() => list.unshift(new ListMemberLeaf()), refused("TypeError", "No inserts allowed on this list."));
  assert.throws(() => list.splice(0, 0, new ListMemberLeaf()), refused("TypeError", "No inserts allowed on this list."));
  assert.throws(() => list.splice(0, 1), refused("Error", "No removes allowed on this list."));
  assert.throws(() => list.pop(), refused("Error", "No pops allowed on this list."));
  assert.throws(() => list.shift(), refused("Error", "No pops allowed on this list."));
  assert.throws(() => list.reverse(), refused("Error", "No reverse allowed on this list."));
  assert.equal(list.sort(), list, "Carbon's script sort has no check to port");
  assert.equal(list.length, 1, "a refused call changes nothing");
  assert.equal(list.Insert(-1, new ListMemberLeaf()), true);
  assert.equal(list.Remove(0), true);
  assert.equal(list.length, 1);
});

test("a list whose member has no flags is not checked", () =>
{
  const list = new ListMemberOwner()._hidden;

  assert.equal(list.push(new ListMemberLeaf()), 1);
  assert.equal(list.unshift(new ListMemberLeaf()), 2);
  assert.equal(list.reverse(), list);
  assert.equal(list.splice(0, 1).length, 1);
  assert.notEqual(list.pop(), undefined);
  assert.equal(list.length, 0);
});
