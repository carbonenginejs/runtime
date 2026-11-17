// Synthetic native area ownership; the built-package gate resolves these runtime imports.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollInstance, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { Tr2Mesh, Tr2MeshArea, Tr2Effect } from "../../../npm/dist/trinity/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
function fixture(t, retireMaterials = async () => {})
{
    const instance = new CjsPaperDollInstance(), host = new Tr2SkinnedModel();
    const controller = new AbortController(), deleted = [], events = [];
    const faceMeshes = [new Tr2Mesh(), new Tr2Mesh()];
    const originals = [];
    let index = 2;
    for (const mesh of faceMeshes)
    {
        host.meshes.Append(mesh);
        for (const key of ["opaqueAreas", "decalAreas", "transparentAreas"])
        {
            const area = new Tr2MeshArea();
            area.index = index; area.count = index + 1; index += 4;
            mesh[key].Append(area);
            originals.push({ mesh, key, area, index: area.index, count: area.count });
        }
    }
    let resetFailure = null;
    t.mock.method(host, "ResetAnimationBindings", () => { events.push("reset"); if (resetFailure) throw resetFailure; });
    t.mock.method(CjsGraph, "finalDelete", area => deleted.push(area));
    const slot = instance.CreateBeardAttachment({ host, faceMeshes, areaName: "Synthetic beard", signal: controller.signal, retireMaterials });
    t.after(() => slot.dispose().catch(() => {}));
    const owned = () => faceMeshes.flatMap(mesh => [...mesh.transparentAreas]).filter(area => !originals.some(row => row.area === area));
    const assertBorrowed = () =>
    {
        assert.deepEqual([...host.meshes], faceMeshes);
        for (const row of originals)
        {
            assert.ok(row.mesh[row.key].includes(row.area));
            assert.equal(row.area.index, row.index);
            assert.equal(row.area.count, row.count);
            assert.equal(row.area.effect, null);
            assert.equal(deleted.includes(row.area), false);
        }
        for (const mesh of faceMeshes) assert.equal(deleted.includes(mesh), false);
        assert.equal(deleted.includes(host), false);
    };
    return { instance, host, faceMeshes, originals, controller, deleted, events, slot, owned, assertBorrowed,
        failReset: () => { resetFailure = Error("synthetic reset failure"); } };
}

test("beard snapshots borrowed face ranges once and reuses its areas across effect changes", async t =>
{
    const f = fixture(t), first = new Tr2Effect(), second = new Tr2Effect();
    f.slot.apply(first);
    const owned = f.owned();
    assert.deepEqual(owned.map(a => [a.index, a.count]), f.originals.map(a => [a.index, a.count]));
    assert.equal(new Set(owned).size, 6);
    assert.ok(owned.every(a => a.effect === first && a.display));
    assert.deepEqual(f.slot.describe(), f.originals.map(row => ({ mesh: row.mesh.name, index: row.index, count: row.count })));
    assert.deepEqual(f.events, ["reset"]);
    f.slot.apply(first); f.slot.apply(second); f.slot.apply(null); f.slot.apply(first);
    assert.deepEqual(f.owned(), owned);
    assert.equal(f.slot.describe().length, owned.length, "hidden and replaced effects retain the same attached ranges");
    assert.deepEqual(f.events, ["reset"], "visibility/effect changes do not change membership");
    f.assertBorrowed();
});

test("baked-only and suppressed beard publish no fur; null clears existing owned effects", t =>
{
    const f = fixture(t);
    f.slot.apply(null);
    assert.deepEqual(f.owned(), []);
    assert.deepEqual(f.events, []);
    f.slot.apply(new Tr2Effect());
    const owned = f.owned();
    f.slot.apply(null);
    assert.deepEqual(f.owned(), owned);
    assert.ok(owned.every(a => !a.display && a.effect === null));
    f.assertBorrowed();
});

test("beard disposal removes only its areas synchronously and retires before deleting", async t =>
{
    const fence = deferred(), entered = deferred();
    t.after(() => fence.resolve());
    const f = fixture(t, async effects => { entered.resolve([...effects]); await fence.promise; });
    const first = new Tr2Effect(), second = new Tr2Effect();
    f.slot.apply(first); f.slot.apply(second); f.slot.apply(first);
    const owned = f.owned(), unrelated = new Tr2MeshArea();
    f.faceMeshes[0].transparentAreas.Append(unrelated);
    // External removal must not make teardown remove another list element.
    f.faceMeshes[1].transparentAreas.Remove(f.faceMeshes[1].transparentAreas.indexOf(owned[5]));
    const close = f.slot.dispose();
    assert.equal(f.slot.dispose(), close);
    assert.ok(owned.every(a => !a.display && a.effect === null));
    assert.ok(f.faceMeshes.every(m => owned.every(a => !m.transparentAreas.includes(a))));
    assert.ok(f.faceMeshes[0].transparentAreas.includes(unrelated));
    assert.deepEqual(f.deleted, []);
    assert.deepEqual(new Set(await entered.promise), new Set([first, second]));
    assert.deepEqual(f.events, ["reset", "reset"]);
    fence.resolve(); await close;
    assert.deepEqual(new Set(f.deleted), new Set(owned));
    assert.equal(f.deleted.length, owned.length);
    f.assertBorrowed();
});

