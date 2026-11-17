import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/blue.js";
import { CjsPaperDollInstance, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Effect, Tr2Mesh, TriTextureParameter, TriTextureRes } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function input(id = "one")
{
    return { part: "accessories/browbase/" + id, category: "accessories/browbase", modelPath: "res:/" + id + ".black",
        skeleton: "res:/skeleton.gr2", dependencies: [], supportBindings: {},
        model: { _type: "Tr2SkinnedModel", name: id, meshes: [ { _type: "Tr2Mesh", name: id,
            geometryResPath: "res:/mesh.gr2", opaqueAreas: [ { _type: "Tr2MeshArea", name: "brow",
                effect: { _type: "Tr2Effect", effectFilePath: "res:/brow.fx", resources:
                    [ "DiffuseMap", "NormalMap", "SpecularMap" ].map(name => ({ _type: "TriTextureParameter", name })) } } ] } ] },
        meshes: [ { areas: [ { batchType: 0, shader: "brow.fx", authoredUV: [ .5, 0, .5, .5 ], setup: { textures: {}, parameters: {} } } ] } ] };
}

function fixture(t)
{
    installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []);
    const events = [], deleted = [], initialized = [], controller = new AbortController();
    const resource = { IsGood: () => true, name: "prepared", GetShader: () => ({}) };
    t.mock.method(blue.resMan, "Ready", async value => value);
    t.mock.method(blue.resMan, "GetResourceStatus", () => ({ phase: "prepared" }));
    t.mock.method(blue.characterLibrary, "FetchBrowCarrierInput", async foundation => input(foundation.id));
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
    const diffuse = new TriTextureRes(), material = { NormalMap: new TriTextureRes(), SpecularMap: new TriTextureRes() };
    const create = (id = "one", extra = {}) => instance.CreateBrowAttachment({ id }, { host, diffuse, material,
        signal: controller.signal, retireMaterials: async () => events.push("retire"), ...extra });
    return { instance, host, unrelated, controller, events, deleted, initialized, diffuse, material, create };
}

test("brow qualification failure preserves its error and creates no native owners", async t =>
{
    const f = fixture(t), error = Error("Foundation requires one qualified brow support");
    t.mock.method(blue.characterLibrary, "FetchBrowCarrierInput", async () => { throw error; });
    await assert.rejects(f.create(), value => value === error);
    assert.deepEqual(f.initialized, []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    await f.instance.DisposeGarments();
});

test("prepared brows borrow material resources and attach once after a shared morph gate", { timeout: 5000 }, async t =>
{
    const gate = deferred(), entered = deferred();
    t.after(() => { gate.resolve(); entered.resolve(); });
    const f = fixture(t), attachment = await f.create();
    t.after(() => attachment.dispose());
    assert.equal(attachment.part, "accessories/browbase/one");
    const effect = attachment.meshes[0].opaqueAreas[0].effect;
    assert.equal(effect.GetResourceByName("DiffuseMap").GetResource(), f.diffuse);
    assert.equal(effect.GetResourceByName("NormalMap").GetResource(), f.material.NormalMap);
    const listener = async model => { assert.equal(model, attachment.model); entered.resolve(); await gate.promise; };
    const first = attachment.attach(listener), second = attachment.attach(listener);
    await Promise.race([ entered.promise, first.then(() => assert.fail("attached without reaching morph listener")) ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    gate.resolve();
    await Promise.all([ first, second ]);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated, ...attachment.meshes ]);
    assert.equal(attachment.model.meshes.length, 0);
    assert.ok(attachment.meshes.every(mesh => !mesh.display));
});

test("cached brow visibility follows active foundation, eyebrow selection and occlusion; rebinding retains borrowed identity", async t =>
{
    const f = fixture(t), attachment = await f.create();
    t.after(() => attachment.dispose());
    await attachment.attach();
    attachment.select(true, true);
    attachment.apply({ eyebrows: { option: "brow" }, occluded: [] });
    assert.ok(attachment.meshes.every(mesh => mesh.display));
    attachment.apply({ eyebrows: { option: "" }, occluded: [] });
    assert.ok(attachment.meshes.every(mesh => !mesh.display));
    attachment.apply({ eyebrows: { option: "brow" }, occluded: [ "accessories/browbase" ] });
    assert.ok(attachment.meshes.every(mesh => !mesh.display));
    attachment.select(false, true);
    attachment.apply({ eyebrows: { option: "brow" }, occluded: [] });
    assert.ok(attachment.meshes.every(mesh => !mesh.display));
    const replacement = new TriTextureRes();
    attachment.bindMaterial({ NormalMap: replacement });
    assert.equal(attachment.meshes[0].opaqueAreas[0].effect.GetResourceByName("NormalMap").GetResource(), replacement);
    await attachment.dispose();
    assert.ok(!f.deleted.includes(replacement) && !f.deleted.includes(f.diffuse));
});

test("two foundation carriers stay on the common host and disposal detaches only its own meshes", async t =>
{
    const f = fixture(t), first = await f.create("one"), second = await f.create("two");
    await first.attach();
    await second.attach();
    assert.equal(f.host.meshes.length, 3);
    await first.dispose();
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated, ...second.meshes ]);
    await f.instance.DisposeGarments();
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    assert.ok(f.events.indexOf("retire") < f.events.indexOf("delete"));
});

