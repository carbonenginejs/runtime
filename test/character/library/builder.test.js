// The directory service lists the shipped paths. Only the local file system supplies bytes to LoadObject.
import assert from "node:assert/strict";
import test from "node:test";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import defaults from "../../../src/character/avatar/library/defaults/defaultLibrary.json" with { type: "json" };
import { isDeepStrictEqual } from "node:util";
import "../../support/ioHandlers.js";
import { GrannyDeprecationLevel, TriGrannyRes } from "../../../npm/dist/trinity/resources/index.js";
import { Tr2Effect, Tr2Mesh } from "../../../npm/dist/trinity/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import {
    CjsAvatarLibBuilder, CjsAvatarLibData, CjsAvatarLibDataMgr
} from "../../../npm/dist/character/avatar/library/index.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { localFileSystem } from "../../support/localFileSystem.js";

const base = "res:/graphics/character/female/paperdoll/";
const resources = await clientResources();

/**
 * Supply only authored models and text records locally. The index also lists raw geometry and textures.
 * @returns {Promise<Map<string,Uint8Array>>} The available source bytes.
 */
async function localRecords()
{
    const files = new Map();
    const names = [ ".black", ".type", ".color", "/metadata.yaml", ".gr2" ].flatMap(ext => resources.Paths(ext))
        .filter(path =>
        {
            if (/unique\/characterselect\/deteis(fe)?maleclothing\/unique\.black$/u.test(path)) return true;
            if (/\/male\/paperdoll\/(topinner\/torso_nude\/torso_nude|head\/head_generic\/head_generic)\.black$/u.test(path)) return true;
            if (!path.startsWith(base) || /_lod\d+\./u.test(path)) return false;
            const rel = path.slice(base.length);
            if (path.endsWith(".gr2") && !/^(feet|topinner|bottominner|hands|dependants)\//u.test(rel)) return false;
            return /^(basenude|archetypes|head|feet|hair|topinner\/torso_nude|bottominner\/legs_nude|hands\/hands_nude|accessories\/browbase|dependants\/(sleevesupper|sleeveslower|drape|tuck|collar|hood|bootmasks))\//u.test(rel);
        });
    for (let i = 0; i < names.length; i += 24)
    {
        await Promise.all(names.slice(i, i + 24).map(async path => files.set(path, await resources.Read(path))));
    }
    return files;
}

/**
 * Expected records for the four distinct source layouts.
 * @param {string[]} hairColors Shared hair palettes in source order.
 * @returns {object[]} Part records in the form installed by the data manager.
 */
function examples(hairColors)
{
    const common = {
        colorVariant: "", variation: "", colorSets: [], numColorAreas: 0, dependants: [],
        morphTarget: "", soleLift: 0, solePitch: 0, projectedDecal: null, utilityRequests: [], utilityOcclusions: [],
        dependantUtilityRequests: [], dependantUtilityOcclusions: [], roles: [], occludes: [], meshOccludes: [],
        modifierDependants: [], meshCopies: [], version: 0
    };
    const head = base + "head/head_generic/";
    const hair = base + "hair/hair_bob_02/";
    const boot = base + "feet/bootsaf01/";
    const maps = [ "colorize_hair_l", "colorize_hair_z", "comp_hair_n", "comp_hair_s", "comp_head_d", "comp_head_n", "comp_head_s" ];
    const lash = base + "makeup/eyelashes/eyelashes_01/";
    const skin = base + "archetypes/cdshape/cd_female_";
    const items = [
        {
            ...common, name: "cdshape", category: "archetype", partPath: "archetypes/cdshape",
            geometryResFilePath: head + "head_generic.black", morphTarget: "CDShape",
            dependants: [ "torso_nude", "legs_nude", "hands_nude", "feet_nude", "accessories/browbase/cd",
                "dependants/sleevesupper/standard", "dependants/sleeveslower/standard" ],
            maps: new Map([
                [ "body_d", skin + "body_d.png" ], [ "body_n", head + "genericfembody_n.png" ],
                [ "body_s", skin + "body_s.png" ], [ "head_d", skin + "head_d.png" ],
                [ "head_n", skin + "head_n.png" ], [ "head_s", skin + "head_s.png" ],
                ...[ "d", "n", "s", "m" ].map(s => [ "support_head_" + s, head + "genericfemhead_" + s + ".png" ]),
                [ "lash_detail", lash + "colorize_head_l.png" ], [ "lash_zones", lash + "colorize_head_z.png" ],
                [ "lash_specular", lash + "comp_head_s.png" ]
            ])
        },
        {
            ...common, name: "hair_bob_02", category: "hair", partPath: "hair/hair_bob_02",
            geometryResFilePath: hair + "hair_bob_02.black", colorSets: hairColors, numColorAreas: 2,
            maps: new Map(maps.map(name => [ name.slice(name.indexOf("_") + 1), hair + name + ".png" ]))
        },
        {
            ...common, name: "bootsaf01_amarr", category: "feet", partPath: "feet/bootsaf01",
            geometryResFilePath: boot + "bootsaf01.black", colorVariant: "amarr",
            colorSets: [ "feet/bootsaf01/amarr" ], numColorAreas: 3,
            modifierDependants: [ "dependants/bootmasks/bootmasklow" ],
            utilityRequests: [ { modifierPath: "utilityshapes/pantstucklowshape", targetName: "pantstucklowshape", weight: 1 } ],
            maps: new Map([
                [ "_n", boot + "bootsaf01_n.png" ], [ "_s", boot + "bootsaf01_s.png" ],
                [ "body_l", boot + "colorize_body_l.png" ], [ "body_z", boot + "colorize_body_z.png" ],
                [ "body_m", base + "dependants/bootmasks/bootmasklow/comp_body_m.png" ]
            ])
        },
        {
            ...common, name: "feet_nude", category: "feet", partPath: "feet/feet_nude",
            geometryResFilePath: base + "feet/feet_nude/feet_nude.black", maps: new Map()
        }
    ];
    for (const item of items)
    {
        item.mapTiers = new Map();
        for (const name of item.maps.keys())
        {
            let tiers = [ "_4k", "_512" ];
            if ([ "body_m", "support_head_m", "hair_z" ].includes(name)) tiers = [ "_512" ];
            if ([ "lash_zones", "lash_specular" ].includes(name)) tiers = [];
            item.mapTiers.set(name, tiers);
        }
    }
    return items;
}

/**
 * Isolate the reader from the index. A listing can see the metadata and geometry names before local bytes arrive.
 * @param {import("node:test").TestContext} t The test.
 * @returns {CjsAvatarLibBuilder} The builder bound to the original directory service.
 */
function install(t)
{
    const previous = { paths: blue.paths, resMan: blue.resMan };
    const level = blue.settings.GetValue("grannyDeprecationLevel");
    const builder = new CjsAvatarLibBuilder();
    const resMan = new BlueResMan({ autoPurgePolicy: false });
    blue.paths = new BluePaths();
    blue.resMan = resMan;
    t.after(() =>
    {
        blue.settings.SetValue("grannyDeprecationLevel", level);
        resMan.Clear();
        Object.assign(blue, previous);
    });
    blue.settings.SetValue("grannyDeprecationLevel", GrannyDeprecationLevel.DO_NOTHING);
    resMan.RegisterExtension("gr2raw", TriGrannyRes);
    CjsAvatarLibBuilder.registerObjectBuilders(resMan);
    return builder;
}

/**
 * Assert that all authored defaults survive, apart from the measured body values and supplied items.
 * @param {CjsAvatarLibData} data The built or restored document.
 */
function checkDefaults(data)
{
    const values = JSON.parse(JSON.stringify(data.GetValues({ skipGUIDs: true })));
    assert.deepEqual(values.generic, defaults.generic);
    assert.deepEqual(values.male, defaults.male);
    for (const key of [ "name", "skeletonResFilePath", "soleBones", "headSkinMeshes", "headEyeMeshes", "headLashMeshes", "partTypes" ])
    {
        assert.deepEqual(values.female[key], defaults.female[key], key);
    }
    const parts = values.female.parts;
    assert.equal(new Set(parts.map(part => part.name)).size, parts.length);
    for (const sex of [ "female", "male" ])
    {
        const types = values[sex].partTypes;
        assert.equal(new Set(types.map(type => type.name)).size, types.length);
        const hair = types.filter(type => type.name === "hair");
        assert.equal(hair.length, 1);
        assert.equal(hair[0].areaBatches.length, 1);
        assert.equal(hair[0].areaBatches[0].effect, "^hairshader_");
        assert.equal(hair[0].areaBatches[0].drawBatchType, "TRIBATCHTYPE_TRANSPARENT");
    }
}

test("repeated builds own their default records and UpdateSex retains the authored rows", async t =>
{
    const builder = install(t);
    const cache = new RemoteFileCache();
    const path = base + "hair/scalp/types/first.type";
    cache.AddFileIndex([ path, base + "hair/scalp/comp_head_d.png" ].map((p, i) => `${p},sample/${i},checksum,1`).join("\n"));
    builder.paths = new BluePaths();
    builder.paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    blue.paths.SetLocalFileSystem(localFileSystem([], new Map([ [ path, Buffer.from("[hair/scalp, '', '']") ] ])));
    assert.deepEqual(await builder.ListParts("generic", "hair"), []);
    assert.deepEqual(await builder.ListParts("male", "hair"), []);
    const first = await builder.Build("female");
    const second = await builder.Build("female");
    checkDefaults(first);
    checkDefaults(second);
    assert.equal(second.female.parts.length, 1);
    const hair = row => row.partTypes.find(type => type.name === "hair");
    first.female.headEyeMeshes[0] = "changed";
    hair(first.female).areaBatches[0].effect = "changed";
    first.female.parts[0].name = "changed";
    first.generic.targetOrder[0].target = "changed";
    first.male.headSkinMeshes[0] = "changed";
    checkDefaults(second);
    assert.equal(second.female.parts[0].name, "first");
    checkDefaults(await builder.Build("female"));
    const seed = CjsAvatarLibData.from(structuredClone(defaults), { source: "json", skipInitialize: true });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(seed), true);
    const generic = mgr.GetGenericData();
    assert.deepEqual(generic, CjsAvatarLibDataMgr.generateGenericData(seed.generic));
    const male = mgr.GetSexData("male");
    const { parts, ...baseline } = mgr.GetSexData("female");
    assert.equal(parts.size, 0);
    assert.equal(mgr.UpdateSex("female", second.female), true);
    const { parts: received, ...installed } = mgr.GetSexData("female");
    assert.deepEqual(installed, baseline);
    assert.equal(received.size, 1);
    assert.ok(received.has("first"));
    assert.equal(mgr.GetSexData("male"), male);
    assert.equal(mgr.GetGenericData(), generic);
    for (const sex of [ "female", "male" ])
    {
        const row = mgr.GetSexData(sex);
        for (const key of [ "headSkinMeshes", "headEyeMeshes", "headLashMeshes" ])
        {
            assert.deepEqual(row[key], defaults[sex][key], key);
        }
        assert.deepEqual(row.partTypes.get("hair").areaBatches, [
            { effect: "^hairshader_", batchType: "", drawBatchType: "TRIBATCHTYPE_TRANSPARENT" }
        ]);
    }
    assert.equal(mgr.UpdateSex("female", second.female), true);
    assert.equal(mgr.GetSexData("female").parts.size, 1);
});

