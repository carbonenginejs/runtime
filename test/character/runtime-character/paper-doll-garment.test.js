import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataCategory, CjsCharacterLibrary, CjsCharacterLibraryManager, CjsPaperDollDefinition,
    CjsPaperDollInstance, PaperDollTarget, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { BlueResMan } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2Effect, Tr2Mesh, TriTextureParameter } from "../../../npm/dist/trinity/index.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const settings = { region: "body", diffuse: "DiffuseMap", surface: [ "NormalMap", "SpecularMap" ], support: [ "CutMaskMap" ], failure: "skip" };

/** Final synthetic library facts: no asset or backend is involved. */
function input(id)
{
    return { id, modelPath: "res:/" + id + ".black", skeleton: "res:/skeleton.gr2",
        model: { _type: "Tr2SkinnedModel", name: id, meshes: [ { _type: "Tr2Mesh", name: id,
            geometryResPath: "res:/mesh.gr2", opaqueAreas: [ { _type: "Tr2MeshArea", name: "bare" },
                { _type: "Tr2MeshArea", name: "cloth", effect: { _type: "Tr2Effect", effectFilePath: "res:/cloth.fx" } } ] } ] },
        meshes: [ { areas: [ { batchType: 0, shader: "", setup: { textures: {}, parameters: {} } },
            { batchType: 0, shader: "cloth.fx", setup: { textures: {}, parameters: {} } } ] } ],
        colors: [ null, null, null ], specularColors: [ null, null, null ], dependants: [], occludes: [] };
}

/** Real native graph construction, with resource preparation replaced at the service/native boundaries. */
function fixture(t, resolve = async id => input(id), retireMaterials = async () => {})
{
    const resMan = new BlueResMan(), previous = installBlueServices({ resMan }, false);
    t.after(() => installBlueServices(previous, previous.running));
    const events = [], errors = [], disposed = [], initialized = [];
    const resource = name => ({ name, phase: "prepared", error: new Error(name + " failed"), IsGood() { return this.phase === "prepared"; },
        Reload() { events.push("reload:" + name); this.phase = "prepared"; } });
    const skeleton = resource("skeleton"), geometry = resource("geometry"), effectResource = resource("effect");
    effectResource.GetShader = () => ({});
    t.mock.method(resMan, "Ready", async value => { events.push("wait:" + value.name); if (value.phase === "failed") throw value.error; return value; });
    t.mock.method(resMan, "GetResourceStatus", value => ({ phase: value.phase, error: value.error }));
    t.mock.method(Tr2SkinnedModel.prototype, "Initialize", function() { initialized.push(this); this.geometryRes = skeleton; });
    t.mock.method(Tr2SkinnedModel.prototype, "GetSkeleton", () => skeleton.IsGood() ? skeleton : null);
    t.mock.method(Tr2SkinnedModel.prototype, "RebuildCachedData", () => {});
    t.mock.method(Tr2Mesh.prototype, "Initialize", function() { initialized.push(this); });
    t.mock.method(Tr2Mesh.prototype, "InitializeGeometryResource", () => {});
    t.mock.method(Tr2Mesh.prototype, "GetGeometryResource", () => geometry);
    t.mock.method(Tr2Effect.prototype, "Initialize", function() { initialized.push(this); this.effectResource = effectResource; });
    t.mock.method(Tr2Effect.prototype, "RebuildCachedDataInternal", () => {});
    t.mock.method(Tr2Effect.prototype, "IsGood", () => effectResource.IsGood());
    t.mock.method(TriTextureParameter.prototype, "Initialize", () => {});
    t.mock.method(Tr2Effect, "iterateShaderStages", () => [ { exists: true, resources: [ "DiffuseMap", "NormalMap", "SpecularMap" ].map(name => ({ name })) } ]);
    t.mock.method(Tr2Effect, "iterateResources", resources => resources);
    t.mock.method(CjsGraph, "finalDelete", object => disposed.push(object));
    const definition = new CjsPaperDollDefinition();
    definition.feet.Configure([ { id: "one", path: "feet/one", colorAreas: [], occludes: [ "hair" ] },
        { id: "two", path: "feet/two", colorAreas: [] } ], { option: "one" });
    const controller = new AbortController(), instance = new CjsPaperDollInstance(), host = new Tr2SkinnedModel();
    const bodyMesh = new Tr2Mesh();
    host.meshes.push(bodyMesh);
    const reset = t.mock.method(host, "ResetAnimationBindings", () => events.push("reset"));
    const surface = [], diffuse = [];
    const source = { GetGarmentRules: () => settings, FetchPartBuildInput: resolve, PrepareMaps: async () => {}, MapsWaiting: () => false,
        GetSelectionKey: () => [ definition.feet.recipePath, definition.feet.recipeVariation ] };
    const slot = instance.CreateGarment("feet", source, definition.feet, {
        host, skeleton: "res:/skeleton.gr2", supportBindings: {}, surface, diffuse, signal: controller.signal,
        onReady: () => events.push("ready"), onError: error => errors.push(error),
        onShown: () => events.push("shown"), retireMaterials
    });
    t.after(() => slot.dispose());
    return { instance, definition, slot, source, controller, host, bodyMesh, surface, diffuse, reset,
        events, errors, disposed, initialized, skeleton, geometry, effectResource };
}

