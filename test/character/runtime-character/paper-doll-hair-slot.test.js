import { blue } from "../../../npm/dist/blue/blue.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";
import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollDefinition, CjsPaperDollInstance, CjsPaperDollHairSource, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Effect, Tr2Mesh, TriTextureParameter, TriTextureRes } from "../../../npm/dist/trinity/index.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

/** Final synthetic library facts: no asset or backend is involved. */
function input(id)
{
    return { id, category: "hair", path: "hair/" + id, shapes: { requests: [], occlusions: [] },
        modelPath: "res:/" + id + ".black", skeleton: "res:/skeleton.gr2",
        model: { _type: "Tr2SkinnedModel", name: id, meshes: [ { _type: "Tr2Mesh", name: id,
            geometryResPath: "res:/mesh.gr2", opaqueAreas: [ { _type: "Tr2MeshArea", name: "bare" },
                { _type: "Tr2MeshArea", name: "cloth", effect: { _type: "Tr2Effect", effectFilePath: "res:/cloth.fx" } } ] } ] },
        meshes: [ { areas: [ { batchType: 0, shader: "", setup: { textures: {}, parameters: {} } },
            { batchType: 0, region: "hair", shader: "cloth.fx", setup: { textures: {}, parameters: {} } } ] } ],
        colors: [ null, null, null ], specularColors: [ null, null, null ], dependants: [], occludes: [] };
}

test("scalp-only hair is ready without a native model and contributes layers and fitting", async t =>
{
    const f = fixture(t, { resolve: async id => ({ ...input(id), model: null, modelPath: null, meshes: [] }) });
    await f.slot.prepare("one");
    assert.equal(f.slot.ready("one"), true);
    assert.deepEqual(f.slot.models(), []);
    const value = { option: "one", colors: [] };
    assert.equal(f.slot.diffuse(value), f.maps.head.DiffuseMap);
    assert.deepEqual(f.slot.surface(value, "head", "NormalMap"), [ f.maps.head.NormalMap ]);
    assert.deepEqual(f.slot.surface(value, "body", "NormalMap"), []);
    assert.equal(f.slot.wornItems(value)[0].path, f.style.path);
    f.slot.apply(value, false);
    assert.ok(f.events.some(event => Array.isArray(event) && event[0] === "draw"));
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
});

test("hair waits for maps and morph preparation before committing borrowed bindings or attaching", { timeout: 5000 }, async t =>
{
    const maps = deferred(), morph = deferred(), entered = deferred();
    let f;
    t.after(() => { maps.resolve(f?.maps); morph.resolve(); entered.resolve(); });
    f = fixture(t);
    f.source.PrepareSelection = () => maps.promise;
    f.slot.setModelListener(async () => { entered.resolve(); await morph.promise; });
    const operation = f.slot.prepare("one");
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.surface.length, 0);
    maps.resolve(f.maps);
    await Promise.race([ entered.promise, operation.then(() =>
    {
        assert.fail("preparation settled before morph setup: " + (f.errors[0]?.message ?? f.slot.status("one")));
    }) ]);
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.surface.length, 0);
    morph.resolve();
    await operation;
    assert.equal(f.slot.ready("one"), true);
    const mesh = f.slot.meshes()[0];
    assert.equal(mesh.opaqueAreas.length, 2);
    assert.equal(mesh.opaqueAreas[1].effect.GetResourceByName("DiffuseMap").GetResource(), f.borrowed);
    assert.equal(f.surface.length, 1);
    f.slot.show("one", { option: "one", colors: [] });
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh, mesh ]);
    await f.slot.dispose();
    assert.equal(f.surface.length, 0);
    assert.ok(!f.disposed.includes(f.borrowed), "borrowed target ownership stays outside the slot");
});

test("a failed morph callback rolls back consumer registration and leaves the host unchanged", async t =>
{
    const f = fixture(t), error = Error("morph failed");
    f.slot.setModelListener(async () => { throw error; });
    await f.slot.prepare("one");
    assert.equal(f.slot.skipped("one"), true);
    assert.equal(f.errors[0], error);
    assert.equal(f.surface.length, 0);
    assert.equal(f.diffuse.length, 0);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
});

test("cancelling a pending hair input prevents initialization, bindings and attachment", async t =>
{
    const gate = deferred(), f = fixture(t, { resolve: () => gate.promise });
    const operation = f.slot.prepare("one");
    f.controller.abort();
    gate.resolve(input("one"));
    await operation;
    assert.equal(f.slot.status("one"), "disposed");
    assert.equal(f.initialized.length, 0);
    assert.equal(f.surface.length, 0);
    assert.deepEqual(f.errors, []);
    assert.deepEqual(Array.from(f.host.meshes), [ f.bodyMesh ]);
});

