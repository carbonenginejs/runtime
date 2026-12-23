import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  IBlueEventListener, IBluePlacementObserver, IBlueMultiPlacementObserver, PositionDescription, blue
} from "../../npm/dist/blue/index.js";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { IBlueEventListener as DirectListener } from "../../npm/dist/blue/interfaces/IBlueEventListener.js";
import { IBluePlacementObserver as DirectObserver } from "../../npm/dist/blue/interfaces/IBluePlacementObserver.js";
import { IBlueMultiPlacementObserver as DirectMultiObserver } from "../../npm/dist/blue/interfaces/IBlueMultiPlacementObserver.js";
import { PositionDescription as DirectPosition } from "../../npm/dist/blue/interfaces/PositionDescription.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { isAbstractMethod } from "../../npm/dist/blue/exposure/abstract.js";

const exposedInterfaces = exposedInterfacesOf(ClassInfo);
const { memberRows, propertyRows } = classRows(ClassInfo);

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
    // An interface has no exposure block (BLUE_INTERFACE), so no table; its IID reaches a query only through an
    // implementer's MAP_INTERFACE (BlueExposureMacros.h:171-175).
    assert.deepEqual(Array.from(exposedInterfaces(Type)), []);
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
  meta.define(MultiObserver, { name: "TestBlueMultiPlacementObserverProvider", interfaces: [ IBlueMultiPlacementObserver ], inherit: [ IBlueMultiPlacementObserver ] });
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
  assert.equal(BeClasses.DynamicCast(observer, IBlueMultiPlacementObserver), observer);
  assert.equal(BeClasses.DynamicCast({ UpdatePlacements() {} }, IBlueMultiPlacementObserver), null);
  assert.deepEqual(exposedInterfaces(MultiObserver), new Set([ExposureRoot, MultiObserver, IBlueMultiPlacementObserver]));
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
  meta.define(Observer, { name: "TestBlueObserverInterfaceProvider", interfaces: [ IBlueEventListener, IBluePlacementObserver ], inherit: [ IBlueEventListener, IBluePlacementObserver ] });

  const observer = new Observer();
  assert.equal(Observer.prototype.HandleEvent, handleEvent);
  assert.equal(Observer.prototype.UpdatePlacement, updatePlacement);
  assert.equal(BeClasses.DynamicCast(observer, IBlueEventListener), observer);
  assert.equal(BeClasses.DynamicCast(observer, IBluePlacementObserver), observer);
  assert.equal(BeClasses.DynamicCast({ HandleEvent() {} }, IBlueEventListener), null);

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

  assert.deepEqual(exposedInterfaces(Observer), new Set([ExposureRoot, Observer, IBlueEventListener, IBluePlacementObserver]));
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
      const shared = await import(${JSON.stringify(new URL("../../npm/dist/blue/index.js", import.meta.url).href)});
      const { blue: probeBlue } = shared;
      assert.equal((probeBlue.classes.GetClassRegistration("IBlueEventListener") ?? {}).type ?? null, shared.IBlueEventListener);
      assert.equal((probeBlue.classes.GetClassRegistration("IBluePlacementObserver") ?? {}).type ?? null, shared.IBluePlacementObserver);
      assert.equal((probeBlue.classes.GetClassRegistration("IBlueMultiPlacementObserver") ?? {}).type ?? null, shared.IBlueMultiPlacementObserver);
      assert.equal((probeBlue.classes.GetClassRegistration("PositionDescription") ?? {}).type ?? null, null);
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