test("ordinary garments initialize, prepare and capture morphs before moving their native meshes", async t =>
{
    const f = fixture(t);
    const models = [];
    f.slot.setModelListener(async model => { assert.equal(f.host.meshes.length, 1); assert.equal(f.surface.length, 0); models.push(model); f.events.push("morph"); });
    const first = f.slot.prepare("one");
    assert.equal(f.slot.status("one"), "pending");
    assert.equal(f.slot.ready("one"), false);
    await first;
    assert.equal(f.slot.ready("one"), true);
    assert.ok(f.initialized.some(value => value instanceof Tr2SkinnedModel));
    assert.ok(f.initialized.some(value => value instanceof Tr2Mesh));
    assert.ok(f.initialized.some(value => value instanceof Tr2Effect));
    assert.equal(f.surface.length, 1);
    assert.equal(f.diffuse.length, 1);
    assert.ok(f.events.indexOf("morph") < f.events.indexOf("ready"));
    const firstMesh = f.slot.meshes()[0];
    assert.deepEqual(firstMesh.opaqueAreas[0].GetOwnerMeshes(), [ firstMesh ]);
    f.slot.show("one");
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh, firstMesh ]);
    assert.equal(models[0].meshes.length, 0);
    assert.equal(firstMesh.display, true);
    f.slot.setModelListener(async model => models.push(model));
    await f.slot.prepare("two");
    f.slot.show("two");
    assert.deepEqual(Array.from(models[0].meshes), [ firstMesh ]);
    assert.equal(firstMesh.display, false);
    assert.equal(f.host.meshes.length, 2);
    f.slot.show(null);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.ok(f.reset.mock.callCount() >= 3);
});

