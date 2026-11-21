// The catalogue's index, decode and resource routes (review of the catalogue and factory, fix wave B): texels and Granny
// State graphs load as resMan resources on ex "raw" (Carbon's `GetResource(path, "raw")`, `Tr2Sprite2dPickingMask.cpp:29`,
// `Tr2GStateAnimation.cpp:206`), not as bytes the catalogue decodes itself; a `.type` name two options share is told
// apart; metadata paths and `.type` facts decode lower-case once; `SetData` resets the index and takes out the object
// builders it registered; a failed load is not kept; and `LoadRecords` loads every item only of a `.type` part type.
//
// Game files are never committed (org rule). The real-content tests read through tools-core's service and skip when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarDataMgr, CjsAvatarDataPartType, CjsAvatarDefinition, CjsAvatarFactory, CjsAvatarPart, CjsAvatarRules,
    CjsCharacterTextureRoles
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2GrannyStateRes, Tr2ImageRes } from "../../../npm/dist/resource/index.js";
import { Cutout } from "../../../npm/dist/global/imageio/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import "../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

let lines = null;

/**
 * Installs Blue's services reading the character content from tools-core, with no character library, for one test;
 * they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>}
 */
async function Content(t)
{
    lines ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(lines.join("\n"));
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
    return resMan;
}

/** A catalogue with the shipped data, changed first by `change` when given. */
function Catalogue(change = null)
{
    const data = CjsAvatarDataMgr.shippedData();
    if (change !== null) change(data);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    return mgr;
}

test("metadata paths, morph targets and .type facts decode lower-case", () =>
{
    const part = CjsAvatarDataMgr.decodeModifier({ path: "accessories/masks/mask_big_F", weight: null }, "utilityshapes");
    assert.deepEqual(part, { path: "accessories/masks/mask_big_f", weight: null, utility: false, modifierPath: null, targetName: "" });

    const shape = CjsAvatarDataMgr.decodeModifier({ path: "UtilityShapes/PinchTuckShape", weight: 0.5 }, "utilityshapes");
    assert.deepEqual(shape, { path: "utilityshapes/pinchtuckshape", weight: 0.5, utility: true, modifierPath: "utilityshapes/pinchtuckshape", targetName: "pinchtuckshape" });

    const record = { _pdpID: "res:/x/tattoo/a/types/a.type", partPath: "tattoo/head/TattooA", variation: "V1", colorVariant: "Default_A" };
    assert.deepEqual(CjsAvatarDataMgr.decodeType(record), { path: record._pdpID, part: "tattoo/head/tattooa", variation: "v1", colorVariant: "default_a", record });
});

test("an option whose metadata holds an entry no rule reads throws out of the rules, not logged and dropped", () =>
{
    const definition = new CjsAvatarDefinition();
    definition.sex = "female";
    definition.SetPart("hair", CjsGraph.from(CjsAvatarPart, { enabled: true, option: "h" }));
    const partType = Object.assign(new CjsAvatarDataPartType(), { name: "hair", partCategory: "hair", category: "hair" });
    const metadata = CjsAvatarDataMgr.decodePartMetadata({ _pdpID: "r/hair/h/metadata.yaml", dependantModifiers: [],
        occludesModifiers: [ { path: "utilityshapes/../bad", weight: null } ] }, "utilityshapes");
    const data = {
        partTypes: new Map([ [ "hair", partType ] ]),
        options: new Map([ [ "hair", { path: "hair/h", part: "hair/h", base: "r/hair/h", variation: "", colorVariant: "" } ] ]),
        metadata: new Map([ [ "r/hair/h", metadata ] ]), carriers: []
    };
    assert.throws(() => CjsAvatarRules.readState(definition, data, "r/"), /No paper doll rule for the occludesModifiers entry utilityshapes\/\.\.\/bad/u);
});

