import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/blue.js";
import { CjsPaperDollInstance, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Effect, Tr2Mesh, TriTextureParameter, TriTextureRes } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

const effectOf = mesh => mesh.decalAreas[0].effect;

function input(id = "one")
{
    return { part: "dependants/drape/" + id, category: "dependants/drape", modelPath: "res:/" + id + ".black",
        skeleton: "res:/skeleton.gr2", dependencies: [], supportBindings: {},
        model: { _type: "Tr2SkinnedModel", name: id, meshes: [ { _type: "Tr2Mesh", name: id,
            geometryResPath: "res:/mesh.gr2", decalAreas: [ { _type: "Tr2MeshArea", name: "drape",
                effect: { _type: "Tr2Effect", effectFilePath: "res:/drape.fx", resources:
                    [ "DiffuseMap", "NormalMap", "SpecularMap" ].map(name => ({ _type: "TriTextureParameter", name })) } } ] } ] },
        meshes: [ { areas: [ { batchType: 1, shader: "drape.fx", authoredUV: [ 0, 0, 1, 1 ], setup: { textures: {}, parameters: {} } } ] } ] };
}

test("required initial drape failure preserves its error and publishes no consumers", async t =>
{
    const f = fixture(t), error = Error("initial state missing");
    t.mock.method(blue.characterLibrary, "FetchMeshDependantInput", async () => { throw error; });
    await assert.rejects(f.create(), value => value === error);
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    await f.instance.DisposeGarments();
});

test("drape states load once, retain the current mesh, and switch only after a subsequent show", { timeout: 5000 }, async t =>
{
    const gate = deferred(), ready = deferred(), queried = deferred();
    t.after(() => { gate.resolve(input("tuck")); ready.resolve(); queried.resolve(); });
    const f = fixture(t), calls = [];
    t.mock.method(blue.characterLibrary, "FetchMeshDependantInput", async (entry, index) =>
    { calls.push(index); if (index) queried.resolve(); return index ? gate.promise : input("standard"); });
    const a = await f.create({ onReady: ready.resolve, onError: ready.resolve });
    t.after(() => a.dispose());
    assert.deepEqual(a.states, [ "standard", "tuck" ]);
    const morphed = [];
    await a.setModelListener(async model => morphed.push(model));
    assert.equal(morphed.length, 1, "initial model joins the morph owner");
    a.setDiffuse(f.diffuse);
    a.show(true);
    const first = a.shownMeshes()[0];
    a.show(true, 1);
    a.show(true, 1);
    assert.deepEqual(a.shownMeshes(), [ first ]);
    await queried.promise;
    assert.deepEqual(calls, [ 0, 1 ]);
    a.show(false, 1);
    gate.resolve(input("tuck"));
    const error = await ready.promise;
    if (error instanceof Error) throw error;
    assert.deepEqual(a.shownMeshes(), [], "late completion cannot show a hidden request");
    assert.equal(morphed.length, 2);
    a.show(true, 1);
    const second = a.shownMeshes()[0];
    assert.notEqual(second, first);
    assert.equal(effectOf(second).GetResourceByName("DiffuseMap").GetResource(), f.diffuse);
    const replacement = new TriTextureRes();
    a.setDiffuse(replacement);
    effectOf(first).GetResourceByName("DiffuseMap").SetResource(new TriTextureRes());
    a.show(true, 0);
    assert.equal(effectOf(first).GetResourceByName("DiffuseMap").GetResource(), replacement, "cached state rebinds live diffuse after publication");
    a.setDiffuse(null);
    assert.equal(effectOf(first).GetResourceByName("DiffuseMap").GetResource(), null);
    assert.equal(effectOf(second).GetResourceByName("DiffuseMap").GetResource(), null);
    a.setDiffuse(replacement);
    assert.throws(() => a.show(true, 2), RangeError);
    assert.equal(a.describe().state, "standard");
    assert.equal(a.describe().visible, true);
    await a.dispose();
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    assert.ok(!f.deleted.includes(replacement) && !f.deleted.includes(f.diffuse));
});

