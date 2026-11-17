import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollInstance } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

function assemblyFixture(t)
{
    const calls = [], old = {}, originalList = [ old ], build = {}, skeleton = "res:/selected-skeleton.gr2";
    const meshes = [ { name: "nude", display: true }, { name: "shell", display: true }, { name: "piece", display: true } ];
    const loaded = [ { meshes: meshes.slice(0, 2) }, { meshes: meshes.slice(2) } ];
    const data = { carriers: [ { path: "base/nude", category: "base", garment: false, model: "res:/nude.black", occludes: [], shapes: {} },
        { path: "dependants/piece", category: "dependants/piece", garment: true, model: "res:/piece.black", occludes: [], shapes: {} } ],
        cutMaskClip: {}, shells: { draw: false }, backingCutout: {}, meshCopy: { positionScale: 456 } };
    const model = { meshes: originalList, RebuildCachedData() { calls.push([ "rebuild" ]); } };
    const prepare = async (input, context) =>
    {
        assert.equal(context, build);
        calls.push([ "prepare", input ]);
        return loaded[data.carriers.findIndex(record => record.model === input.modelPath)];
    };
    t.mock.method(CjsPaperDollInstance, "PrepareBodyCarrier", prepare);
    t.mock.method(CjsPaperDollInstance, "carrierShells", (values, rules) =>
    {
        assert.equal(rules, data.cutMaskClip);
        calls.push([ "shells", values ]);
        return [ meshes[1] ];
    });
    t.mock.method(CjsPaperDollInstance, "clearBackingCutout", (values, rules) =>
    {
        assert.equal(rules, data.backingCutout);
        calls.push([ "backing", values ]);
    });
    t.mock.method(CjsPaperDollInstance, "meshReplacesWhole", (piece, nude, scale) =>
    {
        calls.push([ "replacement", piece, nude, scale ]);
        return true;
    });
    return { calls, old, originalList, build, skeleton, meshes, loaded, data, model, prepare };
}

test("body carrier assembly waits sequentially then installs ordered mesh identities once", { timeout: 5000 }, async t =>
{
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    t.after(() => release());
    const f = assemblyFixture(t);
    let count = 0;
    CjsPaperDollInstance.PrepareBodyCarrier.mock.mockImplementation(async (...args) =>
    {
        if (++count === 1) await gate;
        return f.prepare(...args);
    });
    const operation = CjsPaperDollInstance.PrepareBodyCarrierAssembly(f.model, f.skeleton, f.data, f.build);
    assert.equal(count, 1);
    assert.deepEqual(f.model.meshes, [ f.old ]);
    release();
    const carriers = await operation;
    assert.deepEqual(f.calls.slice(0, 2), f.data.carriers.map(record => [ "prepare", { modelPath: record.model, category: record.category, skeleton: f.skeleton } ]));
    assert.equal(f.model.meshes, f.originalList);
    assert.deepEqual(f.model.meshes, f.meshes);
    assert.deepEqual(f.calls.map(call => call[0]), [ "prepare", "prepare", "shells", "backing", "backing", "replacement", "rebuild" ]);
    assert.deepEqual(carriers.map(carrier => [ carrier.part, carrier.path, carrier.category, carrier.garment, carrier.shown ]),
        f.data.carriers.map(record => [ record.path, record.path, record.category, record.garment, !record.garment ]));
    for (let index = 0; index < carriers.length; index++)
    {
        assert.notEqual(carriers[index].meshes, f.loaded[index].meshes);
        assert.deepEqual(carriers[index].meshes, f.loaded[index].meshes);
        assert.equal(carriers[index].occludes, f.data.carriers[index].occludes);
        assert.equal(carriers[index].utility, f.data.carriers[index].shapes);
    }
    assert.deepEqual(Array.from(carriers[0].shells), [ f.meshes[1] ]);
    assert.deepEqual(Array.from(carriers[1].shells), []);
    assert.deepEqual(carriers[1].replaces, [ carriers[0] ]);
    assert.equal(f.calls.find(call => call[0] === "replacement")[3], 456);
    assert.deepEqual(f.meshes.map(mesh => mesh.display), [ true, false, false ]);
});

test("later carrier cancellation retains earlier source hiding without changing the destination", async t =>
{
    const f = assemblyFixture(t), error = Error("cancelled later load");
    f.data.carriers[0].garment = true;
    let count = 0;
    CjsPaperDollInstance.PrepareBodyCarrier.mock.mockImplementation(async () =>
    {
        if (++count === 2) throw error;
        return f.loaded[0];
    });
    await assert.rejects(CjsPaperDollInstance.PrepareBodyCarrierAssembly(f.model, f.skeleton, f.data, f.build), value => value === error);
    assert.deepEqual(f.loaded[0].meshes.map(mesh => mesh.display), [ false, false ]);
    assert.equal(f.model.meshes, f.originalList);
    assert.deepEqual(f.model.meshes, [ f.old ]);
    assert.deepEqual(f.calls, []);
});

