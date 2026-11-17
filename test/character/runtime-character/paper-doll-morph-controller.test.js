import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollInstance, CjsPaperDollMorphController } from "../../../npm/dist/character/index.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function fixture(t, names = [ "CDShape5", "PinchTuckShape9", "WeightShape2" ])
{
    const bakes = [], loads = [], renewed = [], offsets = [], assigned = [], marked = [];
    const state = { load: true, lod: { grannyMeshIndex: 0, allocationsValid: true }, correction: null, cmf: true, meshData: {} };
    const geometry = { GetMeshData: () => state.meshData, GetMeshLod__LodIndex: () => state.lod,
        IsUsingCMF: () => state.cmf, GetCMFData: () => ({ meshes: [ { morphTargets: { targets: names.map(name => ({ name })) } } ] }),
        GetGrannyInfo: () => ({ Meshes: [ { MorphTargets: names.map(ScalarName => ({ ScalarName })) } ] }) };
    t.mock.method(TriGrannyRes.prototype, "Load", async function(path) { loads.push(path); return await state.load; });
    t.mock.method(TriGrannyRes.prototype, "CreateGeometryRes", () => geometry);
    t.mock.method(TriGrannyRes.prototype, "BakeBlendshapeFromScript", function(index, weights, value)
    { assert.equal(value, geometry); bakes.push(Array.from(weights)); });
    t.mock.method(TriGrannyRes.prototype, "SetMorphTargetOffsets", (...args) => offsets.push([ "set", ...args ]));
    t.mock.method(TriGrannyRes.prototype, "ClearMorphTargetOffsets", (...args) => offsets.push([ "clear", ...args ]));
    const previous = blue.characterLibrary;
    blue.characterLibrary = { GetCorrectedMorphOffsets: () => state.correction };
    t.after(() => { blue.characterLibrary = previous; });
    const controller = new AbortController(), instance = new CjsPaperDollInstance();
    const morphs = new CjsPaperDollMorphController({}, instance, new Map([ [ "cd", "CDShape" ], [ "mv", "MVShape" ] ]),
        { checkActive: () => controller.signal.throwIfAborted() });
    const model = (name = "mesh", path = "res:/shape.gr2") => ({ meshes: [ {
        name, geometryResPath: path, meshIndex: 0, display: false,
        GetGeometryResource() { renewed.push(name); return geometry; },
        SetGeometryRes(value) { assert.equal(value, geometry); assigned.push(name); },
        InitializeMorphTargets() {}, GetMorphTargetNames: () => names,
        SetMorphTargetWeight() {}, SetBakedMorphTarget(target, baked) { marked.push([ name, target, baked ]); }
    } ], RebuildCachedData() {} });
    return { morphs, instance, controller, model, bakes, loads, renewed, offsets, assigned, marked, state };
}

test("missing archetypes clear prior weights; hidden meshes renew without baking and retired models stay excluded", async t =>
{
    const f = fixture(t, [ "CDShape5" ]), model = f.model("Tearducts");
    await f.morphs.Prepare([ { role: "head", model } ]);
    f.morphs.KeepAlive();
    assert.deepEqual(f.renewed, [ "Tearducts" ]);
    assert.deepEqual(f.bakes, []);
    f.morphs.Apply(1, "cd");
    f.morphs.Apply(1, "mv");
    assert.deepEqual(f.bakes, [ [ 1 ], [ 0 ] ]);
    const report = f.morphs.Describe();
    assert.deepEqual(report.meshes[0].absentArchetypes, [ "mv" ]);
    assert.equal(report.meshes[0].selected, null);
    report.meshes[0].absentArchetypes.push("changed");
    assert.deepEqual(f.morphs.Describe().meshes[0].absentArchetypes, [ "mv" ]);
    f.instance.RemoveMorphEntries(model);
    model.meshes[0].GetGeometryResource = () => assert.fail("retired geometry renewed");
    model.meshes[0].GetMorphTargetNames = () => assert.fail("retired geometry baked");
    f.morphs.KeepAlive();
    f.morphs.Apply(.5, "cd");
    assert.equal(f.bakes.length, 2);
});

test("named weights retain default then fitting then sculpt precedence, case rules and weights above one", async t =>
{
    const f = fixture(t);
    await f.morphs.Prepare([ { role: "body", model: f.model() } ]);
    f.morphs.SetFitting({ pinchtuckshape: 2 });
    f.morphs.Apply(.5, "cd", { PINCHTUCKSHAPE: 3 }, { PinchTuckShape: 1, WeightShape: .25 });
    assert.deepEqual(f.bakes.at(-1), [ .5, 3, .25 ]);
    f.morphs.Apply(.5, "cd", {}, { PinchTuckShape: 1, WeightShape: .25 });
    assert.deepEqual(f.bakes.at(-1), [ .5, 2, .25 ]);
    const count = f.bakes.length;
    f.morphs.Apply(.5, "cd", {}, { PinchTuckShape: 1, WeightShape: .25 });
    assert.equal(f.bakes.length, count);
    assert.equal(f.morphs.GetFitting("PINCHTUCKSHAPE"), 2);
    f.morphs.SetFitting({ PinchTuckShape: 4 });
    assert.deepEqual(f.bakes.at(-1), [ .5, 1, .25 ], "existing fitting input requires lower-case keys");
    assert.deepEqual(f.morphs.GetCatalogue(), [ { name: "PinchTuckShape", roles: [ "body" ] }, { name: "WeightShape", roles: [ "body" ] } ]);
});

