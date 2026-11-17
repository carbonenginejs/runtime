import { blue } from "../../../npm/dist/blue/blue.js";
import { TriTextureRes } from "../../../npm/dist/trinity/index.js";
import { CjsPaperDollCompositor } from "../../../npm/dist/character/application/compositor/CjsPaperDollCompositor.js";
import { CjsPaperDollMaterialLayer } from "../../../npm/dist/character/application/compositor/CjsPaperDollMaterialLayer.js";
import { Fixture, floats, f32 } from "../../support/blackFixture.js";
import { COLOR, installPartsLibrary } from "../../support/partsLibrary.js";
import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataCategory, CjsCharacterLibrary, CjsCharacterLibraryManager, CjsPaperDoll, CjsPaperDollDefinition,
    CjsPaperDollInstance, PaperDollTarget, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { BlueResMan } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2Effect, Tr2Mesh, TriTextureParameter, Tr2FloatParameter, Tr2Vector4Parameter } from "../../../npm/dist/trinity/index.js";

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
    const events = [], errors = [], disposed = [], initialized = [], shown = [];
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
        onShown: (...args) => { shown.push(args); events.push("shown"); }, retireMaterials
    });
    t.after(() => slot.dispose());
    return { instance, definition, slot, source, controller, host, bodyMesh, surface, diffuse, reset,
        events, errors, disposed, initialized, shown, skeleton, geometry, effectResource };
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
    assert.deepEqual(f.shown, [ [], [], [] ], "ordinary attachment callbacks retain their zero-argument contract");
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

const privateRoot = "res:/graphics/character/female/paperdoll/";
const privatePart = privateRoot + "accessories/glasses/specimen/";
const privateType = privateRoot + "accessories/piercings/source/types/specimen.type";
const privateId = "piercings/source/specimen";
const alternatePrivateId = "piercings/source/alternate";
const privateChannels = [ "DiffuseMap", "NormalMap", "SpecularMap" ];
const privateShader = name => "res:/" + name + "/skinnedavatarbrdfdoublelinear.fx";
const privateCrop = [ .25, .125, .5, .75 ];
const privateFull = [ 0, 0, 1, 1 ];

function privateModel(bodyOnly = false, glow = false)
{
    const f = new Fixture();
    let reference = 3;
    const area = (name, shader, transform) => f.Object(reference++, "Tr2MeshArea", [
        [ "name", f.S(name) ],
        ...(shader ? [ [ "effect", f.Object(reference++, "Tr2Effect", [
            [ "effectFilePath", f.S(bodyOnly ? "res:/fixture/skinnedavatarbrdflinear.fx" : privateShader(shader)) ],
            [ "parameters", f.List([ f.Object(reference++, "Tr2Vector4Parameter", [
                [ "name", f.S("TransformUV0") ], [ "value", floats(transform) ]
            ]), ...(glow ? [
                f.Object(reference++, "Tr2FloatParameter", [ [ "name", f.S("SkinGlowThreshold") ], [ "value", f32(.625) ] ]),
                f.Object(reference++, "Tr2FloatParameter", [ [ "name", f.S("SkinGlowSpecularAlpha") ], [ "value", f32(.75) ] ]),
                f.Object(reference++, "Tr2Vector4Parameter", [ [ "name", f.S("SkinGlowColor") ], [ "value", floats([ .25, .5, .75, 1 ]) ] ])
            ] : []) ]) ]
        ]) ] ] : [])
    ]);
    return f.Finish(f.Object(1, "Tr2SkinnedModel", [
        [ "name", f.S("Specimen") ],
        [ "meshes", f.List([ f.Object(2, "Tr2Mesh", [
            [ "name", f.S("GlassesMesh") ], [ "geometryResPath", f.S("res:/specimen.gr2") ],
            [ "opaqueAreas", f.List(bodyOnly ? [ area("body", "body", [ 0, 0, .5, 1 ]) ] : [
                area("bare"), area("same", "body", [ 0, 0, .5, 1 ]),
                area("head without sampled channels", "head-empty", [ .5, 0, 1, .5 ]),
                area("identity", "identity", privateFull)
            ]) ],
            [ "transparentAreas", f.List(bodyOnly ? [] : [ area("same", "head", [ .5, 0, 1, .5 ]) ]) ]
        ]) ]) ]
    ]));
}

