import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ICustomPersist, blue } from "../../npm/dist/blue/index.js";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { ICustomPersist as DirectPersist } from "../../npm/dist/blue/exposure/interfaces/ICustomPersist.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { MarkerTag } from "../support/markerTags.js";
import { isAbstractMethod } from "../../npm/dist/blue/exposure/abstract.js";

const exposedInterfaces = exposedInterfacesOf(ClassInfo);
const { memberRows, propertyRows } = classRows(ClassInfo);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

const methods = [ "GetWriteBufferAndSize", "ReleaseWriteBuffer", "AllocateReadBuffer", "SetBufferAndSize" ];

test("ICustomPersist registers one identity with exactly its four native abstract methods", () =>
{
  assert.equal(ICustomPersist, DirectPersist);
  assert.equal(getRegisteredClassName(ICustomPersist), "ICustomPersist");
  assert.equal(getRegisteredConstructor("ICustomPersist"), ICustomPersist);
  assert.equal(blue.classes.GetClassRegistration("ICustomPersist").type, ICustomPersist);
  assert.deepEqual(Object.getOwnPropertyNames(ICustomPersist.prototype), [ "constructor", ...methods ]);
  assert.equal(Object.getPrototypeOf(ICustomPersist.prototype), ExposureRoot.prototype);
  assert.deepEqual(memberRows(ICustomPersist), []);
  assert.deepEqual(propertyRows(ICustomPersist), []);
  // An interface has no exposure block (BLUE_INTERFACE), so no table; its IID reaches a query only through an
  // implementer's MAP_INTERFACE (BlueExposureMacros.h:171-175).
  assert.deepEqual(Array.from(exposedInterfaces(ICustomPersist)), []);
  for (const method of methods)
  {
    assert.equal(MarkerTag("ICustomPersist", method), "abstract");
  }
});

test("all ICustomPersist operations remain required, including release", () =>
{
  class MissingPersist extends ICustomPersist {}
  for (const instance of [ new ICustomPersist(), new MissingPersist() ])
  {
    for (const method of methods)
    {
      assert.throws(() => instance[method](), {
        message: new RegExp(`^ICustomPersist\\.${method}\\([^)]*\\) must be implemented\\.$`, "u")
      });
    }
  }
});

test("ICustomPersist composition records identity without installing methods", () =>
{
  class MissingPersist {}
  meta.define(MissingPersist, { name: "TestBlueCustomPersistMissing", inherit: [ ICustomPersist ] });
  const instance = new MissingPersist();
  assert.equal(BeClasses.DynamicCast(instance, ICustomPersist), instance);
  assert.equal(exposedInterfaces(MissingPersist).has(ICustomPersist), false);
  for (const method of methods)
  {
    assert.equal(method in instance, false);
    assert.equal(isAbstractMethod(MissingPersist.prototype[method]), false);
  }
  for (const method of [ "Initialize", "OnModified", "AssignTo", "SetValues" ])
  {
    assert.equal(method in instance, false);
  }
});

test("ICustomPersist preserves concrete methods and keeps nominal composition separate from query exposure", () =>
{
  const calls = [];
  const result = {};
  class Persist
  {
    GetWriteBufferAndSize(memberName, buffer, bufferSize)
    {
      calls.push([ "write", memberName, buffer, bufferSize ]);
      return result;
    }

    ReleaseWriteBuffer(buffer)
    {
      calls.push([ "release", buffer ]);
    }

    AllocateReadBuffer(memberName, bufferSize)
    {
      calls.push([ "allocate", memberName, bufferSize ]);
      return result;
    }

    SetBufferAndSize(memberName, buffer, bufferSize)
    {
      calls.push([ "set", memberName, buffer, bufferSize ]);
    }
  }
  const originals = methods.map(method => Persist.prototype[method]);
  meta.define(Persist, { name: "TestBlueCustomPersistProvider", interfaces: [ ICustomPersist ], inherit: [ ICustomPersist ] });
  const instance = new Persist();
  assert.deepEqual(methods.map(method => Persist.prototype[method]), originals);
  assert.equal(BeClasses.DynamicCast(instance, ICustomPersist), instance);
  assert.deepEqual(Array.from(exposedInterfaces(Persist)), [ExposureRoot, Persist, ICustomPersist]);
  assert.equal(BeClasses.DynamicCast(instance, ICustomPersist), instance);
  assert.deepEqual(calls, [], "nominal/query declarations must not invoke persistence callbacks");

  // Opaque arguments exercise preservation, without defining a shared output adapter.
  const buffer = {};
  const sizeOutput = {};
  assert.equal(instance.GetWriteBufferAndSize("state", buffer, sizeOutput), result);
  assert.equal(instance.ReleaseWriteBuffer(buffer), undefined);
  assert.equal(instance.AllocateReadBuffer("state", 17), result);
  assert.equal(instance.SetBufferAndSize("state", buffer, 11), undefined);
  assert.deepEqual(calls, [
    [ "write", "state", buffer, sizeOutput ],
    [ "release", buffer ],
    [ "allocate", "state", 17 ],
    [ "set", "state", buffer, 11 ]
  ]);
  assert.deepEqual(buffer, {});
  assert.deepEqual(sizeOutput, {});
});

test("matching persistence method names alone grant neither nominal nor query identity", () =>
{
  let calls = 0;
  class Decoy
  {
    GetWriteBufferAndSize() { calls++; }
    ReleaseWriteBuffer() { calls++; }
    AllocateReadBuffer() { calls++; }
    SetBufferAndSize() { calls++; }
  }
  meta.define(Decoy, { name: "TestBlueCustomPersistDecoy" });
  const instance = new Decoy();
  assert.equal(BeClasses.DynamicCast(instance, ICustomPersist), null);
  assert.equal(exposedInterfaces(Decoy).has(ICustomPersist), false);
  assert.equal(calls, 0);
});

test("ICustomPersist import registers without domain evaluation or operational startup", () =>
{
  const probe = spawnSync(process.execPath, [
    ...process.execArgv,
    "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      import { registerHooks } from "node:module";
      registerHooks({
        load(url, context, nextLoad)
        {
          if (/\\/(?:src|dist)\\/(?:audio|character|trinity|trinityal|sof)\\//.test(url)
            || /\\/(?:src|dist)\\/global\\/model\\/(?!graph\\/)/.test(url))
          {
            throw new Error("ICustomPersist import reached a domain or model: " + url);
          }
          return nextLoad(url, context);
        }
      });
      for (const name of ["document", "window", "navigator", "AudioContext", "webkitAudioContext", "Worker"])
      {
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get() { throw new Error("ICustomPersist import touched " + name); }
        });
      }
      for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"])
      {
        globalThis[name] = () => { throw new Error("ICustomPersist import started " + name); };
      }
      const shared = await import("./npm/dist/blue/index.js");
      const { blue: probeBlue } = await import("./npm/dist/blue/index.js");
      assert.equal((probeBlue.classes.GetClassRegistration("ICustomPersist") ?? {}).type ?? null, shared.ICustomPersist);
      assert.equal(shared.blue.classes.GetClassRegistration("ICustomPersist").type, shared.ICustomPersist);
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