for (const stage of [ "style", "maps", "model" ])
{
    test(`failed hair ${stage} contributes no layers or fitting and explicit retry preserves the request`, async t =>
    {
        const f = fixture(t), failure = Error(stage + " failed");
        let failed = true;
        if (stage === "style") f.source.FetchPartBuildInput = async id => { if (failed) throw failure; return input(id); };
        if (stage === "maps") f.source.PrepareSelection = async (id, retry) => { if (failed && !retry) throw failure; return f.maps; };
        if (stage === "model") f.geometry.phase = "failed";
        await f.slot.prepare("one");
        assert.equal(f.slot.skipped("one"), true);
        assert.equal(f.slot.pending("one"), false);
        const value = { option: "one", colors: [] };
        assert.equal(f.slot.diffuse(value), null);
        assert.deepEqual(f.slot.surface(value, "head", "NormalMap"), []);
        assert.deepEqual(f.slot.wornItems(value), []);
        f.definition.eyebrows.Configure([ { id: "brow", path: "eyebrows/brow", colorAreas: [] } ], { option: "brow" });
        f.definition.eyebrows.enabled = true;
        const captures = {}, noop = () => {};
        f.instance.Initialize({ error: message => assert.fail(message), foundation: noop, skin: noop, eyes: noop,
            body: noop, surface: value => { captures.surface = value; }, head: value => { captures.head = value; } });
        f.instance.Update(f.definition, []);
        assert.ok(!captures.head.lists.order.includes("hair"));
        assert.ok(captures.head.lists.order.includes("eyebrows"), "failed hair does not suppress an eligible head part");
        if (captures.surface) assert.ok(!captures.surface.lists.order.includes("hair"));
        assert.equal(f.definition.hair.option, "one");
        failed = false;
        await f.slot.retry("one");
        assert.equal(f.slot.ready("one"), true);
        assert.equal(f.slot.skipped("one"), false);
        assert.equal(f.definition.hair.option, "one");
        if (stage === "model") assert.ok(f.events.includes("reload:geometry"));
    });
}

test("scalp-only layer queries and drawing use the latest prepared maps after source renewal", async t =>
{
    const f = fixture(t, { resolve: async id => ({ ...input(id), model: null, modelPath: null, meshes: [] }) });
    await f.slot.prepare("one");
    const replacement = { hair: null, head: { DiffuseMap: {}, NormalMap: {} } }, value = { option: "one", colors: [] };
    let waiting = true;
    f.source.SelectionWaiting = () => waiting;
    assert.equal(f.slot.ready("one"), false);
    assert.equal(f.slot.diffuse(value), null);
    f.style.maps.value = replacement;
    waiting = false;
    f.source.GetHeadDiffuse = maps => { assert.equal(maps, replacement); return maps.head.DiffuseMap; };
    f.source.GetHeadSurface = (maps, channel) => { assert.equal(maps, replacement); return [ maps.head[channel] ]; };
    f.source.DrawMaps = maps => assert.equal(maps, replacement);
    assert.equal(f.slot.ready("one"), true);
    assert.equal(f.slot.diffuse(value), replacement.head.DiffuseMap);
    assert.deepEqual(f.slot.surface(value, "head", "NormalMap"), [ replacement.head.NormalMap ]);
    f.slot.apply(value);
});