test("late models reuse a source path, force current weights and skip an inactive foundation carrier", async t =>
{
    const f = fixture(t, [ "CDShape5" ]);
    await f.morphs.Prepare([ { role: "head", model: f.model("first") } ]);
    f.morphs.Apply(1, "cd");
    await f.morphs.Add("brows", f.model("inactive"), "mv");
    assert.equal(f.bakes.length, 2, "forced bake refreshes the active mesh only");
    await f.morphs.Add("drape", f.model("late"));
    assert.deepEqual(f.bakes.slice(-2), [ [ 1 ], [ 1 ] ]);
    assert.deepEqual(f.loads, [ "res:/shape.gr2" ]);
    assert.equal(f.instance.GetMorphEntries().length, 3);
});

test("weight correction restores authored offsets, forces a bake and excludes retired entries", async t =>
{
    const f = fixture(t), model = f.model();
    f.state.correction = { position: new Float32Array(3), normal: new Float32Array(3) };
    await f.morphs.Prepare([ { role: "body", model } ]);
    assert.equal(f.morphs.HasWeightCorrection(), true);
    f.morphs.Apply(1, "cd");
    f.morphs.SetWeightCorrection(false);
    assert.equal(f.morphs.GetWeightCorrection(), false);
    assert.equal(f.offsets.at(-1)[0], "clear");
    assert.equal(f.bakes.length, 2);
    f.morphs.SetWeightCorrection(true);
    assert.equal(f.offsets.at(-1)[0], "set");
    assert.equal(f.bakes.length, 3);
    f.instance.RemoveMorphEntries(model);
    const count = f.offsets.length;
    f.morphs.SetWeightCorrection(false);
    assert.equal(f.offsets.length, count);
    assert.equal(f.morphs.HasWeightCorrection(), false);
});

test("source and real allocation failures register no morph entry", async t =>
{
    const f = fixture(t);
    f.state.load = false;
    await assert.rejects(f.morphs.Prepare([ { role: "head", model: f.model() } ]), /Cannot load morph source/);
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    f.state.load = true;
    f.state.lod = null;
    await assert.rejects(f.morphs.Add("head", f.model()), /Cannot allocate morph geometry/);
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    assert.deepEqual(f.assigned, []);
});

test("delayed Add stays pending and cancellation after loading prevents registration", { timeout: 5000 }, async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve(true));
    const f = fixture(t), reason = Error("closed while loading");
    f.state.load = gate.promise;
    let settled = false;
    const operation = f.morphs.Add("drape", f.model()).finally(() => { settled = true; });
    const rejected = assert.rejects(operation, error => error === reason);
    await Promise.resolve();
    assert.equal(settled, false);
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    f.controller.abort(reason);
    gate.resolve(true);
    await rejected;
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    assert.deepEqual(f.assigned, []);
});

test("Granny models sharing a source retain only the surviving model's bake, renewal and correction work", async t =>
{
    const f = fixture(t, [ "CDShape5", "WeightShape2" ]);
    f.state.cmf = false;
    f.state.correction = { position: new Float32Array(3), normal: new Float32Array(3) };
    const retired = f.model("retired"), retained = f.model("retained");
    await f.morphs.Prepare([ { role: "body", model: retired }, { role: "brows", model: retained } ]);
    assert.deepEqual(f.loads, [ "res:/shape.gr2" ]);
    assert.equal(f.instance.GetMorphEntries().length, 2);
    f.morphs.Apply(.5, "cd", { WeightShape: 2 });
    assert.deepEqual(f.marked, [
        [ "retired", "CDShape5", true ], [ "retired", "WeightShape2", true ],
        [ "retained", "CDShape5", true ], [ "retained", "WeightShape2", true ]
    ]);
    f.instance.RemoveMorphEntries(retired);
    for (const method of [ "GetGeometryResource", "GetMorphTargetNames", "SetMorphTargetWeight", "SetBakedMorphTarget" ])
        retired.meshes[0][method] = () => assert.fail("retired mesh received " + method);
    f.renewed.length = 0;
    f.marked.length = 0;
    const bakes = f.bakes.length, corrections = f.offsets.length;
    f.morphs.KeepAlive();
    assert.deepEqual(f.renewed, [ "retained" ]);
    f.morphs.SetWeightCorrection(false);
    assert.equal(f.offsets.length, corrections + 1);
    assert.equal(f.offsets.at(-1)[0], "clear");
    assert.equal(f.bakes.length, bakes + 1);
    assert.deepEqual(f.bakes.at(-1), [ .5, 2 ]);
    assert.deepEqual(f.marked, [ [ "retained", "CDShape5", true ], [ "retained", "WeightShape2", true ] ]);
    assert.equal(f.instance.GetMorphEntries().length, 1);
});

test("missing mesh data and empty targets are skipped while duplicate archetype targets reject", async t =>
{
    await t.test("missing mesh index", async t =>
    {
        const f = fixture(t);
        f.state.meshData = null;
        await f.morphs.Prepare([ { role: "hair", model: f.model() } ]);
        assert.deepEqual(f.instance.GetMorphEntries(), []);
        assert.deepEqual(f.assigned, []);
    });
    await t.test("empty Granny targets", async t =>
    {
        const f = fixture(t, []);
        f.state.cmf = false;
        await f.morphs.Prepare([ { role: "head", model: f.model() } ]);
        assert.deepEqual(f.instance.GetMorphEntries(), []);
        assert.deepEqual(f.assigned, []);
    });
    await t.test("ambiguous Granny targets", async t =>
    {
        const f = fixture(t, [ "CDShape", "CDShape5" ]);
        f.state.cmf = false;
        await assert.rejects(f.morphs.Prepare([ { role: "head", model: f.model() } ]), /Ambiguous prepared archetype morph/);
        assert.deepEqual(f.instance.GetMorphEntries(), []);
        assert.deepEqual(f.assigned, []);
    });
});
