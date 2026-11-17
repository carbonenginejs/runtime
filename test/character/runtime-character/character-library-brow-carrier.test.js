import assert from "node:assert/strict";
import test from "node:test";
import { CjsCharacterGeneric, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Effect, Tr2Mesh, Tr2MeshArea } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

function fixture(t, prefix = "accessories/browbase/")
{
    const { library } = installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []);
    const calls = [], model = new Tr2SkinnedModel(), mesh = new Tr2Mesh(), area = new Tr2MeshArea(), effect = new Tr2Effect();
    effect.effectFilePath = "res:/brow.fx";
    effect.SetParameter__Vector4("TransformUV0", [ .1, .2, .3, .4 ]);
    area.effect = effect;
    mesh.opaqueAreas.push(area);
    model.meshes.push(mesh);
    const values = CjsGraph.get(model, { roundTrip: true, typeTags: true, full: true });
    const meshes = [ { name: "brow", areas: [ { batchType: 0, shader: "brow.fx", setup: { parameters: { TransformUV0: [ 0, 0, 1, 1 ] }, textures: {} } } ] } ];
    t.mock.method(library, "FetchModelAreas", async (...args) => { calls.push([ "areas", ...args ]); return { model: args[0], meshes }; });
    t.mock.method(library, "_FetchModelValues", async path => { calls.push([ "model", path ]); return values; });
    const part = prefix + "qualified";
    const foundation = { models: [ { part, path: "res:/actual-model.black" } ], skeleton: "res:/actual-skeleton.gr2",
        dependencies: [ { from: "head", to: part }, { from: "head", to: "other" } ],
        supportBindings: { CutMaskMap: "res:/actual-mask.dds", Other: "unused" } };
    return { library, calls, foundation, meshes, values };
}

test("brow carrier input preserves actual provenance, authored UV and independent returned facts", async t =>
{
    const f = fixture(t), first = await f.library.FetchBrowCarrierInput(f.foundation);
    assert.deepEqual(f.calls, [ [ "areas", "res:/actual-model.black", "accessories/browbase" ], [ "model", "res:/actual-model.black" ] ]);
    assert.equal(first.part, f.foundation.models[0].part);
    assert.equal(first.modelPath, f.foundation.models[0].path);
    assert.equal(first.skeleton, f.foundation.skeleton);
    assert.deepEqual(first.supportBindings, { CutMaskMap: "res:/actual-mask.dds" });
    assert.deepEqual(first.dependencies, [ f.foundation.dependencies[0] ]);
    assert.deepEqual(first.meshes[0].areas[0].authoredUV, Array.from(Float32Array.of(.1, .2, .3, .4)));
    assert.deepEqual(first.meshes[0].areas[0].setup.parameters.TransformUV0, [ 0, 0, 1, 1 ]);
    first.dependencies[0].from = "changed";
    first.meshes[0].areas[0].setup.parameters.TransformUV0[0] = 99;
    first.model.name = "changed";
    const next = await f.library.FetchBrowCarrierInput(f.foundation);
    assert.equal(next.dependencies[0].from, "head");
    assert.equal(next.meshes[0].areas[0].setup.parameters.TransformUV0[0], 0);
    assert.notEqual(next.model.name, "changed");
});

test("zero or multiple qualified carriers fail before any model reads", async t =>
{
    const f = fixture(t);
    for (const models of [ [], [ ...f.foundation.models, ...f.foundation.models ] ])
        await assert.rejects(f.library.FetchBrowCarrierInput({ ...f.foundation, models }), { message: "Foundation requires one qualified brow support" });
    assert.deepEqual(f.calls, []);
});

test("installed prefix overrides and old empty generic falls back without replacing foundation data", async t =>
{
    const f = fixture(t, "accessories/custom/");
    assert.equal(new CjsCharacterGeneric().browSupportPrefix, "");
    const data = f.library.GetLibrary();
    data.generic = CjsGraph.from(CjsCharacterGeneric, { browSupportPrefix: "accessories/custom/", foundationHeadModel: "custom.black" }, { initialize: false });
    f.library.InstallLibrary(data);
    assert.equal((await f.library.FetchBrowCarrierInput(f.foundation)).category, "accessories/custom");
    data.generic = CjsGraph.from(CjsCharacterGeneric, { foundationHeadModel: "old.black" }, { initialize: false });
    f.library.InstallLibrary(data);
    f.foundation.models[0].part = "accessories/browbase/qualified";
    assert.equal((await f.library.FetchBrowCarrierInput(f.foundation)).modelPath, "res:/actual-model.black");
    assert.equal(f.library._FoundationRules().headModel, "old.black");
});

test("brow input preserves read errors and rejects library replacement during awaited reads", async t =>
{
    const f = fixture(t), failure = Error("model failed");
    t.mock.method(f.library, "_FetchModelValues", async () => { throw failure; });
    await assert.rejects(f.library.FetchBrowCarrierInput(f.foundation), error => error === failure);
    t.mock.method(f.library, "FetchModelAreas", async () => { f.library.InstallLibrary(f.library.GetLibrary()); return { meshes: [] }; });
    await assert.rejects(f.library.FetchBrowCarrierInput(f.foundation), /replaced during a brow carrier load/);
});
