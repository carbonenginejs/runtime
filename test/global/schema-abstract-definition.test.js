import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import * as classRegistry from "../../src/blue/exposure/classes/registry.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { isAbstractMethod } from "../../src/global/blueexposure/abstract.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

const { ClassRegistrarNullFactory, getClassRegistrationRevision } = classRegistry;

const registry = new BlueClasses();
const routes = [
  ["explicit", (Constructor, definition) => meta.define(Constructor, definition)],
  ["type", (Constructor, definition) => meta.define(definition)(Constructor)],
  // In decorator syntax the field decorators and the define share the class's own metadata object (context.metadata).
  ["stage3", (Constructor, definition, metadata = ClassInfo.metadataOf(Constructor)) => meta.define(definition)(Constructor, {kind: "class", metadata})],
];

function remove(...names)
{
  registry.UnregisterClasses(names.map(name => ({name})));
}

for (const [route, define] of routes)
{
  test(`${route} definition registers abstract identity with a callable refusal`, () =>
  {
    let constructions = 0;
    class Abstract
    {
      value = 3;
      constructor() { constructions++; }
    }
    const name = `AbstractDefinition_${route}`;
    const revision = getClassRegistrationRevision();
    assert.equal(ClassInfo.hasData(Abstract), false);
    meta.decorateField(Abstract, "value", type.float32);
    define(Abstract, {name: name, abstract: true});
    try
    {
      assert.equal(getClassRegistrationRevision(), revision + 1, "one registration");
      for (const registeredName of [name])
      {
        assert.deepEqual(registry.GetClassRegistration(registeredName), {
          name: registeredName, type: Abstract, createFn: ClassRegistrarNullFactory, flags: 1, classInfo: ClassInfo.exposeToBlue(Abstract),
        });
        assert.strictEqual(getRegisteredConstructor(registeredName), Abstract);
        assert.equal(registry.FindClsid(registeredName), registeredName);
        assert.equal(registry.CreateInstance(registeredName), null);
        assert.equal(registry.CreateInstanceFromName(registeredName), null);
        assert.equal(registry.GetClassRegistration(registeredName).createFn(), null);
      }
      assert.equal(carbonTypeOfEntry(memberRows(Abstract)[0]).kind, "float32");
      assert.equal(constructions, 0, "registration, inspection and refused creation do not construct");
      assert.equal(new Abstract().value, 3, "direct construction remains usable");
      assert.equal(constructions, 1);
    }
    finally { remove(name); }
  });
}

test("abstract registration is own-class policy rather than inherited metadata or static state", () =>
{
  let constructions = 0;
  class Base
  {
    static abstract = true;
    constructor() { constructions++; }
  }
  class Concrete extends Base {}
  class ExplicitConcrete extends Base {}
  class AbstractChild extends Base {}
  class UnregisteredChild extends Base {}
  const names = ["OwnAbstractBase", "OwnConcreteChild", "OwnExplicitConcrete", "OwnAbstractChild"];
  meta.define(Base, {name: names[0], abstract: true});
  meta.define(Concrete, {name: names[1]});
  meta.define({name: names[2], abstract: false})(ExplicitConcrete);
  meta.define({name: names[3], abstract: true})(AbstractChild);
  try
  {
    assert.equal(((ClassInfo.getData(Base).flags & 1) !== 0), true);
    assert.equal(((ClassInfo.getData(ExplicitConcrete).flags & 1) !== 0), false);
    assert.equal(((ClassInfo.getData(AbstractChild).flags & 1) !== 0), true);
    assert.equal(registry.CreateInstance(names[0]), null);
    assert.equal(registry.CreateInstance(names[3]), null);
    assert.equal(constructions, 0);
    assert.strictEqual(Object.getPrototypeOf(registry.CreateInstance(names[1])), Concrete.prototype);
    assert.strictEqual(Object.getPrototypeOf(registry.CreateInstance(names[2])), ExplicitConcrete.prototype);
    assert.equal(registry.GetClassRegistration(names[1]).flags, 0);
    assert.equal(registry.GetClassRegistration(names[2]).flags, 0);
    assert.equal(constructions, 2);
  }
  finally { remove(...names); }
});