/** Real library, graph, slot, native parameters and layers with mocked acquisition and GPU operations. */
async function privateGlassesFixture(t, { colorCount = 2, headDiffuse = true, alternateLocation = null,
    implantVariations = false, customEars = false, masks = false, sex = "female", baseOccludes = "accessories/nose", retireMaterials = async () => {}, expectedRetirementError = null } = {})
{
    const metadata = "!!python/object:paperDoll.AvatarPartMetaData\n";
    const files = {
        [privateType]: "!!python/tuple [accessories/glasses/specimen, v1, default]\n",
        [privatePart + "specimen.black"]: privateModel(),
        [privatePart + "metadata.yaml"]: metadata + "numColorAreas: " + colorCount + "\noccludesModifiers: [" + baseOccludes + "]\n",
        [privatePart + "v1/metadata.yaml"]: metadata + "numColorAreas: 1\noccludesModifiers: [head]\ndependantModifiers: [utilityshapes/tuck###0.5]\n",
        [privatePart + "default.color"]: COLOR(.25),
        [privateType.replace("types/specimen.type", "default.color")]: COLOR(.75),
        [privatePart + "colorize_body_l.png"]: "indexed",
        [privatePart + "colorize_body_z.png"]: "indexed",
        [privatePart + "comp_head_n.png"]: "indexed"
    };
    if (headDiffuse) files[privatePart + "comp_head_d.png"] = "indexed";
    if (implantVariations)
    {
        files[privateType.replace("specimen.type", "alternate.type")] = "!!python/tuple [accessories/glasses/specimen, v0, default]\n";
        for (const [ variation, requested, occluded ] of [ [ "v1", "left", "right" ], [ "v0", "right", "left" ] ])
            files[privatePart + variation + "/metadata.yaml"] = metadata
                + "numColorAreas: 1\noccludesModifiers: [head, utilityshapes/" + occluded + "eyemissingshape]\n"
                + "dependantModifiers: [utilityshapes/" + requested + "eyemissingshape]\n";
    }
    const alternatePart = alternateLocation && privateRoot + "accessories/" + alternateLocation + "/alternate/";
    if (alternatePart)
    {
        files[privateType.replace("specimen.type", "alternate.type")] =
            "!!python/tuple [accessories/" + alternateLocation + "/alternate, '', '']\n";
        files[alternatePart + "alternate.black"] = privateModel();
        files[alternatePart + "comp_head_d.png"] = "indexed";
        if (alternateLocation === "earslow")
            files[alternatePart + "metadata.yaml"] = metadata
                + "occludesModifiers: [accessories/brow]\ndependantModifiers: [utilityshapes/earfit###0.25]\n";
    }
    if (customEars)
    {
        for (const name of [ "plain", "tinted" ])
        {
            const folder = privateRoot + "accessories/ears/" + name + "/";
            files[folder + "types/" + name + ".type"] = "!!python/tuple [accessories/ears/" + name + ", '', '']\n";
            files[folder + name + ".black"] = privateModel(true);
            for (const map of [ "colorize_acc_l", "colorize_acc_z", "colorize_acc_n", "spec_acc_s" ]) files[folder + map + ".png"] = "indexed";
            if (name === "tinted")
            {
                files[folder + "metadata.yaml"] = metadata + "numColorAreas: 1\noccludesModifiers: []\n";
                files[folder + "black.color"] = COLOR(.25);
                files[folder + "default.color"] = COLOR(.75);
            }
        }
    }
    if (masks)
    {
        for (const name of [ "colored", "baked" ])
        {
            const folder = privateRoot + "accessories/masks/" + name + "/";
            files[folder + "types/" + name + ".type"] = "!!python/tuple [accessories/masks/" + name + ", v1, " + (name === "colored" ? "ink" : "''") + "]\n";
            files[folder + "metadata.yaml"] = metadata + "numColorAreas: 3\noccludesModifiers: [accessories/chin, accessories/lips, accessories/nose" + (sex === "male" ? ", beard" : "") + "]\n";
            files[folder + "v1/metadata.yaml"] = metadata + "occludesModifiers: [head]\ndependantModifiers: [utilityshapes/maskfit###0.25]\n";
            files[folder + "v1/" + name + ".black"] = privateModel(true, name === "baked");
            files[folder + "comp_head_m.png"] = "indexed";
            for (const map of name === "colored" ? [ "colorize_acc_l", "colorize_acc_z", "mask_n", "mask_s" ] : [ "mask_d", "mask_n", "mask_s" ])
                files[folder + map + ".png"] = "indexed";
            if (name === "colored")
            {
                files[folder + "first.color"] = COLOR(.25);
                files[folder + "ink.color"] = COLOR(.75);
            }
        }
    }
    const fixtureRoot = privateRoot.replace("/female/", "/" + sex + "/");
    const fixtureFiles = Object.fromEntries(Object.entries(files).map(([ path, value ]) => [ path.replace(privateRoot, fixtureRoot), value ]));
    const { library, reads } = installPartsLibrary(t, fixtureRoot, Object.keys(fixtureFiles), { text: fixtureFiles });
    // Start the synthetic index before installing settings, retaining its existing lazy source.
    await library.ListTypeNames();
    const data = library.GetLibrary();
    data.generic.accessoryBodySize.set([ 8, 16 ]);
    data.generic.accessoryHeadSize.set([ 16, 8 ]);
    library.InstallLibrary(data);

    const events = [], errors = [], allocations = [], draws = [], colors = [], disposed = [], shown = [];
    const sources = new Map(), effectResources = new Map(), renderHandles = new WeakSet();
    const resource = path =>
    {
        const handle = { path, phase: "prepared", cutoutX: privateCrop[0], cutoutY: privateCrop[1],
            cutoutWidth: privateCrop[2], cutoutHeight: privateCrop[3],
            IsGood() { return this.phase === "prepared"; },
            Reload() { this.phase = "prepared"; } };
        renderHandles.add(handle);
        return handle;
    };
    const skeleton = resource("res:/private-skeleton.gr2"), geometry = resource("res:/specimen.gr2");
    const getResource = path =>
    {
        if (!sources.has(path)) sources.set(path, resource(path));
        return sources.get(path);
    };
    const ready = blue.resMan.Ready, status = blue.resMan.GetResourceStatus;
    t.mock.method(blue.resMan, "GetResource", getResource);
    t.mock.method(blue.resMan, "Ready", async function(value)
    {
        if (!renderHandles.has(value)) return ready.call(this, value);
        if (value.phase === "failed") throw value.error;
        return value;
    });
    t.mock.method(blue.resMan, "GetResourceStatus", function(value)
    {
        return renderHandles.has(value) ? { phase: value.phase, error: value.error } : status.call(this, value);
    });
    t.mock.method(Tr2SkinnedModel.prototype, "Initialize", function() { this.geometryRes = skeleton; });
    t.mock.method(Tr2SkinnedModel.prototype, "GetSkeleton", () => skeleton);
    t.mock.method(Tr2SkinnedModel.prototype, "RebuildCachedData", () => {});
    t.mock.method(Tr2Mesh.prototype, "Initialize", () => {});
    t.mock.method(Tr2Mesh.prototype, "InitializeGeometryResource", () => {});
    t.mock.method(Tr2Mesh.prototype, "GetGeometryResource", () => geometry);
    const reflection = new Map([
        [ "res:/fixture/skinnedavatarbrdflinear.fx", privateChannels ],
        [ privateShader("body"), [ "DiffuseMap", "NormalMap" ] ],
        [ privateShader("head"), [ "SpecularMap" ] ],
        [ privateShader("head-empty"), [] ],
        [ privateShader("identity"), privateChannels ]
    ]);
    t.mock.method(Tr2Effect.prototype, "Initialize", function()
    {
        if (!effectResources.has(this.effectFilePath))
        {
            const shader = (reflection.get(this.effectFilePath) ?? []).map(name => ({ name }));
            effectResources.set(this.effectFilePath, Object.assign(resource(this.effectFilePath), { GetShader: () => shader }));
        }
        this.effectResource = effectResources.get(this.effectFilePath);
    });
    t.mock.method(Tr2Effect.prototype, "RebuildCachedDataInternal", () => {});
    t.mock.method(Tr2Effect.prototype, "IsGood", function() { return this.effectResource.IsGood(); });
    t.mock.method(Tr2Effect, "iterateShaderStages", resources => [ { exists: true, resources } ]);
    t.mock.method(Tr2Effect, "iterateResources", resources => resources);
    t.mock.method(TriTextureParameter.prototype, "Initialize", function()
    {
        if (this.resourcePath) this.resource = getResource(this.resourcePath);
    });
    t.mock.method(CjsGraph, "finalDelete", object => disposed.push(object));

    const makeLayerEffect = kind => async function(map)
    {
        const effectResource = getResource("effect:" + map.path);
        const value = { map, kind, effectResource, resources: [], IsGood: () => effectResource.IsGood(),
            SetParameter__Vector4() {}, Destruct() { disposed.push(this); } };
        this.effects.push(value);
        await this._ReadyResource(effectResource);
        return value;
    };
    t.mock.method(CjsPaperDollCompositor.prototype, "Simple", makeLayerEffect("simple"));
    t.mock.method(CjsPaperDollCompositor.prototype, "Colorized", makeLayerEffect("colorised"));
    const setColors = CjsPaperDollMaterialLayer.prototype.SetColors;
    t.mock.method(CjsPaperDollMaterialLayer.prototype, "SetColors", function(values)
    {
        colors.push({ layer: this, values });
        setColors.call(this, values);
    });
    t.mock.method(CjsPaperDollCompositor.prototype, "TargetTexture", function(width, height, mips, bits)
    {
        const allocation = { width, height, mips, bits, resource: new TriTextureRes() };
        // A newly created surface can exist before TriDevice marks the target prepared.
        const listeners = new Map();
        let broadcasting = false;
        const targetEvent = {
            RegisterListener(owner, method)
            {
                assert.equal(broadcasting, false);
                listeners.set(owner, method);
                allocation.state.waitStarted?.resolve();
            },
            UnregisterListener(owner, method)
            {
                assert.equal(broadcasting, false, "target listeners must retire after broadcast");
                if (method === undefined || listeners.get(owner) === method) listeners.delete(owner);
            }
        };
        allocation.state = {
            surface: { IsValid: () => true },
            prepared: false,
            renewals: 0,
            listeners,
            attempt(allocate)
            {
                this.surface = allocate();
                this.notify();
                this.prepared = true;
            },
            notify()
            {
                broadcasting = true;
                try { for (const [ owner, method ] of listeners) method.call(owner); }
                finally { broadcasting = false; }
            }
        };
        allocation.target = {
            IsGood() { allocation.state.renewals++; return allocation.state.prepared; },
            IsValid: () => !!allocation.state.surface?.IsValid(),
            GetRenderTarget: () => allocation.state.surface,
            OnTextureChange: () => targetEvent
        };
        allocation.Draw = (effect, crop, clear, writeRGBA) =>
        {
            assert.ok(allocation.target.GetRenderTarget()?.IsValid(), "draws require a live target surface");
            draws.push({ allocation, effect, crop: Array.from(crop), clear, writeRGBA });
            events.push("draw");
        };
        allocation.Finish = () => events.push("finish");
        allocations.push(allocation);
        return allocation;
    });
    t.mock.method(CjsPaperDollCompositor.prototype, "Destruct", () => events.push("destroy-compositor"));

    const definition = new CjsPaperDollDefinition(), component = definition.glasses;
    const doll = new CjsPaperDoll(definition);
    const controller = new AbortController(), instance = new CjsPaperDollInstance(), host = new Tr2SkinnedModel();
    const bodyMesh = new Tr2Mesh(), { compositors } = doll, surface = [], diffuse = [];
    doll.front = instance;
    host.meshes.push(bodyMesh);
    t.mock.method(host, "ResetAnimationBindings", () => events.push("reset"));
    const ignore = () => {};
    instance.Initialize({ error: assert.fail, foundation: ignore, skin: ignore, eyes: ignore,
        body: ignore, head: ignore, surface: ignore });
    const createPrivateSlot = (name, retire) => instance.CreateGarment(name, null, definition[name], {
        host, skeleton: skeleton.path, supportBindings: {}, surface, diffuse, signal: controller.signal,
        onReady: () => events.push("ready"), onError: error => errors.push(error),
        onShown: (...args) => { shown.push({ args, meshCount: host.meshes.length, drawCount: draws.length }); events.push("shown"); }, retireMaterials: retire,
        privateTextures: { context: {}, sex, compositors }
    });
    const slot = createPrivateSlot("glasses", retireMaterials);
    t.after(async () =>
    {
        try { await slot.dispose(); }
        catch (error) { if (!error.errors?.includes(expectedRetirementError)) throw error; }
    });
    return { doll, instance, definition, component, slot, controller, host, bodyMesh, surface, diffuse, compositors,
        events, errors, allocations, draws, colors, disposed, shown, reads, sources, library, effectResources, alternatePart, createPrivateSlot };
}