test("failed optional parts retain requested selection but contribute no coverage, occlusion or fitting", async t =>
{
    const f = fixture(t, async () => { throw new Error("missing model"); });
    f.definition.hair.Configure([ { id: "hair", path: "hair/style", colorAreas: [] } ], { option: "hair" });
    await f.slot.prepare("one");
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.slot.ready("one"), false, "failure is never relabelled ready");
    assert.equal(f.slot.pending("one"), false, "the skip outcome settles instead of waiting forever");
    assert.equal(f.errors.length, 1);
    const captures = {}, noop = () => {};
    f.instance.Initialize({ error: message => assert.fail(message), foundation: noop, skin: noop, eyes: noop,
        surface: value => { captures.surface = value; }, body: value => { captures.body = value; }, head: value => { captures.head = value; } });
    f.instance.Update(f.definition, []);
    assert.equal(f.definition.feet.option, "one");
    assert.equal(f.definition.feet.enabled, true);
    assert.equal(captures.body.feet.option, "");
    assert.ok(!captures.body.lists.order.includes("feet"));
    assert.ok(!captures.surface.lists.order.includes("feet"));
    assert.ok(captures.head.lists.order.includes("hair"), "the failed garment no longer hides another part");
    assert.deepEqual(captures.body.occluded, []);
    const fitting = CjsPaperDollInstance.fitting(f.definition, [ { owner: "feet", requests: [], occlusions: [] } ], f.instance.GetSuppression());
    assert.deepEqual(fitting.inactive, [ "feet" ]);
    assert.deepEqual(fitting.weights, {});
    f.slot.show("one");
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
});

test("explicit retry renews a failed resource and restores the effective selection without changing its request", async t =>
{
    const f = fixture(t);
    f.geometry.phase = "failed";
    await f.slot.prepare("one");
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.surface.length, 0);
    await f.slot.retry("one");
    assert.equal(f.slot.ready("one"), true);
    assert.equal(f.slot.skipped("one"), false);
    assert.ok(f.events.includes("reload:geometry"));
    assert.equal(f.definition.feet.option, "one");
    assert.equal(f.errors.length, 1);
    f.slot.show("one");
    assert.equal(f.host.meshes.length, 2);
});

test("a cancelled late library result never initializes, attaches or registers consumers", async t =>
{
    const gate = deferred(), f = fixture(t, () => gate.promise);
    const operation = f.slot.prepare("one");
    f.controller.abort();
    gate.resolve(input("one"));
    await operation;
    assert.equal(f.slot.status("one"), "disposed");
    assert.equal(f.initialized.length, 0);
    assert.equal(f.errors.length, 0);
    assert.equal(f.surface.length, 0);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.throws(() => f.slot.show("one"));
});

test("cancellation after morph preparation discards owners without changing another slot's host", async t =>
{
    const gate = deferred(), started = deferred(), f = fixture(t);
    f.slot.setModelListener(async model => { f.instance.RegisterMorphEntry(model, { mesh: model.meshes[0] }); started.resolve(); await gate.promise; });
    const operation = f.slot.prepare("one");
    await started.promise;
    f.controller.abort();
    gate.resolve();
    await operation;
    assert.equal(f.slot.status("one"), "disposed");
    assert.equal(f.surface.length, 0);
    assert.equal(f.diffuse.length, 0);
    assert.equal(f.events.includes("ready"), false);
    assert.ok(f.disposed.some(value => value instanceof Tr2SkinnedModel));
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.equal(f.disposed.includes(f.host), false);
    assert.deepEqual(f.instance.GetMorphEntries(), []);
});

test("a cached garment reports terminal failure and retains its displayed mesh until exclusion is applied", async t =>
{
    const f = fixture(t);
    await f.slot.prepare("one");
    f.slot.show("one");
    f.geometry.phase = "loading";
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.slot.pending("one"), true);
    f.geometry.phase = "failed";
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.slot.pending("one"), false);
    assert.equal(f.host.meshes.length, 2);
    assert.equal(f.surface.length, 1);
    f.slot.show(null);
    assert.equal(f.surface.length, 0);
    assert.equal(f.diffuse.length, 0);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
});

