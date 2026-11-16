import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterLibraryManager } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import "../../support/frameLoop.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const LIMITS = "res:/graphics/character/global/facesetup/scultpinglimits/";
const HEAD = "synthetic_bloodline";

/** Installs indexed character files with a head dependency and a deliberately duplicated sculpt key. */
function fixture(t)
{
    const files = new Map([
        [ ROOT + "head/" + HEAD + "/metadata.yaml", "!!python/object:paperDoll.AvatarPartMetaData\ndependantModifiers: [archetypes/testshape]\n" ],
        [ LIMITS + HEAD + "_female_blendshape_limits.yaml", "gender: female\nhead: synthetic_bloodline\nlimits:\n  TestShape: [0, 0.25]\n  TestShape: [0, 0.75]\n" ],
        [ LIMITS + "default_blendshape_limits.yaml", "gender: female\nhead: default\nlimits:\n  DefaultShape: [-1, 1]\n" ],
        [ LIMITS + "custom.yaml", "gender: female\nhead: custom\nlimits:\n  CustomShape: [0, 0.5]\n" ]
    ]);
    const cache = new RemoteFileCache();
    cache.AddFileIndex([...files.keys()].map((path, i) => `${path},synthetic/${i},checksum,1`).join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => new TextEncoder().encode(files.get(path)) } });
    const library = new CjsCharacterLibraryManager();
    const previous = installBlueServices({ paths, resMan, characterLibrary: library }, false);
    library.Initialize({ resMan });
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    return library;
}

test("sculpt limits use the resolved head and the character reader's last duplicate", async t =>
{
    const library = fixture(t);
    const record = await library.FetchSculptingLimits("female", "archetypes/testshape");
    assert.equal(record._pdpID, LIMITS + HEAD + "_female_blendshape_limits.yaml");
    assert.deepEqual(record.limits.map(value => [value.name, value.min, value.max]), [["TestShape", 0, 0.75]]);
    record.limits[0].max = 42;
    assert.equal((await library.FetchSculptingLimits("female", "archetypes/testshape")).limits[0].max, 0.75);
    assert.equal((await library.FetchSculptingLimits("female", "archetypes/absent"))._pdpID, LIMITS + "default_blendshape_limits.yaml");
});

test("sculpt-limit configuration overrides selection and a missing candidate uses its configured default", async t =>
{
    const library = fixture(t);
    await library.FetchSculptingLimits("female", "archetypes/testshape");
    const installed = library.GetLibrary();
    installed.generic.sculptingLimitsPattern = LIMITS + "custom.yaml";
    installed.generic.sculptingLimitsDefault = LIMITS + "custom.yaml";
    library.InstallLibrary(installed);
    assert.equal((await library.FetchSculptingLimits("female", "archetypes/testshape"))._pdpID, LIMITS + "custom.yaml");
    installed.generic.sculptingLimitsPattern = LIMITS + "missing_{head}_{sex}.yaml";
    library.InstallLibrary(installed);
    assert.equal((await library.FetchSculptingLimits("female", "archetypes/testshape"))._pdpID, LIMITS + "custom.yaml");
});