async function preparePrivateGlasses(f)
{
    await f.slot.prepare(null);
    f.component.option = privateId;
    f.component.enabled = true;
    await f.instance.PrepareGarments(f.definition, []);
    assert.deepEqual(f.errors, []);
    assert.equal(f.slot.status(privateId), "ready");
}

test("private attachment publishes independent effective fitting facts for both implant variations", async t =>
{
    const f = await privateGlassesFixture(t, { implantVariations: true });
    await preparePrivateGlasses(f);
    assert.deepEqual(f.shown, [], "configuration and preparation publish no displayed fitting");
    f.instance.Update(f.definition, []);
    const first = f.shown.at(-1), record = first.args[0];
    assert.equal(first.args.length, 1);
    assert.equal(first.meshCount, 2);
    assert.equal(first.drawCount, 6);
    assert.equal(record.owner, "glasses");
    assert.equal(record.category, "accessories/glasses", "the source catalogue is piercings");
    assert.equal(record.path, "accessories/glasses/specimen");
    assert.deepEqual(record.occludes, [ "accessories/nose" ], "base occlusion and variation shapes stay independent");
    assert.equal(record.requests[0].targetName, "lefteyemissingshape");
    assert.equal(record.requests[0].owner, "glasses");
    assert.equal(record.occlusions[0].targetName, "righteyemissingshape");
    assert.equal(record.occlusions[0].owner, "glasses");
    assert.equal(record.occlusions[0].protectedOwner, null);
    assert.deepEqual(CjsPaperDollInstance.fitting(f.definition, [ record ], f.instance.GetSuppression()).weights,
        { lefteyemissingshape: 1 });
    record.occludes.push("hair");
    record.requests[0].weight = 9;
    record.occlusions[0].protectedOwner = "mutated";
    f.component.option = "";
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.shown.at(-1).args, [ null ]);
    assert.equal(f.shown.at(-1).meshCount, 1);
    f.component.option = privateId;
    f.instance.Update(f.definition, []);
    const fresh = f.shown.at(-1).args[0];
    assert.notEqual(fresh, record);
    assert.deepEqual(fresh.occludes, [ "accessories/nose" ]);
    assert.equal(fresh.requests[0].weight, 1);
    assert.equal(fresh.occlusions[0].protectedOwner, null);
    const beforeReplacement = f.shown.length;
    f.component.option = alternatePrivateId;
    await f.slot.prepare(alternatePrivateId);
    assert.equal(f.shown.length, beforeReplacement);
    f.instance.Update(f.definition, []);
    const right = f.shown.at(-1).args[0];
    assert.equal(right.requests[0].targetName, "righteyemissingshape");
    assert.equal(right.occlusions[0].targetName, "lefteyemissingshape");
    assert.deepEqual(CjsPaperDollInstance.fitting(f.definition, [ right ], f.instance.GetSuppression()).weights,
        { righteyemissingshape: 1 });
    const beforeRetry = f.shown.length;
    await f.slot.retry(alternatePrivateId);
    assert.equal(f.shown.length, beforeRetry, "same-ID retry remains unapplied during preparation");
    f.instance.Update(f.definition, []);
    assert.equal(f.shown.length, beforeRetry + 1);
    assert.notEqual(f.shown.at(-1).args[0], right);
    assert.deepEqual(f.shown.at(-1).args[0], right);
});

