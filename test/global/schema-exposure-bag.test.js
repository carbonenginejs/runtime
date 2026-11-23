import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { exposure as be } from "#be";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { blueEnums } from "../../src/global/enums/CjsBlueEnumRegistry.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";

const exposedInterfaces = exposedInterfacesOf(CjsGraph, ClassInfo);
const { memberRows, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

blueEnums.RegisterEnum("test.BagProbeEnum", { NONE: 0, ONE: 1 }, { chooser: [ { name: "NONE", value: 0 }, { name: "ONE", value: 1 } ] });

// decorator-upgrade.md § 000a: be.define(bag) declares a class's whole exposure block once, in Carbon's order: its rows, its
// MAP_INTERFACE list, its C++ bases and its EXPOSURE_CHAINTO.

const beUrl = new URL("../../src/global/blueexposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
async function load(source)
{
    const header = `import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
    const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

// The class body. Fields sit in "our" layout order (public, then private), not Carbon's. `values` is typed (`@type.vec3`)
// because a row on a key the class does not declare is refused: so ATTR_INDEX "first" reads as an element of a float
// vector, a float32 (decltype( m[ i ] ), BlueExposureMacros.h:149-155), where it read as an unknown type.
const BODY = `
    @type.uint32 count = 0;
    @type.float32 speed = 0;
    @type.int32 mode = 0;
    @type.object.ref("BagProbeTarget") _target = null;
    @type.float32 shown = 0;
    @type.vec3 values = new Float32Array(3);
    get stored() { return this._stored; }
    set stored(value) { this._stored = value; }
    _stored = 0;
    get readOnly() { return 1; }
    Rebuild() {}
    Plain() {}
    ResolvePathW() {}`;

const BAG = `
  @be.interface("BagProbeInterface1")
  export class Interface1 {}
  @be.interface("BagProbeInterface2")
  export class Interface2 {}
  @be.define("BagProbeParent")
  export class Parent {}
  @be.define({
    name: "BagProbeBag",
    inherit: [ Interface1 ],
    interfaces: [ Interface1, Interface2 ],
    members: [
      [ be.ATTR_INDEX, "first", be.READWRITE, 0, "values" ],
      [ be.PROP_PERSISTED, "stored" ],
      [ be.ATTR, "target", be.PERSISTONLY, "_target" ],
      [ be.METHOD, "Plain" ],
      [ be.ATTR, "speed", be.READ ],
      [ be.ATTR_CHOOSER, "mode", be.READWRITE | be.PERSIST | be.ENUM, "test.BagProbeEnum" ],
      [ be.PROP, "shown" ],
      [ be.PROP_RO, "readOnlyValue", "readOnly" ],
      [ be.METHOD, "Rebuild", be.WRAP ],
      [ be.ATTR, "count", be.READWRITE | be.PERSIST ],
      [ be.METHOD, "ResolvePath", be.AS_METHOD, "ResolvePathW" ]
    ],
    chainTo: Parent
  })
  export class BagProbeBag
  {${BODY}
  }`;

/** A function's name, for a row's accessors; null for none. */
const fn = value => value === null ? null : `fn:${value.name}`;

/** A row's facts without what differs by construction, its owner: name, storage, type, flags, enum and accessors. */
function comparable(row)
{
    return { name: row.name, key: row.key, index: row.index, role: row.role, type: carbonTypeOfEntry(row), flags: row.flags,
        editFlags: row.editFlags, origin: row.origin, enumType: row.enumType, chooser: row.chooserTable,
        getProperty: fn(row.getProperty), setProperty: fn(row.setProperty) };
}

/** A class's rows by table: its members, properties, all rows and its method table. */
const tables = Class => ({ members: memberRows(Class), properties: propertyRows(Class), fields: rowsOf(Class),
    methods: ClassInfo.exposeToBlue(Class).pyMethodTable });

function byName(list)
{
    return Object.fromEntries(list.map(entry => [ entry.name, comparable(entry) ]));
}

// The rows the per-member be.map* decorators registered for the same class body, and Blue's type information for it, as
// the base commit (cc8b98259) computed them, before those decorators left decorator syntax: the bag must still register
// exactly these.
const PER_MEMBER_ROWS = {
  "members": {
    "first": {
      "name": "first",
      "key": "values",
      "index": 0,
      "role": "member",
      "type": {
        "kind": "float32"
      },
      "flags": 3,
      "editFlags": 3,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "target": {
      "name": "target",
      "key": "_target",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "rootRef",
        "className": "BagProbeTarget"
      },
      "flags": 24,
      "editFlags": 24,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "speed": {
      "name": "speed",
      "key": "speed",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "float32"
      },
      "flags": 1,
      "editFlags": 1,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "mode": {
      "name": "mode",
      "key": "mode",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "int32"
      },
      "flags": 531,
      "editFlags": 531,
      "origin": "BLUE",
      "enumType": null,
      "chooser": [
        [
          "NONE",
          0,
          ""
        ],
        [
          "ONE",
          1,
          ""
        ]
      ],
      "getProperty": null,
      "setProperty": null
    },
    "shown": {
      "name": "shown",
      "key": "shown",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "float32"
      },
      "flags": 3,
      "editFlags": 3,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "count": {
      "name": "count",
      "key": "count",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "uint32"
      },
      "flags": 19,
      "editFlags": 19,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    }
  },
  "properties": {
    "stored": {
      "name": "stored",
      "key": "stored",
      "index": -1,
      "role": "property",
      "type": {
        "kind": "unknown"
      },
      "flags": 19,
      "editFlags": 19,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": "fn:get stored",
      "setProperty": "fn:set stored"
    },
    "readOnlyValue": {
      "name": "readOnlyValue",
      "key": "readOnly",
      "index": -1,
      "role": "property",
      "type": {
        "kind": "unknown"
      },
      "flags": 1,
      "editFlags": 1,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": "fn:get readOnly",
      "setProperty": null
    }
  },
  "fields": {
    "first": {
      "name": "first",
      "key": "values",
      "index": 0,
      "role": "member",
      "type": {
        "kind": "float32"
      },
      "flags": 3,
      "editFlags": 3,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "stored": {
      "name": "stored",
      "key": "stored",
      "index": -1,
      "role": "property",
      "type": {
        "kind": "unknown"
      },
      "flags": 19,
      "editFlags": 19,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": "fn:get stored",
      "setProperty": "fn:set stored"
    },
    "target": {
      "name": "target",
      "key": "_target",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "rootRef",
        "className": "BagProbeTarget"
      },
      "flags": 24,
      "editFlags": 24,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "speed": {
      "name": "speed",
      "key": "speed",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "float32"
      },
      "flags": 1,
      "editFlags": 1,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "mode": {
      "name": "mode",
      "key": "mode",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "int32"
      },
      "flags": 531,
      "editFlags": 531,
      "origin": "BLUE",
      "enumType": null,
      "chooser": [
        [
          "NONE",
          0,
          ""
        ],
        [
          "ONE",
          1,
          ""
        ]
      ],
      "getProperty": null,
      "setProperty": null
    },
    "shown": {
      "name": "shown",
      "key": "shown",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "float32"
      },
      "flags": 3,
      "editFlags": 3,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    },
    "readOnlyValue": {
      "name": "readOnlyValue",
      "key": "readOnly",
      "index": -1,
      "role": "property",
      "type": {
        "kind": "unknown"
      },
      "flags": 1,
      "editFlags": 1,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": "fn:get readOnly",
      "setProperty": null
    },
    "count": {
      "name": "count",
      "key": "count",
      "index": -1,
      "role": "member",
      "type": {
        "kind": "uint32"
      },
      "flags": 19,
      "editFlags": 19,
      "origin": "BLUE",
      "enumType": null,
      "chooser": null,
      "getProperty": null,
      "setProperty": null
    }
  }
};
const PER_MEMBER_TYPE_INFO = {
  "members": {
    "first": {
      "type": "float32",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 3,
      "min": null,
      "max": null,
      "choosers": null
    },
    "stored": {
      "type": "unknown",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 19,
      "min": null,
      "max": null,
      "choosers": null
    },
    "target": {
      "type": "rootRef",
      "iid_name": "BagProbeTarget",
      "iid_ver": 0,
      "description": "",
      "editflags": 24,
      "min": null,
      "max": null,
      "choosers": null
    },
    "speed": {
      "type": "float32",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 1,
      "min": null,
      "max": null,
      "choosers": null
    },
    "mode": {
      "type": "int32",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 531,
      "min": null,
      "max": null,
      "choosers": [
        [
          "NONE",
          0,
          ""
        ],
        [
          "ONE",
          1,
          ""
        ]
      ]
    },
    "shown": {
      "type": "float32",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 3,
      "min": null,
      "max": null,
      "choosers": null
    },
    "readOnlyValue": {
      "type": "unknown",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 1,
      "min": null,
      "max": null,
      "choosers": null
    },
    "count": {
      "type": "uint32",
      "iid_name": "",
      "iid_ver": 0,
      "description": "",
      "editflags": 19,
      "min": null,
      "max": null,
      "choosers": null
    }
  },
  "methods": [
    "Plain",
    "Rebuild",
    "ResolvePath"
  ]
};
const PER_MEMBER_SPHERE_RADIUS = {
  "name": "radius",
  "key": "sphere",
  "index": 3,
  "role": "member",
  "type": {
    "kind": "float32"
  },
  "flags": 1,
  "editFlags": 1,
  "origin": "BLUE",
  "enumType": null,
  "chooser": null,
  "getProperty": null,
  "setProperty": null
};
const PER_MEMBER_INHERITED_ROWS = {
  "useSRT": {
    "name": "useSRT",
    "key": "useSRT",
    "index": -1,
    "role": "member",
    "type": {
      "kind": "boolean"
    },
    "flags": 19,
    "editFlags": 19,
    "origin": "BLUE",
    "enumType": null,
    "chooser": null,
    "getProperty": null,
    "setProperty": null
  }
};

test("a bag registers its members, properties, methods and interfaces in Carbon's order", async () =>
{
    const { BagProbeBag, Interface1, Interface2, Parent } = await load(BAG);
    const right = tables(BagProbeBag);
    for (const table of [ "members", "properties", "fields" ])
        assert.deepEqual(byName(right[table]), PER_MEMBER_ROWS[table], table + ", as the per-member decorators registered them");
    const [ , , members, methods ] = BlueClasses._typeInfo(BagProbeBag, 0);
    const plain = value => JSON.parse(JSON.stringify(value, (key, entry) => typeof entry === "function" ? `fn:${entry.name}` : entry));
    assert.deepEqual({ members: Object.fromEntries(Object.entries(members).map(([ key, value ]) => [ key, plain(value) ])),
        methods: Object.keys(methods).sort() }, PER_MEMBER_TYPE_INFO, "Blue's type information");

    assert.deepEqual([ ...exposedInterfaces(BagProbeBag) ], [ IRoot, BagProbeBag, Interface1, Interface2, Parent ],
        "the interface table, in Carbon's order, then the chained parent's");

    assert.deepEqual(ClassInfo.exposeToBlue(BagProbeBag).memberTable.map(row => row.name), [
        "first", "stored", "target", "speed", "mode", "shown", "readOnlyValue", "count"
    ], "the bag keeps its row order");
    assert.deepEqual(right.methods.map(row => row.name), [ "Plain", "Rebuild", "ResolvePath" ], "and its method rows' order");
    assert.deepEqual(right.methods.map(row => [ row.key, row.macro ]), [
        [ "Plain", "MAP_METHOD" ], [ "Rebuild", "MAP_METHOD_AND_WRAP" ], [ "ResolvePathW", "MAP_METHOD_AS_METHOD" ]
    ], "each method row's JS method and macro");

    const rows = byName(right.fields);
    assert.deepEqual([ rows.first.key, rows.first.index ], [ "values", 0 ]);
    assert.deepEqual([ rows.target.key, rows.readOnlyValue.key ], [ "_target", "readOnly" ]);
    assert.deepEqual([ rows.stored.role, rows.readOnlyValue.role, rows.shown.role ], [ "property", "property", "member" ],
        "a PROP row on an accessor is a property, on a plain field a member");
    assert.equal(rows.readOnlyValue.setProperty, null, "MAP_PROPERTY_READONLY takes no setter");
    assert.deepEqual(rows.mode.chooser, [ [ "NONE", 0, "" ], [ "ONE", 1, "" ] ], "the chooser row takes its enum's chooser");
});

test("meta.define(bag) declares ours: the same rows without Carbon's stamp", async () =>
{
    const { OursBag } = await load(`
      @meta.define({ name: "BagProbeOurs", members: [ [ meta.ATTR, "count", meta.READWRITE | meta.PERSIST ] ] })
      export class OursBag { @type.uint32 count = 0; }`);
    const [ member ] = memberRows(OursBag);
    assert.equal(member.name, "count");
    assert.equal(member.origin, ClassInfo.Origin.BLUE_IMPOSTER);
});

test("a bag with a Carbon row after one of our rows throws; Carbon's rows first do not", async () =>
{
    await assert.rejects(load(`
      @meta.define({ name: "BagProbeRowOrderBad", members: [ [ meta.ATTR, "ours", meta.READWRITE ], [ be.ATTR, "carbon", be.READWRITE ] ] })
      export class RowOrderBad { @type.int32 ours = 0; @type.int32 carbon = 0; }`), /follows our row/);
    const { RowOrderGood } = await load(`
      @meta.define({ name: "BagProbeRowOrderGood", members: [ [ be.ATTR, "carbon", be.READWRITE ], [ meta.ATTR, "ours", meta.READWRITE ] ] })
      export class RowOrderGood { @type.int32 ours = 0; @type.int32 carbon = 0; }`);
    assert.deepEqual(ClassInfo.exposeToBlue(RowOrderGood).memberTable.map(row => row.name), [ "carbon", "ours" ]);
});

test("a row naming a method the class lacks, or an unknown kind, fails at class definition", async () =>
{
    await assert.rejects(load(`@be.define({ name: "BagProbeNoMethod", members: [ [ be.METHOD, "Missing", be.WRAP ] ] }) export class A {}`), /no method "Missing"/);
    await assert.rejects(load(`@be.define({ name: "BagProbeBadKind", members: [ [ "nonsense", "x" ] ] }) export class B { x = 0; }`), /unknown row kind/);
});

test("an index row on a float vector member reads as its float component", async () =>
{
    const { BagProbeSphere } = await load(`
      @be.define({ name: "BagProbeSphere", members: [ [ be.ATTR_INDEX, "radius", be.READ, 3, "sphere" ] ] })
      export class BagProbeSphere { @type.vec4 sphere = new Float32Array([ 1, 2, 3, 4 ]); }`);
    const radius = Class => memberRows(Class).find(member => member.name === "radius");
    assert.deepEqual(comparable(radius(BagProbeSphere)), PER_MEMBER_SPHERE_RADIUS, "as the per-member decorator registered it");
    assert.deepEqual([ radius(BagProbeSphere).key, radius(BagProbeSphere).index, carbonTypeOfEntry(radius(BagProbeSphere)).kind ], [ "sphere", 3, "float32" ]);
    const { IRootReaderBase } = await import("../../src/blue/format/IRootReaderBase.js");
    const readDictionaryValue = IRootReaderBase.readDictionaryValue;
    assert.equal(readDictionaryValue(new BagProbeSphere(), radius(BagProbeSphere)), 4);
});

test("a bag row on an inherited member takes the base's type and the subclass's own flags", async () =>
{
    const { InheritedBag } = await load(`
      @be.define({ name: "BagProbeInheritBase", members: [ [ be.ATTR, "useSRT", be.READ ] ] })
      class Base
      {
        @type.boolean useSRT = false;
        get live() { return 1; }
        Rebuild() {}
      }
      @be.define({ name: "BagProbeInheritedBag", inherit: [ Base ], members: [
        [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
        [ be.METHOD, "Rebuild", be.WRAP ]
      ] })
      export class InheritedBag extends Base {}`);
    assert.deepEqual(byName(memberRows(InheritedBag).filter(row => row.owner.ctor === InheritedBag)), PER_MEMBER_INHERITED_ROWS,
        "the subclass's own rows, as the class-level decorator registered them");
    const useSRT = memberRows(InheritedBag).find(member => member.name === "useSRT" && member.owner.ctor === InheritedBag);
    assert.equal(carbonTypeOfEntry(useSRT).kind, "boolean", "the base member's type");
    assert.equal(((useSRT.flags & EDITFLAGS.PERSIST) !== 0), true, "the subclass's own flags");
    assert.deepEqual(ClassInfo.exposeToBlue(InheritedBag).pyMethodTable.map(row => [ row.name, row.key, row.macro ]),
        [ [ "Rebuild", "Rebuild", "MAP_METHOD_AND_WRAP" ] ], "an inherited method's row names it");
    const methods = Class => Object.keys(BlueClasses._typeInfo(Class, 0)[3]).sort();
    assert.deepEqual(methods(InheritedBag), [ "Rebuild" ]);
});

test("several index rows on one member register in the bag's order", async () =>
{
    const { IndexBag } = await load(`
      @be.define({ name: "BagProbeIndexBag", members: [
        [ be.ATTR_INDEX, "first", be.READ, 0, "v" ],
        [ be.ATTR_INDEX, "second", be.READ, 1, "v" ],
        [ be.ATTR_INDEX, "third", be.READ, 2, "v" ]
      ] })
      export class IndexBag { @type.vec3 v = new Float32Array(3); }`);
    const names = Class => memberRows(Class).map(member => member.name);
    assert.deepEqual(names(IndexBag), [ "first", "second", "third" ]);
});

test("our ATTR row on the member and name of a Carbon row is a second row on that member, which the values path persists", async () =>
{
    // Two definitions on one member, as Carbon maps one member twice (ruled 2026-11-22): nothing merges.
    const { OursOnBag } = await load(`
      @be.define({ name: "BagProbeOursOnBag", members: [ [ be.ATTR, "origin", be.READ ], [ meta.ATTR, "origin", meta.PERSIST ] ] })
      export class OursOnBag { @type.int32 origin = 0; }`);
    const [ carbon, ours ] = ClassInfo.getData(OursOnBag).memberTable.filter(row => row.name === "origin");
    assert.deepEqual([ carbon.origin, carbon.editFlags, carbon.flags ], [ ClassInfo.Origin.BLUE, be.READ, be.READ ], "Carbon's row keeps Carbon's flags");
    assert.deepEqual([ ours.origin, ours.editFlags, ours.flags ], [ ClassInfo.Origin.BLUE_IMPOSTER, be.PERSIST, be.PERSIST ], "ours is its own row");
    assert.deepEqual([ carbon.key, carbon.type ], [ ours.key, ours.type ], "both read the member's facts");
    // Both rows compiled, together in Carbon's row's place, the one FindEntry finds first (IRootReader.cpp:304-320) first:
    // the row with PERSIST. A table takes a name once after its own filter.
    const compiled = ClassInfo.exposeToBlue(OursOnBag).compiled.ownMembers.filter(row => row.name === "origin");
    assert.deepEqual(compiled, [ ours, carbon ]);
    const value = new OursOnBag();
    value.origin = 5;
    assert.deepEqual(CjsGraph.get(value, { allowedOrigins: ClassInfo.valuesOrigins }), { origin: 5 }, "the values persist it through ours");
    assert.deepEqual(CjsGraph.get(value, { allowedOrigins: ClassInfo.blueOrigins, persistOnly: false }), { origin: 5 }, "Carbon's rows alone keep Carbon's row");
    assert.deepEqual(CjsGraph.get(value, { allowedOrigins: ClassInfo.blueOrigins }), {}, "which Carbon does not persist");
});