test("instance shutdown includes beard retirement and cancellation prevents new attachment", async t =>
{
    const f = fixture(t);
    f.controller.abort();
    assert.throws(() => f.slot.apply(new Tr2Effect()));
    assert.deepEqual(f.owned(), []);
    await f.instance.DisposeGarments();
    assert.throws(() => f.slot.apply(new Tr2Effect()));
    f.assertBorrowed();
});

test("DisposeGarments waits for an attached beard's retirement", async t =>
{
    const fence = deferred(), entered = deferred();
    t.after(() => fence.resolve());
    const f = fixture(t, async () => { entered.resolve(); await fence.promise; });
    f.slot.apply(new Tr2Effect());
    const owned = f.owned();
    let settled = false;
    const close = f.instance.DisposeGarments();
    close.then(() => { settled = true; });
    await entered.promise;
    assert.equal(settled, false);
    assert.deepEqual(f.deleted, []);
    assert.deepEqual(f.owned(), []);
    fence.resolve(); await close;
    assert.deepEqual(new Set(f.deleted), new Set(owned));
});

test("beard retains a partially inserted area when rollback removal fails", async t =>
{
    const f = fixture(t), face = f.faceMeshes[0], second = f.faceMeshes[1];
    const remove = face.RemoveArea;
    let failed = false;
    t.mock.method(face, "RemoveArea", function(batch, area)
    {
        if (!failed) { failed = true; throw Error("synthetic rollback removal failure"); }
        return remove.call(this, batch, area);
    });
    t.mock.method(second, "AddArea", () => { throw Error("synthetic insertion failure"); });
    assert.throws(() => f.slot.apply(new Tr2Effect()), /Beard attachment rollback failed/);
    const retained = f.owned();
    assert.equal(retained.length, 1, "the unremoved area is still owned by the attachment");
    assert.throws(() => f.slot.apply(new Tr2Effect()), /disposed/);
    await f.slot.dispose();
    assert.deepEqual(f.owned(), []);
    assert.ok(f.deleted.includes(retained[0]));
    f.assertBorrowed();
});

for (const mode of ["remove", "reset"]) test(`beard disposal reports ${mode} failure through its promise`, async t =>
{
    const f = fixture(t);
    f.slot.apply(new Tr2Effect());
    const owned = f.owned(), mesh = f.faceMeshes[0];
    if (mode === "remove")
    {
        const remove = mesh.RemoveArea;
        t.mock.method(mesh, "RemoveArea", function(batch, area)
        {
            if (area === owned[0]) throw Error("synthetic removal failure");
            return remove.call(this, batch, area);
        });
    }
    else f.failReset();
    let close;
    assert.doesNotThrow(() => { close = f.slot.dispose(); });
    await assert.rejects(close, /Beard attachment retirement failed/);
    assert.ok(owned.every(area => !area.display && area.effect === null));
    assert.ok(owned.slice(1).every(area => f.faceMeshes.every(face => !face.transparentAreas.includes(area))));
    assert.deepEqual(new Set(f.deleted), new Set(mode === "remove" ? owned.slice(1) : owned),
        "retired detached areas finalize; an area still attached to a borrowed mesh does not");
    f.assertBorrowed();
});

for (const mode of ["refuse", "throw-after-insert"]) test(`beard rolls back partial insertion: ${mode}`, async t =>
{
    const f = fixture(t), mesh = f.faceMeshes[1], add = mesh.AddArea;
    t.mock.method(mesh, "AddArea", function(batch, area)
    {
        if (mode === "refuse") return false;
        add.call(this, batch, area);
        throw Error("synthetic insertion failure");
    });
    assert.throws(() => f.slot.apply(new Tr2Effect()));
    assert.deepEqual(f.owned(), [], "earlier insertions and the throwing insertion are rolled back");
    f.assertBorrowed();
    await f.slot.dispose();
    assert.equal(new Set(f.deleted).size, f.deleted.length, "rollback and teardown never double-delete");
});