test("a routed private garment prepares, draws and binds two library regions on its native areas", async t =>
{
    const f = await privateGlassesFixture(t);
    assert.equal(f.compositors.length, 1);
    await f.slot.prepare(null);
    assert.equal(f.component.option, "");
    assert.equal(f.component.enabled, false);
    assert.deepEqual(f.component.GetOptions().map(option => option.id), [ privateId ]);
    assert.equal(f.reads.includes(privatePart + "specimen.black"), false);
    await preparePrivateGlasses(f);
    const option = await f.component.ResolveOption(privateId);
    assert.deepEqual(option.occludes, [ "accessories/nose" ]);
    assert.deepEqual(f.component.GetColorAreas(), [ 1, 2 ]);
    assert.deepEqual(f.component.GetPalettes().map(palette => palette.label).sort(),
        [ "glasses/specimen/default", "piercings/source/default" ]);
    const routed = (await f.library.FetchOptions("female", "accessories/glasses", { resolveLocation: true }))[0];
    const input = await f.library.FetchPartBuildInput(routed);
    assert.deepEqual([ input.id, input.category, input.selectionId, input.destinationCategory ],
        [ "specimen", "accessories/piercings", privateId, "accessories/glasses" ]);
    assert.equal(input.shapes.requests[0].weight, .5);
    assert.equal(input.colors[2], null);
    assert.deepEqual(f.surface, []);
    assert.deepEqual(f.diffuse, []);
    assert.deepEqual(f.slot.boundOf(privateId), new Set([ "body", "head" ]));
    assert.equal(f.allocations.length, 6);
    const body = f.allocations.filter(entry => entry.width === 8 && entry.height === 16);
    const head = f.allocations.filter(entry => entry.width === 16 && entry.height === 8);
    assert.equal(body.length, 3);
    assert.equal(head.length, 3);
    assert.ok(f.allocations.every(entry => entry.mips && entry.bits === f.component.constructor.targets));
    const [ mesh ] = f.slot.meshes();
    const [ bare, bodyArea, emptyHead, identity ] = mesh.opaqueAreas;
    const [ headArea ] = mesh.transparentAreas;
    assert.equal(bare.effect, null);
    assert.equal(bare.display, true);
    assert.equal(bodyArea.name, headArea.name);
    assert.equal(emptyHead.display, true);
    assert.equal(identity.display, false);
    for (const key of privateChannels) assert.equal(emptyHead.effect.GetResourceByName(key), null);
    assert.equal(bodyArea.effect.GetResourceByName("NormalMap").GetResource(), null);
    assert.equal(headArea.effect.GetResourceByName("SpecularMap").GetResource(), null);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.deepEqual(f.draws, []);

    f.instance.Update(f.definition, []);
    assert.equal(f.events.filter(event => event === "draw").length, 6);
    assert.ok(f.events.lastIndexOf("finish") < f.events.indexOf("reset"), "binding reset follows all six draws and mips");
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh, mesh ]);
    f.draws.length = 0;
    f.colors.length = 0;
    f.events.length = 0;
    f.component.color1.set([ 1, .5, .25, 1 ]);
    f.component.Rebuild();
    f.instance.Update(f.definition, []);
    assert.equal(f.colors.length, 2);
    assert.deepEqual(Array.from(f.colors.find(record => record.layer.colourised).values[0]), [ 1, .5, .25, 1 ]);
    assert.equal(f.draws.length, 6);
    assert.equal(f.events.filter(event => event === "finish").length, 6);
    assert.ok(f.draws.every(draw => draw.clear && draw.writeRGBA));
    const bodyDiffuse = f.draws.find(draw => body.includes(draw.allocation) && draw.effect.map.path.endsWith("colorize_body_l.png"));
    const headDiffuse = f.draws.find(draw => head.includes(draw.allocation) && draw.effect.map.path.endsWith("comp_head_d.png"));
    assert.deepEqual(bodyDiffuse.crop, privateCrop);
    assert.deepEqual(headDiffuse.crop, privateCrop);
    const bodyNormal = f.draws.find(draw => body.includes(draw.allocation) && draw.effect.map.path === "dynamic:/color/0.5,0.5,0,1");
    assert.deepEqual(bodyNormal.crop, privateFull);
    assert.equal(bodyArea.effect.GetResourceByName("DiffuseMap").GetResource(), bodyDiffuse.allocation.resource);
    assert.equal(bodyArea.effect.GetResourceByName("NormalMap").GetResource(), bodyNormal.allocation.resource);
    const headSpecular = f.draws.find(draw => head.includes(draw.allocation) && draw.effect.map.path === "dynamic:/color/0,0,0,0");
    assert.equal(headArea.effect.GetResourceByName("SpecularMap").GetResource(), headSpecular.allocation.resource);
    assert.equal(bodyArea.effect.GetResourceByName("SpecularMap"), null);
    assert.equal(headArea.effect.GetResourceByName("NormalMap"), null);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh, mesh ]);
});

test("a private garment with a palette but zero supported areas uses plain detail and a diffuse-less region uses neutral layers", async t =>
{
    const f = await privateGlassesFixture(t, { colorCount: 0, headDiffuse: false });
    await preparePrivateGlasses(f);
    assert.deepEqual(f.component.GetColorAreas(), []);
    assert.deepEqual(f.component.GetPalettes(), []);
    const [ option ] = await f.library.FetchOptions("female", "accessories/glasses", { resolveLocation: true });
    const { regions } = await f.library.FetchOptionMaps(option);
    assert.equal(regions.head.n.path, privatePart + "comp_head_n.png");
    f.instance.Update(f.definition, []);
    const body = f.draws.filter(draw => draw.allocation.width === 8);
    const head = f.draws.filter(draw => draw.allocation.width === 16);
    assert.equal(body.find(draw => draw.effect.map.path.endsWith("colorize_body_l.png")).effect.kind, "simple");
    assert.equal(head.length, 3);
    assert.ok(head.every(draw => draw.effect.map.path.startsWith("dynamic:/color/")));
});

