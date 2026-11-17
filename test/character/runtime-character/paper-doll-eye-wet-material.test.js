import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollInstance } from "../../../npm/dist/character/index.js";
import { Tr2Effect, Tr2MeshArea } from "../../../npm/dist/trinity/index.js";
import { blue, installBlueServices } from "../../../npm/dist/blue/blue.js";
import { BlueResMan } from "../../../npm/dist/blue/index.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function fixture(t)
{
    const oldEffect = new Tr2Effect(), borrowed = new Tr2Effect();
    const area = effect => { const value = new Tr2MeshArea(); value.effect = effect; return value; };
    const headAreas = [ area(new Tr2Effect()), area(oldEffect), area(new Tr2Effect()) ];
    const referenceAreas = [ area(new Tr2Effect()), area(new Tr2Effect()), area(borrowed) ];
    const borrow = { head: { mesh: "arbitrary head mesh", batchType: 7, area: 1 },
        reference: { model: "res:/custom/reference.black", mesh: "reference wet shell", batchType: 5, area: 2 } };
    const queries = [], wet = { name: borrow.head.mesh, GetAreas(batch) { queries.push([ "head", batch ]); return batch === 7 ? headAreas : []; } };
    const source = { name: borrow.reference.mesh, GetAreas(batch) { queries.push([ "reference", batch ]); return batch === 5 ? referenceAreas : []; } };
    const head = { meshes: [ { name: "other head" }, wet ] }, reference = { visualModel: { meshes: [ source, { name: "other reference" } ] } };
    const resMan = new BlueResMan(), saved = installBlueServices({ resMan }, false), loads = [], controller = new AbortController();
    t.mock.method(resMan, "LoadObject", async path => { loads.push(path); return reference; });
    t.after(() => installBlueServices(saved, saved.running));
    const build = { async Ready(value) { const result = await value; controller.signal.throwIfAborted(); return result; } };
    return { head, reference, source, wet, headAreas, referenceAreas, oldEffect, borrowed, borrow, loads, queries, controller, build };
}

test("eye-wet preparation uses supplied mesh and area selectors and borrows the exact authored effect", async t =>
{
    const f = fixture(t), untouched = [ f.headAreas[0].effect, f.headAreas[2].effect ];
    const result = await CjsPaperDollInstance.PrepareEyeWetMaterial(f.head, f.borrow, f.build);
    assert.equal(result, f.wet);
    assert.equal(f.headAreas[1].effect, f.borrowed);
    assert.equal(f.referenceAreas[2].effect, f.borrowed);
    assert.deepEqual([ f.headAreas[0].effect, f.headAreas[2].effect ], untouched);
    assert.deepEqual(f.loads, [ f.borrow.reference.model ]);
    assert.deepEqual(f.queries, [ [ "head", 7 ], [ "reference", 5 ] ]);
});

test("a null eye-wet reference reports its supplied path without changing the head", async t =>
{
    const f = fixture(t);
    blue.resMan.LoadObject = async () => null;
    await assert.rejects(CjsPaperDollInstance.PrepareEyeWetMaterial(f.head, f.borrow, f.build),
        error => error.message === "Cannot load the eye-wet reference " + f.borrow.reference.model);
    assert.equal(f.headAreas[1].effect, f.oldEffect);
});

for (const missing of [ "head mesh", "reference mesh", "head area", "reference area" ])
{
    test(`missing ${missing} preserves the original material and reports missing authored eye-wetness`, async t =>
    {
        const f = fixture(t);
        if (missing === "head mesh") f.head.meshes = [];
        if (missing === "reference mesh") f.reference.visualModel.meshes = [];
        if (missing === "head area") f.borrow.head.area = 20;
        if (missing === "reference area") f.borrow.reference.area = 20;
        await assert.rejects(CjsPaperDollInstance.PrepareEyeWetMaterial(f.head, f.borrow, f.build),
            error => error.message === "Missing authored eye-wetness material");
        assert.equal(f.headAreas[1].effect, f.oldEffect);
        assert.deepEqual(f.loads, [ f.borrow.reference.model ], "the authored reference load remains in sequence");
    });
}

test("reference loading failures retain their identity and do not replace the material", async t =>
{
    const f = fixture(t), failure = Error("reference load failed");
    blue.resMan.LoadObject = async () => { throw failure; };
    await assert.rejects(CjsPaperDollInstance.PrepareEyeWetMaterial(f.head, f.borrow, f.build), error => error === failure);
    assert.equal(f.headAreas[1].effect, f.oldEffect);
});

test("post-load cancellation prevents material assignment", { timeout: 5000 }, async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve(null));
    const f = fixture(t), reason = Error("character replaced");
    blue.resMan.LoadObject = () => gate.promise;
    const operation = CjsPaperDollInstance.PrepareEyeWetMaterial(f.head, f.borrow, f.build);
    const rejected = assert.rejects(operation, error => error === reason);
    f.controller.abort(reason);
    gate.resolve(f.reference);
    await rejected;
    assert.equal(f.headAreas[1].effect, f.oldEffect);
});

test("the head mesh selected before loading remains the assignment target if the mesh list changes", { timeout: 5000 }, async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve(null));
    const f = fixture(t), replacementArea = new Tr2MeshArea();
    const replacementEffect = replacementArea.effect = new Tr2Effect();
    blue.resMan.LoadObject = () => gate.promise;
    const operation = CjsPaperDollInstance.PrepareEyeWetMaterial(f.head, f.borrow, f.build);
    f.head.meshes = [ { name: f.borrow.head.mesh, GetAreas: () => [ null, replacementArea ] } ];
    gate.resolve(f.reference);
    assert.equal(await operation, f.wet);
    assert.equal(f.headAreas[1].effect, f.borrowed);
    assert.equal(replacementArea.effect, replacementEffect);
});
