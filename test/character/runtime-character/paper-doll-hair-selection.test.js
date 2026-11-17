import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollHairSource, CjsPaperDollHair } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";
import { TriTextureParameter } from "../../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";

async function fixture(t)
{
    const old = blue.characterLibrary, calls = [], handles = new Map(), controller = new AbortController();
    const entry = { id: "style", typePath: "type", path: "listed" };
    const build = { content: { sex: "male" }, signal: controller.signal,
        get closed() { return controller.signal.aborted; }, CheckActive() { controller.signal.throwIfAborted(); },
        async Ready(value) { const result = await value; this.CheckActive(); return result; } };
    blue.characterLibrary = {
        async FetchOptions(...args) { calls.push(args); return [ entry ]; },
        async FetchOptionPart() { return { folders: [ "folder" ], part: "resolved" }; },
        async FetchPartMetadata() { return null; },
        async FetchOptionMaps() { return { roles: [ { family: "comp", region: "hair", suffix: "d", path: "detail" } ] }; },
        async FetchPalettes() { return [ { path: "a", name: "one_a", areas: [ 1 ] }, { path: "bc", name: "two_bc", areas: [ 2, 3 ] } ]; },
        async FetchColorAreas() { return [ 1, 2, 3 ]; }, async ResolveColors() { return { palette: null }; },
        async FetchOptionAreas() { return { model: "model" }; },
        async FetchPartBuildInput(option, provided) { return { option, provided }; }
    };
    t.after(() => { blue.characterLibrary = old; });
    t.mock.method(blue.resMan, "GetResourceStatus", resource => ({ phase: resource.phase, error: resource.error }));
    t.mock.method(blue.resMan, "Ready", async resource => { if (resource.phase === "failed") throw resource.error; return resource; });
    const c = {
        async Texture(path)
        {
            calls.push([ "texture", path ]);
            if (!handles.has(path)) handles.set(path, { phase: "prepared", IsGood() { return this.phase === "prepared"; }, Reload() { this.phase = "prepared"; } });
            return handles.get(path);
        },
        async CreateMaterialLayer(maps) { calls.push([ "layer" ]); return { DiffuseMap: { effect: {}, region: [] }, maps }; },
        TargetTexture(width, height) { return { width, height, resource: {}, target: {} }; },
        async NeutralLayers() { return {}; }
    };
    const component = new CjsPaperDollHair(), source = new CjsPaperDollHairSource(c, build);
    await source.Configure(component, { paletteLabel: record => record.name.replace(/_(a|bc)$/u, "") });
    return { source, component, calls, c, handles, entry };
}

test("hair source configures lazily, preserves palette presentation and supplies genuine build input", async t =>
{
    const f = await fixture(t);
    assert.deepEqual(f.calls, [ [ "male", "hair" ] ]);
    assert.equal(f.source.GetSelection("style"), null);
    const option = await f.component.ResolveOption("style");
    assert.deepEqual(option.palettes, [ { path: "a", label: "one" } ]);
    assert.deepEqual(option.secondaryPalettes, [ { path: "bc", label: "two" } ]);
    assert.equal(option.defaultSecondaryPalette, "bc");
    assert.equal(f.source.GetSelection("style").model, "model");
    const provided = { skeleton: "skeleton" };
    const input = await f.source.FetchPartBuildInput("style", provided);
    assert.equal(input.option, f.entry);
    assert.equal(input.provided, provided);
});

test("concurrent hair preparation shares work and purge reacquires layers", async t =>
{
    const f = await fixture(t);
    const [ first, second ] = await Promise.all([ f.source.PrepareSelection("style"), f.source.PrepareSelection("style") ]);
    assert.equal(first, second);
    assert.equal(f.calls.filter(call => call[0] === "layer").length, 1);
    assert.equal(f.source.SelectionWaiting("style"), false);
    f.handles.get("detail").phase = "purged";
    f.handles.delete("detail");
    assert.equal(f.source.SelectionWaiting("style"), true);
    const next = await f.source.PrepareSelection("style");
    assert.notEqual(next, first);
    assert.equal(f.source.SelectionWaiting("style"), false);
});