test("private map work holds attachment, skips on failure and recovers the unchanged requested selection", { timeout: 3000 }, async t =>
{
    const f = await privateGlassesFixture(t), requested = deferred(), release = deferred();
    await f.slot.prepare(null);
    f.component.option = privateId;
    f.component.enabled = true;
    const path = privatePart + "colorize_body_l.png", ready = blue.resMan.Ready;
    let failed = false;
    t.mock.method(blue.resMan, "Ready", async function(resource)
    {
        if (resource.path === path && !failed)
        {
            requested.resolve();
            await release.promise;
            failed = true;
            resource.phase = "failed";
            resource.error = Error("private detail failed");
        }
        return ready.call(this, resource);
    });
    const pending = f.instance.PrepareGarments(f.definition, []);
    await requested.promise;
    assert.equal(f.slot.pending(privateId), true);
    assert.equal(f.instance.Update(f.definition, []), false);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    release.resolve();
    await pending;
    assert.equal(f.slot.skipped(privateId), true);
    assert.equal(f.component.option, privateId);
    assert.match(f.errors[0].message, /private detail failed/);
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.draws, []);
    assert.deepEqual(f.instance.GetSuppression().suppressed, [ "glasses" ]);
    await f.slot.retry(privateId);
    assert.equal(f.slot.ready(privateId), true);
    f.instance.Update(f.definition, []);
    assert.equal(f.component.option, privateId);
    assert.equal(f.host.meshes.length, 2);
});

function losePrivateSurface(allocation)
{
    const state = allocation.state;
    state.surface = null;
    state.prepared = false;
    state.waitStarted = deferred();
    return state;
}

test("direct private preparation waits through target release and a subsequent failed recreation attempt, then reapplies", { timeout: 3000 }, async t =>
{
    const f = await privateGlassesFixture(t);
    await preparePrivateGlasses(f);
    f.instance.Update(f.definition, []);
    const state = losePrivateSurface(f.allocations[0]);
    f.draws.length = 0;
    assert.equal(f.instance.Update(f.definition, []), false);
    let complete = false;
    const pending = f.instance.PrepareGarments(f.definition, []).then(() => { complete = true; });
    await state.waitStarted.promise;
    assert.ok(state.renewals > 0);
    assert.equal(complete, false);
    assert.equal(state.listeners.size, 1);
    // A device attempt that throws before it can broadcast leaves the target nonprepared and emits nothing.
    assert.throws(() => state.attempt(() => { throw Error("device allocation attempt"); }), /device allocation attempt/);
    await Promise.resolve();
    assert.equal(complete, false);
    assert.equal(state.listeners.size, 1);
    state.attempt(() => ({ IsValid: () => true }));
    await pending;
    assert.equal(state.listeners.size, 0);
    f.instance.Update(f.definition, []);
    assert.equal(f.draws.length, 6, "recreation invalidates the formerly applied capture");
});

test("a completed target allocation with no render surface settles as a skipped private selection", { timeout: 3000 }, async t =>
{
    const f = await privateGlassesFixture(t);
    await preparePrivateGlasses(f);
    f.instance.Update(f.definition, []);
    const state = losePrivateSurface(f.allocations[0]);
    f.draws.length = 0;
    const pending = f.instance.PrepareGarments(f.definition, []);
    await state.waitStarted.promise;
    state.attempt(() => null);
    await pending;
    assert.equal(state.listeners.size, 0);
    assert.equal(f.slot.skipped(privateId), true);
    assert.equal(f.component.option, privateId);
    assert.equal(f.errors.length, 1);
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.draws, []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
});

test("aborting a private target wait removes its listener and closes without a later attach", { timeout: 3000 }, async t =>
{
    const f = await privateGlassesFixture(t);
    await preparePrivateGlasses(f);
    const state = losePrivateSurface(f.allocations[0]);
    const pending = f.slot.prepare(privateId);
    await state.waitStarted.promise;
    f.controller.abort();
    await f.slot.dispose();
    await Promise.allSettled([ pending ]);
    assert.equal(state.listeners.size, 0);
    state.surface = { IsValid: () => true };
    state.notify();
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.deepEqual(f.draws, []);
    assert.deepEqual(f.errors, []);
    assert.deepEqual(f.compositors, []);
    assert.deepEqual(f.shown, [], "cancelled preparation cannot publish effective fitting");
});

test("private draw failure leaves the plan dirty and the requested selection prepared", async t =>
{
    const f = await privateGlassesFixture(t);
    await preparePrivateGlasses(f);
    const allocation = f.allocations[1], draw = allocation.Draw;
    allocation.Draw = () => { throw Error("private draw"); };
    assert.throws(() => f.instance.Update(f.definition, []), /private draw/);
    assert.equal(f.component.IsDirty(), true);
    assert.equal(f.component.option, privateId);
    assert.equal(f.slot.ready(privateId), true);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.deepEqual(f.shown, [], "a failed draw cannot publish effective fitting");
    allocation.Draw = draw;
    f.draws.length = 0;
    f.instance.Update(f.definition, []);
    assert.equal(f.draws.length, 6);
    assert.equal(f.host.meshes.length, 2);
    assert.equal(f.shown.length, 1);
    assert.equal(f.shown[0].args[0].owner, "glasses");
});

