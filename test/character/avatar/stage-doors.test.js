// The stage's doors on the avatar controller (cutover, step 4): the default light set and rig, the rig and backdrop
// menus with their labels, and the backdrop drawn behind a scene by its name. Graphene held all of it (the "creator"
// set, the "default" rig, labels cut from paths and names, `CjsCharacterBackdrops` to apply); it is now catalogue data
// (`avatarData.json` generic rows) read through `CjsAvatarFactory` and `CjsAvatarBackdrop`. Compared with today's
// answers on real content: Graphene's menus, built by Graphene's own code over today's lists, and every effect
// `CjsCharacterBackdrops` sets for every backdrop and placement (`fixtures/stage-doors/old-stage-doors.json.gz`,
// captured by `fixtures/capture/stage-doors.mjs`). Drawing on a second scene ends the first scene's effect. The
// animation doors are checked on each sex's default avatar: every layer `GetAnimationListData` lists is on the
// avatar's updater and its clips carry the labels Graphene's code gives them; each weight it names reads and writes on
// its own (`SetParameterObjectValue`, `GetParameterObjectValue`) and becomes the layer's weight; pause reaches the
// updater. Each answer is the caller's own. No character library service is installed and no old class loaded.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterLibraryConfiguration, CjsCharacterLightRig, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

/** Today's answers (`fixtures/capture/stage-doors.mjs`). */
const TODAY = ReadFixture("stage-doors", "old-stage-doors").answer;

let lines = null;

/**
 * Installs Blue's services over the build's index below the character source roots, for one test; they are put back
 * after it. Without formats, resMan reads nothing it is asked for (it logs that it has no factory), so the backdrop
 * test lists from the real index without fetching 112 textures for each placement.
 * @param {import("node:test").TestContext} t The test.
 * @param {boolean} [formats=true] Whether resMan reads the resource formats.
 * @returns {Promise<void>}
 */
async function Content(t, formats = true)
{
    const roots = CjsCharacterLibraryConfiguration.shipped().roots;
    lines ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => roots.some(root => line.startsWith(root)));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(lines.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    if (formats) await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
}

/**
 * A controller over a new avatar factory and a catalogue of the shipped data.
 * @returns {{ controller: CjsAvatarController, factory: CjsAvatarFactory }}
 */
function Stage()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory };
}

/**
 * An effect as the fixture records it.
 * @param {object|null} effect The effect.
 * @returns {object|null}
 */