test("nested prerequisite failure retains identity and explicit retry renews its handle", async t =>
{
    const f = await fixture(t), resource = { phase: "failed", Reload() { this.phase = "prepared"; } };
    const failure = Object.assign(Error("shader failed"), { resource });
    const original = f.c.CreateMaterialLayer;
    f.c.CreateMaterialLayer = async () => { throw failure; };
    await assert.rejects(f.source.PrepareSelection("style"), error => error === failure);
    assert.throws(() => f.source.SelectionWaiting("style"), error => error === failure);
    f.c.CreateMaterialLayer = original;
    await f.source.PrepareSelection("style", true);
    assert.equal(resource.phase, "prepared");
    assert.equal(f.source.SelectionWaiting("style"), false);
});

test("hair area plans borrow stable handles without mutating consumer lists", async t =>
{
    const f = await fixture(t), textures = await f.source.PrepareTargets({ hair: [ 1, 1 ], scalp: [ 2, 1 ] });
    const parameters = { DiffuseMap: {}, NormalMap: {}, SpecularMap: {} }, names = new Set(Object.keys(parameters));
    const effect = { GetResourceByName: key => parameters[key] }, headSurface = [], headComposed = [];
    const context = { headSurface, headComposed };
    for (const region of [ "hair", "body", "acc" ])
        assert.deepEqual(f.source.GetAreaBindings(effect, names, region, false, context).resources,
            Object.keys(parameters).map(key => [ parameters[key], textures.hair[key] ]));
    const transparent = f.source.GetAreaBindings(effect, names, "head", false, context);
    assert.deepEqual(transparent.resources, [ [ parameters.DiffuseMap, textures.scalp ] ]);
    assert.deepEqual(transparent.consumers, [ [ headSurface, effect ] ]);
    assert.deepEqual(f.source.GetAreaBindings(effect, names, "head", true, context).consumers,
        [ [ headComposed, parameters.DiffuseMap ], [ headSurface, effect ] ]);
    assert.deepEqual(headSurface, []);
    assert.deepEqual(headComposed, []);
    assert.equal(f.source.GetAreaBindings(effect, names, "unknown", false, context), null);
});

test("cached hair selection waits for current shader and texture prerequisites", async t =>
{
    const f = await fixture(t);
    const shader = { phase: "prepared", IsGood() { return this.phase === "prepared"; } };
    const overlay = { phase: "prepared", IsGood() { return this.phase === "prepared"; } };
    const parameter = new TriTextureParameter();
    t.mock.method(parameter, "GetResource", () => overlay);
    f.c.CreateMaterialLayer = async () => ({ DiffuseMap: { effect: { effectResource: shader,
        resources: [ parameter ] }, region: [] } });
    const initial = await f.source.PrepareSelection("style");
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    shader.phase = "loading";
    t.mock.method(blue.resMan, "Ready", async resource => { if (resource === shader) await pending; return resource; });
    assert.equal(f.source.SelectionWaiting("style"), true);
    let finished = false;
    const operation = f.source.PrepareSelection("style").then(value => { finished = true; return value; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(finished, false);
    shader.phase = "prepared";
    release();
    assert.equal(await operation, initial);
    overlay.phase = "loading";
    assert.equal(f.source.SelectionWaiting("style"), true, "nested texture participates in readiness");
});

test("cached dependency failure preserves original rejection and readiness error", async t =>
{
    const f = await fixture(t);
    await f.source.PrepareSelection("style");
    const resource = f.handles.get("detail"), failure = Error("late shared texture failure");
    resource.phase = "failed";
    resource.error = failure;
    await assert.rejects(f.source.PrepareSelection("style"), error => error === failure);
    assert.throws(() => f.source.SelectionWaiting("style"), error => error === failure);
    await f.source.PrepareSelection("style", true);
    assert.equal(f.source.SelectionWaiting("style"), false);
});