test("texels and graphs load as resMan's resources on ex raw: Tr2ImageRes with its cutout, Tr2GrannyStateRes", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const resMan = await Content(t), mgr = Catalogue(), generic = mgr.GetGenericData();

    // The sculpt zone maps: held as the image resources resMan made, sampled while good.
    assert.equal(await mgr.LoadSculptZoneData(), true);
    for (const map of generic.sculptZoneMaps)
    {
        const image = CjsGraph.cast(resMan.Lookup(map.zoneMap, { ex: "raw" }), Tr2ImageRes);
        assert.notEqual(image, null, map.zoneMap + " is resMan's Tr2ImageRes");
        assert.equal(image.IsGood(), true);
        assert.equal(mgr._sculptZoneData.get(map.zoneMap), image, "the catalogue holds the resource, not its texels");
        assert.equal(mgr.GetSculptZoneData(map.name, 2, 2), mgr.GetSculptZoneData(map.name, 1, 1), "clamped to the map");
    }

    // A colour-area read: the zone map's image resource, its cutout kept beside its bitmap.
    const zones = mgr.GetEyelashData("female").maps.zones;
    assert.equal(await mgr.LoadColorAreaData([ zones ]), true);
    const zone = CjsGraph.cast(resMan.Lookup(zones, { ex: "raw" }), Tr2ImageRes);
    assert.notEqual(zone, null, zones + " is resMan's Tr2ImageRes");
    assert.ok(CjsGraph.cast(zone.cutout, Cutout) !== null && zone.cutout.width > 0 && zone.cutout.height > 0);
    assert.ok(mgr.GetColorAreaData(zones).length > 0);

    // The animation graphs: resMan's Granny State resources, good.
    assert.equal(await mgr.LoadAnimationData("female"), true);
    for (const path of new Set(generic.animationLayers.filter(row => row.sex === "female").map(row => row.graph)))
    {
        const graph = CjsGraph.cast(resMan.GetResource(path, { ex: "raw" }), Tr2GrannyStateRes);
        assert.notEqual(graph, null, path + " is a Tr2GrannyStateRes");
        assert.equal(graph.IsGood(), true, path);
        assert.notEqual(graph.GetStateMachine(), null);
    }
});

test("a .type name several options share is told apart by its path; choosing the second reads the second", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    // The piercings repeat type names across folders (stud02 in five, ring04 in two); earsLow lists them here.
    const mgr = Catalogue(data => { data.partType.find(row => row.name === "earsLow").category = "accessories/piercings"; });
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const root = mgr.GetGenericData().sexes.find(value => value.name === "female").root;

    await mgr.LoadPartData(mgr.ListPartNames("female", "earsLow"));
    const names = mgr.GetOptionData("female", "earsLow").map(option => option.name);
    assert.equal(new Set(names).size, names.length, "every option's name is unique");
    assert.deepEqual(names.filter(name => name.endsWith("stud02")), [ "earring01/stud02", "earring02/stud02", "ring06/stud02", "stud02/stud02", "stud07/stud02" ]);
    assert.deepEqual(names.filter(name => name.endsWith("ring04")), [ "pin01/ring04", "ring04/ring04" ]);
    assert.ok(names.includes("earring03"), "a name no other type shares stays the name");
    // The bare name is no option. Whether a path-named one is offered is `requiresModel`'s: these `.type`s name a part
    // folder the build does not ship (`accessories/earslow/stud02`), so none is offered.
    assert.equal(mgr.HasOptionData("female", "earsLow", "stud02"), false);
    assert.equal(mgr.GetOptionFolderData("female", "earsLow", "earring01/stud02", "", "").path, "accessories/piercings/earring01");
    assert.equal(mgr.GetOptionFolderData("female", "earsLow", "earring02/stud02", "", "").path, "accessories/piercings/earring02");

    // Choosing the second reads the second's item: its folder, its palette and its maps.
    const definition = factory.ReadDefault("female");
    definition.SetPart("earsLow", CjsGraph.from(CjsAvatarPart, { enabled: true, option: "earring02/stud02" }));
    await factory.LoadRecords(definition);
    const options = factory._GetOptionFolders(definition), generic = mgr.GetGenericData();
    const read = factory._ReadPartSource(definition, "earsLow", generic, options, null);
    const item = root + "accessories/piercings/earring02";
    assert.equal(read.option, item);
    assert.ok(read.source.palettes.palettes.length > 0 && read.source.palettes.palettes.every(palette => palette.path.startsWith(item + "/")), "its palettes");
    assert.ok(read.source.palettes.palette.startsWith(item + "/"), "its palette is taken");

    // Its accessory maps (rule `accessory`): named for accessories, else, while the setting is on, with no region.
    const roles = read.source.maps.roles;
    assert.ok(roles.length > 0 && roles.every(role => role.path.startsWith(item + "/")), "its maps");
    assert.ok(roles.some(role => role.path === item + "/colorize_acc_l.png" && role.suffix === "l"));
    assert.ok(roles.some(role => role.path === item + "/normal_n.png" && role.suffix === "n"), "the fallback stands in for a normal map");
    const fallback = CjsCharacterTextureRoles.characterAccessoryMapFallback;
    t.after(() => { CjsCharacterTextureRoles.characterAccessoryMapFallback = fallback; });
    CjsCharacterTextureRoles.characterAccessoryMapFallback = false;
    const named = mgr.GetPartMapData(read.partName, read.option, read.variation).roles;
    assert.ok(named.length > 0 && !named.some(role => role.path === item + "/normal_n.png"), "no fallback while the setting is off");
});