test("private close waits for captured consumers before deleting native owners and the single owned compositor", { timeout: 3000 }, async t =>
{
    const retired = deferred(), fence = deferred(), f = await privateGlassesFixture(t, { async retireMaterials(effects)
    {
        retired.resolve(effects);
        await fence.promise;
    } });
    const other = {};
    f.compositors.push(other);
    f.slot.setModelListener(model => f.instance.RegisterMorphEntry(model, { mesh: model.meshes[0] }));
    await preparePrivateGlasses(f);
    f.instance.Update(f.definition, []);
    const [ model ] = f.slot.models();
    assert.equal(f.instance.GetMorphEntries().length, 1);
    const cleanup = f.instance.DisposeGarments();
    assert.equal(f.instance.DisposeGarments(), cleanup);
    const close = f.slot.dispose();
    assert.equal(f.slot.dispose(), close);
    assert.ok((await retired.promise).length > 0);
    assert.deepEqual(f.instance.GetMorphEntries(), []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.equal(f.disposed.includes(model), false);
    assert.equal(f.compositors.length, 2);
    assert.equal(f.events.includes("destroy-compositor"), false);
    fence.resolve();
    await cleanup;
    await close;
    assert.equal(f.disposed.includes(model), true);
    assert.deepEqual(f.compositors, [ other ]);
    assert.equal(f.events.filter(event => event === "destroy-compositor").length, 1);
});

test("overlapping private map preparations isolate a failed effect from the next selection and doll readiness", { timeout: 3000 }, async t =>
{
    const f = await privateGlassesFixture(t, { alternateLocation: "glasses" });
    await f.slot.prepare(null);
    const started = deferred(), release = deferred(), ready = blue.resMan.Ready;
    const path = "effect:" + privatePart + "colorize_body_l.png";
    const failure = Error("specimen colour layer failed");
    t.signal.addEventListener("abort", () => release.resolve(), { once: true });
    t.mock.method(blue.resMan, "Ready", async function(resource)
    {
        if (resource.path === path)
        {
            started.resolve();
            await release.promise;
            resource.phase = "failed";
            resource.error = failure;
        }
        return ready.call(this, resource);
    });
    const specimen = f.slot.prepare(privateId);
    await started.promise;
    const [ compositor ] = f.compositors;
    const failedEffect = compositor.effects.find(effect => effect.effectResource.path === path);
    const alternate = f.slot.prepare(alternatePrivateId);
    try
    {
        await f.component.ResolveOption(alternatePrivateId);
        assert.equal(f.slot.pending(alternatePrivateId), true);
        assert.equal(f.sources.has(f.alternatePart + "comp_head_d.png"), false);
    }
    finally
    {
        release.resolve();
    }
    await Promise.all([ specimen, alternate ]);
    assert.equal(f.slot.skipped(privateId), true);
    assert.equal(f.errors[0].cause, failure);
    assert.equal(compositor.effects.includes(failedEffect), false);
    assert.equal(f.slot.ready(alternatePrivateId), true);
    assert.equal(f.doll.IsGood(), true);
    f.component.option = alternatePrivateId;
    f.component.enabled = true;
    f.instance.Update(f.definition, []);
    assert.equal(f.host.meshes.length, 2);
    assert.ok(f.draws.some(draw => draw.effect.map.path === f.alternatePart + "comp_head_d.png"));
    const previousEffects = compositor.effects.slice(), pathToRenew = f.alternatePart + "comp_head_d.png";
    f.sources.get(pathToRenew).phase = "purged";
    f.sources.delete(pathToRenew);
    f.draws.length = 0;
    await f.instance.PrepareGarments(f.definition, []);
    f.instance.Update(f.definition, []);
    assert.ok(previousEffects.every(effect => !compositor.effects.includes(effect)));
    assert.equal(f.allocations.length, 6);
    assert.equal(f.draws.length, 6);
    assert.equal(f.doll.IsGood(), true);
});

test("a failed private replacement retains the displayed predecessor until the effective skip is applied", async t =>
{
    const f = await privateGlassesFixture(t, { alternateLocation: "glasses" });
    await preparePrivateGlasses(f);
    f.instance.Update(f.definition, []);
    const [ previousMesh ] = f.slot.shownMeshes(), [ compositor ] = f.compositors;
    const previousEffects = compositor.effects.slice();
    const previousFitting = f.shown.at(-1).args[0];
    assert.equal(previousFitting.requests[0].weight, .5);
    const ready = blue.resMan.Ready, path = "effect:" + f.alternatePart + "comp_head_d.png";
    t.mock.method(blue.resMan, "Ready", async function(resource)
    {
        if (resource.path === path) throw Error("alternate nested effect failed");
        return ready.call(this, resource);
    });
    f.component.option = alternatePrivateId;
    await f.slot.prepare(alternatePrivateId);
    assert.equal(f.slot.skipped(alternatePrivateId), true);
    assert.deepEqual(f.slot.shownMeshes(), [ previousMesh ]);
    assert.deepEqual(compositor.effects, previousEffects);
    assert.equal(f.doll.IsGood(), true);
    assert.equal(f.shown.length, 1);
    assert.equal(f.shown.at(-1).args[0], previousFitting);
    f.instance.Update(f.definition, []);
    assert.equal(f.component.option, alternatePrivateId);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
    assert.deepEqual(f.shown.at(-1).args, [ null ]);
});

test("aggregate disposal waits for another private slot after the first retirement rejects", { timeout: 3000 }, async t =>
{
    const failure = Error("first publication fence failed"), waiting = deferred(), release = deferred();
    const f = await privateGlassesFixture(t, {
        alternateLocation: "nose", expectedRetirementError: failure,
        async retireMaterials() { throw failure; }
    });
    const alternate = f.createPrivateSlot("nose", async () =>
    {
        waiting.resolve();
        await release.promise;
    });
    t.after(() => release.resolve());
    await preparePrivateGlasses(f);
    await alternate.prepare(null);
    await alternate.prepare(alternatePrivateId);
    assert.equal(alternate.ready(alternatePrivateId), true);
    const [ firstModel ] = f.slot.models(), [ secondModel ] = alternate.models();
    assert.ok(firstModel && secondModel);
    let settled = false;
    const aggregate = f.instance.DisposeGarments().then(
        () => { settled = true; return null; },
        error => { settled = true; return error; }
    );
    let firstError;
    try
    {
        await waiting.promise;
        firstError = await f.slot.dispose().then(() => assert.fail("first fence unexpectedly retired"), error => error);
        assert.deepEqual(firstError.errors, [ failure ]);
        await Promise.resolve();
        assert.equal(settled, false);
        assert.equal(f.disposed.includes(firstModel), false);
        assert.equal(f.disposed.includes(secondModel), false);
        assert.equal(f.events.includes("destroy-compositor"), false);
    }
    finally
    {
        release.resolve();
    }
    assert.deepEqual((await aggregate).errors, [ firstError ]);
    assert.equal(f.disposed.includes(firstModel), false);
    assert.equal(f.disposed.includes(secondModel), true);
    assert.equal(f.events.filter(event => event === "destroy-compositor").length, 1);
});

test("shipped lower-earring rules share the private owner without sharing glasses fitting or materials", async t =>
{
    const f = await privateGlassesFixture(t, { alternateLocation: "earslow" });
    const ear = f.createPrivateSlot("earsLow", async () => {});
    t.after(() => ear.dispose());
    await ear.prepare(null);
    assert.deepEqual(f.definition.earsLow.GetOptions().map(value => value.id), [ alternatePrivateId ]);
    await preparePrivateGlasses(f);
    f.definition.earsLow.enabled = true;
    f.definition.earsLow.option = alternatePrivateId;
    await f.instance.PrepareGarments(f.definition, []);
    assert.deepEqual(f.shown, [], "preparation does not publish fitting");
    f.instance.Update(f.definition, []);
    assert.equal(f.host.meshes.length, 3);
    const glassRecord = f.shown.find(value => value.args[0]?.owner === "glasses").args[0];
    const earRecord = f.shown.find(value => value.args[0]?.owner === "earsLow").args[0];
    assert.equal(earRecord.category, "accessories/earslow");
    assert.equal(earRecord.path, "accessories/earslow/alternate");
    assert.deepEqual(earRecord.occludes, [ "accessories/brow" ]);
    assert.equal(earRecord.requests[0].targetName, "earfit");
    assert.equal(earRecord.requests[0].weight, .25);
    const glassMeshes = f.slot.shownMeshes(), glassDraws = f.draws.slice(0, 6).map(value => value.allocation);
    assert.equal(f.compositors.length, 2);
    assert.equal(f.allocations.length, 12);
    assert.ok(f.draws.slice(6).every(value => !glassDraws.includes(value.allocation)));
    f.definition.earsLow.enabled = false;
    f.definition.earsLow.OnModified("enabled");
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.shown.at(-1).args, [ null ]);
    assert.deepEqual(f.slot.shownMeshes(), glassMeshes);
    assert.equal(f.host.meshes.length, 2);
    assert.deepEqual(CjsPaperDollInstance.fitting(f.definition, [ glassRecord ], f.instance.GetSuppression()).weights, { tuck: .5 });

    const path = f.alternatePart + "comp_head_d.png", resource = f.sources.get(path);
    resource.phase = "failed";
    resource.error = Error("earring texture failed");
    f.definition.earsLow.enabled = true;
    f.definition.earsLow.OnModified("enabled");
    await f.instance.PrepareGarments(f.definition, []);
    assert.equal(ear.skipped(alternatePrivateId), true);
    const count = f.shown.length;
    f.instance.Update(f.definition, []);
    assert.equal(f.shown.length, count, "failed selection cannot publish a fitting record");
    assert.equal(f.definition.earsLow.option, alternatePrivateId);
    assert.deepEqual(f.slot.shownMeshes(), glassMeshes);
    assert.deepEqual(ear.shownMeshes(), []);
    assert.equal(f.errors.length, 1);
});

