// The stage's reflection map: the interior scene holds one cube map, its background cube map (Carbon's
// `backgroundCubemapPath`, `Tr2InteriorScene.cpp:146, 1416-1424`), and publishes it in the global variable store under
// Carbon's `EnvMap1` and the names the avatar catalogue lists (`stageReflectionVariables`), once per frame where Carbon
// updates its variable store (`RenderFullForward`, cpp:598-599). An effect fills a texture it leaves unbound from a
// texture variable of that name in its store's chain (`Tr2Effect::MapPassResources`, `Tr2Effect.cpp:1452-1475`), so
// every such input in the scene samples the one map; an area's own binding wins, and the eyes keep their
// `EyeReflectionCube`. The scene holds the map through a resMan owner link: a change or teardown lets go of it and
// clears what published it, and an expired link is requested again at the next frame.
//
// The reflection menu is the catalogue's (`GetReflectionListData`): Graphene's control's fixed cubes, the default
// first, then the space reflection cubes listed through `blue.paths`, as Graphene listed them
// (graphene d2e7ebd~1, `TrinityCharacter.ReflectionCubeOptions`).
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the content tests read through tools-core's
// service and skip when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Mesh, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2RenderUtils, Tr2Renderer, Tr2VariableStore, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { TriTextureParameter } from "../../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";
import { TriVariableContentType } from "../../../npm/dist/trinity/generated/trinityCore/enums.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { StubResMan } from "../../support/stubResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;
const AVATAR = "res:/graphics/effect/managed/interior/avatar/";

/** The shipped catalogue, its generic, and a controller over a factory holding it. */
function Stage()
{
    const mgr = new CjsAvatarDataMgr();
    assert.ok(mgr.SetData(CjsAvatarDataMgr.shippedData()), "the shipped data loads");
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory, mgr, generic: mgr.GetGenericData() };
}

/**
 * Carbon's stub AL on the main-thread context, for one test; the scene's forward pass reduced to its variable-store
 * update (`Publish`).
 * @param {import("node:test").TestContext} t The test.
 * @returns {object} The context.
 */
function Context(t)
{
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2RenderUtils, "fillAndSetConstants", () => {});
    t.after(() => { context.SetRenderContextAL(previousAL); al.Destroy(); });
    return context;
}

/**
 * One frame of the scene's forward pass, which publishes its map (`RenderFullForward`, cpp:598-599), with the passes
 * that draw left out.
 * @param {import("node:test").TestContext} t The test.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {object} context The render context.
 */
function Publish(t, scene, context)
{
    for (const method of [ "_RenderShadows", "VisibilityQuery", "_GatherFullForwardBatches", "_PopulatePerFramePSData", "_PopulatePerFrameVSData", "_RenderGeometry" ])
    {
        if (scene[method].mock === undefined) t.mock.method(scene, method, () => {});
    }
    scene._RenderFullForward(context);
}

/** Whether every named variable is a texture variable holding `value`. */
function AllHold(names, value)
{
    const store = Tr2VariableStore.globalStore();
    return names.every(name =>
    {
        const variable = store.FindVariable(name);
        return variable !== null && variable.GetType() === TriVariableContentType.TRIVARIABLE_TEXTURE_RES && variable.GetValue() === value;
    });
}

/** Whether the scene holds an owner link to the resource. */
function Linked(scene, resource)
{
    return blue.resMan.notify.GetByOwner(scene).some(link => link.resource === resource);
}

