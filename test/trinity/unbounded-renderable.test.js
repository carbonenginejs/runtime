// Upstream trinity c1b1524d: turret firing effects drawn from the scene. Carbon sources (trinity a0d47196):
// IEveUnboundedRenderable.h:14-20, EveChildTurret.cpp:73-86 (RegisterComponents), :284-298 (the two overrides),
// EveSpaceScene.cpp:1639-1645 (GatherSceneObjectRenderables).
import assert from "node:assert/strict";
import test from "node:test";
// Trinity loads before any sub-path: its index hands the device its classes (TriDevice.registerClasses).
import "../../npm/dist/trinity/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { Tr2QuadRenderer } from "../../npm/dist/trinity/core/index.js";
import { EveComponentRequiredMethods, EveComponentType } from "../../npm/dist/trinity/eve/EntityComponents.js";
import { IEveUnboundedRenderable } from "../../npm/dist/trinity/eve/IEveUnboundedRenderable.js";
import { EveTurretFiringFX } from "../../npm/dist/trinity/eve/attachment/turrets/EveTurretFiringFX.js";
import { EveChildTurret } from "../../npm/dist/trinity/eve/child/EveChildTurret.js";
import { EveComponentRegistry } from "../../npm/dist/trinity/eve/scene/components/EveComponentRegistry.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";


test("IEveUnboundedRenderable declares Carbon's two pure virtuals (h:16-17) and its component name (h:20)", () =>
{
  assert.equal(EveComponentType.UnboundedRenderable, "UnboundedRenderable");
  // Admission is nominal: an object with both methods but without the interface is refused.
  assert.equal(Object.hasOwn(EveComponentRequiredMethods, "UnboundedRenderable"), false);
  assert.throws(() => new EveComponentRegistry().RegisterComponent(EveComponentType.UnboundedRenderable,
    { GetUnboundedRenderables() {}, AddUnboundedQuads() {} }), TypeError);

  const unbounded = new IEveUnboundedRenderable();
  assert.throws(() => unbounded.GetUnboundedRenderables([]));
  assert.throws(() => unbounded.AddUnboundedQuads({}, Tr2QuadRenderer.Instance()));
});

test("EveChildTurret lists IEveUnboundedRenderable as its third C++ base (h:16-19)", () =>
{
  const info = ClassInfo.exposeToBlue(EveChildTurret);
  assert.equal(info.baseList[2], IEveUnboundedRenderable);
});

test("EveChildTurret registers as an UnboundedRenderable only while displayed (cpp:73-86)", () =>
{
  const registry = new EveComponentRegistry();
  const turret = new EveChildTurret();

  turret.Register(registry);
  assert.deepEqual(registry.GetComponents(EveComponentType.UnboundedRenderable), [ turret ]);

  // Entity-level unregistration drops it; UnRegisterComponents does not need to (cpp:87-98).
  turret.UnRegister(registry);
  assert.deepEqual(registry.GetComponents(EveComponentType.UnboundedRenderable), []);

  turret.display = false;
  turret.Register(registry);
  assert.deepEqual(registry.GetComponents(EveComponentType.UnboundedRenderable), []);
});

test("EveChildTurret hands its firing effect to the scene, not to its own gather (cpp:284-298)", t =>
{
  const turret = new EveChildTurret();
  const effect = new EveTurretFiringFX();
  turret.SetFiringEffect(effect);
  t.mock.method(effect, "GetRenderables", renderables => renderables.push("fire"));

  // The owner's gather no longer carries the firing effect.
  assert.equal(turret.GetRenderables([]).includes("fire"), false);

  const renderables = [];
  turret.GetUnboundedRenderables(renderables);
  assert.deepEqual(renderables, [ "fire" ]);

  turret.display = false;
  renderables.length = 0;
  turret.GetUnboundedRenderables(renderables);
  assert.deepEqual(renderables, [], "hidden: the firing effect adds nothing");
});

test("EveSpaceScene gathers registered unbounded renderables and their quads (cpp:1639-1645)", t =>
{
  const scene = new EveSpaceScene();
  const turret = new EveChildTurret();
  const effect = new EveTurretFiringFX();
  turret.SetFiringEffect(effect);
  t.mock.method(effect, "GetRenderables", renderables => renderables.push("fire"));
  const add = t.mock.method(effect, "AddQuadsToQuadRenderer", () => {});

  // The turret's owner is not in scene.objects (culled or impostored): the scene still draws its firing effect.
  turret.Register(scene.componentRegistry);
  const out = scene.GetRenderables([]);

  assert.deepEqual(out, [ "fire" ]);
  assert.equal(add.mock.callCount(), 1);
  assert.equal(add.mock.calls[0].arguments[0], scene.updateContext.GetFrustum());
  assert.equal(add.mock.calls[0].arguments[1], Tr2QuadRenderer.Instance());
});