test("a malformed tuple does not prevent the next part from installing", async t =>
{
    const builder = install(t);
    const files = new Map([
        [ base + "hair/scalp/types/bad.type", Buffer.from("[hair/scalp, '', '', [], extra]") ],
        [ base + "hair/scalp/types/good.type", Buffer.from("[hair/scalp, '', '']") ],
        [ base + "feet/boot/types/missing.type", Buffer.from("[feet/boot, '', '']") ]
    ]);
    const index = [ ...files.keys(), base + "hair/scalp/comp_head_d.png", base + "feet/boot/boot.black" ];
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.map((path, i) => `${path},synthetic/${i},checksum,1`).join("\n"));
    builder.paths = new BluePaths();
    builder.paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    blue.paths.SetLocalFileSystem(localFileSystem([], files));
    assert.deepEqual(await builder.ListParts("female", "hair"), [ "bad", "good" ]);
    const data = await builder.Build("female");
    assert.deepEqual(Array.from(data.female.parts, part => part.name), [ "good" ]);
    assert.equal(await builder.BuildPart("female", "hair", "bad"), null);
    assert.equal(await builder.BuildPart("female", "feet", "missing"), null);
});

test("the selected dependant suppresses parts while its original folder hides meshes", async t =>
{
    const builder = install(t);
    const warnings = [];
    const sink = (channel, type, data, message) => warnings.push(String(message));
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_WARN);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    const metadata = (occludes, dependants = []) => Buffer.from([
        "!!python/object:paperDoll.AvatarPartMetaData",
        "numColorAreas: 1",
        "occludesModifiers: " + JSON.stringify(occludes),
        "dependantModifiers: " + JSON.stringify(dependants)
    ].join("\n") + "\n");
    const files = new Map([
        [ base + "feet/one/types/pair.type", Buffer.from("[feet/shared, V1, '']") ],
        [ base + "feet/two/types/pair.type", Buffer.from("[feet/shared, '', '']") ],
        [ base + "feet/shared/metadata.yaml", metadata([ "base" ]) ],
        [ base + "feet/shared/v1/metadata.yaml", metadata([ "Owner", "utilityshapes/Pinch#0.5" ],
            [ "Dependants/Example", "dependants/example", "utilityshapes/Wide###1.5" ]) ],
        [ base + "dependants/example/metadata.yaml", metadata([ "ownMesh", "OWNER" ]) ],
        [ base + "dependants/example/v1/metadata.yaml", metadata([ "Selected", "owner" ]) ]
    ]);
    const index = [ ...files.keys(), base + "feet/shared/shared_n.png", base + "feet/shared/shared_n_4k.png",
        base + "feet/shared/v1/shared_n.png", base + "feet/shared/v1/shared_n_256.dds",
        base + "feet/shared/v1/shared_n_512.png", base + "feet/shared/v1/shared_s_4k.png" ];
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.map((path, i) => path + ",test/" + i + ",checksum,1").join("\n"));
    builder.paths = new BluePaths();
    builder.paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    assert.deepEqual(await builder.ListParts("female", "feet"), [ "one/pair", "two/pair" ]);
    blue.paths.SetLocalFileSystem(localFileSystem([], files));
    const item = await builder.BuildPart("female", "feet", "one/pair");
    assert.deepEqual(item.modifierDependants, [ "dependants/example" ]);
    assert.deepEqual(item.occludes, [ "owner", "selected" ]);
    assert.deepEqual(item.meshOccludes, [ "owner", "ownmesh" ]);
    assert.equal(item.utilityRequests[0].weight, 1.5);
    assert.equal(item.utilityOcclusions[0].weight, 0.5);
    assert.equal(item.maps.length, 1);
    assert.equal(item.maps[0].resFilePath, base + "feet/shared/v1/shared_n.png");
    assert.deepEqual(item.maps[0].tiers, [ "_512" ]);
    assert.ok(warnings.some(warning => warning.includes("feet/shared/v1/shared_s.png")));
    const plain = await builder.BuildPart("female", "feet", "two/pair");
    assert.deepEqual(plain.occludes, [ "base" ]);
    assert.deepEqual(plain.maps[0].tiers, [ "_4k" ]);

    // A base-only suppression policy changes just the owner's occlusions. The selected weights survive.
    const probe = { utilityRequests: [], utilityOcclusions: [], dependantUtilityRequests: [], dependantUtilityOcclusions: [],
        partPath: "feet/shared", variation: "v1" };
    await builder._Modifiers(base, probe, { occlusionSource: "base" }, [ "feet/shared/v1", "feet/shared" ]);
    assert.deepEqual(probe.occludes, [ "base", "selected", "owner" ]);
    assert.deepEqual(probe.meshOccludes, [ "base", "ownmesh", "owner" ]);
    assert.equal(probe.utilityOcclusions[0].weight, 0.5);
});

