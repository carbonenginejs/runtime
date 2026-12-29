// The character door (`CjsLibraryCharacter`) in each data supply mode, each with the others unavailable: the builder
// reading the shipped content over the network, a document handed in, a host's provider object, and the builder
// reading through resMan's local reader. In each the door installs what a female part list (an archetype, boots, a
// hair style) needs, the factory plans it, and the door builds the avatar.
//
// Headless and GPU-free. Game files are never committed (org rule): the test reads through tools-core's service and
// skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import assert from "node:assert/strict";
import test from "node:test";
import defaults from "../../../src/character/avatar/library/defaults/defaultLibrary.json" with { type: "json" };
import "../../support/ioHandlers.js";
import { GrannyDeprecationLevel, TriGrannyRes } from "../../../npm/dist/trinity/resources/index.js";
import { Tr2Effect, Tr2Mesh } from "../../../npm/dist/trinity/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import {
    CjsAvatarLibBuilder, CjsAvatarLibData, CjsAvatarLibDataColorSet, CjsAvatarLibDataPart, CjsAvatarLibDataSex,
    CjsAvatarPartData, CjsLibraryCharacter
} from "../../../npm/dist/character/avatar/library/index.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const skip = resources.skip ?? false;
const remotePaths = blue.paths;

/** The part list every mode builds. */
const RECIPE = [ [ "archetype", "cdshape" ], [ "feet", "bootsaf01_amarr" ], [ "hair", "hair_bob_02" ] ];

/** The parts a lazy door installs for it: the list's, the archetype's dependants and each mesh dependant's versions. */
const INSTALLED = [
    "cdshape", "bootsaf01_amarr", "hair_bob_02", "torso_nude", "legs_nude", "hands_nude", "feet_nude", "accessories/browbase/cd",
    "dependants/sleevesupper/standard", "dependants/sleeveslower/standard"
];

/** @returns {CjsAvatarPartData} A new part list. */
function Recipe()
{
    return CjsAvatarPartData.from({ sex: "female", parts: RECIPE.map(row => ({ category: row[0], name: row[1] })) }, { source: "json" });
}

/** @returns {object} A record's values as JSON gives them. */
function Values(record)
{
    return JSON.parse(JSON.stringify(record.GetValues({ skipGUIDs: true })));
}

/**
 * Installs Blue's services for one test, put back after it: the paths service given, and a resource manager reading
 * through the source given, or through the paths service when there is none. Models, meshes and effects are not
 * initialized, so the test reads only library data.
 * @param {import("node:test").TestContext} t The test.
 * @param {BluePaths} paths The paths service.
 * @param {object|null} source The resource manager's source.
 */
function Install(t, paths, source)
{
    const previous = { paths: blue.paths, resMan: blue.resMan };
    const level = blue.settings.GetValue("grannyDeprecationLevel");
    const resMan = new BlueResMan(source === null ? { autoPurgePolicy: false } : { autoPurgePolicy: false, source });
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        blue.settings.SetValue("grannyDeprecationLevel", level);
        resMan.Clear();
        Object.assign(blue, previous);
    });
    blue.settings.SetValue("grannyDeprecationLevel", GrannyDeprecationLevel.DO_NOTHING);
    resMan.RegisterExtension("gr2raw", TriGrannyRes);
    CjsAvatarLibBuilder.registerObjectBuilders(resMan);
    for (const type of [ Tr2SkinnedModel, Tr2Mesh, Tr2Effect ]) t.mock.method(type.prototype, "Initialize", () => true);
}

/** A source that is not there: any read fails the test. */
const NO_SOURCE = { Read: path => { throw new Error("no source may be read: " + path); } };

/** @returns {BluePaths} A paths service with nothing registered. */
function NoPaths()
{
    return new BluePaths();
}

let recording = null;

/**
 * What a lazy door over the builder reads for the part list, made once: each provider answer as values, and the bytes
 * of each file resMan read. The other modes are fed from it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<object>} The answers and the files.
 */
async function Recording(t)
{
    if (recording !== null) return recording;

    const files = new Map();
    Install(t, remotePaths, { Read: async path => { const bytes = await resources.Read(path); files.set(path, bytes); return bytes; } });
    const builder = new CjsAvatarLibBuilder();
    const answers = { sexes: {}, listings: new Map(), parts: new Map(), colorSets: new Map() };
    const door = new CjsLibraryCharacter();
    door.provider = {
        async ListParts(sex, partType)
        {
            const names = await builder.ListParts(sex, partType);
            answers.listings.set(sex + "|" + partType, names);
            return names;
        },
        async BuildSex(sex)
        {
            const row = await builder.BuildSex(sex);
            answers.sexes[sex] = Values(row);
            return row;
        },
        async BuildPart(sex, partType, name)
        {
            const part = await builder.BuildPart(sex, partType, name);
            if (part !== null) answers.parts.set(sex + "|" + partType + "|" + name, Values(part));
            return part;
        },
        async BuildColorSet(name)
        {
            const colorSet = await builder.BuildColorSet(name);
            if (colorSet !== null) answers.colorSets.set(name, Values(colorSet));
            return colorSet;
        }
    };
    await door.EnsurePartData(Recipe());
    recording = { answers, files };
    return recording;
}

/**
 * The recorded answers as one document: the default document with the recorded sexes, parts and colour sets.
 * @param {object} answers The recorded answers.
 * @returns {object} The document's values.
 */
