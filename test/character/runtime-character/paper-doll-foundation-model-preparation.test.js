import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollInstance } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

function fixture(t)
{
    const calls = [], skeleton = { id: "skeleton" }, geometry = { id: "mesh" };
    const mesh = { InitializeGeometryResource() { calls.push("meshInitialize"); },
        GetGeometryResource() { calls.push("meshGeometry"); return geometry; } };
    const model = { geometryRes: skeleton, meshes: [mesh],
        Initialize() { calls.push(["initialize", this.geometryResPath]); },
        RebuildCachedData() { calls.push("rebuild"); } };
    const previous = { resMan: blue.resMan, characterLibrary: blue.characterLibrary };
    blue.resMan = { async LoadObject(path) { calls.push(["load", path]); return model; },
        async Ready(resource) { calls.push(["resourceReady", resource.id]); return resource; } };
    blue.characterLibrary = { async FetchModelAreas(path, category)
    {
        calls.push(["areas", path, category]);
        return { meshes: [ { areas: [] } ] };
    } };
    t.after(() => { blue.resMan = previous.resMan; blue.characterLibrary = previous.characterLibrary; });
    const build = { async Ready(value) { const result = await value; calls.push("buildReady"); return result; } };
    return { calls, model, mesh, build, skeleton, geometry };
}

test("foundation model waits skeleton and mesh geometry before its one cache rebuild", async t =>
{
    const f = fixture(t), path = "res:/body.black", skeleton = "res:/skeleton.gr2";
    assert.equal(await CjsPaperDollInstance.PrepareFoundationModel(path, skeleton, f.build), f.model);
    assert.deepEqual(f.calls, [ ["load", path], "buildReady", ["initialize", skeleton],
        "meshInitialize", ["resourceReady", "skeleton"], "meshGeometry", ["resourceReady", "mesh"],
        "buildReady", "rebuild" ]);
});

test("foundation model rejects missing load and cancelled geometry without cache rebuild", async t =>
{
    const f = fixture(t), cancelled = new DOMException("cancelled", "AbortError");
    blue.resMan.LoadObject = async () => null;
    await assert.rejects(CjsPaperDollInstance.PrepareFoundationModel("res:/missing.black", "res:/rig.gr2", f.build), /Cannot load skinned model/);
    blue.resMan.LoadObject = async () => f.model;
    blue.resMan.Ready = async resource => { if (resource === f.skeleton) throw cancelled; return resource; };
    await assert.rejects(CjsPaperDollInstance.PrepareFoundationModel("res:/body.black", "res:/rig.gr2", f.build), error => error === cancelled);
    assert.equal(f.calls.includes("rebuild"), false);
});

test("resolved model areas retain mesh, area, effect, region and per-batch ordinals", async t =>
{
    const f = fixture(t), first = { effect: { id: "first" } }, blank = { effect: null }, last = { effect: { id: "last" } };
    f.mesh.GetAreas = batch => { assert.equal(batch, 2); return [first, blank, last]; };
    blue.characterLibrary.FetchModelAreas = async () => ({ meshes: [ { areas: [
        { batchType: 2, shader: "first", region: "head", setup: { textures: {}, parameters: {} } },
        { batchType: 2, shader: "", region: null, setup: {} },
        { batchType: 2, shader: "last", region: "acc", setup: { textures: {}, parameters: {} } }
    ] } ] });
    const entries = await CjsPaperDollInstance.ResolveModelAreas(f.model, "res:/head.black", "head", f.build);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].mesh, f.mesh);
    assert.equal(entries[0].area, first);
    assert.equal(entries[0].effect, first.effect);
    assert.equal(entries[0].region, "head");
    assert.deepEqual(entries[0].setup, { textures: {}, parameters: {} });
    assert.equal(entries[1].area, last, "the unruled area still consumes its batch ordinal");
    assert.equal(entries[1].region, "acc");
});