test("every shipped piercing destination uses the same private slot contract beside glasses", async t =>
{
    for (const [ member, location ] of [ [ "earsLow", "earslow" ], [ "earsHigh", "earshigh" ], [ "nose", "nose" ], [ "lips", "lips" ], [ "chin", "chin" ], [ "brow", "brow" ] ]) await t.test(member, async t =>
    {
        const f = await privateGlassesFixture(t, { alternateLocation: location, baseOccludes: "accessories/masks" });
        const slot = f.createPrivateSlot(member, async () => {});
        t.after(() => slot.dispose());
        await slot.prepare(null);
        assert.deepEqual(f.definition[member].GetOptions().map(value => value.id), [ alternatePrivateId ]);
        await preparePrivateGlasses(f);
        f.definition[member].enabled = true;
        f.definition[member].option = alternatePrivateId;
        await f.instance.PrepareGarments(f.definition, []);
        assert.deepEqual(f.shown, []);
        f.instance.Update(f.definition, []);
        assert.equal(slot.ready(alternatePrivateId), true);
        assert.equal(f.host.meshes.length, 3);
        const records = f.shown.map(value => value.args[0]);
        assert.deepEqual(records.map(value => value.owner), [ "glasses", member ]);
        assert.equal(records[1].category, "accessories/" + location);
        assert.equal(records[1].path, "accessories/" + location + "/alternate");
        assert.equal(f.compositors.length, 2);
        assert.deepEqual(f.errors, []);
        f.definition[member].enabled = false;
        f.definition[member].OnModified("enabled");
        f.instance.Update(f.definition, []);
        assert.deepEqual(f.shown.at(-1).args, [ null ]);
        assert.equal(f.slot.shownMeshes().length, 1);
        assert.deepEqual(slot.shownMeshes(), []);
    });
});

test("custom ears use the private owner with neutral normals, palette-free detail and first offered colours", { timeout: 3000 }, async t =>
{
    const f = await privateGlassesFixture(t, { customEars: true, alternateLocation: "earslow" });
    const retired = deferred(), release = deferred();
    let fenceDisposal = false;
    const ears = f.createPrivateSlot("ears", async effects =>
    {
        if (fenceDisposal) { retired.resolve(effects); await release.promise; }
    });
    const piercing = f.createPrivateSlot("earsLow", async () => {});
    t.after(async () => { release.resolve(); await ears.dispose(); await piercing.dispose(); });
    await ears.prepare(null);
    await piercing.prepare(null);
    const component = f.definition.ears;
    assert.deepEqual(component.GetOptions().map(value => value.id), [ "ears/plain/plain", "ears/tinted/tinted" ]);
    await preparePrivateGlasses(f);
    Object.assign(f.definition.earsLow, { enabled: true, option: alternatePrivateId });
    component.enabled = true;
    component.option = "ears/tinted/tinted";
    await f.instance.PrepareGarments(f.definition, []);
    assert.deepEqual(f.shown, [], "preparation publishes no effective fitting");
    assert.deepEqual(component.GetColorAreas(), [ 1 ]);
    const selected = await component.ResolveOption(component.option);
    const folder = privateRoot + "accessories/ears/tinted/";
    assert.equal(selected.defaultPalette, folder + "black.color");
    assert.deepEqual(ears.boundOf(component.option), new Set([ "body" ]));
    f.instance.Update(f.definition, []);
    const shown = f.shown.find(value => value.args[0]?.owner === "ears").args[0];
    assert.deepEqual(shown, { owner: "ears", category: "accessories/ears", path: "accessories/ears/tinted", occludes: [], requests: [], occlusions: [] });
    const [ mesh ] = ears.shownMeshes(), effect = mesh.opaqueAreas[0].effect;
    const diffuse = f.draws.find(value => value.effect.map.path === folder + "colorize_acc_l.png");
    assert.equal(diffuse.effect.kind, "colorised");
    assert.equal(diffuse.allocation.width, 8);
    assert.equal(diffuse.allocation.height, 16);
    assert.equal(effect.GetResourceByName("DiffuseMap").GetResource(), diffuse.allocation.resource);
    const normal = f.draws.find(value => value.allocation.resource === effect.GetResourceByName("NormalMap").GetResource());
    assert.equal(normal.effect.map.path, "dynamic:/color/0.5,0.5,0,1");
    assert.equal(f.sources.has(folder + "colorize_acc_n.png"), false);
    const specular = f.draws.find(value => value.allocation.resource === effect.GetResourceByName("SpecularMap").GetResource());
    assert.equal(specular.effect.map.path, folder + "spec_acc_s.png");
    const glassMeshes = f.slot.shownMeshes(), piercingMeshes = piercing.shownMeshes();

    component.option = "ears/plain/plain";
    component.OnModified("option");
    await f.instance.PrepareGarments(f.definition, []);
    assert.deepEqual(component.GetColorAreas(), []);
    assert.deepEqual(component.GetPalettes(), []);
    f.instance.Update(f.definition, []);
    const plainPath = privateRoot + "accessories/ears/plain/colorize_acc_l.png";
    assert.equal(f.draws.find(value => value.effect.map.path === plainPath).effect.kind, "simple");
    assert.deepEqual(f.slot.shownMeshes(), glassMeshes);
    assert.deepEqual(piercing.shownMeshes(), piercingMeshes);
    component.enabled = false;
    component.OnModified("enabled");
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.shown.at(-1).args, [ null ]);
    assert.deepEqual(ears.shownMeshes(), []);

    const source = f.sources.get(plainPath);
    source.phase = "failed";
    source.error = Error("custom ear texture failed");
    component.enabled = true;
    component.OnModified("enabled");
    await f.instance.PrepareGarments(f.definition, []);
    assert.equal(ears.skipped(component.option), true);
    f.instance.Update(f.definition, []);
    assert.equal(component.option, "ears/plain/plain");
    assert.deepEqual(ears.shownMeshes(), []);
    assert.deepEqual(f.slot.shownMeshes(), glassMeshes);
    assert.deepEqual(piercing.shownMeshes(), piercingMeshes);
    const models = ears.models();
    let closed = false;
    fenceDisposal = true;
    const close = ears.dispose().then(() => { closed = true; });
    const retiringEffects = await retired.promise;
    assert.ok(retiringEffects.includes(effect), "the retained tinted ear owns this disposal fence");
    assert.equal(closed, false);
    assert.ok(models.every(value => !f.disposed.includes(value)));
    release.resolve();
    await close;
    assert.ok(models.every(value => f.disposed.includes(value)));
    assert.deepEqual(f.slot.shownMeshes(), glassMeshes);
    assert.deepEqual(piercing.shownMeshes(), piercingMeshes);
});

