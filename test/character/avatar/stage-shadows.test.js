// The avatar stage's shadow setting (`CjsAvatarController.characterShadowQuality`): a registered character setting, Low
// by default; its choices (`CjsAvatarShadowQuality`) map to the generic's sizes (`stageShadowSizes`), Low being the size
// Carbon's scene starts with (`Tr2InteriorScene.cpp:119`); and `ApplyShadowQuality` gives a stage's scene the chosen
// size, Off as no shadow-casting lights with the size kept, the scene's own light count coming back, and the maps
// marked dirty only when the size or count changes (`Tr2InteriorScene.OnModified`), then rebuilt once by the scene's
// next shadow pass (`Tr2InteriorScene.cpp:716-719`).
//
// Headless and content-free: the shipped catalogue data only; the shadow pass runs on the stub render context.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarShadowQuality, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { TriSettingsRegistrar, Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { blueEnums } from "../../../npm/dist/global/enums/CjsBlueEnumRegistry.js";

/** The sizes the generic is shipped with, by quality name (the operator's presets). */
const SIZES = { OFF: 0, LOW: 1024, MEDIUM: 2048, HIGH: 4096, ULTRA: 8192 };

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
 * Chooses a quality through the settings registry, as a host's preferences do (`CjsLibrary.SetConfiguration`), and
 * puts the default back after the test.
 * @param {import("node:test").TestContext} t The test.
 * @param {number} quality A `CjsAvatarShadowQuality` value.
 * @returns {void}
 */
function Choose(t, quality)
{
    const settings = TriSettingsRegistrar.getSettings();
    settings.SetValue("characterShadowQuality", quality);
    t.after(() => settings.SetValue("characterShadowQuality", settings.GetDefault("characterShadowQuality")));
}

/**
 * A new stage scene on the stub render context, past its first shadow pass (a new scene's maps start dirty,
 * `Tr2InteriorScene.cpp:140`), and its map rebuilds counted from there.
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ scene: Tr2InteriorScene, pass: () => void, rebuilds: () => number }}
 */
function Scene(t)
{
    const context = Tr2RenderContext_GetMainThreadRenderContext(), oldAL = context.GetRenderContextAL();
    const al = new Tr2RenderContextALStub();
    al.CreateDevice();
    context.SetRenderContextAL(al);
    // A frame always has a viewport; the stub context starts without one.
    context.GetEffectStateManager().SetViewport({ x: 0, y: 0, width: 64, height: 64, minZ: 0, maxZ: 1 });
    const scene = new Tr2InteriorScene();
    t.after(() => { scene.Destruct(); context.SetRenderContextAL(oldAL); al.Destroy(); });
    const setup = t.mock.method(scene, "SetupShadowMaps");
    const pass = () => scene._RenderShadows(context);
    pass();
    assert.equal(setup.mock.callCount(), 1, "a new scene builds its maps at its first shadow pass");
    setup.mock.resetCalls();
    return { scene, pass, rebuilds: () => setup.mock.callCount() };
}

test("characterShadowQuality is a registered character setting, Low by default", () =>
{
    const settings = TriSettingsRegistrar.getSettings();
    const info = settings.GetSettingInfo("characterShadowQuality");
    assert.equal(info.carbon, false);
    assert.equal(info.category, "characters");
    assert.equal(info.backend, null);
    assert.equal(info.applies, "always");
    assert.equal(info.enum, CjsAvatarShadowQuality);
    assert.equal(blueEnums.GetEnumName(CjsAvatarShadowQuality), "CjsAvatarShadowQuality");
    assert.equal(settings.GetDefault("characterShadowQuality"), CjsAvatarShadowQuality.LOW);
    assert.equal(CjsAvatarController.characterShadowQuality, CjsAvatarShadowQuality.LOW);
    assert.deepEqual(Object.keys(CjsAvatarShadowQuality), [ "OFF", "LOW", "MEDIUM", "HIGH", "ULTRA" ]);
});

