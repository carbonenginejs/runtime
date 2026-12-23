import assert from "node:assert/strict";
import test from "node:test";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { blue, BlueAsyncRes, BlueResMan } from "../../npm/dist/blue/index.js";
import { type } from "../../npm/dist/blue/exposure/index.js";
import { getClassRegistrations } from "../../npm/dist/blue/exposure/registry.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { ClassInfoCompile } from "../../npm/dist/blue/exposure/ClassInfoCompile.js";

// Every registered class with its own hook (OnDestruct, or _Destructor on a Carbon class): Destruct runs once
// and a second call answers false; a resource's Destruct answers false; and a second FinalDelete runs nothing,
// each built bare on the stub backend.
await ImportAllDistModules();

/** Classes that cannot be built with no arguments, with the reason. */
const SKIP = new Map([
  [ "CjsOverlay2D", "needs the 3D canvas it overlays" ],
  [ "VideoPlaylistController", "needs at least one video path" ],
  [ "CjsWebgpuDevice", "needs a GPUDevice" ],
  [ "CjsWebgpuVideoColorSampler", "needs a GPUDevice" ],
  [ "CjsWebgpuConstantArena", "needs a GPUDevice" ],
  [ "CjsWebgpuRenderTarget", "needs a CjsWebgpuDevice" ],
  [ "TnyCameraControls", "needs a camera" ]
]);

const owners = getClassRegistrations().filter(({ type }) =>
  (Object.hasOwn(type.prototype, "OnDestruct") || Object.hasOwn(type.prototype, "_Destructor")) && !((((ClassInfo.getData(type) ?? {}).flags ?? 0) & 1) !== 0));

test("discovery finds teardown hooks, and every skip names one", () =>
{
  assert.ok(owners.length > 100, `${owners.length} hooks`);
  for (const name of SKIP.keys()) assert.ok(owners.some(owner => owner.name === name), `${name} has no own hook`);
});

test("every OnDestruct is resolved from the class record and calls super only where a base defines one, and every resource's Destruct is BlueAsyncRes's", () =>
{
  const lacking = [], superless = [], resources = [];
  for (const { name, type } of getClassRegistrations())
  {
    if (type.prototype instanceof BlueAsyncRes && type.prototype.Destruct !== BlueAsyncRes.prototype.Destruct) resources.push(name);
    if (!("OnDestruct" in type.prototype)) continue;
    const record = ClassInfo.getData(type);
    if (!(record ?? {}).lifetime || !ClassInfoCompile.compileTeardown(record).onDestruct) lacking.push(name);
    if (Object.hasOwn(type.prototype, "OnDestruct") && /\bsuper\.OnDestruct\(/.test(type.prototype.OnDestruct.toString())
      && !("OnDestruct" in Object.getPrototypeOf(type.prototype))) superless.push(name);
  }
  assert.deepEqual(lacking, [], "ordinary OnDestruct dispatch needs no capability declaration");
  assert.deepEqual(superless, [], "super.OnDestruct is called only where a base defines one");
  assert.deepEqual(resources, [], "resMan ends resources, so a resource's Destruct answers false");
  assert.equal(BlueAsyncRes.prototype.Destruct(), false);
});

for (const { name, type: Owner } of owners)
{
  test(`${name}: Destruct is safe to run twice`, { skip: SKIP.get(name) ?? false }, t =>
  {
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    const al = new Tr2RenderContextALStub();
    al.CreateDevice();
    context.SetRenderContextAL(al);
    const previousManager = blue.resMan;
    blue.resMan = new BlueResMan();
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    try
    {
      const owner = new Owner();
      if (typeof owner.Destruct === "function")
      {
        assert.equal(owner.Destruct(), !(owner instanceof BlueAsyncRes), "Destruct runs, unless the object is a resource");
        assert.equal(owner.Destruct(), false, "second Destruct");
      }
      else
      {
        // A value class has no public Destruct; its owner's member release ends it.
        assert.equal(blue.desMan.FinalDelete(owner), true, "the owner's FinalDelete");
      }
      assert.equal(blue.desMan.FinalDelete(owner), false, "an ended object is not ended again");
    }
    finally
    {
      blue.resMan = previousManager;
      context.SetRenderContextAL(previousAL);
    }
  });
}
