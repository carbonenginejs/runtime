// The difference build on real content: an avatar built from a plan, then the plan changed by taking its hair off and
// putting it back (`CjsAvatarLibFactory.BuildDifference`). Only the slots the plans differ in change: the drawn slot
// stays until the update is in (`CjsAvatarDoll.CommitUpdate`), a slot the plans agree on is the same object after, a
// slot the new plan lacks goes, and the doll keeps the plan it draws as its build. Headless and GPU-free; skipped without
// tools-core's service, as the factory test is.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    CjsAvatarLibData, CjsAvatarLibDataPart, CjsAvatarLibFactory, CjsAvatarModifier, CjsAvatarPartData, CjsAvatarPlan
} from "../../../npm/dist/character/avatar/library/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../../npm/dist/blue/exposure/consts/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

/**
 * Each sex's content below its paper doll root: the body model its skeleton facts come from, its carriers by part
 * type, and the boots and hair it wears. Both hair styles author their hair-shader areas opaque; the female's also has
 * a BRDF area in the body region.
 */
const SEXES = {
    female: {
        body: "basenude/basenude.black",
        carriers: { topinner: "topinner/torso_nude/torso_nude.black", bottominner: "bottominner/legs_nude/legs_nude.black", hands: "hands/hands_nude/hands_nude.black", feet: "feet/feet_nude/feet_nude.black" },
        boots: [ "bootsaf01", "feet/bootsaf01/bootsaf01.black" ],
        hair: [ "hair_braidedbun_01", "hair/hair_braidedbun_01/hair_braidedbun_01_lod0.black" ]
    },
    male: {
        body: "topinner/torso_nude/torso_nude.black",
        carriers: { topinner: "topinner/torso_nude/torso_nude.black", bottominner: "bottominner/legs_nude/legs_nude.black", hands: "hands/hands_nude/hands_nude.black", feet: "feet/feet_nude/feet_nude.black" },
        boots: [ "bootsam01", "feet/bootsam01/bootsam01.black" ],
        hair: [ "hair_cornrows_01", "hair/hair_cornrows_01/hair_cornrows_01.black" ]
    }
};

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
}

/** A shipped model, read without initializing. */
async function Model(sex, path)
{
    const model = await blue.resMan.LoadObject("res:/graphics/character/" + sex + "/paperdoll/" + path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    assert.ok(model, sex + " " + path + " loads");
    return model;
}

/** A part of a part type, with its model and dependants. */
function Part(name, category, model, dependants = [])
{
    const part = new CjsAvatarLibDataPart();
    part.name = name;
    part.category = category;
    part.model = model;
    part.dependants = dependants;
    return part;
}

/** The default document, with each sex's carrier part types, skeleton facts and parts added. */
async function Library()
{
    const data = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" });
    for (const [ sex, content ] of Object.entries(SEXES))
    {
        const sexData = data[sex], body = await Model(sex, content.body);
        sexData.skeletonResFilePath = "res:/graphics/character/" + sex + "/skeleton/masterskeleton" + sex + ".gr2";
        sexData.skeletonName = body.skeletonName;
        sexData.skinScale = Array.from(body.skinScale);
        sexData.eyeWetEffect = new Tr2Effect();
        sexData.eyeWetEffect.name = "eyeWetBorrowed";
        sexData.eyeWetEffect.effectFilePath = "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdf.fx";

        const carriers = [];
        for (const [ category, path ] of Object.entries(content.carriers))
        {
            const name = path.split("/")[1];
            carriers.push(name);
            sexData.parts.push(Part(name, category, await Model(sex, path)));
        }
        const brow = Part("browbase_cd", "accessories/browbase", await Model(sex, "accessories/browbase/cd/cd.black"));
        brow.partPath = "accessories/browbase/cd";
        sexData.parts.push(brow);
        const eyebrows = Part("eyebrows_01", "eyebrows", null);
        eyebrows.partPath = "makeup/eyebrows/eyebrows_01";
        sexData.parts.push(eyebrows);
        sexData.parts.push(Part("cdshape", "archetype", await Model(sex, "head/head_generic/head_generic.black"), [ ...carriers, "browbase_cd" ]));
        sexData.parts.push(Part(content.boots[0], "feet", await Model(sex, content.boots[1])));
        sexData.parts.push(Part(content.hair[0], "hair", await Model(sex, content.hair[1])));
    }
    return data;
}

/** A sex's part list: the archetype, the boots and the hair. */
function Recipe(sex)
{
    return CjsAvatarPartData.from({
        sex,
        parts: [
            { category: "archetype", name: "cdshape" },
            { category: "eyebrows", name: "eyebrows_01" },
            { category: "feet", name: SEXES[sex].boots[0] },
            { category: "hair", name: SEXES[sex].hair[0] }
        ]
    }, { source: "json" });
}


/** Puts a difference's update in, as the avatar does once its slots are good. */
function PutIn(doll)
{
    if (doll.IsUpdatePending()) doll.CommitUpdate();
}

test("a difference changes only the slots the plans differ in, behind the drawn ones, and the doll keeps the new plan", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(await Library()), true);
    const sex = "female", full = factory.CreatePlan(Recipe(sex));
    const avatar = factory.BuildFromPlan(full), doll = avatar._front;
    const feet = doll.GetSlot("feet"), hair = doll.GetSlot("hair");
    assert.ok(hair !== null && feet !== null);

    // Hair off: its slot goes; the boots' slot is the same object; the doll keeps the plan.
    const bare = factory.CreatePlan(CjsAvatarPartData.from({ sex, parts: [ { category: "archetype", name: "cdshape" }, { category: "feet", name: SEXES[sex].boots[0] } ] }, { source: "json" }));
    assert.ok(CjsAvatarPlan.compare(full, bare).includes("hair"));
    factory.BuildDifference(avatar, bare);
    PutIn(doll);
    assert.equal(doll.GetSlot("hair"), null);
    assert.equal(doll.GetSlot("feet"), feet, "an unchanged slot is the same object");
    assert.equal(doll.build, bare);
    assert.equal(doll.model.GetMeshes().some(mesh => hair.built.includes(mesh)), false, "the hair's meshes left the model");

    // Hair back: a new slot built beside the drawn doll, put in once the update is in.
    factory.BuildDifference(avatar, full);
    assert.equal(doll.GetSlot("hair"), null, "the drawn doll has no hair until the update is in");
    assert.notEqual(doll.GetUpdateSlot("hair"), null, "the new hair slot waits pending");
    PutIn(doll);
    assert.notEqual(doll.GetSlot("hair"), null);
    assert.notEqual(doll.GetSlot("hair"), hair, "a new slot, not the old one");
    assert.equal(doll.GetSlot("feet"), feet);
    assert.equal(doll.build, full);
});

