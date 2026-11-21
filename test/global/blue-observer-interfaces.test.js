import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../src/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  IBlueEventListener, IBluePlacementObserver, IBlueMultiPlacementObserver, PositionDescription, blue
} from "@carbonenginejs/runtime/blue";
import { CjsSchema, meta } from "@carbonenginejs/runtime/schema";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { vec3 } from "@carbonenginejs/runtime/math/vec3";
import { IBlueEventListener as DirectListener } from "../../src/blue/interfaces/IBlueEventListener.js";
import { IBluePlacementObserver as DirectObserver } from "../../src/blue/interfaces/IBluePlacementObserver.js";
import { IBlueMultiPlacementObserver as DirectMultiObserver } from "../../src/blue/interfaces/IBlueMultiPlacementObserver.js";
import { PositionDescription as DirectPosition } from "../../src/blue/interfaces/PositionDescription.js";
import { mappedInterfaces } from "../../src/blue/compose/interface.js";
import { isAbstractMethod } from "../../src/global/blueexposure/abstract.js";
const { memberRows, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

test("Blue observer interfaces register one identity and only their native abstract methods", () =>
{
  for (const [Type, direct, name, method] of [
    [IBlueEventListener, DirectListener, "IBlueEventListener", "HandleEvent"],
    [IBluePlacementObserver, DirectObserver, "IBluePlacementObserver", "UpdatePlacement"],
    [IBlueMultiPlacementObserver, DirectMultiObserver, "IBlueMultiPlacementObserver", "UpdatePlacements"]
  ])
  {
    assert.equal(Type, direct);
    assert.equal(getRegisteredClassName(Type), name);
    assert.equal(getRegisteredConstructor(name), Type);
    assert.equal(blue.classes.GetClassRegistration(name).type, Type);
    assert.equal(isAbstractMethod(Type.prototype[method]), true);
    assert.deepEqual(memberRows(Type), []);
    assert.deepEqual(propertyRows(Type), []);
    assert.deepEqual(Object.getOwnPropertyNames(Type.prototype), ["constructor", method]);
    assert.equal(Object.getPrototypeOf(Type.prototype), ExposureRoot.prototype);
    assert.deepEqual(Array.from(mappedInterfaces(Type)), [ExposureRoot]);
  }
});

test("Blue observer interfaces fail when their pure operations are unimplemented", () =>
{
  class MissingListener extends IBlueEventListener {}
  class MissingObserver extends IBluePlacementObserver {}
  class MissingMultiObserver extends IBlueMultiPlacementObserver {}
  for (const listener of [new IBlueEventListener(), new MissingListener()])
  {
    assert.throws(() => listener.HandleEvent("event"), /IBlueEventListener\.HandleEvent\([^)]*\) must be implemented/u);
  }
  for (const observer of [new IBluePlacementObserver(), new MissingObserver()])
  {
    assert.throws(() => observer.UpdatePlacement(null, null, null), /IBluePlacementObserver\.UpdatePlacement\([^)]*\) must be implemented/u);
  }
  for (const observer of [new IBlueMultiPlacementObserver(), new MissingMultiObserver()])
  {
    assert.throws(() => observer.UpdatePlacements([]), /IBlueMultiPlacementObserver\.UpdatePlacements\([^)]*\) must be implemented/u);
  }
});