test("real hair source resolves and prepares a scalp-only selection through the native slot", async t =>
{
    const f = fixture(t), library = blue.characterLibrary;
    const entry = { id: "scalp", path: "hair/scalp", typePath: "res:/scalp.type" };
    const shapes = { requests: [ { modifierPath: "utilityshapes/test", weight: .5 } ], occlusions: [] };
    const facts = { ...input("scalp"), model: null, modelPath: null, meshes: [], shapes };
    for (const [ method, value ] of Object.entries({
        FetchOptions: [ entry ], FetchOptionPart: { folders: [ "res:/hair/scalp/" ], part: "hair/scalp" },
        FetchPartMetadata: { occludes: [], shapes },
        FetchOptionMaps: { roles: [ { family: "comp", region: "head", suffix: "d", path: "res:/scalp.png" } ] },
        FetchPalettes: [], FetchColorAreas: [], ResolveColors: { palette: null }, FetchOptionAreas: null,
        FetchPartBuildInput: facts
    })) t.mock.method(library, method, async () => value);
    const colors = [], layer = { DiffuseMap: { effect: {}, region: Float32Array.of(0, 0, 1, 1) }, SetColors: value => colors.push(value) };
    const build = { content: { sex: "female" }, closed: false, CheckActive() { f.controller.signal.throwIfAborted(); },
        async Ready(value) { const result = await value; this.CheckActive(); return result; } };
    const source = new CjsPaperDollHairSource({
        async Texture(path) { assert.equal(path, "res:/scalp.png"); return f.geometry; },
        async CreateMaterialLayer(maps) { assert.equal(maps.detail, f.geometry); return layer; }
    }, build);
    const definition = new CjsPaperDollDefinition(), instance = new CjsPaperDollInstance();
    await source.Configure(definition.hair);
    definition.hair.option = "scalp";
    definition.hair.enabled = true;
    const slot = instance.CreateHair(source, definition.hair, { host: f.host, skeleton: "res:/skeleton.gr2",
        supportBindings: {}, headSurface: [], headComposed: [], signal: f.controller.signal, failure: "error",
        onReady() {}, onError: error => assert.fail(error.message), onShown() {}, retireMaterials: async () => {} });
    t.after(() => slot.dispose());
    await slot.prepare("scalp");
    assert.equal(slot.ready("scalp"), true);
    assert.equal(source.GetSelection("scalp").maps.value.head, layer);
    assert.deepEqual(slot.models(), []);
    const value = { option: "scalp", colors: [] };
    assert.equal(slot.diffuse(value).effect, layer.DiffuseMap.effect);
    assert.equal(colors[0], value.colors);
    assert.equal(slot.wornItems(value)[0].requests[0].modifierPath, shapes.requests[0].modifierPath);
    assert.equal(slot.wornItems(value)[0].requests[0].owner, "hair");
});

test("required hair failure remains the original error instead of becoming a skipped selection", async t =>
{
    const failure = Error("required style failed");
    const f = fixture(t, { failure: "error", resolve: async () => { throw failure; } });
    // Preparation records the failure; the scheduling query exposes required-part failure.
    try { await f.slot.prepare("one"); } catch (error) { assert.equal(error, failure); }
    assert.equal(f.slot.skipped("one"), false);
    assert.throws(() => f.slot.pending("one"), error => error === failure);
    assert.equal(f.errors[0], failure);
});

/** Real native graph construction, with resource preparation replaced at the service/native boundaries. */
function fixture(t, { resolve = async id => input(id), failure = "skip" } = {})
{
    installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []);
    const resMan = blue.resMan;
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
    definition.hair.Configure([ { id: "one", path: "hair/one", colorAreas: [], occludes: [ "eyebrows" ] },
        { id: "two", path: "hair/two", colorAreas: [] } ], { option: "one" });
    const controller = new AbortController(), instance = new CjsPaperDollInstance(), host = new Tr2SkinnedModel();
    const bodyMesh = new Tr2Mesh();
    host.meshes.push(bodyMesh);
    const reset = t.mock.method(host, "ResetAnimationBindings", () => events.push("reset"));
    const surface = [], diffuse = [];
    const borrowed = new TriTextureRes(), maps = { hair: null, head: { DiffuseMap: { effect: {}, region: Float32Array.of(0, 0, 1, 1) }, NormalMap: {} } };
    const style = { path: "hair/one", occludes: [ "eyebrows" ], utility: { requests: [], occlusions: [] }, maps: { value: maps } };
    const source = {
        FetchPartBuildInput: resolve,
        async PrepareSelection(id, retry) { events.push([ "maps", id, retry ]); return maps; },
        SelectionWaiting: () => false,
        GetSelection: () => style,
        GetAreaBindings(effect, names, region, opaque, lists)
        {
            events.push([ "binding", region, opaque ]);
            return { region, resources: [ [ effect.GetResourceByName("DiffuseMap"), borrowed ] ], consumers: [ [ surface, effect ] ] };
        },
        DrawMaps(value, colors) { assert.equal(value, maps); events.push([ "draw", colors ]); },
        GetHeadDiffuse(value, colors) { assert.equal(value, maps); return value.head.DiffuseMap; },
        GetHeadSurface(value, channel) { assert.equal(value, maps); return value.head[channel] ? [ value.head[channel] ] : []; }
    };
    const slot = instance.CreateHair(source, definition.hair, {
        host, skeleton: "res:/skeleton.gr2", supportBindings: {}, headSurface: surface, headComposed: diffuse,
        signal: controller.signal, failure,
        onReady: () => events.push("ready"), onError: error => errors.push(error),
        onShown: (...args) => { shown.push(args); events.push("shown"); }, retireMaterials: async () => events.push("retire")
    });
    t.after(() => slot.dispose());
    return { instance, definition, slot, source, controller, host, bodyMesh, surface, diffuse, reset,
        events, errors, disposed, initialized, shown, skeleton, geometry, effectResource, maps, style, borrowed };
}
