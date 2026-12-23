import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ITriFunction, ITriScalarFunction, ITriVectorFunction, ITriQuaternionFunction,
  ITriColorFunction, ITriCurveLength, blue
} from "../../npm/dist/blue/index.js";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { ITriFunction as DirectFunction } from "../../npm/dist/blue/interfaces/ITriFunction.js";
import { ITriScalarFunction as DirectScalar } from "../../npm/dist/blue/interfaces/ITriScalarFunction.js";
import { ITriVectorFunction as DirectVector } from "../../npm/dist/blue/interfaces/ITriVectorFunction.js";
import { ITriQuaternionFunction as DirectQuaternion } from "../../npm/dist/blue/interfaces/ITriQuaternionFunction.js";
import { ITriColorFunction as DirectColor } from "../../npm/dist/blue/interfaces/ITriColorFunction.js";
import { ITriCurveLength as DirectLength } from "../../npm/dist/blue/interfaces/ITriCurveLength.js";
import { ITriDuration } from "../../npm/dist/trinity/curves/ITriDuration.js";
import { ITr2ValueBinding } from "../../npm/dist/trinity/curves/ITr2ValueBinding.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { MarkerTag } from "../support/markerTags.js";
import { isAbstractMethod } from "../../npm/dist/blue/exposure/abstract.js";

const exposedInterfaces = exposedInterfacesOf(ClassInfo);
const { memberRows, propertyRows } = classRows(ClassInfo);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

const contracts = [
  {
    name: "ITriFunction", Contract: ITriFunction, direct: DirectFunction,
    own: [ "UpdateValue", "Reset" ], abstract: [ "UpdateValue" ]
  },
  {
    name: "ITriScalarFunction", Contract: ITriScalarFunction, direct: DirectScalar, base: ITriFunction,
    own: [ "Update", "GetValueAt", "ScaleTime", "Update__Ticks", "GetValueAt__Ticks" ], abstract: [ "Update", "GetValueAt", "ScaleTime" ],
    ticks: [ "Update__Ticks", "GetValueAt__Ticks" ]
  },
  {
    name: "ITriVectorFunction", Contract: ITriVectorFunction, direct: DirectVector, base: ITriFunction,
    own: [ "Update", "GetValueAt", "GetValueDotAt", "GetValueDoubleDotAt", "InterpolatedPosition",
      "Update__Ticks", "GetValueAt__Ticks", "GetValueDotAt__Ticks", "GetValueDoubleDotAt__Ticks" ],
    abstract: [ "Update", "GetValueAt", "GetValueDotAt", "GetValueDoubleDotAt", "InterpolatedPosition" ],
    ticks: [ "Update__Ticks", "GetValueAt__Ticks", "GetValueDotAt__Ticks", "GetValueDoubleDotAt__Ticks" ]
  },
  {
    name: "ITriQuaternionFunction", Contract: ITriQuaternionFunction, direct: DirectQuaternion, base: ITriFunction,
    own: [ "Update", "GetValueAt", "GetValueDotAt", "GetValueDoubleDotAt",
      "Update__Ticks", "GetValueAt__Ticks", "GetValueDotAt__Ticks", "GetValueDoubleDotAt__Ticks" ],
    abstract: [ "Update", "GetValueAt", "GetValueDotAt", "GetValueDoubleDotAt" ],
    ticks: [ "Update__Ticks", "GetValueAt__Ticks", "GetValueDotAt__Ticks", "GetValueDoubleDotAt__Ticks" ]
  },
  {
    name: "ITriColorFunction", Contract: ITriColorFunction, direct: DirectColor, base: ITriFunction,
    own: [ "Update", "GetValueAt", "Update__Ticks", "GetValueAt__Ticks" ], abstract: [ "Update", "GetValueAt" ],
    ticks: [ "Update__Ticks", "GetValueAt__Ticks" ]
  },
  {
    name: "ITriCurveLength", Contract: ITriCurveLength, direct: DirectLength,
    own: [ "Length" ], abstract: [ "Length" ]
  },
  {
    name: "ITriDuration", Contract: ITriDuration,
    own: [ "Start", "SetStartTime", "Sort", "ScaleTime", "Reverse", "ScaleValue", "Length", "Extrapolation" ],
    abstract: [ "Start", "SetStartTime", "Sort", "ScaleTime", "Reverse", "ScaleValue", "Length", "Extrapolation" ]
  },
  {
    name: "ITr2ValueBinding", Contract: ITr2ValueBinding,
    own: [ "CopyValue", "CopyValueAt" ], abstract: [ "CopyValue" ]
  }
];