test("lazy morph failure rolls back its consumers and the next show explicitly retries", { timeout: 5000 }, async t =>
{
    const failed = deferred(), ready = deferred();
    t.after(() => { failed.resolve(); ready.resolve(); });
    const f = fixture(t), error = Error("late morph failure");
    const a = await f.create({ onError: failed.resolve, onReady: ready.resolve });
    t.after(() => a.dispose());
    let fail = true;
    await a.setModelListener(async model => { if (model.name === "tuck" && fail) throw error; });
    a.show(true, 0);
    const first = a.shownMeshes()[0], count = f.surface.length;
    a.show(true, 1);
    assert.equal(await failed.promise, error);
    assert.equal(f.surface.length, count);
    assert.deepEqual(a.shownMeshes(), [ first ]);
    fail = false;
    a.show(true, 1);
    await ready.promise;
    a.show(true, 1);
    assert.notEqual(a.shownMeshes()[0], first);
    assert.equal(f.surface.length, count + 1);
});

test("cancellation during initial input waits for raw preparation and leaves unrelated owners intact", { timeout: 5000 }, async t =>
{
    const gate = deferred(), entered = deferred();
    t.after(() => { gate.resolve(input()); entered.resolve(); });
    const f = fixture(t);
    t.mock.method(blue.characterLibrary, "FetchMeshDependantInput", () => { entered.resolve(); return gate.promise; });
    const operation = f.create(), rejected = assert.rejects(operation);
    await entered.promise;
    f.controller.abort(Error("closed"));
    let finished = false;
    const cleanup = f.instance.DisposeGarments().then(() => { finished = true; });
    await Promise.resolve();
    assert.equal(finished, false);
    gate.resolve(input());
    await rejected;
    await cleanup;
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
});

test("synchronous cancellation after setting the initial morph listener fences shared work", { timeout: 5000 }, async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve());
    const f = fixture(t), a = await f.create(), reason = Error("abort after listener");
    const operation = a.setModelListener(() => gate.promise), rejected = assert.rejects(operation, error => error === reason);
    f.controller.abort(reason);
    const cleanup = a.dispose();
    await Promise.resolve();
    await Promise.resolve();
    assert.ok(!f.events.includes("retire"));
    assert.deepEqual(f.deleted, []);
    gate.resolve();
    await rejected;
    await cleanup;
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
});

test("lazy morph cancellation waits for the hook before retiring native owners", { timeout: 5000 }, async t =>
{
    const gate = deferred(), entered = deferred();
    t.after(() => { gate.resolve(); entered.resolve(); });
    const f = fixture(t), a = await f.create({ onError: error => entered.resolve(error) });
    await a.setModelListener(model => model.name === "tuck" ? (entered.resolve(), gate.promise) : undefined);
    a.show(true, 1);
    const error = await entered.promise;
    if (error instanceof Error) throw error;
    f.controller.abort(Error("closed while morphing"));
    const cleanup = a.dispose();
    await Promise.resolve();
    assert.ok(!f.deleted.some(value => value.name === "tuck"));
    gate.resolve();
    await cleanup;
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
});

test("retirement rejection retains native owners while unregistering only drape consumers", async t =>
{
    const f = fixture(t), error = Error("retirement failed");
    const a = await f.create({ retireMaterials: async () => { throw error; } });
    await a.setModelListener(async () => {});
    assert.equal(f.surface.length, 2);
    a.show(true);
    await assert.rejects(a.dispose());
    assert.deepEqual(f.deleted, []);
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    await assert.rejects(f.instance.DisposeGarments());
});

test("a reentrant initial morph abort still waits for the promise returned by that callback", { timeout: 5000 }, async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve());
    const f = fixture(t), a = await f.create(), reason = Error("reentrant abort");
    const operation = a.setModelListener(() => { f.controller.abort(reason); return gate.promise; });
    const rejected = assert.rejects(operation, error => error === reason);
    const cleanup = a.dispose();
    await Promise.resolve();
    await Promise.resolve();
    assert.ok(!f.events.includes("retire"));
    assert.deepEqual(f.deleted, []);
    gate.resolve();
    await rejected;
    await cleanup;
    assert.ok(f.events.includes("retire"));
});