test("morph failure publishes no meshes and remains a required error", async t =>
{
    const f = fixture(t), attachment = await f.create(), error = Error("morph failure");
    await assert.rejects(attachment.attach(async () => { throw error; }), value => value === error);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    await attachment.dispose();
    assert.ok(f.events.includes("remove morphs"));
});

test("cancellation during library preparation is tracked by DisposeGarments and cannot publish late owners", { timeout: 5000 }, async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve(input()));
    const f = fixture(t);
    t.mock.method(blue.characterLibrary, "FetchBrowCarrierInput", () => gate.promise);
    const creation = f.create(), rejected = assert.rejects(creation);
    f.controller.abort(Error("cancelled"));
    let finished = false;
    const disposal = f.instance.DisposeGarments().then(() => { finished = true; });
    await Promise.resolve();
    assert.equal(finished, false, "raw preparation remains fenced");
    gate.resolve(input());
    await rejected;
    await disposal;
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
});

test("cancellation during morph preparation fences the listener before retirement", { timeout: 5000 }, async t =>
{
    const gate = deferred(), entered = deferred();
    t.after(() => { gate.resolve(); entered.resolve(); });
    const f = fixture(t), attachment = await f.create();
    const operation = attachment.attach(async () => { entered.resolve(); await gate.promise; });
    const rejected = assert.rejects(operation);
    await Promise.race([ entered.promise, operation.then(() => assert.fail("morph listener was bypassed")) ]);
    f.controller.abort(Error("cancelled"));
    const disposal = attachment.dispose();
    await Promise.resolve();
    assert.deepEqual(f.deleted, []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    gate.resolve();
    await rejected;
    await disposal;
    assert.ok(f.events.includes("retire"));
});

test("retirement rejection prevents early native deletion and remains visible to teardown", async t =>
{
    const f = fixture(t), error = Error("retirement failed");
    const attachment = await f.create("one", { retireMaterials: async () => { throw error; } });
    await attachment.attach();
    await assert.rejects(attachment.dispose(), value => value === error || value.errors?.includes(error));
    assert.deepEqual(f.deleted, []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    await assert.rejects(f.instance.DisposeGarments());
});

test("synchronous abort after attach still fences an already-running shared morph promise", { timeout: 5000 }, async t =>
{
    const shared = deferred();
    t.after(() => shared.resolve());
    const f = fixture(t), attachment = await f.create(), reason = Error("immediate cancellation");
    const operation = attachment.attach(() => shared.promise);
    const rejected = assert.rejects(operation, error => error === reason);
    f.controller.abort(reason);
    let disposed = false;
    const disposal = attachment.dispose().then(() => { disposed = true; });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(disposed, false);
    assert.ok(!f.events.includes("retire"), "the shared morph operation still owns native inputs");
    assert.deepEqual(f.deleted, []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    shared.resolve();
    await rejected;
    await disposal;
    assert.ok(f.events.includes("retire"));
    assert.ok(f.deleted.length > 0);
});

test("animation reset failure rolls back a partially joined brow without removing unrelated meshes", async t =>
{
    const f = fixture(t), attachment = await f.create(), error = Error("reset failed");
    let calls = 0;
    t.mock.method(f.host, "ResetAnimationBindings", () => { if (++calls === 1) throw error; });
    await assert.rejects(attachment.attach(), value => value === error);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    assert.equal(calls, 2, "cleanup resets animation after undoing the partial join");
    assert.ok(f.events.indexOf("retire") < f.events.indexOf("delete"));
    await f.instance.DisposeGarments();
});

test("brow preparation waits for its library support texture while borrowing composed textures", { timeout: 5000 }, async t =>
{
    const gate = deferred(), entered = deferred();
    t.after(() => { gate.resolve(); entered.resolve(); });
    const f = fixture(t), support = new TriTextureRes(), waits = [];
    t.mock.method(blue.characterLibrary, "FetchBrowCarrierInput", async () => ({ ...input(), supportBindings: { CutMaskMap: "res:/cut-mask.png" } }));
    t.mock.method(Tr2Effect.prototype, "SetResourceTexture2D", function(name, path)
    {
        assert.equal(name, "CutMaskMap");
        assert.equal(path, "res:/cut-mask.png");
        const parameter = new TriTextureParameter();
        parameter.name = name;
        parameter.SetResource(support);
        this.resources.push(parameter);
    });
    t.mock.method(blue.resMan, "Ready", async resource =>
    {
        waits.push(resource);
        if (resource === support) { entered.resolve(); await gate.promise; }
        return resource;
    });
    let completed = false;
    const operation = f.create().then(value => { completed = true; return value; });
    await Promise.race([ entered.promise, operation.then(() => assert.fail("support wait was bypassed")) ]);
    assert.equal(completed, false);
    assert.deepEqual(Array.from(f.host.meshes), [ f.unrelated ]);
    assert.ok(!waits.includes(f.diffuse) && !waits.includes(f.material.NormalMap));
    gate.resolve();
    const attachment = await operation;
    assert.equal(attachment.meshes[0].opaqueAreas[0].effect.GetResourceByName("CutMaskMap").GetResource(), support);
    await attachment.dispose();
    assert.ok(!f.deleted.includes(support));
});