test("the scene publishes its one map under each data name, republishes on a change, re-requests on expiry, and lets go on teardown", t =>
{
    const previous = blue.resMan;
    blue.resMan = new StubResMan();
    t.after(() => { blue.resMan = previous; });
    const context = Context(t);
    const { controller, generic } = Stage();
    const names = generic.stageReflectionVariables;
    assert.ok(names.includes("ClothingReflectionCube") && names.includes("GlassReflectionCube"), "the data names the avatar inputs");
    assert.ok(!names.includes("EnvMap1"), "not Carbon's own EnvMap1, which the scene publishes anyway");
    assert.ok(!names.includes("EyeReflectionCube"), "the eyes keep their own cube");
    const published = [ "EnvMap1", ...names ];

    const scene = new Tr2InteriorScene();
    scene.Initialize();
    controller.SetReflection(scene, controller.GetDefaultLightData().reflectionMap);
    const first = scene.backgroundCubemapRes;
    assert.ok(first !== null && first === blue.resMan.resources.get(generic.stageReflectionMap), "the scene holds the default map");
    assert.ok(Linked(scene, first), "through an owner link");

    // One frame publishes it under every name, EnvMap1 (Carbon's) included.
    Publish(t, scene, context);
    assert.ok(AllHold(published, first), "every name holds the map");

    // A change lets go of the old map and clears the names until the next frame publishes the new one.
    const other = generic.stageReflectionMaps[1].name;
    controller.SetReflection(scene, other);
    const second = scene.backgroundCubemapRes;
    assert.ok(second !== first && second === blue.resMan.resources.get(other), "the scene holds the new map");
    assert.ok(!Linked(scene, first) && Linked(scene, second), "the old link is gone, the new one held");
    assert.ok(AllHold(published, null), "the old map is no longer published");
    Publish(t, scene, context);
    assert.ok(AllHold(published, second), "the next frame publishes the new map");

    // resMan expires the link: the scene empties its slot and the names; the next frame requests the map again.
    blue.resMan.notify.Update(Number.MAX_SAFE_INTEGER);
    assert.ok(scene.backgroundCubemapRes === null && !Linked(scene, second), "expiry empties the slot");
    assert.ok(AllHold(published, null), "and unpublishes it");
    assert.ok(scene.backgroundCubemapPath === other, "keeping its path");
    Publish(t, scene, context);
    assert.ok(scene.backgroundCubemapRes === second && Linked(scene, second), "the next frame requests it again");
    assert.ok(AllHold(published, second), "and publishes it");

    // None: nothing held, nothing published.
    controller.SetReflection(scene, "");
    Publish(t, scene, context);
    assert.ok(scene.backgroundCubemapRes === null && blue.resMan.notify.GetByOwner(scene).length === 0, "no map held");
    assert.ok(AllHold(published, null), "nothing published");

    // Teardown: the map let go of and every name cleared, its texture type kept for the next scene.
    controller.SetReflection(scene, generic.stageReflectionMap);
    Publish(t, scene, context);
    assert.ok(AllHold(published, scene.backgroundCubemapRes));
    scene.Destruct();
    assert.ok(scene.backgroundCubemapRes === null, "the slot is empty");
    assert.ok(blue.resMan.notify.GetByOwner(scene).length === 0, "no link is left");
    assert.ok(AllHold(published, null), "nothing is published");
});

test("a scene loaded with its names and map publishes them at Initialize, so an effect built before the first frame binds them", t =>
{
    const previous = blue.resMan;
    blue.resMan = new StubResMan();
    t.after(() => { blue.resMan = previous; });
    const context = Context(t);
    const { generic } = Stage();
    const store = Tr2VariableStore.globalStore();
    const name = "ReflectionTestLoaded";
    assert.ok(store.FindVariable(name) === null, "no store holds the name yet");

    // A load sets the members without OnModified; Initialize registers the names, holding the map.
    const scene = CjsGraph.from(Tr2InteriorScene, { backgroundCubemapVariableNames: [ name ], backgroundCubemapPath: generic.stageReflectionMap });
    scene.Initialize();
    const map = scene.backgroundCubemapRes;
    assert.ok(map !== null && Linked(scene, map), "the scene holds its map through an owner link");
    assert.ok(AllHold([ name ], map), "Initialize registers the name as a texture variable holding the map");

    // An effect that samples the name, built now, binds the variable.
    const effect = new Tr2Effect();
    const into = [];
    effect._MapPassResources(new Map([ [ 0, { name, isAutoregister: false } ] ]), into, { compatibleWithGdr: true });
    assert.ok(into.length === 1 && into[0].sourceValue === store.FindVariable(name), "the effect binds the store's variable");

    // The frame publishes it with Carbon's EnvMap1; teardown clears it.
    Publish(t, scene, context);
    assert.ok(AllHold([ "EnvMap1", name ], map), "a frame publishes it with EnvMap1");
    scene.Destruct();
    effect.Destruct();
    assert.ok(AllHold([ "EnvMap1", name ], null), "teardown clears both");
    store.UnregisterVariable(name);
});