test("partial native initialization failure retires reachable owners without publishing consumers", async t =>
{
    const f = fixture(t), error = Error("native initialization failed");
    const original = CjsGraph.copy;
    let partial;
    t.mock.method(CjsGraph, "copy", function(source, target, ...options)
    {
        const value = original.call(this, source, target, ...options);
        if (target instanceof Tr2SkinnedModel) { partial = target; throw error; }
        return value;
    });
    await assert.rejects(f.create(), value => value === error);
    assert.ok(partial);
    assert.ok(f.deleted.includes(partial));
    assert.ok(f.events.indexOf("retire") < f.events.indexOf("delete"));
    assert.deepEqual(f.surface, [ f.unrelatedEffect ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    await f.instance.DisposeGarments();
});

test("a failed animation reset while switching restores the predecessor and unrelated host meshes", { timeout: 5000 }, async t =>
{
    const ready = deferred();
    t.after(() => ready.resolve());
    const f = fixture(t), a = await f.create({ onReady: ready.resolve, onError: ready.resolve });
    t.after(() => a.dispose());
    await a.setModelListener(async () => {});
    a.show(true, 0);
    const first = a.shownMeshes()[0];
    a.show(true, 1);
    const error = await ready.promise;
    if (error instanceof Error) throw error;
    const failure = Error("switch reset failed");
    let resets = 0;
    t.mock.method(f.host, "ResetAnimationBindings", () => { if (++resets === 1) throw failure; });
    assert.throws(() => a.show(true, 1), value => value === failure || value.errors?.includes(failure));
    assert.deepEqual(a.shownMeshes(), [ first ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated, first ]);
    assert.equal(first.display, true);
    a.show(true, 1);
    assert.notEqual(a.shownMeshes()[0], first);
});

function fixture(t)
{
    installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []);
    const events = [], deleted = [], initialized = [], controller = new AbortController();
    const resource = { IsGood: () => true, name: "prepared", GetShader: () => ({}) };
    t.mock.method(blue.resMan, "Ready", async value => value);
    t.mock.method(blue.resMan, "GetResourceStatus", () => ({ phase: "prepared" }));
    t.mock.method(blue.characterLibrary, "FetchMeshDependantInput", async (entry, index) => input(entry.versions[index].name));
    t.mock.method(Tr2SkinnedModel.prototype, "Initialize", function() { initialized.push(this); this.geometryRes = resource; });
    t.mock.method(Tr2SkinnedModel.prototype, "GetSkeleton", () => resource);
    t.mock.method(Tr2SkinnedModel.prototype, "RebuildCachedData", () => {});
    t.mock.method(Tr2Mesh.prototype, "Initialize", function() { initialized.push(this); });
    t.mock.method(Tr2Mesh.prototype, "InitializeGeometryResource", () => {});
    t.mock.method(Tr2Mesh.prototype, "GetGeometryResource", () => resource);
    t.mock.method(Tr2Effect.prototype, "Initialize", function() { initialized.push(this); this.effectResource = resource; });
    t.mock.method(Tr2Effect.prototype, "RebuildCachedDataInternal", () => {});
    t.mock.method(Tr2Effect.prototype, "IsGood", () => true);
    t.mock.method(TriTextureParameter.prototype, "Initialize", () => {});
    t.mock.method(Tr2Effect, "iterateShaderStages", () => [ { exists: true, resources: [ "DiffuseMap", "NormalMap", "SpecularMap" ].map(name => ({ name })) } ]);
    t.mock.method(Tr2Effect, "iterateResources", resources => resources);
    t.mock.method(CjsGraph, "finalDelete", value => { deleted.push(value); events.push("delete"); });
    const instance = new CjsPaperDollInstance(), host = new Tr2SkinnedModel(), unrelated = new Tr2Mesh();
    host.meshes.push(unrelated);
    t.mock.method(host, "ResetAnimationBindings", () => events.push("reset"));
    t.mock.method(instance, "RemoveMorphEntries", () => events.push("remove morphs"));
    const diffuse = new TriTextureRes(), unrelatedEffect = {}, surface = [ unrelatedEffect ], errors = [], notices = [];
    const entry = { path: "dependants/drape/standard", category: "dependants/drape", versions: [
        { index: 0, name: "standard", model: "res:/standard.black" }, { index: 1, name: "tuck", model: "res:/tuck.black" } ] };
    const create = (extra = {}) => instance.CreateDrapeAttachment(entry, { skeleton: "res:/skeleton.gr2" }, { host, surface,
        signal: controller.signal, retireMaterials: async () => events.push("retire"),
        onReady: () => notices.push("ready"), onError: error => errors.push(error), ...extra });
    return { instance, host, unrelated, controller, events, deleted, initialized, diffuse, surface, unrelatedEffect, errors, notices, entry, create };
}