test("SetData resets the index and takes out the object builders it registered; another catalogue's stay", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const resMan = await Content(t), before = resMan.GetObjectLoader("type");

    const first = Catalogue();
    first.ListPartNames("female", "hair");
    const builder = resMan.GetObjectLoader("type");
    assert.ok(typeof builder === "function" && builder !== before, "indexing registers the builders");
    assert.ok(await first.LoadPartData([ first.ListPartNames("female", "hair")[0] ]), "and they build the records");

    assert.equal(first.SetData(CjsAvatarDataMgr.shippedData()), true);
    assert.equal(first._sourceKinds, null, "the index goes");
    assert.equal(resMan.GetObjectLoader("type"), before, "and its builders, giving back what they displaced");
    assert.equal(first.ListPartNames("female", "hair").length > 0, true, "the next door indexes again");
    assert.equal(typeof resMan.GetObjectLoader("type"), "function", "and registers again");

    // A later catalogue's registration is not taken out by the first's SetData.
    const second = Catalogue();
    second.ListPartNames("female", "hair");
    const theirs = resMan.GetObjectLoader("type");
    first.SetData(CjsAvatarDataMgr.shippedData());
    assert.equal(resMan.GetObjectLoader("type"), theirs);
});

test("a load that fails is not kept: the next request reads it again", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const resMan = await Content(t), mgr = Catalogue();
    const missing = "res:/graphics/character/female/paperdoll/no/such/map.png", model = "res:/graphics/character/female/paperdoll/no/such/model.black";

    const fetch = t.mock.method(resMan, "FetchResource");
    assert.equal(await mgr.LoadColorAreaData([ missing ]), false);
    assert.equal(await mgr.LoadColorAreaData([ missing ]), false);
    assert.equal(fetch.mock.calls.filter(call => call.arguments[0] === missing).length, 2, "read again");
    assert.equal(mgr.GetColorAreaData(missing), null);

    // resMan answers null for a model it cannot read, and logs it.
    const load = t.mock.method(resMan, "LoadObject", async () => null);
    assert.equal(await mgr.LoadModelData([ model ]), false);
    assert.equal(await mgr.LoadModelData([ model ]), false);
    assert.equal(load.mock.calls.length, 2, "read again");
    assert.equal(mgr.HasModelData(model), false);
    assert.equal(mgr._modelData.has(model), false, "no failure is kept");
});

test("LoadRecords loads every item only of a part type whose options are .types", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    const mgr = Catalogue(), factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const definition = factory.ReadDefault("female");
    assert.equal(await factory.LoadRecords(definition), true);

    // eyes lists .types: every item; bottomUnderwear lists folders: the chosen one.
    assert.equal(mgr.GetPartTypeData("eyes").options, CjsAvatarDataPartType.Options.type);
    assert.ok(mgr.ListPartNames("female", "eyes").every(name => mgr.HasPartData(name)));
    assert.equal(mgr.GetPartTypeData("bottomUnderwear").options, CjsAvatarDataPartType.Options.folder);
    const chosen = mgr.GetOptionFolderData("female", "bottomUnderwear", definition.GetPart("bottomUnderwear").option, "", "").base;
    const items = mgr.ListPartNames("female", "bottomUnderwear");
    assert.ok(items.length > 1 && mgr.HasPartData(chosen));
    assert.deepEqual(items.filter(name => name !== chosen && mgr.HasPartData(name)), [], "no other item is read");
});