test("each choice maps to the generic's size, Low to the size Carbon's scene starts with", () =>
{
    const { factory } = Stage();
    const sizes = Object.fromEntries(Object.keys(CjsAvatarShadowQuality).map(name => [ name, factory.GetShadowSizeData(name) ]));
    assert.deepEqual(sizes, SIZES);
    assert.equal(SIZES.LOW, new Tr2InteriorScene().shadowSize, "Low is Carbon's m_shadowSize default");
    assert.throws(() => factory.GetShadowSizeData("EXTREME"), /no shadow size for EXTREME/);
});

test("the stage's scene takes the chosen size, and a call that changes nothing rebuilds nothing", t =>
{
    const { controller } = Stage();
    const { scene, pass, rebuilds } = Scene(t);

    controller.ApplyShadowQuality(scene);
    pass();
    assert.equal(scene.shadowSize, SIZES.LOW);
    assert.equal(scene.shadowCount, 4, "Carbon's default count");
    assert.equal(scene.renderShadows, true);
    assert.equal(rebuilds(), 0, "Low is the size the scene already has");

    Choose(t, CjsAvatarShadowQuality.ULTRA);
    controller.ApplyShadowQuality(scene);
    assert.equal(rebuilds(), 0, "the change waits for the next shadow pass");
    pass();
    assert.equal(scene.shadowSize, SIZES.ULTRA);
    assert.equal(rebuilds(), 1);
    controller.ApplyShadowQuality(scene);
    pass();
    assert.equal(rebuilds(), 1, "the same quality again rebuilds nothing");

    Choose(t, CjsAvatarShadowQuality.MEDIUM);
    controller.ApplyShadowQuality(scene);
    pass();
    assert.equal(scene.shadowSize, SIZES.MEDIUM);
    assert.equal(scene.shadowCount, 4);
    assert.equal(rebuilds(), 2);
});

test("Off is no shadow-casting lights, the size kept and the pass still run, and the count comes back", t =>
{
    const { controller } = Stage();
    const { scene, pass, rebuilds } = Scene(t);
    scene.shadowCount = 2;

    Choose(t, CjsAvatarShadowQuality.HIGH);
    controller.ApplyShadowQuality(scene);
    pass();
    assert.equal(scene.shadowSize, SIZES.HIGH);
    assert.equal(scene.shadowCount, 2, "the scene's own count");

    Choose(t, CjsAvatarShadowQuality.OFF);
    controller.ApplyShadowQuality(scene);
    pass();
    assert.equal(scene.shadowCount, 0);
    assert.equal(scene.shadowSize, SIZES.HIGH, "the size is kept");
    assert.equal(scene.renderShadows, true, "the pass still runs, so it binds white to the shadow inputs");
    assert.equal(rebuilds(), 2);

    Choose(t, CjsAvatarShadowQuality.LOW);
    controller.ApplyShadowQuality(scene);
    pass();
    assert.equal(scene.shadowCount, 2, "the scene's count comes back");
    assert.equal(scene.shadowSize, SIZES.LOW);
    // Size and count change together; both mark the maps dirty (Tr2InteriorScene.cpp:216-219), and the pass
    // rebuilds them once (cpp:716-719).
    assert.equal(rebuilds(), 3, "rebuilt once at the new size and count");
});

test("Off on a scene that has not cast yet still remembers its count", t =>
{
    const { controller } = Stage();
    const { scene } = Scene(t);
    Choose(t, CjsAvatarShadowQuality.OFF);
    controller.ApplyShadowQuality(scene);
    assert.equal(scene.shadowCount, 0);
    assert.equal(scene.shadowSize, SIZES.LOW, "the scene's own size");

    Choose(t, CjsAvatarShadowQuality.MEDIUM);
    controller.ApplyShadowQuality(scene);
    assert.equal(scene.shadowCount, 4);
    assert.equal(scene.shadowSize, SIZES.MEDIUM);
});