test("garment bindings and failure outcomes are library data with independent returned values", () =>
{
    const library = new CjsCharacterLibraryManager();
    assert.deepEqual(library.GetGarmentRules("feet"), settings);
    library.GetGarmentRules("feet").surface.length = 0;
    assert.equal(library.GetGarmentRules("feet").surface.length, 2);
    assert.throws(() => library.GetGarmentRules("hair"), /Incomplete garment rules/);
    const installed = new CjsCharacterLibrary();
    installed.generic.garmentDiffuseMap = "CustomDiffuse";
    installed.generic.garmentSurfaceMaps = [ "CustomSurface" ];
    installed.generic.categories.push(Object.assign(new CjsCharacterDataCategory(), { name: "feet", partFailure: "error" }));
    library.InstallLibrary(installed);
    assert.deepEqual(library.GetGarmentRules("feet"), { region: "body", diffuse: "CustomDiffuse", surface: [ "CustomSurface" ], support: [ "CutMaskMap" ], failure: "error" });
});


test("disposing a slot with a live character signal rejects new loads and removes morph registrations", async t =>
{
    const f = fixture(t);
    f.slot.setModelListener(async model => f.instance.RegisterMorphEntry(model, { mesh: model.meshes[0] }));
    await f.slot.prepare("one");
    assert.equal(f.instance.GetMorphEntries().length, 1);
    f.slot.dispose();
    assert.equal(f.controller.signal.aborted, false);
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    await assert.rejects(f.slot.prepare("two"), /disposed/);
    assert.throws(() => f.slot.show("one"), /disposed/);
});

test("missing model and missing prepared skeleton settle as failed optional parts", async t =>
{
    const f = fixture(t, async () => ({ ...input("one"), model: null, modelPath: null, meshes: [] }));
    await f.slot.prepare("one");
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.slot.pending("one"), false);
    f.source.FetchPartBuildInput = async id => input(id);
    t.mock.method(Tr2SkinnedModel.prototype, "GetSkeleton", () => null);
    await f.slot.retry("one");
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.slot.pending("one"), false);
    assert.match(f.errors.at(-1).message, /skeleton/);
});

test("initial update waits for preparation before applying exclusivity and retains the failed request", async t =>
{
    const gate = deferred(), f = fixture(t, async () => { await gate.promise; throw Error("missing model"); });
    f.definition.topMiddle.Configure([ { id: "middle", path: "topmiddle/a", colorAreas: [] } ], { option: "middle" });
    const calls = [], noop = () => calls.push("apply");
    f.instance.Initialize({ error: assert.fail, foundation: noop, skin: noop, eyes: noop, body: noop, surface: noop, head: noop });
    const groups = [ [ "topMiddle", "feet" ] ];
    assert.equal(f.instance.Update(f.definition, groups), false);
    assert.equal(f.definition.topMiddle.enabled, true);
    assert.deepEqual(calls, []);
    const pending = f.instance.PrepareGarments(f.definition, []);
    gate.resolve();
    await pending;
    f.instance.Update(f.definition, groups);
    assert.equal(f.definition.topMiddle.enabled, true);
    assert.equal(f.definition.feet.enabled, true);
    assert.equal(f.definition.feet.option, "one");
    assert.ok(calls.length);
});

test("a stale recipe rejection is cancelled silently and its previous key can start again", async t =>
{
    const gate = deferred(), f = fixture(t, async () => { await gate.promise; throw Error("old recipe"); });
    f.definition.feet.recipePath = "res:/first.prs";
    const pending = f.slot.prepare("one");
    f.definition.feet.recipePath = "res:/second.prs";
    gate.resolve();
    await pending;
    assert.equal(f.errors.length, 0);
    f.definition.feet.recipePath = "res:/first.prs";
    assert.equal(f.slot.status("one"), "cancelled");
    f.source.FetchPartBuildInput = async id => input(id);
    await f.slot.prepare("one");
    assert.equal(f.slot.ready("one"), true);
});

test("a partial morph registration is removed when its preparation fails", async t =>
{
    const f = fixture(t);
    f.slot.setModelListener(async model =>
    {
        f.instance.RegisterMorphEntry(model, { mesh: model.meshes[0] });
        throw Error("morph failed");
    });
    await f.slot.prepare("one");
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.surface.length, 0);
});