for (const { name, Contract, direct, base, own, abstract, ticks = [] } of contracts)
{
  const required = base ? [ "UpdateValue", ...abstract ] : abstract;
  const hasReset = Contract === ITriFunction || base === ITriFunction;

  test(`${name} registers its exact native method inventory and empty data schema`, () =>
  {
    if (direct) assert.equal(Contract, direct);
    assert.equal(getRegisteredClassName(Contract), name);
    assert.equal(getRegisteredConstructor(name), Contract);
    assert.equal(blue.classes.GetClassRegistration(name).type, Contract);
    assert.deepEqual(Object.getOwnPropertyNames(Contract.prototype), [ "constructor", ...own ]);
    assert.equal(Object.getPrototypeOf(Contract.prototype), base ? base.prototype : ExposureRoot.prototype);
    assert.deepEqual(memberRows(Contract), []);
    assert.deepEqual(propertyRows(Contract), []);
    // An interface has no exposure block (BLUE_INTERFACE), so no table; its IID reaches a query only through an
    // implementer's MAP_INTERFACE (BlueExposureMacros.h:171-175).
    assert.deepEqual(Array.from(exposedInterfaces(Contract)), []);
    for (const method of required)
    {
      assert.equal(isAbstractMethod(Contract.prototype[method]), true, `${name}.${method}`);
    }
    if (hasReset) assert.equal(MarkerTag(name, "Reset"), "implemented");
    // Carbon's Be::Time overloads: one shared TimeAsDouble forward per interface, overridden where Carbon differs.
    for (const method of ticks)
    {
      assert.equal(MarkerTag(name, method), "adapted", `${name}.${method}`);
    }
  });

  test(`${name} inherits required operations and Reset while a bag alone installs no operations`, () =>
  {
    class Derived extends Contract {}
    meta.define(Derived, { name: `TestCurvePrerequisiteDerived${name}` });
    class Composed {}
    meta.define(Composed, { name: `TestCurvePrerequisiteMissing${name}`, inherit: [ Contract ] });
    const composed = new Composed();
    assert.equal(BeClasses.DynamicCast(composed, Contract), composed);
    if (base) assert.equal(BeClasses.DynamicCast(composed, base), composed);
    assert.deepEqual(Array.from(exposedInterfaces(Composed)), []);
    for (const instance of [ new Contract(), new Derived() ])
    {
      for (const method of required)
      {
        assert.throws(() => instance[method](), /must be implemented|does not implement/u, `${name}.${method}`);
      }
      // Each native contract derives from IRoot; ancestry does not add query exposure.
      assert.equal(instance.GetRootObject(), instance);
      assert.equal(instance.QueryInterface(Contract, 1), null);
      if (hasReset)
      {
        // The interface declares no member, so only its _type is written, and Reset adds no state.
        assert.deepEqual(Object.keys(instance.GetValues()), [ "_type" ]);
        const own = Object.keys(instance);
        // And no stray own field: apart from the graph's, an interface instance holds nothing.
        assert.deepEqual(own.filter(key => key !== "__cjs"), []);
        assert.equal(instance.Reset(), undefined);
        assert.deepEqual(Object.keys(instance), own);
      }
      for (const method of [ "Initialize", "AssignTo" ])
      {
        assert.equal(method in instance, false, `${name} must not install ${method}`);
      }
    }
    for (const method of required)
    {
      assert.equal(method in composed, false, "the bag does not install even an abstract body");
    }
    // A concrete default also needs an explicit declaration on a secondary-base consumer.
    if (hasReset) assert.equal("Reset" in composed, false);
    // Reset's state remains the interface's JSDoc tag.
    if (hasReset) assert.equal(MarkerTag(name, "Reset"), "implemented");
  });

  test(`${name} keeps concrete operations and raw arguments separate from explicit query exposure`, () =>
  {
    const calls = [];
    const result = {};
    const record = (method, args) =>
    {
      calls.push([ method, ...args ]);
      return result;
    };
    // These are real inherited implementations; composing a contract must not
    // wrap them, coerce their inputs, choose an output adapter, or invoke them.
    class Operations
    {
      UpdateValue(...args) { return record("UpdateValue", args); }
      Reset(...args) { return record("Reset", args); }
      Update(...args) { return record("Update", args); }
      GetValueAt(...args) { return record("GetValueAt", args); }
      ScaleTime(...args) { return record("ScaleTime", args); }
      GetValueDotAt(...args) { return record("GetValueDotAt", args); }
      GetValueDoubleDotAt(...args) { return record("GetValueDoubleDotAt", args); }
      InterpolatedPosition(...args) { return record("InterpolatedPosition", args); }
      Start(...args) { return record("Start", args); }
      SetStartTime(...args) { return record("SetStartTime", args); }
      Sort(...args) { return record("Sort", args); }
      Reverse(...args) { return record("Reverse", args); }
      ScaleValue(...args) { return record("ScaleValue", args); }
      Length(...args) { return record("Length", args); }
      Extrapolation(...args) { return record("Extrapolation", args); }
      CopyValue(...args) { return record("CopyValue", args); }
    }
    class Consumer extends Operations {}
    const methods = hasReset ? [ ...required, "Reset" ] : required;
    meta.define(Consumer, { name: `TestCurvePrerequisiteConcrete${name}`, interfaces: [ Contract ], inherit: [ Contract ] });
    const instance = new Consumer();
    for (const method of methods) assert.equal(instance[method], Operations.prototype[method]);
    assert.equal(BeClasses.DynamicCast(instance, Contract), instance);
    assert.deepEqual(Array.from(exposedInterfaces(Consumer)), [ExposureRoot, Consumer, Contract]);
    if (base)
    {
      assert.equal(BeClasses.DynamicCast(instance, base), instance);
      assert.equal(exposedInterfaces(Consumer).has(base), false);
    }
    assert.deepEqual(calls, []);

    const time = 2 ** 40 + 0.125;
    const out = { untouched: true };
    const scale = { valueOf() { throw new Error("The contract coerced a caller-owned argument"); } };
    const outputMethods = [ "Update", "GetValueAt", "GetValueDotAt", "GetValueDoubleDotAt", "InterpolatedPosition" ];
    const expected = [];
    for (const method of methods)
    {
      let args = [];
      if ([ "UpdateValue", "SetStartTime" ].includes(method)) args = [ time ];
      else if ([ "ScaleTime", "ScaleValue" ].includes(method)) args = [ scale ];
      else if (outputMethods.includes(method)) args = Contract === ITriScalarFunction ? [ time ] : [ out, time ];
      assert.equal(instance[method](...args), result, `${name}.${method} return value`);
      expected.push([ method, ...args ]);
    }
    assert.deepEqual(calls, expected);
    assert.deepEqual(out, { untouched: true });
    assert.equal("Initialize" in instance, false);
    assert.equal("SetValues" in instance, false);
  });
}