test("an effect's unbound texture follows Carbon's chain: its own resource, a parameter, a texture variable in its store chain, an autoregistered name", () =>
{
    const store = Tr2VariableStore.globalStore();
    const local = new Tr2VariableStore();
    const Texture = TriVariableContentType.TRIVARIABLE_TEXTURE_RES, Float = TriVariableContentType.TRIVARIABLE_FLOAT;
    const texture = {};
    store.RegisterVariableInternal("ReflectionTestCube", Texture, texture);
    store.RegisterVariableInternal("ReflectionTestFloat", Float, 1);
    const effect = new Tr2Effect();
    effect.SetVariableStore(local);
    const own = new TriTextureParameter();
    own.name = "ReflectionTestOwn";
    effect.resources.push(own);
    store.RegisterVariableInternal("ReflectionTestOwn", Texture, texture);

    const resources = new Map([
        [ 0, { name: "ReflectionTestOwn", isAutoregister: false } ],
        [ 1, { name: "ReflectionTestCube", isAutoregister: false } ],
        [ 2, { name: "ReflectionTestFloat", isAutoregister: false } ],
        [ 3, { name: "ReflectionTestMissing", isAutoregister: false } ],
        [ 4, { name: "ReflectionTestAuto", isAutoregister: true } ]
    ]);
    const into = [], pass = { compatibleWithGdr: true };
    effect._MapPassResources(resources, into, pass);
    const bound = new Map(into.map(entry => [ entry.sourceName, entry.sourceValue ]));
    assert.ok(bound.get("ReflectionTestOwn") === own, "the effect's own resource wins over the store");
    assert.ok(bound.get("ReflectionTestCube") === store.FindVariable("ReflectionTestCube"), "a texture variable in a parent store fills it");
    assert.ok(!bound.has("ReflectionTestFloat"), "a variable of another type does not");
    assert.ok(!bound.has("ReflectionTestMissing"), "a name no store holds stays unbound");
    assert.ok(bound.get("ReflectionTestAuto") === local.FindLocalVariable("ReflectionTestAuto"), "an autoregistered name is reserved in the effect's store");
    assert.ok(store.FindLocalVariable("ReflectionTestAuto") === null, "not in the global store");
    for (const name of [ "ReflectionTestCube", "ReflectionTestFloat", "ReflectionTestOwn" ]) store.UnregisterVariable(name);
});

let index = null;

/**
 * Installs Blue's services over the build's index below the character, avatar effect and reflection cube folders,
 * reading through tools-core, for one test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<string[]>} The index's paths.
 */
async function Content(t)
{
    const prefixes = [ "res:/graphics/character/", "res:/dx9/scene/universe/", "res:/dx9/scene/fitting/", "res:/texture/global/" ];
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => prefixes.some(prefix => line.startsWith(prefix)));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return index.map(line => line.split(",")[0]);
}

/**
 * Carbon's stub backend, the renderer's blitter prepared and a device holding one `Tr2RenderJobs`, as `trinity.device`,
 * for one test (the bindings test's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, context: object }}
 */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;
    const context = Context(t);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();
    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        TriDevice.activeTime = previousActiveTime;
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return { device, context };
}

/** Ticks the device's preparation until `ready` answers true, letting loads progress between ticks. */
async function Until(device, ready, what)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (ready()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(what + " never became good");
}

/**
 * What an effect binds a texture input to, in every pass that samples it (`MapPassResources`' entries).
 * @param {Tr2Effect} effect The effect.
 * @param {string} name The input's name.
 * @returns {Array<*>} Each binding's source.
 */
function Sources(effect, name)
{
    const sources = [];
    for (const technique of effect.parametersForPasses)
        for (const pass of technique.passes)
            for (const stage of pass.stageInput)
                for (const entry of stage.textures) if (entry.sourceName === name) sources.push(entry.sourceValue);
    return sources;
}

/** Whether every binding of the input is the store's variable of that name, and there is one. */
function FromStore(effect, name)
{
    const variable = Tr2VariableStore.globalStore().FindVariable(name), sources = Sources(effect, name);
    return variable !== null && sources.length > 0 && sources.every(source => source === variable);
}

/** Whether the effect's shader samples the input. */
function Samples(effect, name)
{
    return effect.shader !== null && effect.shader.GetResource(name) !== null && effect.shader.GetResource(name) !== undefined;
}

/** A bare effect of the avatar shader, its textures as given, good. */
async function Bare(device, shader, textures = {})
{
    const effect = new Tr2Effect();
    effect.effectFilePath = AVATAR + shader;
    for (const [ name, path ] of Object.entries(textures)) effect.SetResourceTexture2D(name, path);
    effect.Initialize();
    await Until(device, () => effect.IsGood(), shader);
    return effect;
}