test("the female library installs the same records from local sources and from JSON",
    { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
    const builder = install(t);

    // No files are mounted yet. The archetype name comes from its folder, even for deites.type.
    const hairColors = resources.Paths(".color").filter(path => path.startsWith(base + "hair/colors/"))
        .map(path => path.slice(base.length, -6));
    const expected = examples(hairColors);
    for (const item of expected)
    {
        const names = await builder.ListParts("female", item.category);
        assert.ok(names.includes(item.name), item.name);
    }
    assert.equal(await builder.BuildPart("female", "feet", "unknown"), null);

    const initializers = [ Tr2SkinnedModel, Tr2Mesh, Tr2Effect ].map(type => t.mock.method(type.prototype, "Initialize", () => true));
    const files = await localRecords();
    blue.paths.SetLocalFileSystem(localFileSystem([], files));
    for (const item of expected)
    {
        const part = await builder.BuildPart("female", item.category, item.name);
        assert.ok(part, item.name);
        const { model, ...record } = CjsAvatarLibDataMgr.generatePartData(part);
        assert.deepEqual(record, item);
        assert.ok(model && model.meshes.length > 0, item.name);
        assert.equal(model.geometryRes, null);
        for (const mesh of model.meshes) assert.equal(mesh.geometry, null);
    }
    const palette = await builder.BuildColorSet("feet/bootsaf01/amarr");
    assert.equal(palette.name, "feet/bootsaf01/amarr");
    assert.deepEqual(Array.from(palette.colors, v => Array.from(v.value)), [
        [ 0.0941176, 0.0784314, 0.0705882, 1 ], [ 0.290196, 0.239216, 0.176471, 1 ], [ 1, 1, 1, 1 ]
    ].map(v => Array.from(Float32Array.from(v))));
    assert.deepEqual(Array.from(palette.specularColors, v => Array.from(v.value)), [
        [ 0.392157, 0.392157, 0.392157, 1 ], [ 0.596078, 0.458824, 0.270588, 1 ], [ 0.5, 0.5, 0.5, 1 ]
    ].map(v => Array.from(Float32Array.from(v))));

    const data = await builder.Build("female");
    checkDefaults(data);
    const again = await builder.Build("female");
    assert.equal(again.female.parts.length, data.female.parts.length);
    assert.equal(again.colorSets.length, data.colorSets.length);
    assert.notEqual(again.colorSets[0].colors[0], data.colorSets[0].colors[0]);
    for (let i = 0; i < data.female.parts.length; i++)
    {
        const first = data.female.parts[i], next = again.female.parts[i];
        assert.equal(first.name, next.name);
        assert.notEqual(first, next);
        if (first.model) assert.notEqual(first.model, next.model, first.name);
    }
    const before = new CjsAvatarLibDataMgr();
    assert.equal(before.SetData(data), true);
    const sex = before.GetSexData("female");
    assert.equal(sex.skeletonResFilePath, "res:/graphics/character/female/skeleton/masterskeletonfemale.gr2");
    assert.deepEqual(sex.soleBones.map(row => row.name), [ "Hips", "LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase" ]);
    const body = await blue.resMan.LoadObjectWithoutInitialize(base + "basenude/basenude.black");
    assert.equal(sex.skeletonName, body.skeletonName);
    assert.deepEqual(sex.skinScale, body.skinScale);
    t.diagnostic(`Skeleton name "${sex.skeletonName}", skin scale ${sex.skinScale}.`);
    assert.equal(sex.partTypes.get("archetype").bake, "composition");
    assert.equal(sex.partTypes.get("hair").buildKind, "hair");
    for (const category of [ "archetype", "feet", "topinner", "bottominner", "hands" ])
    {
        assert.equal(sex.partTypes.get(category).buildKind, "skinnedMesh");
    }
    for (const category of sex.partTypes.keys())
    {
        const listed = await builder.ListParts("female", category);
        const installed = data.female.parts.filter(part => part.category === category).map(part => part.name);
        assert.deepEqual(installed.sort(), listed.sort());
    }
    assert.equal(sex.parts.get("hair_stubble_01").geometryResFilePath, "");
    assert.ok(sex.parts.get("hair_stubble_01").maps.size > 0);
    assert.equal(sex.parts.get("hair_medium_hp_01_simple").geometryResFilePath, base + "hair/hair_medium_hp_01/v5/hair_medium_hp_01.black");
    for (const part of sex.parts.values())
    {
        for (const name of part.dependants) assert.ok(sex.parts.has(name), name);
        for (const name of part.colorSets) assert.ok(before.GetColorSetData(name), name);
    }
    const present = new Set(resources.Paths(".png"));
    for (const part of data.female.parts)
    {
        for (const map of part.maps)
        {
            assert.ok(present.has(map.resFilePath), map.resFilePath);
            const tiers = [ "_4k", "_512", "_256" ].filter(suffix => present.has(map.resFilePath.slice(0, -4) + suffix + ".png"));
            assert.deepEqual(map.tiers, tiers, map.resFilePath);
        }
        assert.ok(!part.meshCopies.some(copy => copy.carrier === part.partPath), part.name);
    }
    const collar = sex.parts.get("dependants/collar/standard");
    assert.deepEqual(collar.meshCopies, [ { carrier: "topinner/torso_nude", share: 1 } ]);
    const single = await builder.BuildPart("female", collar.category, collar.name);
    assert.deepEqual(CjsAvatarLibDataMgr.generatePartData(single).meshCopies, collar.meshCopies);
    const brow = sex.parts.get("accessories/browbase/cd");
    assert.equal(brow.geometryResFilePath, base + "accessories/browbase/cd/cd.black");
    const drapes = [ "standard", "v1/tuck", "v2/bunchedup", "v3/pulledup", "v4/leftdrape", "v5/rightdrape", "v6/babydoll" ];
    for (const [ version, stem ] of drapes.entries())
    {
        const path = "dependants/drape/standard";
        const item = sex.parts.get(version ? path + "/v" + version : path);
        assert.equal(item.version, version);
        assert.equal(item.partPath, path);
        assert.equal(item.geometryResFilePath, base + path + "/" + stem + ".black");
    }
    assert.equal(sex.parts.get("dependants/tuck/basic").geometryResFilePath, base + "dependants/tuck/basic/tuck.black");
    const male = await builder.Build("male");
    const effect = "res:/graphics/effect/managed/interior/avatar/eyewetnessshader";
    assert.equal(male.male.eyeWetEffect.effectFilePath, effect + ".fx");
    assert.equal(sex.eyeWetEffect.effectFilePath, effect + "_dxt5n.fx");
    assert.equal(male.male.parts.length, 0);
    const weak = sex.parts.get("bootsmilf01_black").meshCopies[0];
    assert.equal(weak.carrier, "feet/feet_nude");
    assert.ok(Math.abs(weak.share - 5 / 59) < 1e-12);
    assert.equal(sex.parts.get("bootsgf01_gallente").meshCopies[0].share, 18 / 23);
    const bob = sex.parts.get("hair_bob_02");
    assert.equal(bob.colorSets.length, hairColors.length, "a part keeps every colour set it names, by its own name");
    assert.ok(bob.colorSets.includes("hair/colors/01_a") && bob.colorSets.includes("hair/colors/01_bc"));

    const json = JSON.parse(JSON.stringify(data.GetValues()));
    // CjsBlueClassesGraph.skipInitialize keeps meshes and effects inert while restoring the authored model.
    const copy = CjsAvatarLibData.from(json, { source: "json", skipInitialize: true });
    checkDefaults(copy);
    const after = new CjsAvatarLibDataMgr();
    assert.equal(after.SetData(copy), true);
    const installed = new CjsAvatarLibDataMgr();
    const seed = CjsAvatarLibData.from(structuredClone(defaults), { source: "json", skipInitialize: true });
    assert.equal(installed.SetData(seed), true);
    assert.equal(installed.UpdateSex("female", copy.female), true);
    assert.deepEqual(installed.GetSexData("female"), after.GetSexData("female"));
    assert.deepEqual(installed.GetGenericData(), after.GetGenericData());
    assert.deepEqual(installed.GetSexData("male"), after.GetSexData("male"));
    const { parts, ...restored } = after.GetSexData("female");
    const { parts: original, ...authored } = sex;
    const { eyeWetEffect: savedWet, ...savedSex } = restored;
    const { eyeWetEffect: wet, ...sourceSex } = authored;
    assert.deepEqual(savedSex, sourceSex);
    assert.notEqual(savedWet, wet);
    assert.deepEqual(savedWet.GetValues({ skipGUIDs: true }), wet.GetValues({ skipGUIDs: true }));
    assert.equal(parts.size, original.size);
    let models = 0;
    for (const [ name, part ] of original)
    {
        const { model, ...fields } = part;
        const { model: held, ...saved } = parts.get(name);
        assert.deepEqual(saved, fields, name);
        if (part.geometryResFilePath)
        {
            assert.ok(model && held && held !== model, name);
            assert.equal(held.geometryRes, null);
            assert.ok(isDeepStrictEqual(held.GetValues({ skipGUIDs: true }), model.GetValues({ skipGUIDs: true })), name);
            models++;
        }
        else assert.equal(held, null, name);
    }
    for (const hook of initializers) assert.equal(hook.mock.callCount(), 0);
    // The same cached reader must hit these hooks when the caller asks to initialize a fresh copy.
    await blue.resMan.LoadObject(base + "feet/bootsaf01/bootsaf01.black");
    for (const hook of initializers) assert.ok(hook.mock.callCount() > 0);
    t.diagnostic(`${models} inert models and ${parts.size - models} map-only parts.`);
    assert.equal(copy.colorSets.length, data.colorSets.length);
    for (const { name } of data.colorSets)
    {
        assert.deepEqual(after.GetColorSetData(name), before.GetColorSetData(name), name);
    }
    t.diagnostic(`Build ${resources.build} installed ${sex.parts.size} parts and ${data.colorSets.length} palettes from ${files.size} local files.`);
});
