import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueList, BlueWeakRef, ClassInfo, IBlueAsyncResNotifyTarget, IRoot } from "../../npm/dist/blue/index.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { CjsGraphState } from "../../npm/dist/blue/exposure/graph/CjsGraphState.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { ClassInfoCompile } from "../../npm/dist/blue/exposure/ClassInfoCompile.js";
import { Tr2PPLutEffect, Tr2PostProcess2 } from "../../npm/dist/trinity/index.js";
import { listHolders } from "../support/listMembers.js";

// A released child whose ending does nothing ends at once with no walk: its class compiles an empty teardown (no
// `_Destructor`, no OnDestruct of its own, no owned object member, no resource link) and the object has no weak
// reference or wrapper. Anything else waits for the claims walk.

const desMan = blue.desMan;
await desMan.Initialize(blue);
const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });
const { PENDING, DESTRUCTED } = CjsGraphState.State;

class Empty extends IRoot
{
  value = 0;
}
meta.decorateField(Empty, "value", type.float32);
be.define({ name: "DesManEmptyEndingEmpty", inherit: [ IRoot ] })(Empty);

class WithDestructor extends IRoot {}
WithDestructor.prototype._Destructor = function () {};
be.define({ name: "DesManEmptyEndingDestructor", inherit: [ IRoot ] })(WithDestructor);

class WithOnDestruct extends IRoot
{
  OnDestruct(options)
  {
    this.options = options;
  }
}
be.define({ name: "DesManEmptyEndingOnDestruct", inherit: [ IRoot ] })(WithOnDestruct);

class WithChild extends IRoot
{
  child = null;
}
meta.decorateField(WithChild, "child", type.object.ref("IRoot"));
be.define({ name: "DesManEmptyEndingChild", inherit: [ IRoot ] })(WithChild);

class WithNotOwned extends IRoot
{
  other = null;
}
meta.decorateField(WithNotOwned, "other", type.object.weak("IRoot"));
be.define({ name: "DesManEmptyEndingWeakMember", inherit: [ IRoot ] })(WithNotOwned);

class WithNativeStruct extends IRoot
{
  handle = null;
}
meta.decorateField(WithNativeStruct, "handle", type.rawStruct("DesManEmptyEndingNativeHandle"));
be.define({ name: "DesManEmptyEndingNativeStruct", inherit: [ IRoot ] })(WithNativeStruct);

class WithResourceLink extends IRoot
{
  ReleaseCachedData() {}
  RebuildCachedData() {}
  RemoveCachedData() {}
}
be.define({ name: "DesManEmptyEndingResourceLink", inherit: [ IRoot, IBlueAsyncResNotifyTarget ] })(WithResourceLink);

/** The compiled teardown of a class. */
const teardownOf = Class => ClassInfo.exposeToBlue(Class).compiled.teardown;

/** Takes an object out of a list its member holds and ends it, and returns its state afterwards. */
function release(object)
{
  const list = boundList(IRoot);
  list.Append(object);
  list.DestructItem(object);
  return object.__cjs.state;
}

test.beforeEach(() => desMan.ProcessAllPendingDeletes());

test("ClassInfo compiles endsEmpty from the four class conditions", () =>
{
  assert.equal(teardownOf(Empty).endsEmpty, true);
  assert.equal(teardownOf(WithNotOwned).endsEmpty, true, "a weak member owns nothing");
  assert.equal(teardownOf(WithNativeStruct).endsEmpty, true, "an embed whose type names no class holds no object");
  assert.equal(teardownOf(Tr2PPLutEffect).endsEmpty, true);
  assert.equal(teardownOf(WithDestructor).endsEmpty, false);
  assert.equal(teardownOf(WithOnDestruct).endsEmpty, false);
  assert.equal(teardownOf(WithChild).endsEmpty, false);
  assert.equal(teardownOf(WithResourceLink).endsEmpty, false);
  assert.equal(teardownOf(BlueList).endsEmpty, false, "BlueList's destructor releases its items");
});

test("the root defines no OnDestruct, so the desMan calls none for a class without one", () =>
{
  assert.equal("OnDestruct" in ICjsGraphRoot.prototype, false);
  assert.equal(ClassInfoCompile.compileTeardown(ClassInfo.getData(ICjsGraphRoot)).endsEmpty, true);
  assert.equal(teardownOf(Empty).onDestruct, false);
  assert.equal(teardownOf(WithOnDestruct).onDestruct, true);
});

test("an object whose ending does nothing ends at once when released", () =>
{
  const pending = desMan._pendingCount;
  assert.equal(release(new Empty()), DESTRUCTED);
  const native = new WithNativeStruct();
  native.handle = { native: true };
  assert.equal(release(native), DESTRUCTED, "its native payload is plain data");
  assert.equal(desMan._pendingCount, pending);
});

test("each failing condition still waits for claims", () =>
{
  assert.equal(release(new WithDestructor()), PENDING);
  assert.equal(release(new WithOnDestruct()), PENDING);
  assert.equal(release(new WithChild()), PENDING);
  assert.equal(release(new WithResourceLink()), PENDING);

  const weak = new Empty();
  BlueWeakRef.create__IRoot(weak);
  assert.equal(release(weak), PENDING, "a weak reference sees it end");

  const wrapped = new Empty();
  wrapped.__cjs ??= new CjsGraphState();
  wrapped.__cjs.wrapper = { Destroy() {} };
  assert.equal(release(wrapped), PENDING, "a wrapper sees it end");
});

test("a LUT effect cleared from a post-process is only taken out and starts no claims walk", () =>
{
  const postProcess = new Tr2PostProcess2();
  const lut = new Tr2PPLutEffect();
  postProcess.AddLut(lut);
  const pending = desMan._pendingCount;
  postProcess.ClearLuts();
  assert.equal(postProcess.luts.length, 0);
  assert.equal(lut.IsDestructed(), false);
  assert.equal(desMan._pendingCount, pending);

  const walks = desMan._claimsWalksBegun;
  blue.Tick();
  assert.equal(desMan._claimsWalksBegun, walks);
});