/** The doll's source slots that are no morph bake yet: each named after its own geometry's path, raw and pending. */
function RawSources(doll)
{
    return doll.GetUpdateSlotNames().filter(name => doll.GetMorphBake(name) === null && doll.GetUpdateSlot(name).GetGeometryByPath(name) !== null);
}

test("a difference superseded before it is in leaves no source slot it set up", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(await Library()), true);
    const sex = "female", full = factory.CreatePlan(Recipe(sex));
    const bare = factory.CreatePlan(CjsAvatarPartData.from({ sex, parts: [ { category: "archetype", name: "cdshape" }, { category: "eyebrows", name: "eyebrows_01" }, { category: "feet", name: SEXES[sex].boots[0] } ] }, { source: "json" }));
    const avatar = factory.BuildFromPlan(bare), doll = avatar._front;

    // Hair on: its Granny file gets a raw source slot, pending with the update.
    factory.BuildDifference(avatar, full);
    const raw = RawSources(doll);
    assert.ok(raw.length > 0, "the hair's source waits pending");

    // Hair off again before that update is in: the first update's commit never runs, so its source goes now.
    factory.BuildDifference(avatar, bare);
    assert.deepEqual(RawSources(doll), [], "no source slot of the superseded update is left");
    PutIn(doll);
    for (let i = 0; i < raw.length; i++) assert.equal(doll.GetSlot(raw[i]), null, raw[i] + " is not drawn");
    assert.equal(doll.build, bare);
});

test("a modifier edits the avatar's part data and builds each edit's difference; a scale is written with no build", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(await Library()), true);
    const sex = "female", partData = Recipe(sex), avatar = factory.BuildFromPartData(partData), doll = avatar._front;
    // The door's half: the library is installed already, so there is nothing to fetch.
    const installs = [], door = { factory, EnsurePartData: async data => installs.push(data) };
    const modifier = new CjsAvatarModifier();
    modifier.Create(avatar, door);
    const feet = doll.GetSlot("feet"), hair = partData.GetPart("hair");

    assert.equal(await modifier.RemovePart("hair"), true);
    PutIn(doll);
    assert.deepEqual(installs, [ partData ], "the door installed the edited part data first");
    assert.equal(partData.GetPart("hair"), null);
    assert.equal(doll.GetSlot("hair"), null);
    assert.equal(doll.GetSlot("feet"), feet);
    assert.equal(await modifier.RemovePart("hair"), false, "nothing worn of that type: nothing changes");

    assert.equal(await modifier.SetPart(hair), true);
    PutIn(doll);
    assert.notEqual(doll.GetSlot("hair"), null);
    assert.equal(doll.build.slots.get("hair").part.name, SEXES[sex].hair[0]);

    modifier.SetScale(1.25);
    assert.equal(partData.scale, 1.25);
    assert.equal(doll.IsUpdatePending(), false, "a scale builds nothing");
});