test("the reflection menu is Graphene's control's: the fixed cubes, then every space reflection cube, on real content", { skip, timeout: 600000 }, async t =>
{
    const paths = await Content(t);
    const { controller, generic } = Stage();
    const list = controller.GetReflectionListData();

    // The fixed cubes first, the default the first of them.
    assert.ok(generic.stageReflectionMaps[0].name === generic.stageReflectionMap, "the default is listed first");
    for (let i = 0; i < generic.stageReflectionMaps.length; i++)
    {
        assert.ok(list[i].name === generic.stageReflectionMaps[i].name && list[i].label === generic.stageReflectionMaps[i].value);
    }

    // Then each space reflection cube the index holds, by name, labelled by its name without the suffix (Graphene's
    // `name.replace(/_cube_refl.dds$/u, '')`), computed here from the index itself.
    const folder = "res:/dx9/scene/universe/";
    const today = paths.filter(path => path.startsWith(folder) && !path.slice(folder.length).includes("/") && /_cube_refl\.dds$/u.test(path))
        .map(path => path.slice(folder.length)).sort();
    const listed = list.slice(generic.stageReflectionMaps.length);
    assert.ok(today.length > 0, "the build ships space reflection cubes");
    assert.ok(listed.length === today.length, listed.length + " listed, " + today.length + " in the index");
    for (let i = 0; i < today.length; i++)
    {
        assert.ok(listed[i].name === folder + today[i] && listed[i].label === today[i].replace(/_cube_refl\.dds$/u, ""), listed[i].name);
    }

    // Every listed map and the default are in the build.
    for (const entry of list) assert.ok(paths.includes(entry.name), entry.name + " ships");
    t.diagnostic(list.length + " reflection maps: " + list.map(entry => entry.label).join(", "));
    list[0].label = "changed";
    assert.ok(controller.GetReflectionListData()[0].label === generic.stageReflectionMaps[0].value, "an answer is the caller's own");
});

test("a bare effect fills each unbound reflection input from the scene's map; an authored binding wins, on real content", { skip, timeout: 600000 }, async t =>
{
    await Content(t);
    const { device, context } = Device(t);
    const { controller, generic } = Stage();
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.Initialize();
    controller.SetReflection(scene, generic.stageReflectionMap);

    // The garment and frame shader and the lens shader, each binding none of its reflection inputs.
    const frame = await Bare(device, "skinnedavatarbrdflinear.fx");
    const lens = await Bare(device, "glassshader.fx");
    t.after(() => { frame.Destruct(); lens.Destruct(); });
    const inputs = [ [ frame, "ClothingReflectionCube" ], [ lens, "GlassReflectionCube" ] ];
    for (const [ effect, name ] of inputs)
    {
        assert.ok(Samples(effect, name), effect.effectFilePath + " samples " + name);
        assert.ok(effect.GetResourceByName(name) === null, "and binds none");
        assert.ok(FromStore(effect, name), effect.effectFilePath + " binds " + name + " to the store's variable");
    }

    // A frame publishes the scene's map: what those inputs sample is it.
    Publish(t, scene, context);
    for (const [ effect, name ] of inputs)
    {
        assert.ok(Sources(effect, name).every(variable => variable.GetValue() === scene.backgroundCubemapRes), name + " samples the scene's map");
    }

    // An area's own binding wins over the store.
    const authored = generic.stageReflectionMaps[1].name;
    const own = await Bare(device, "skinnedavatarbrdflinear.fx", { ClothingReflectionCube: authored });
    t.after(() => own.Destruct());
    const parameter = own.GetResourceByName("ClothingReflectionCube");
    assert.ok(CjsGraph.cast(parameter, TriTextureParameter) !== null && parameter.resourcePath === authored);
    const sources = Sources(own, "ClothingReflectionCube");
    assert.ok(sources.length > 0 && sources.every(source => source === parameter), "the authored texture is bound, not the store");
    t.diagnostic("frame " + Sources(frame, "ClothingReflectionCube").length + " bindings, lens " + Sources(lens, "GlassReflectionCube").length);
});

/**
 * The first option of a part type for a sex whose name the pattern matches, else its first.
 * @returns {Promise<string>}
 */
async function Option(factory, sex, partTypeName, pattern)
{
    await factory.LoadOptionData(sex, partTypeName);
    const names = factory.ListOptionNames(sex, partTypeName);
    assert.ok(names.length > 0, sex + " has " + partTypeName + " options");
    return names.find(name => pattern.test(name)) ?? names[0];
}