function DocumentValues(answers)
{
    const values = structuredClone(defaults);
    values.female = structuredClone(answers.sexes.female);
    values.male = structuredClone(answers.sexes.male);
    for (const [ key, part ] of answers.parts) if (key.startsWith("female|")) values.female.parts.push(structuredClone(part));
    for (const colorSet of answers.colorSets.values()) values.colorSets.push(structuredClone(colorSet));
    return values;
}

/**
 * Checks a door against the part list: the factory plans it, and the door builds an avatar holding the list and its
 * plan.
 * @param {CjsLibraryCharacter} door The door.
 * @param {boolean} lazy Whether the door installed only what the list needs.
 */
async function Check(door, lazy)
{
    const recipe = Recipe();
    const avatar = await door.BuildFromPartData(recipe);
    assert.notEqual(avatar, null, "the part list builds");
    assert.equal(avatar.partData, recipe);
    const plan = door.factory.CreatePlan(recipe);
    assert.notEqual(plan, null);
    for (const slot of [ "archetype", "feet", "hair", "topinner", "bottominner", "hands" ])
    {
        assert.ok(plan.slots.has(slot), slot + " is planned");
    }
    assert.equal(plan.slots.get("feet").part.name, "bootsaf01_amarr", "the boots take the feet slot");

    // The doll draws the debug rows of the generic it was built from, and its sole bones are the rows the avatar's
    // sole reads.
    const doll = avatar.GetFrontDoll();
    assert.equal(doll._debugGeneric, door.factory.dataMgr.GetGenericData());
    assert.deepEqual(doll.soleBones.map(row => row.name), [ "Hips", "LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase" ]);
    doll.soleLift = 0.02;
    doll.solePitch = 10;
    avatar._ApplySole(doll);
    assert.equal(avatar._soleLift, 0.02);

    const parts = door.factory.dataMgr.GetSexData("female").parts;
    for (const name of INSTALLED) assert.ok(parts.has(name), name + " is installed");
    for (const path of [ "dependants/drape/standard", "dependants/tuck/basic" ])
    {
        const versions = [ ...parts.values() ].filter(part => part.partPath === path).map(part => part.version);
        assert.ok(versions.includes(0), path + " is installed");
    }
    if (lazy) for (const name of parts.keys()) assert.ok(INSTALLED.includes(name) || name.startsWith("dependants/drape/") || name.startsWith("dependants/tuck/"), name + " is needed");
    for (const name of parts.get("hair_bob_02").colorSets) assert.ok(door.factory.dataMgr.HasColorSetData(name), name + " is installed");
}

test("the builder reading the content over the network", { skip, timeout: 300000 }, async t =>
{
    Install(t, remotePaths, null);
    const door = new CjsLibraryCharacter();
    await Check(door, true);
});

test("a document handed in, with no provider, paths or source", { skip, timeout: 300000 }, async t =>
{
    const { answers } = await Recording(t);
    Install(t, NoPaths(), NO_SOURCE);
    const door = new CjsLibraryCharacter();
    door.provider = null;
    assert.equal(await door.SetDocument(DocumentValues(answers)), true);
    await Check(door, false);
});

test("a host's provider, lazy and full, with no paths or source", { skip, timeout: 300000 }, async t =>
{
    const { answers } = await Recording(t);
    Install(t, NoPaths(), NO_SOURCE);
    const calls = [];
    const provider = {
        async ListParts(sex, partType) { calls.push("ListParts"); return answers.listings.get(sex + "|" + partType) ?? []; },
        async BuildSex(sex) { calls.push("BuildSex"); return CjsAvatarLibDataSex.from(structuredClone(answers.sexes[sex]), { source: "json", skipInitialize: true }); },
        async BuildPart(sex, partType, name)
        {
            calls.push("BuildPart");
            const values = answers.parts.get(sex + "|" + partType + "|" + name);
            return values === undefined ? null : CjsAvatarLibDataPart.from(structuredClone(values), { source: "json", skipInitialize: true });
        },
        async BuildColorSet(name)
        {
            calls.push("BuildColorSet");
            const values = answers.colorSets.get(name);
            return values === undefined ? null : CjsAvatarLibDataColorSet.from(structuredClone(values), { source: "json", skipInitialize: true });
        },
        async Build(sex)
        {
            calls.push("Build");
            const values = DocumentValues(answers);
            if (sex !== "female") values.female.parts = [];
            return CjsAvatarLibData.from(values, { source: "json", skipInitialize: true });
        }
    };

    const lazy = new CjsLibraryCharacter();
    lazy.provider = provider;
    await Promise.all([ lazy.LoadData(), lazy.LoadData() ]);
    assert.equal(calls.filter(call => call === "BuildSex").length, 2, "one load, each sex once");
    await Check(lazy, true);
    calls.length = 0;
    await lazy.EnsurePartData(Recipe());
    assert.deepEqual(calls, [], "an installed part list reads nothing");

    calls.length = 0;
    const full = new CjsLibraryCharacter();
    full.lazyData = false;
    full.provider = provider;
    await Check(full, false);
    assert.deepEqual(calls, [ "Build", "Build" ], "full mode reads the two documents and nothing else");
});

test("the builder reading through resMan's local reader, with no network", { skip, timeout: 300000 }, async t =>
{
    const { files } = await Recording(t);
    const base = (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache({ fetch: url => { throw new Error("no network: " + url); } });
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    Install(t, paths, { Read: async path => files.get(path) ?? null });
    const door = new CjsLibraryCharacter();
    await Check(door, true);
});