test("skipRegistration builds the record and registers nothing, as BlueList_Impl's exposure (BlueListUtil.h:236-242)", () =>
{
  class Unregistered { value = 0; }
  meta.decorateField(Unregistered, "value", type.int32);
  const revision = getClassRegistrationRevision();
  meta.define(Unregistered, {name: "SkipRegistrationDefined", skipRegistration: true, members: [[meta.ATTR, "value", meta.READWRITE]]});
  assert.equal(getClassRegistrationRevision(), revision, "no registration");
  assert.equal(registry.GetClassRegistration("SkipRegistrationDefined"), null);
  assert.equal(ClassInfo.getData(Unregistered).exposed, true);
  assert.equal(memberRows(Unregistered)[0].name, "value");
  class Invalid {}
  assert.throws(() => meta.define(Invalid, {name: "SkipRegistrationInvalid", skipRegistration: "yes"}), /skipRegistration must be a boolean/);
});

test("abstract method provenance alone does not select class factory refusal", () =>
{
  class MethodOnly { Work() {} }
  meta.decorateMethod(MethodOnly, "Work", meta.abstract);
  meta.define(MethodOnly, {name: "AbstractMethodOnly"});
  try
  {
    assert.equal(isAbstractMethod(MethodOnly.prototype["Work"]), true);
    assert.strictEqual(Object.getPrototypeOf(registry.CreateInstance("AbstractMethodOnly")), MethodOnly.prototype);
  }
  finally { remove("AbstractMethodOnly"); }
});

for (const [route, define] of routes)
{
  test(`${route} rejects nonboolean abstract declarations before registration and permits a corrected retry`, () =>
  {
    const invalid = [undefined, null, 0, 1, "true", "false", {}, [], new Boolean(true)];
    for (const [index, value] of invalid.entries())
    {
      class Invalid {}
      const name = `InvalidAbstract_${route}_${index}`;
      const revision = getClassRegistrationRevision();
      assert.throws(() => define(Invalid, {name: name, abstract: value}), /abstract must be a boolean/);
      assert.equal(registry.GetClassRegistration(name), null);
      assert.equal(getRegisteredClassName(Invalid), null);
      assert.equal(getClassRegistrationRevision(), revision);
      define(Invalid, {name: name, abstract: false});
      try
      {
        assert.equal(((ClassInfo.getData(Invalid).flags & 1) !== 0), false);
        assert.strictEqual(Object.getPrototypeOf(registry.CreateInstance(name)), Invalid.prototype);
      }
      finally { remove(name); }
    }
  });
}

test("invalid Stage-3 declaration does not consume field metadata before a corrected retry", () =>
{
  class Staged {}
  const metadata = {};
  type.float32(undefined, {kind: "field", name: "value", metadata, addInitializer() {}});
  const context = {kind: "class", metadata};
  assert.throws(() => meta.define({name: "InvalidAbstractStaged", abstract: null})(Staged, context), /abstract must be a boolean/);
  assert.equal(ClassInfo.hasData(Staged), false);
  meta.define({name: "ValidAbstractStaged", abstract: true})(Staged, context);
  try
  {
    assert.equal(carbonTypeOfEntry(memberRows(Staged)[0]).kind, "float32");
    assert.equal(registry.CreateInstance("ValidAbstractStaged"), null);
  }
  finally { remove("ValidAbstractStaged"); }
});

test("inherited definition properties do not declare an abstract construction policy", () =>
{
  class Concrete {}
  const definition = Object.assign(Object.create({abstract: true}), {name: "InheritedDefinitionAbstract"});
  meta.define(Concrete, definition);
  try
  {
    assert.strictEqual(Object.getPrototypeOf(registry.CreateInstance("InheritedDefinitionAbstract")), Concrete.prototype);
  }
  finally { remove("InheritedDefinitionAbstract"); }
});
