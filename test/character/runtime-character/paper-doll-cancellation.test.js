import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/blue.js";
import { CjsPaperDollCompositor } from "../../../npm/dist/character/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";

test("a cancelled compositor starts no resource requests or target writes", async () =>
{
    const controller = new AbortController();
    const reason = new Error("character replaced");
    controller.abort(reason);
    const compositor = new CjsPaperDollCompositor(null, controller.signal);
    await assert.rejects(compositor.Texture("res:/unused.dds"), error => error === reason);
    await assert.rejects(compositor.Effect("unused", {}), error => error === reason);
    await assert.rejects(compositor.ColorAreas({}, {}), error => error === reason);
    assert.throws(() => compositor.MakeTarget(1, 1), error => error === reason);
    assert.throws(() => compositor.Draw(), error => error === reason);
    assert.deepEqual(compositor.effects, []);
    assert.deepEqual(compositor.targets, []);
});

test("cancelling one texture consumer leaves shared readiness and another compositor intact", async t =>
{
    const previous = blue.resMan;
    t.after(() => { blue.resMan = previous; });
    let resolve;
    const ready = new Promise(yes => { resolve = yes; });
    const resource = { Cancel: () => assert.fail("shared resource cancelled") };
    blue.resMan = { GetResource: () => resource, Ready: () => ready, Cancel: () => assert.fail("shared manager cancelled") };
    const controller = new AbortController();
    const first = new CjsPaperDollCompositor(null, controller.signal);
    const second = new CjsPaperDollCompositor(null, new AbortController().signal);
    const firstLoad = first.Texture("res:/shared.dds");
    const secondLoad = second.Texture("res:/shared.dds");
    const reason = new Error("character replaced");
    controller.abort(reason);
    resolve();
    await assert.rejects(firstLoad, error => error === reason);
    assert.equal(await secondLoad, resource);
});

test("material-mask readiness cannot return a result after cancellation", async t =>
{
    const previous = blue.characterLibrary;
    t.after(() => { blue.characterLibrary = previous; });
    let resolve;
    blue.characterLibrary = { FetchMaterialMaskAreas: () => new Promise(yes => { resolve = yes; }) };
    const controller = new AbortController();
    const compositor = new CjsPaperDollCompositor(null, controller.signal);
    const pending = compositor.ColorAreas({ GetPath: () => "detail" }, { GetPath: () => "zones" });
    const reason = new Error("character replaced");
    controller.abort(reason);
    resolve([ 1 ]);
    await assert.rejects(pending, error => error === reason);
});

test("shader readiness cannot bind effect parameters after cancellation", async t =>
{
    const previous = blue.resMan;
    t.after(() => { blue.resMan = previous; });
    let resolve;
    blue.resMan = { Ready: () => new Promise(yes => { resolve = yes; }) };
    t.mock.method(Tr2Effect.prototype, "SetEffectPathName", () => {});
    t.mock.method(Tr2Effect.prototype, "SetParameter__Vector4", () => assert.fail("cancelled effect was mutated"));
    const controller = new AbortController();
    const compositor = new CjsPaperDollCompositor(null, controller.signal);
    const pending = compositor.Effect("unused", {}, { Color1: [ 1, 1, 1, 1 ] });
    const reason = new Error("character replaced");
    controller.abort(reason);
    resolve();
    await assert.rejects(pending, error => error === reason);
});