for (const stage of [ "carrierShells", "meshReplacesWhole" ])
{
    test(`body carrier ${stage} failure leaves the destination intact after source preparation`, async t =>
    {
        const f = assemblyFixture(t), error = Error(stage + " failed");
        CjsPaperDollInstance[stage].mock.mockImplementation(() => { throw error; });
        await assert.rejects(CjsPaperDollInstance.PrepareBodyCarrierAssembly(f.model, f.skeleton, f.data, f.build), value => value === error);
        assert.deepEqual(f.model.meshes, [ f.old ]);
        assert.equal(f.model.meshes, f.originalList);
        assert.equal(f.meshes[2].display, false);
        assert.ok(!f.calls.some(call => call[0] === "rebuild"));
    });
}

test("a body rebuild failure retains the newly installed mesh list without retry or rollback", async t =>
{
    const f = assemblyFixture(t), error = Error("rebuild failed");
    let rebuilds = 0;
    f.model.RebuildCachedData = () => { rebuilds++; throw error; };
    await assert.rejects(CjsPaperDollInstance.PrepareBodyCarrierAssembly(f.model, f.skeleton, f.data, f.build), value => value === error);
    assert.equal(f.model.meshes, f.originalList);
    assert.deepEqual(f.model.meshes, f.meshes);
    assert.equal(rebuilds, 1);
});

function fixture(t)
{
    const calls = [], geometry = { id: "geometry" }, effectResource = { id: "effect" };
    const effect = {
        effectResource,
        SetResourceTexture2D(name, path) { calls.push(["texture", name, path]); },
        SetParameter__Vector4(name, value) { calls.push(["parameter", name, value]); }
    };
    const areas = [ { effect }, { effect: null } ];
    const mesh = {
        InitializeGeometryResource() { calls.push(["meshInitialize"]); },
        GetGeometryResource() { calls.push(["meshGeometry"]); return geometry; },
        GetAreas(batch) { assert.equal(batch, 2); calls.push(["getAreas"]); return areas; }
    };
    const carrier = { meshes: [mesh], Initialize() { calls.push(["initialize", this.geometryResPath]); },
        RebuildCachedData() { assert.fail("assembly rebuilds only the combined body"); } };
    const previous = { resMan: blue.resMan, characterLibrary: blue.characterLibrary };
    blue.resMan = { async LoadObject(path) { calls.push(["load", path]); return carrier; },
        async Ready(resource) { calls.push(["resourceReady", resource.id]); return resource; } };
    blue.characterLibrary = { async FetchModelAreas(path, category)
    {
        calls.push(["areas", path, category]);
        return { meshes: [ { areas: [
            { batchType: 2, shader: "fur", setup: { textures: { Mask: "res:/mask" }, parameters: { Tint: [1, 2, 3, 4] } } },
            { batchType: 2, shader: "", setup: { textures: {}, parameters: {} } }
        ] } ] };
    } };
    t.after(() => { blue.resMan = previous.resMan; blue.characterLibrary = previous.characterLibrary; });
    const build = { async Ready(value) { const result = await value; calls.push(["buildReady"]); return result; } };
    const facts = { modelPath: "res:/carrier.black", category: "topinner", skeleton: "res:/skeleton.gr2" };
    return { calls, carrier, geometry, effectResource, mesh, build, facts };
}

test("required body carrier prepares the same model before combined-body assembly", async t =>
{
    const f = fixture(t);
    assert.equal(await CjsPaperDollInstance.PrepareBodyCarrier(f.facts, f.build), f.carrier);
    assert.equal(f.carrier.geometryResPath, f.facts.skeleton);
    assert.deepEqual(f.calls, [ ["load", f.facts.modelPath], ["buildReady"],
        ["initialize", f.facts.skeleton], ["meshInitialize"], ["meshGeometry"],
        ["resourceReady", "geometry"], ["buildReady"],
        ["areas", f.facts.modelPath, f.facts.category], ["buildReady"],
        ["getAreas"], ["resourceReady", "effect"], ["buildReady"],
        ["texture", "Mask", "res:/mask"], ["parameter", "Tint", [1, 2, 3, 4]] ]);
});

test("required body carrier fails missing load before geometry or area setup", async t =>
{
    const f = fixture(t);
    blue.resMan.LoadObject = async () => null;
    await assert.rejects(CjsPaperDollInstance.PrepareBodyCarrier(f.facts, f.build), /Cannot load body carrier/);
    assert.equal(f.calls.some(([kind]) => kind === "initialize" || kind === "areas"), false);
});

test("required body carrier stops before area setup when geometry wait fails", async t =>
{
    const f = fixture(t), failure = Error("geometry failed");
    blue.resMan.Ready = async () => { throw failure; };
    await assert.rejects(CjsPaperDollInstance.PrepareBodyCarrier(f.facts, f.build), error => error === failure);
    assert.equal(f.calls.some(([kind]) => kind === "areas" || kind === "texture"), false);
});

test("required body carrier stops before setup when effect wait is cancelled", async t =>
{
    const f = fixture(t), cancelled = new DOMException("cancelled", "AbortError");
    blue.resMan.Ready = async resource => { if (resource === f.effectResource) throw cancelled; return resource; };
    await assert.rejects(CjsPaperDollInstance.PrepareBodyCarrier(f.facts, f.build), error => error === cancelled);
    assert.equal(f.calls.some(([kind]) => kind === "texture" || kind === "parameter"), false);
});