function Effect(effect)
{
    if (effect === null) return null;
    return {
        effectFilePath: effect.effectFilePath,
        resources: Array.from(effect.resources, resource => ({ name: resource.name, resourcePath: resource.resourcePath })),
        parameters: Array.from(effect.parameters, parameter => ({ name: parameter.name, value: Array.from(parameter.value) }))
    };
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`, as `trinity.device`, for
 * one test (no-old-library.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {void}
 */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
}

test("the backdrop literals moved into data equal today's", () =>
{
    const { fits, wraps, ...placement } = Stage().controller.GetBackdropPlacementData();
    assert.deepEqual(fits.map(entry => entry.name), Object.keys(TODAY.fits));
    assert.deepEqual(wraps.map(entry => entry.name), Object.keys(TODAY.wraps));
    assert.deepEqual(placement, TODAY.defaultPlacement);
});

test("the stage defaults and the rig and backdrop menus equal Graphene's, on real content", { skip, timeout: 600000 }, async t =>
{
    await Content(t);
    const { controller, factory } = Stage();

    // The light set and default rig Graphene named.
    const defaults = controller.GetDefaultLightData();
    assert.deepEqual({ set: defaults.set, rig: defaults.rig }, { set: TODAY.lightSet, rig: TODAY.defaultRig });

    // Every rig of the set: Graphene's label, and its path as the name the light doors take.
    const rigs = controller.GetLightListData(defaults.set);
    assert.deepEqual(rigs.map(rig => ({ label: rig.label, path: rig.name })), TODAY.rigOptions);
    assert.ok(rigs.some(rig => rig.name === defaults.rig), "the default rig is in the set");

    // The default rig reads as a rig.
    assert.equal(await controller.LoadLightData([ defaults.rig ]), true);
    const rig = controller.GetLightData(defaults.rig);
    assert.ok(CjsGraph.cast(rig, CjsCharacterLightRig));
    assert.ok(rig.lights.length > 0, "the default rig has lights");

    // Every backdrop: Graphene's label, and its name leads to the path Graphene's option held.
    const backdrops = controller.GetBackdropListData();
    assert.deepEqual(backdrops.map(entry => ({ label: entry.label, value: factory.GetBackdropData(entry.name).path })), TODAY.backdropOptions);

    // An answer is the caller's own.
    rigs[0].label = "changed";
    rigs.length = 0;
    backdrops[0].label = "changed";
    backdrops.length = 0;
    defaults.set = "changed";
    assert.deepEqual(controller.GetLightListData(TODAY.lightSet).map(entry => ({ label: entry.label, path: entry.name })), TODAY.rigOptions);
    assert.equal(controller.GetBackdropListData()[0].label, TODAY.backdropOptions[0].label);
    assert.equal(controller.GetDefaultLightData().set, TODAY.lightSet);
    const placement = controller.GetBackdropPlacementData();
    placement.offset[0] = 9;
    placement.fits.length = 0;
    assert.deepEqual(controller.GetBackdropPlacementData().offset, [ 0, 0 ]);
    assert.ok(controller.GetBackdropPlacementData().fits.length > 0);

    assert.throws(() => controller.GetLightListData("no such set"), /no light set/);
    t.diagnostic(`${TODAY.rigOptions.length} rigs, ${TODAY.backdropOptions.length} backdrops`);
});

test("every backdrop with every placement sets the effect today's class sets, on real content", { skip, timeout: 600000 }, async t =>
{
    await Content(t, false);
    Device(t);
    const { controller } = Stage();
    const names = controller.GetBackdropListData().map(entry => entry.name);
    assert.deepEqual(names, Object.keys(TODAY.applied));

    // Each backdrop with each placement, on a new scene each.
    let count = 0;
    for (const name of names)
    {
        for (let i = 0; i < TODAY.placements.length; i++)
        {
            const scene = new Tr2InteriorScene();
            const effect = controller.SetBackdrop(scene, name, TODAY.placements[i]);
            assert.equal(scene.backgroundEffect, effect);
            assert.deepEqual(Effect(effect), TODAY.applied[name][i], name + " " + JSON.stringify(TODAY.placements[i]));
            count++;
        }
    }

    // One backdrop placed with each placement in turn; then none.
    const scene = new Tr2InteriorScene();
    const shown = controller.SetBackdrop(scene, names[0]);
    for (let i = 0; i < TODAY.placements.length; i++)
    {
        assert.deepEqual(Effect(controller.SetBackdropPlacement(TODAY.placements[i])), TODAY.placed[i], "placed " + JSON.stringify(TODAY.placements[i]));
    }
    const destruct = t.mock.method(shown, "Destruct");
    assert.equal(controller.SetBackdrop(scene, ""), TODAY.cleared.returned);
    assert.equal(scene.backgroundEffect, TODAY.cleared.backgroundEffect);
    assert.equal(destruct.mock.callCount(), 1, "none ends the backdrop it replaces");
    assert.equal(controller.SetBackdropPlacement({ wrap: "repeat" }), null, "nothing placed while none shows");

    // A background effect from elsewhere is replaced, not ended.
    const foreign = Stage().controller.SetBackdrop(new Tr2InteriorScene(), names[0]);
    const first = controller.SetBackdrop(scene, names[0]);
    scene.backgroundEffect = foreign;
    const destructForeign = t.mock.method(foreign, "Destruct"), destructFirst = t.mock.method(first, "Destruct");
    controller.SetBackdrop(scene, names[1]);
    assert.equal(destructForeign.mock.callCount(), 0, "an effect the controller did not set is left alone");
    assert.equal(destructFirst.mock.callCount(), 1, "the controller's own is ended");

    // Drawing on another scene ends the effect on the first: the controller keeps one backdrop.
    const sceneA = new Tr2InteriorScene(), sceneB = new Tr2InteriorScene();
    const onA = controller.SetBackdrop(sceneA, names[0]);
    const destructA = t.mock.method(onA, "Destruct");
    const onB = controller.SetBackdrop(sceneB, names[1]);
    assert.equal(sceneA.backgroundEffect, null, "scene A no longer draws the backdrop");
    assert.equal(destructA.mock.callCount(), 1, "scene A's effect is ended");
    assert.equal(sceneB.backgroundEffect, onB);

    // Contract breaks fail where they happen.
    assert.throws(() => controller.SetBackdrop(scene, "no such backdrop"), /lists no backdrop/);
    assert.throws(() => controller.SetBackdrop(scene, names[0], { fit: "tile" }), /fit must be one of stretch, cover, contain/);
    assert.throws(() => controller.SetBackdropPlacement({ wrap: "tile" }), /wrap must be one of border, clamp, repeat, mirror/);
    t.diagnostic(`${count} backdrop and placement pairs`);
});

/**
 * Graphene's label of an animation clip (graphene 73257b5), copied verbatim: a body, face or breath clip as
 * `TrinityCharacter.Describe`'s options label it, and a viseme as `authoredAnimation.js` names its choice (the clip's
 * name after `<Sex>_Viseme_`), which the panel shows as it is.
 * @param {string} sex The sex.
 * @param {boolean} viseme Whether the clip is a mouth layer's.
 * @param {string} name The clip's name.
 * @returns {string}
 */
function GrapheneLabel(sex, viseme, name)
{
    const prefix = sex === "female" ? "Female_" : "Male_";
    if (viseme) return name.slice((prefix + 'Viseme_').length);
    return name.replace(/^(Female|Male)_(Additive_)?(Face_)?/, '').replaceAll('_', ' ');
}

test("the animation doors need a loaded avatar", () =>
{
    const { controller } = Stage();
    assert.throws(() => controller.GetAnimationListData(), /no avatar is loaded/);
    assert.throws(() => controller.SetParameterObjectValue("Controls", "EmotionsAmount", 1), /no avatar is loaded/);
    assert.throws(() => controller.GetParameterObjectValue("Controls", "EmotionsAmount"), /no avatar is loaded/);
    assert.throws(() => controller.TogglePauseAnimations(true), /no avatar is loaded/);
});

test("each sex's animation layers, as the controller lists and labels them, are the avatar's, and each weight is set on its own, on real content", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller } = Stage();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());

        // Every layer is on the updater, lists its default clip, and is labelled as Graphene labels it; a movement file
        // of the base layer (its row's `files`, which old Graphene never listed) by its file name less its sex prefix.
        const layers = controller.GetAnimationListData(), updater = avatar.animationUpdater;
        const files = new Set(CjsAvatarDataMgr.shippedData().generic.animationLayers.filter(row => row.sex === sex)
            .flatMap(row => (row.files ?? []).map(path => path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf(".")))));
        assert.ok(files.size > 0, sex + " has movement files");
        assert.ok(layers.length > 1, sex + " has named layers");
        for (const layer of layers)
        {
            assert.ok(layer.clips.length > 0, sex + " layer '" + layer.layer + "' has clip choices");
            assert.ok(layer.clips.some(clip => clip.name === layer.clip), sex + " layer '" + layer.layer + "' lists its default clip");
            if (layer.layer !== "") assert.ok(updater.GetAnimationLayer(layer.layer) !== null, sex + " layer '" + layer.layer + "' is on the updater");
            for (const clip of layer.clips)
            {
                const label = files.has(clip.name) ? clip.name.replace(/^(fem(ale)?|male)_/u, "").replaceAll("_", " ") : GrapheneLabel(sex, layer.parameters === "Visemes", clip.name);
                assert.equal(clip.label, label, sex + " " + clip.name);
            }
        }
        const mouth = layers.filter(layer => layer.parameters === "Visemes");
        assert.ok(mouth.length > 0, sex + " has mouth layers");
        const viseme = mouth.find(layer => layer.amount === "l");
        if (viseme !== undefined) assert.equal(viseme.clips[0].label, "I", sex + ": the mouth layer is labelled by its clip, not its parameter");

        // Each weighted layer's parameter reads and writes through the controller, on its own.
        const weighted = layers.filter(layer => layer.parameters !== "");
        const before = weighted.map(layer => controller.GetParameterObjectValue(layer.parameters, layer.amount));
        for (let i = 0; i < weighted.length; i++)
        {
            const { parameters, amount } = weighted[i];
            controller.SetParameterObjectValue(parameters, amount, 0.25 + i / 100);
            assert.equal(controller.GetParameterObjectValue(parameters, amount), 0.25 + i / 100, sex + " " + parameters + "/" + amount);
        }
        for (let i = 0; i < weighted.length; i++)
        {
            const { parameters, amount } = weighted[i];
            assert.equal(controller.GetParameterObjectValue(parameters, amount), 0.25 + i / 100, sex + " " + parameters + "/" + amount + " kept its own value");
        }
        weighted.forEach((layer, i) => controller.SetParameterObjectValue(layer.parameters, layer.amount, before[i]));
        assert.throws(() => controller.SetParameterObjectValue("Controls", "NoSuchAmount", 1), /no layer's weight is the parameter Controls\/NoSuchAmount/);

        // The value is the one the avatar gives the layer as its weight.
        const face = weighted.find(layer => layer.amount === "EmotionsAmount");
        controller.SetParameterObjectValue(face.parameters, face.amount, 0.75);
        avatar.PrePhysicsUpdate(0);
        assert.equal(updater.GetLayerWeight(face.layer), Math.fround(0.75), sex + " the face layer's weight follows its parameter");
        controller.SetParameterObjectValue(face.parameters, face.amount, before[weighted.indexOf(face)]);

        // Pause is Carbon's door on the updater.
        const pause = t.mock.method(updater, "TogglePauseAnimations");
        controller.TogglePauseAnimations(true);
        controller.TogglePauseAnimations(false);
        assert.deepEqual(pause.mock.calls.map(call => call.arguments), [ [ true ], [ false ] ], sex + " pause reaches the updater");
        pause.mock.restore();

        // An answer is the caller's own.
        const copy = structuredClone(layers);
        layers[0].clips[0].label = "changed";
        layers.length = 0;
        assert.deepEqual(controller.GetAnimationListData(), copy, sex);
        t.diagnostic(sex + ": " + copy.map(layer => (layer.layer || "base") + " " + layer.clips.length + " clips" + (layer.amount ? " (" + layer.parameters + "/" + layer.amount + ")" : "")).join(", "));
    }
});