/** The effects a doll slot built, its meshes' area effects included. */
function Effects(doll, partTypeName)
{
    const slot = doll.GetSlot(partTypeName);
    assert.ok(slot !== null, "the " + partTypeName + " slot is built");
    const effects = new Set();
    for (const object of slot.built)
    {
        if (CjsGraph.cast(object, Tr2Effect) !== null) effects.add(object);
        else if (CjsGraph.cast(object, Tr2Mesh) !== null) for (const area of object.GetAllAreas()) if (area.effect !== null) effects.add(area.effect);
    }
    return Array.from(effects);
}

test("a real avatar's glasses frame, lens and garment sample the scene's map; the eyes keep theirs", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context } = Device(t);
    const { controller, factory, generic } = Stage();
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.Initialize();
    // Before the build: an effect finds the names as it binds.
    controller.SetReflection(scene, generic.stageReflectionMap);

    const definition = factory.ReadDefault("male");
    const glasses = await Option(factory, "male", "glasses", /goggles/u);
    const garment = await Option(factory, "male", "topOuter", /./u);
    definition.SetPart("glasses", CjsGraph.from(CjsAvatarPart, { enabled: true, option: glasses }));
    definition.SetPart("topOuter", CjsGraph.from(CjsAvatarPart, { enabled: true, option: garment }));
    await factory.LoadRecords(definition);
    await factory.LoadModels(definition);
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    factory.BuildFromDefinition(definition, doll);
    await Until(device, () => doll.IsGood(), "the doll");

    // The glasses: the lens samples GlassReflectionCube, the frame ClothingReflectionCube, each from the store.
    const glassEffects = Effects(doll, "glasses");
    const lenses = glassEffects.filter(effect => Samples(effect, "GlassReflectionCube"));
    const frames = glassEffects.filter(effect => Samples(effect, "ClothingReflectionCube"));
    assert.ok(lenses.length > 0 && frames.length > 0, glasses + " has a lens and a frame");
    for (const effect of lenses) assert.ok(effect.GetResourceByName("GlassReflectionCube") === null && FromStore(effect, "GlassReflectionCube"), "a lens samples the store");
    for (const effect of frames) assert.ok(effect.GetResourceByName("ClothingReflectionCube") === null && FromStore(effect, "ClothingReflectionCube"), "a frame samples the store");

    // The garment's areas likewise.
    const garments = Effects(doll, "topOuter").filter(effect => Samples(effect, "ClothingReflectionCube"));
    assert.ok(garments.length > 0, garment + " samples ClothingReflectionCube");
    for (const effect of garments) assert.ok(effect.GetResourceByName("ClothingReflectionCube") === null && FromStore(effect, "ClothingReflectionCube"), "a garment area samples the store");

    // The eyes keep their own cube: the authored binding, the catalogue's eye map.
    const eyeMap = generic.eyeMaps.find(entry => entry.name === "EyeReflectionCube").value;
    const eyes = [];
    for (const mesh of doll.model.GetMeshes()) for (const area of mesh.GetAllAreas())
    {
        if (area.effect !== null && area.effect.GetResourceByName("EyeReflectionCube") !== null) eyes.push(area.effect);
    }
    assert.ok(eyes.length > 0, "the eyes are built");
    for (const effect of eyes)
    {
        const own = effect.GetResourceByName("EyeReflectionCube");
        assert.ok(own.resourcePath === eyeMap, "the eyes bind the eye cube");
        const sources = Sources(effect, "EyeReflectionCube");
        assert.ok(sources.length > 0 && sources.every(source => source === own), "and sample it, not the store");
    }

    // A frame publishes the map: every one of those inputs samples it; a change reaches them all at the next frame.
    Publish(t, scene, context);
    const samples = [ ...lenses.map(effect => [ effect, "GlassReflectionCube" ]), ...[ ...frames, ...garments ].map(effect => [ effect, "ClothingReflectionCube" ]) ];
    const Reflect = map => samples.every(([ effect, name ]) => Sources(effect, name).every(variable => variable.GetValue() === map));
    assert.ok(Reflect(scene.backgroundCubemapRes), "every input samples the scene's map");
    const first = scene.backgroundCubemapRes;
    controller.SetReflection(scene, generic.stageReflectionMaps[1].name);
    Publish(t, scene, context);
    assert.ok(scene.backgroundCubemapRes !== first && Reflect(scene.backgroundCubemapRes), "a change reaches every input");
    t.diagnostic(glasses + ": " + lenses.length + " lens and " + frames.length + " frame effects; " + garment + ": " + garments.length + "; eyes " + eyes.length);
});
