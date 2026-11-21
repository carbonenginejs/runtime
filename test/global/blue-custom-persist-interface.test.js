import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../src/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ICustomPersist, blue } from "@carbonenginejs/runtime/blue";
import { CjsSchema, meta } from "@carbonenginejs/runtime/schema";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { ICustomPersist as DirectPersist } from "../../src/blue/exposure/ICustomPersist.js";
import { mappedInterfaces } from "../../src/blue/compose/interface.js";
import { MarkerTag } from "../support/markerTags.js";
import { isAbstractMethod } from "../../src/global/blueexposure/abstract.js";
const { memberRows, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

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
  assert.deepEqual(Array.from(mappedInterfaces(ICustomPersist)), [ExposureRoot]);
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

test("ICustomPersist composition installs missing obligations without inventing lifecycle methods", () =>
{
  class MissingPersist {}
  CjsSchema.exposure.inherit(ICustomPersist)(MissingPersist);
  meta.define(MissingPersist, { name: "TestBlueCustomPersistMissing" });
  const instance = new MissingPersist();
  assert.equal(CjsGraph.cast(instance, ICustomPersist), instance);
  assert.equal(mappedInterfaces(MissingPersist).has(ICustomPersist), false);
  for (const method of methods)
  {
    assert.equal(isAbstractMethod(MissingPersist.prototype[method]), true);
    assert.throws(() => instance[method](), /must be implemented|does not implement/u);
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
  CjsSchema.exposure.inherit(ICustomPersist)(Persist);
  CjsSchema.exposure.mapInterface(ICustomPersist)(Persist);
  meta.define(Persist, { name: "TestBlueCustomPersistProvider" });
  const instance = new Persist();
  assert.deepEqual(methods.map(method => Persist.prototype[method]), originals);
  assert.equal(CjsGraph.cast(instance, ICustomPersist), instance);
  assert.deepEqual(Array.from(mappedInterfaces(Persist)), [ExposureRoot, Persist, ICustomPersist]);
  assert.equal(CjsGraph.cast(instance, ICustomPersist), instance);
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
  assert.equal(CjsGraph.cast(instance, ICustomPersist), null);
  assert.equal(mappedInterfaces(Decoy).has(ICustomPersist), false);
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
      const shared = await import("@carbonenginejs/runtime/blue");
      const { blue: probeBlue } = await import("@carbonenginejs/runtime/blue");
      assert.equal(probeBlue.classes.Get("ICustomPersist"), shared.ICustomPersist);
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
