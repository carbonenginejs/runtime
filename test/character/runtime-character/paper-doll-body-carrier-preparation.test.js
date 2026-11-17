import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollInstance } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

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
        RebuildCachedData() { assert.fail("the host rebuilds only the combined body"); } };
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