test("masks preserve base facial and beard occlusion, baked glow and private body maps without head cuts", { timeout: 5000 }, async t =>
{
    const f = await privateGlassesFixture(t, { masks: true, sex: "male", baseOccludes: "" });
    const retired = deferred(), release = deferred();
    let fenceDisposal = false, retainedEffect = null;
    const slot = f.createPrivateSlot("mask", async effects => { if (fenceDisposal) { if (effects.includes(retainedEffect)) retired.resolve(effects); await release.promise; } });
    t.after(async () => { release.resolve(); await slot.dispose(); });
    await slot.prepare(null);
    const component = f.definition.mask, root = privateRoot.replace("/female/", "/male/");
    const colored = root + "accessories/masks/colored/", baked = root + "accessories/masks/baked/";
    assert.deepEqual(component.GetOptions().map(value => value.id), [ "masks/baked/baked", "masks/colored/colored" ]);
    for (const member of [ "chin", "lips", "nose", "beard" ])
    {
        f.definition[member].Configure([ { id: "selected", path: (member === "beard" ? "" : "accessories/") + member + "/selected", colorAreas: [] } ], { option: "selected" });
        f.definition[member].enabled = true;
    }
    await preparePrivateGlasses(f);
    Object.assign(component, { enabled: true, option: "masks/colored/colored" });
    await f.instance.PrepareGarments(f.definition, []);
    assert.deepEqual(component.GetColorAreas(), [ 1, 2, 3 ]);
    assert.equal((await component.ResolveOption(component.option)).defaultPalette, colored + "ink.color");
    assert.deepEqual(slot.boundOf(component.option), new Set([ "body" ]));
    assert.equal(f.shown.length, 0, "prepared facts alone do not publish fitting");
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.instance.GetSuppression().suppressed.slice().sort(), [ "beard", "chin", "lips", "nose" ]);
    const fitting = f.shown.find(value => value.args[0]?.owner === "mask").args[0];
    assert.deepEqual(fitting.occludes, [ "accessories/chin", "accessories/lips", "accessories/nose", "beard" ]);
    assert.deepEqual(fitting.requests, [ { modifierPath: "utilityshapes/maskfit", targetName: "maskfit", weight: .25, explicitWeight: true, owner: "mask" } ]);
    assert.equal(fitting.category, "accessories/masks");
    const glassesMeshes = f.slot.shownMeshes();
    assert.equal(slot.shownMeshes().length, 1);
    assert.equal(f.draws.find(value => value.effect.map.path === colored + "colorize_acc_l.png").effect.kind, "colorised");
    const ownerEffect = slot.shownMeshes()[0].opaqueAreas[0].effect;
    for (const channel of privateChannels)
        assert.ok(f.allocations.some(value => value.width === 8 && value.height === 16 && value.resource === ownerEffect.GetResourceByName(channel).GetResource()));
    assert.deepEqual(Array.from(ownerEffect.FindParameterByName("TransformUV0").value), [ 0, 0, 1, 1 ]);

    component.option = "masks/baked/baked";
    await f.instance.PrepareGarments(f.definition, []);
    assert.deepEqual(component.GetColorAreas(), []);
    assert.deepEqual(component.GetPalettes(), []);
    f.instance.Update(f.definition, []);
    const effect = slot.shownMeshes()[0].opaqueAreas[0].effect;
    assert.equal(effect.FindParameterByName("SkinGlowThreshold").constructor, Tr2FloatParameter);
    assert.equal(effect.FindParameterByName("SkinGlowColor").constructor, Tr2Vector4Parameter);
    assert.equal(effect.FindParameterByName("SkinGlowThreshold").GetValue(), .625);
    assert.equal(effect.FindParameterByName("SkinGlowSpecularAlpha").GetValue(), .75);
    assert.deepEqual(Array.from(effect.FindParameterByName("SkinGlowColor").value), [ .25, .5, .75, 1 ]);
    assert.equal(f.draws.find(value => value.effect.map.path === baked + "mask_d.png").effect.kind, "simple");
    assert.ok(![ ...f.sources.keys() ].some(path => path.endsWith("comp_head_m.png")), "head-cut maps remain unused");
    assert.deepEqual(f.slot.shownMeshes(), glassesMeshes);
    component.enabled = false;
    component.OnModified("enabled");
    f.instance.Update(f.definition, []);
    assert.deepEqual(f.instance.GetSuppression().suppressed, []);
    assert.deepEqual(slot.shownMeshes(), []);
    assert.deepEqual(f.shown.at(-1).args, [ null ]);

    const source = f.sources.get(baked + "mask_d.png");
    source.phase = "failed";
    source.error = Error("mask texture failed");
    component.enabled = true;
    component.OnModified("enabled");
    await f.instance.PrepareGarments(f.definition, []);
    assert.equal(slot.skipped(component.option), true);
    f.instance.Update(f.definition, []);
    assert.equal(component.option, "masks/baked/baked");
    assert.deepEqual(slot.shownMeshes(), []);
    assert.ok(!f.instance.GetSuppression().suppressed.includes("beard"), "a failed mask does not suppress the beard");
    source.phase = "prepared";
    await slot.retry(component.option);
    f.instance.Update(f.definition, []);
    assert.equal(slot.shownMeshes().length, 1);
    assert.ok(f.instance.GetSuppression().suppressed.includes("beard"));
    retainedEffect = slot.shownMeshes()[0].opaqueAreas[0].effect;
    const models = slot.models();
    fenceDisposal = true;
    let closed = false;
    const close = slot.dispose().then(() => { closed = true; });
    const retiringEffects = await retired.promise;
    assert.ok(retiringEffects.includes(retainedEffect), "the shown baked mask owns this retirement fence");
    assert.equal(closed, false);
    assert.ok(models.every(model => !f.disposed.includes(model)));
    release.resolve();
    await close;
    assert.ok(models.every(model => f.disposed.includes(model)));
    assert.deepEqual(f.slot.shownMeshes(), glassesMeshes);
});