test("older installed categories inherit the shipped optional failure policy", () =>
{
    const library = new CjsCharacterLibraryManager(), installed = new CjsCharacterLibrary();
    installed.generic.categories.push(Object.assign(new CjsCharacterDataCategory(), { name: "feet" }));
    library.InstallLibrary(installed);
    assert.deepEqual(library.GetGarmentRules("feet"), settings);
});


test("retry remains pending across material retirement and concurrent callers share the replacement", async t =>
{
    const gate = deferred(), f = fixture(t, async id => input(id), () => gate.promise);
    await f.slot.prepare("one");
    const pending = f.slot.retry("one");
    assert.equal(f.slot.status("one"), "pending");
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.slot.pending("one"), true);
    assert.equal(f.slot.retry("one"), pending);
    assert.equal(f.host.meshes.length, 1);
    assert.equal(f.disposed.length, 0, "captured materials stay alive until their publication ends");
    gate.resolve();
    await pending;
    assert.equal(f.slot.ready("one"), true);
    assert.equal(f.slot.describe().models.length, 1);
    assert.ok(f.disposed.length);
});

test("an older retry cannot delete a replacement for an edited recipe", async t =>
{
    const gate = deferred(), f = fixture(t, async id => input(id), () => gate.promise);
    f.definition.feet.recipePath = "res:/first.prs";
    await f.slot.prepare("one");
    const retry = f.slot.retry("one");
    f.definition.feet.recipePath = "res:/second.prs";
    const replacement = f.slot.prepare("one");
    await replacement;
    gate.resolve();
    await retry;
    assert.equal(f.slot.ready("one"), true);
    assert.equal(f.slot.describe().models.length, 1);
    assert.equal(f.errors.length, 0);
});

test("direct garment preparation waits for maps and renewals before exposing readiness", async t =>
{
    const maps = deferred(), f = fixture(t);
    f.source.PrepareMaps = () => maps.promise;
    let completed = false;
    const operation = f.instance.PrepareGarments(f.definition, []).then(() => { completed = true; });
    await Promise.resolve(); await Promise.resolve();
    assert.equal(completed, false);
    assert.equal(f.slot.status("one"), "pending");
    maps.resolve();
    await operation;
    const renewal = deferred();
    f.geometry.phase = "loading";
    t.mock.method(f.geometry, "IsGood", () => f.geometry.phase === "prepared");
    const resMan = (await import("../../../npm/dist/blue/blue.js")).blue.resMan;
    t.mock.method(resMan, "Ready", async value => { if (value === f.geometry && value.phase === "loading") await renewal.promise; return value; });
    completed = false;
    const renewed = f.instance.PrepareGarments(f.definition, []).then(() => { completed = true; });
    await Promise.resolve(); await Promise.resolve();
    assert.equal(completed, false);
    f.geometry.phase = "prepared";
    renewal.resolve();
    await renewed;
    assert.equal(f.slot.ready("one"), true);
});

test("a failed map preparation skips the whole optional garment and an explicit retry can recover", async t =>
{
    const f = fixture(t);
    f.source.PrepareMaps = async () => { throw Error("cut mask missing"); };
    await f.instance.PrepareGarments(f.definition, []);
    assert.equal(f.slot.status("one"), "failed");
    assert.equal(f.slot.skipped("one"), true);
    assert.equal(f.initialized.length, 0);
    f.source.PrepareMaps = async (_id, retry) => assert.equal(retry, true);
    await f.slot.retry("one");
    assert.equal(f.slot.ready("one"), true);
});