test("PositionDescription is an unregistered native-shaped aggregate value record", () =>
{
  assert.equal(PositionDescription, DirectPosition);
  const position = new PositionDescription();
  assert.deepEqual(Object.keys(position), ["front_x", "front_y", "front_z", "pos_x", "pos_y", "pos_z"]);
  assert.deepEqual(Object.values(position), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(Object.getOwnPropertyNames(PositionDescription.prototype), ["constructor"]);
  assert.equal(Object.getPrototypeOf(PositionDescription.prototype), Object.prototype);
  assert.equal(getRegisteredClassName(PositionDescription), null);
  assert.equal(getRegisteredConstructor("PositionDescription"), null);
  assert.equal(blue.classes.GetClassRegistration("PositionDescription"), null);
  position.front_z = 1;
  position.pos_x = 3.5;
  assert.equal(new PositionDescription().pos_x, 0);
  assert.equal("Initialize" in position, false);
  assert.equal("SetValues" in position, false);
});

test("multi-placement composition preserves the caller's ordered records without implicit query exposure", () =>
{
  const received = [];
  class MultiObserver
  {
    UpdatePlacements(positions)
    {
      received.push(positions);
    }
  }
  const implementation = MultiObserver.prototype.UpdatePlacements;
  CjsSchema.exposure.inherit(IBlueMultiPlacementObserver)(MultiObserver, { kind: "class" });
  CjsSchema.exposure.mapInterface(IBlueMultiPlacementObserver)(MultiObserver);
  meta.define(MultiObserver, { name: "TestBlueMultiPlacementObserverProvider" });
  const observer = new MultiObserver();
  const first = new PositionDescription();
  first.front_z = 1;
  first.pos_x = 12;
  const second = new PositionDescription();
  second.front_x = 1;
  second.pos_y = -5;
  const positions = [first, second];
  assert.equal(observer.UpdatePlacements(positions), undefined);
  assert.equal(MultiObserver.prototype.UpdatePlacements, implementation);
  assert.equal(received[0], positions);
  assert.equal(received[0][0], first);
  assert.equal(received[0][1], second);
  assert.equal(first.pos_x, 12);
  assert.equal(second.pos_y, -5);
  assert.equal(CjsGraph.cast(observer, IBlueMultiPlacementObserver), observer);
  assert.equal(CjsGraph.cast({ UpdatePlacements() {} }, IBlueMultiPlacementObserver), null);
  assert.deepEqual(mappedInterfaces(MultiObserver), new Set([ExposureRoot, MultiObserver, IBlueMultiPlacementObserver]));
});

test("Blue observer composition retains concrete calls and requires explicit query exposure", () =>
{
  const calls = [];
  class Observer
  {
    HandleEvent(eventName)
    {
      calls.push(["event", eventName]);
    }

    UpdatePlacement(front, top, position)
    {
      calls.push(["placement", front, top, position]);
    }
  }
  const handleEvent = Observer.prototype.HandleEvent;
  const updatePlacement = Observer.prototype.UpdatePlacement;
  CjsSchema.exposure.inherit(IBlueEventListener, IBluePlacementObserver)(Observer, { kind: "class" });
  CjsSchema.exposure.mapInterface(IBlueEventListener, IBluePlacementObserver)(Observer);
  meta.define(Observer, { name: "TestBlueObserverInterfaceProvider" });

  const observer = new Observer();
  assert.equal(Observer.prototype.HandleEvent, handleEvent);
  assert.equal(Observer.prototype.UpdatePlacement, updatePlacement);
  assert.equal(CjsGraph.cast(observer, IBlueEventListener), observer);
  assert.equal(CjsGraph.cast(observer, IBluePlacementObserver), observer);
  assert.equal(CjsGraph.cast({ HandleEvent() {} }, IBlueEventListener), null);

  const eventName = "音楽_\u{1f3b5}";
  const front = vec3.fromValues(0, 0, 1);
  const top = vec3.fromValues(0, 1, 0);
  const position = vec3.fromValues(12, -3, 4);
  assert.equal(observer.HandleEvent(eventName), undefined);
  assert.equal(observer.UpdatePlacement(front, top, position), undefined);
  assert.deepEqual(calls, [["event", eventName], ["placement", front, top, position]]);
  assert.equal(calls[1][1], front);
  assert.equal(calls[1][2], top);
  assert.equal(calls[1][3], position);
  assert.deepEqual(Array.from(position), [12, -3, 4]);

  assert.deepEqual(mappedInterfaces(Observer), new Set([ExposureRoot, Observer, IBlueEventListener, IBluePlacementObserver]));
  assert.equal("Initialize" in observer, false);
  assert.equal("SetValues" in observer, false);
});

test("Blue observer contracts import without domain evaluation or operational startup", () =>
{
  const guard = String.raw`
    export async function load(url, context, nextLoad)
    {
      if (/\/(?:src|dist)\/(?:audio|character|trinity|trinityal|sof)\//.test(url)
        || /\/(?:src|dist)\/global\/model\/(?!graph\/)/.test(url))
      {
        throw new Error("Observer contract import reached a domain or model: " + url);
      }
      return nextLoad(url, context);
    }
  `;
  const probe = spawnSync(process.execPath, [
    ...process.execArgv,
    "--experimental-loader", `data:text/javascript,${encodeURIComponent(guard)}`,
    "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      for (const name of ["document", "window", "navigator", "AudioContext", "webkitAudioContext", "Worker"])
      {
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get() { throw new Error("Observer contract import touched " + name); }
        });
      }
      for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"])
      {
        globalThis[name] = () => { throw new Error("Observer contract import started " + name); };
      }
      const shared = await import("@carbonenginejs/runtime/blue");
      const { CjsSchema } = await import("@carbonenginejs/runtime/schema");
      assert.equal(CjsSchema.getConstructor("IBlueEventListener"), shared.IBlueEventListener);
      assert.equal(CjsSchema.getConstructor("IBluePlacementObserver"), shared.IBluePlacementObserver);
      assert.equal(CjsSchema.getConstructor("IBlueMultiPlacementObserver"), shared.IBlueMultiPlacementObserver);
      assert.equal(CjsSchema.getConstructor("PositionDescription"), null);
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
