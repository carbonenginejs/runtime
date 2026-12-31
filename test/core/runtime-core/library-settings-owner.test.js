import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths } from "../../../npm/dist/blue/index.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { registerSetting, Backend, SettingCategory, SettingApplies } from "../../../npm/dist/blue/exposure/meta.js";
import { freshOS } from "../../support/freshOS.js";

function register(name, value, applies = SettingApplies.ALWAYS)
{
    const owner = { value };
    registerSetting(owner, "value", { name, category: SettingCategory.DEBUGGING, applies }, false);
    return owner;
}

async function start(t, sections = {}, settings = {})
{
    const library = cjs;
    const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os };
    Object.assign(blue, { resMan: new BlueResMan(), paths: new BluePaths(), os: freshOS() });
    t.after(async () =>
    {
        await library.Shutdown();
        Object.assign(blue, previous);
    });
    await library.Initialize({ library: sections, callbackManUseWorkers: false, ...settings });
    assert.equal(library.backend.GetDecision().effective, Backend.GPU_FREE);
    return library;
}

test("Library startup passes unregistered settings to the existing owner", async t =>
{
    const library = await start(t, {}, { libraryOwnerStartupHeld: 0 });
    const settings = blue.settings;
    assert.equal(settings.FindSetting("libraryOwnerStartupHeld"), null);
    const owner = register("libraryOwnerStartupHeld", 9);
    assert.equal(owner.value, 0);
    assert.equal(settings.GetDefault("libraryOwnerStartupHeld"), 9);
    assert.equal(library.blue.settings, settings);
});

test("backend handler settings reach the same owner before late registration", async t =>
{
    let handled = 0;
    // A handler writes a setting through blue.settings; its configuration patch holds library sections only.
    await start(t, { backends: { decisionHandler()
    {
        handled++;
        blue.settings.SetValue("libraryOwnerHandlerHeld", false);
        return { backend: Backend.GPU_FREE };
    } } });
    assert.equal(handled, 1);
    const owner = register("libraryOwnerHandlerHeld", true);
    assert.equal(owner.value, false);
    assert.equal(blue.settings.GetDefault("libraryOwnerHandlerHeld"), true);
});

test("the settings registry writes LOAD and not-yet-registered settings immediately", async t =>
{
    const owner = register("libraryOwnerLoad", 3, SettingApplies.LOAD);
    const library = await start(t);
    library.blue.settings.SetValue("libraryOwnerLoad", 7);
    assert.equal(owner.value, 7, "applies describes when the owner reads, not when the value is written");
    library.blue.settings.SetValue("libraryOwnerAfterStartupHeld", 0);
    const late = register("libraryOwnerAfterStartupHeld", 5);
    assert.equal(late.value, 0);
    assert.equal(blue.settings.GetDefault("libraryOwnerAfterStartupHeld"), 5);
});

test("the settings owner validates registered values through its existing SetValue", async t =>
{
    const owner = register("libraryOwnerTyped", 2);
    const library = await start(t);
    assert.throws(() => library.blue.settings.SetValue("libraryOwnerTyped", "bad"), TypeError);
    assert.equal(owner.value, 2);
});