test("a protected disabled garment is prepared before holdParts can enable it", async t =>
{
    const gate = deferred(), f = fixture(t, async id => { await gate.promise; return input(id); });
    f.definition.feet.enabled = false;
    f.definition.feet.overridable = false;
    const noop = () => {}, captures = [];
    f.instance.Initialize({ error: assert.fail, foundation: noop, skin: noop, eyes: noop, surface: noop, head: noop, body: value => captures.push(value) });
    assert.equal(f.instance.Update(f.definition, []), false);
    assert.deepEqual(captures, []);
    gate.resolve();
    await f.instance.PrepareGarments(f.definition, []);
    f.instance.Update(f.definition, []);
    assert.equal(f.definition.feet.enabled, true);
    assert.equal(f.slot.ready("one"), true);
});

test("a visible recipe keeps its mesh until the ready replacement is applied", async t =>
{
    const f = fixture(t);
    f.definition.feet.recipePath = "res:/first.prs";
    await f.slot.prepare("one");
    f.slot.show("one");
    const previous = f.slot.shownMeshes()[0], gate = deferred();
    f.definition.feet.recipePath = "res:/second.prs";
    f.source.FetchPartBuildInput = async id => { await gate.promise; return input(id); };
    const replacement = f.slot.prepare("one");
    assert.equal(f.slot.pending("one"), true);
    assert.deepEqual(f.slot.shownMeshes(), [ previous ]);
    assert.ok(f.host.meshes.includes(previous));
    gate.resolve();
    await replacement;
    assert.ok(f.host.meshes.includes(previous), "readiness alone does not alter the drawn outfit");
    f.slot.show("one");
    assert.equal(f.host.meshes.includes(previous), false);
    assert.equal(f.slot.shownMeshes().length, 1);
});

test("cached readiness follows a native owner's replacement resource rather than its purged predecessor", async t =>
{
    const f = fixture(t);
    await f.slot.prepare("one");
    f.geometry.phase = "purged";
    const replacement = { name: "replacement geometry", phase: "prepared", IsGood: () => true };
    t.mock.method(Tr2Mesh.prototype, "GetGeometryResource", () => replacement);
    assert.equal(f.slot.ready("one"), true);
    await f.instance.PrepareGarments(f.definition, []);
    assert.equal(f.slot.ready("one"), true);
});

test("a protected garment still hidden by an occluder introduces no preparation or failure", async t =>
{
    const f = fixture(t, () => assert.fail("hidden garment prepared"));
    f.definition.feet.enabled = false;
    f.definition.feet.overridable = false;
    f.definition.outer.Configure([ { id: "outer", path: "outer/a", colorAreas: [], occludes: [ "feet" ] } ], { option: "outer" });
    await f.instance.PrepareGarments(f.definition, []);
    assert.equal(f.slot.status("one"), "idle");
    assert.equal(f.definition.feet.enabled, false);
});

test("foundation support maps cannot overwrite composed garment diffuse and surface inputs", async t =>
{
    const f = fixture(t);
    t.mock.method(Tr2Effect, "iterateShaderStages", () => [ { exists: true, resources: [ "DiffuseMap", "NormalMap", "SpecularMap", "CutMaskMap" ].map(name => ({ name })) } ]);
    t.mock.method(TriTextureParameter.prototype, "GetResource", () => f.geometry);
    const slot = f.instance.CreateGarment("outer", f.source, f.definition.outer, {
        host: f.host, skeleton: "res:/skeleton.gr2", signal: f.controller.signal, surface: [], diffuse: [],
        supportBindings: { DiffuseMap: "res:/head-d.png", NormalMap: "res:/head-n.png", SpecularMap: "res:/head-s.png", CutMaskMap: "res:/cut.png" },
        onReady() {}, onError: assert.fail, onShown() {}, retireMaterials: async () => {}
    });
    t.after(() => slot.dispose());
    await slot.prepare("one");
    const effect = slot.meshes()[0].opaqueAreas[1].effect;
    assert.equal(effect.GetResourceByName("CutMaskMap").resourcePath, "res:/cut.png");
    for (const name of [ "DiffuseMap", "NormalMap", "SpecularMap" ]) assert.equal(effect.GetResourceByName(name).resourcePath, "");
});
