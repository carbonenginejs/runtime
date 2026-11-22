import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { blue } from "../../src/blue/index.js";
import { mappedInterfaces, exposureChainTo } from "../../src/blue/compose/interface.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

/**
 * Declares one record shape under a fresh class, so two definitions can be
 * compared on everything but their define.
 *
 * @returns {Function} The undeclared class, its fields typed and its method marked.
 */
function Shape()
{
  const Shaped = class
  {
    position = 0;
    count = 0;
    Apply() { return this.count; }
  };
  meta.decorateField(Shaped, "position", type.float32);
  meta.decorateField(Shaped, "count", type.uint32);
  meta.decorateMethod(Shaped, "Apply", meta.noop);
  return Shaped;
}

const MEMBERS = [
  [ meta.ATTR, "position", meta.PERSIST ]
];

/**
 * A class's row facts, comparable across two classes: each row's name, key, index, VARTYPE, flags and origin, and the
 * method table's names.
 *
 * @param {Function} Constructor A defined class.
 * @returns {object} The facts.
 */
function RowFacts(Constructor)
{
  const info = ClassInfo.exposeToBlue(Constructor);
  return {
    rows: [ ...info.memberTable, ...info.compiled.ownMembers ].map(row => [ row.name, row.key, row.index, row.type, row.flags, row.origin ]),
    methods: info.pyMethodTable.map(row => [ row.name, row.key, row.macro ])
  };
}

test("meta.define with carbon records provenance and nothing else", () =>
{
  const Plain = Shape();
  meta.define(Plain, { name: "DefineCarbonPlain", members: MEMBERS });
  const Ported = Shape();
  meta.define(Ported, { name: "DefineCarbonPorted", carbon: "DefineCarbonOwner::Nested", members: MEMBERS });

  assert.equal(ClassInfo.exposeToBlue(Ported).blue, false, "no Blue stamp");

  // Rows and methods are those of the same class without a donor.
  assert.deepEqual(RowFacts(Ported), RowFacts(Plain));

  // Registration is class access for both, with the same flags; neither is exposed.
  assert.strictEqual(getRegisteredConstructor("DefineCarbonPorted"), Ported);
  assert.equal(blue.classes.GetClassRegistration("DefineCarbonPorted").flags, blue.classes.GetClassRegistration("DefineCarbonPlain").flags);
  assert.equal(mappedInterfaces(Ported).size, 0);
  assert.equal(exposureChainTo(Ported), null);

  // GetTypeInfo differs only in the class name.
  const [ portedClass, ...portedRest ] = blue.classes.GetTypeInfo(new Ported());
  const [ plainClass, ...plainRest ] = blue.classes.GetTypeInfo(new Plain());
  assert.deepEqual({ ...portedClass, classname: null }, { ...plainClass, classname: null });
  assert.deepEqual(portedRest, plainRest);
  assert.deepEqual(portedRest[2], {}, "no method is reported as Carbon's");
});

test("retired donor definition options fail before registering a class", () =>
{
  for (const namespace of [meta, CjsSchema])
    for (const option of ["donors", "modelledOn"])
    {
      const Constructor = Shape();
      const className = `RetiredDonor${option}${namespace === CjsSchema ? "schema" : "meta"}`;
      assert.throws(() => namespace.define(Constructor, {name: className, [option]: option === "donors" ? ["Native"] : "Native"}), /retired.*JSDoc/);
      assert.equal(getRegisteredConstructor(className), null);
    }
  for (const option of ["donors", "modelledOn"])
  {
    const className = `RetiredDonor${option}be`;
    assert.throws(() => CjsSchema.exposure.define({name: className, [option]: option === "donors" ? ["Native"] : "Native"})(Shape()), /retired.*JSDoc/);
    assert.equal(getRegisteredConstructor(className), null);
  }
});