test("curve method names alone grant no nominal or query identities", () =>
{
  class Decoy
  {
    UpdateValue() {}
    Reset() {}
    Update() {}
    GetValueAt() {}
    ScaleTime() {}
    GetValueDotAt() {}
    GetValueDoubleDotAt() {}
    InterpolatedPosition() {}
    Start() {}
    SetStartTime() {}
    Sort() {}
    Reverse() {}
    ScaleValue() {}
    Length() {}
    Extrapolation() {}
    CopyValue() {}
  }
  meta.define(Decoy, { name: "TestCurvePrerequisiteDecoy" });
  const decoy = new Decoy();
  for (const { Contract } of contracts) assert.equal(BeClasses.DynamicCast(decoy, Contract), null);
  assert.deepEqual(Array.from(exposedInterfaces(Decoy)), []);
});

test("curve interfaces import inertly without pulling domain consumers or model infrastructure", () =>
{
  const probe = spawnSync(process.execPath, [
    ...process.execArgv,
    "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      import { registerHooks } from "node:module";
      const trinityModules = new Set();
      registerHooks({
        load(url, context, nextLoad)
        {
          const allowed = url.match(/\\/(?:src|dist)\\/trinity\\/curves\\/(ITriDuration|ITr2ValueBinding)\\.js$/);
          if (allowed) trinityModules.add(allowed[1]);
          if ((!allowed && /\\/(?:src|dist)\\/(?:audio|character|trinity|trinityal|sof)\\//.test(url))
            || /\\/(?:src|dist)\\/global\\/model\\/(?!graph\\/)/.test(url))
          {
            throw new Error("Curve interface import reached an unrequested domain or model: " + url);
          }
          return nextLoad(url, context);
        }
      });
      for (const name of ["document", "window", "navigator", "AudioContext", "webkitAudioContext", "Worker"])
      {
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get() { throw new Error("Curve interface import touched " + name); }
        });
      }
      for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"])
      {
        globalThis[name] = () => { throw new Error("Curve interface import started " + name); };
      }
      const shared = await import("./npm/dist/blue/index.js");
      const { blue: probeBlue } = await import("./npm/dist/blue/index.js");
      assert.deepEqual(Array.from(trinityModules), []);
      for (const name of ["ITriFunction", "ITriScalarFunction", "ITriVectorFunction", "ITriQuaternionFunction", "ITriColorFunction", "ITriCurveLength"])
      {
        assert.equal(typeof shared[name], "function");
        assert.equal((probeBlue.classes.GetClassRegistration(name) ?? {}).type ?? null, shared[name]);
        assert.equal(shared.blue.classes.GetClassRegistration(name).type, shared[name]);
      }
      const { ITriDuration } = await import("./npm/dist/trinity/curves/ITriDuration.js");
      const { ITr2ValueBinding } = await import("./npm/dist/trinity/curves/ITr2ValueBinding.js");
      for (const [name, Contract] of [["ITriDuration", ITriDuration], ["ITr2ValueBinding", ITr2ValueBinding]])
      {
        assert.equal((probeBlue.classes.GetClassRegistration(name) ?? {}).type ?? null, Contract);
        assert.equal(shared.blue.classes.GetClassRegistration(name).type, Contract);
      }
      assert.deepEqual(Array.from(trinityModules).sort(), ["ITr2ValueBinding", "ITriDuration"]);
      assert.equal(shared.blue.os.GetInfo().pumpTicksTotal, 0);
      assert.equal(shared.blue.resMan.GetPendingLoads(), 0);
      assert.equal(shared.blue.resMan.GetPendingPrepares(), 0);
      assert.equal(shared.blue.resMan.workerLoader.worker, null);
    `
  ], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    encoding: "utf8"
  });
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
});
