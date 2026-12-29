// A synthetic library supplied as data. No builder, resource reader or provider is installed.
import assert from "node:assert/strict";
import test from "node:test";
import {
    CjsAvatarLibData, CjsAvatarLibDataAreaBatch, CjsAvatarLibDataColorSet, CjsAvatarLibDataGeneric, CjsAvatarLibDataMap, CjsAvatarLibDataMgr,
    CjsAvatarLibDataPart, CjsAvatarLibDataPartType, CjsAvatarLibDataSex
} from "../../../npm/dist/character/avatar/library/index.js";
import { CjsDataVector4 } from "../../../npm/dist/global/data/CjsDataVector4.js";

/** A sole bone row: its name and [x, y, z, role]. */
function soleBone(name, value)
{
    const row = new CjsDataVector4();
    row.name = name;
    row.value.set(value);
    return row;
}

/** A boot, its part type, a shared colour set and the generic. */
function library()
{
    const data = new CjsAvatarLibData();
    data.generic = new CjsAvatarLibDataGeneric();
    data.generic.coverageChannel = "DiffuseMap";
    const female = new CjsAvatarLibDataSex();
    female.name = "female";
    female.skeletonResFilePath = "res:/example/skeleton.gr2";
    female.soleBones.push(soleBone("LeftFoot", [ 0, 0.0911, -0.9958, 1 ]), soleBone("RightFoot", [ 0, 0.0911, -0.9958, 1 ]));
    female.headSkinMeshes = [ "headshape" ];
    data.female = female;

    const type = new CjsAvatarLibDataPartType();
    type.name = "feet";
    type.buildKind = "skinnedMesh";
    female.partTypes.push(type);

    const boot = new CjsAvatarLibDataPart();
    boot.name = "boot";
    boot.category = type.name;
    boot.geometryResFilePath = "res:/example/boot.black";
    boot.variation = "v01";
    boot.numColorAreas = 2;
    boot.colorSets = [ "brown" ];
    boot.soleLift = 0.0625;
    boot.solePitch = 8;
    const map = new CjsAvatarLibDataMap();
    map.name = "_d";
    map.resFilePath = "res:/example/boot_d.png";
    boot.maps.push(map);
    female.parts.push(boot);

    // Areas named rows; the brown set leaves area 2's specular unset.
    const brown = CjsAvatarLibDataColorSet.from({
        name: "brown",
        colors: [ { name: "1", value: [ 0.2, 0.1, 0.05, 1 ] }, { name: "2", value: [ 0, 0, 0, 1 ] }, { name: "3", value: [ 1, 1, 1, 1 ] } ],
        specularColors: [ { name: "1", value: [ 0.4, 0.3, 0.2, 0.5 ] } ]
    }, { source: "json" });
    data.colorSets.push(brown);
    return data;
}

test("SetData derives records by sex and shares colour sets at the root", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(library()), true);
    const female = mgr.GetSexData("female");
    assert.equal(female.skeletonResFilePath, "res:/example/skeleton.gr2");
    assert.deepEqual(female.soleBones.map(row => row.name), [ "LeftFoot", "RightFoot" ]);
    assert.deepEqual(female.soleBones[0].value, Array.from(Float32Array.from([ 0, 0.0911, -0.9958, 1 ])), "a row as the avatar's sole reads it");
    assert.equal(mgr.GetPartTypeData("female", "feet").buildKind, "skinnedMesh");
    assert.equal(mgr.HasPartData("female", "boot"), true);
    assert.equal(mgr.GetPartData("male", "boot"), null);

    const boot = mgr.GetPartData("female", "boot");
    assert.equal(boot, female.parts.get("boot"));
    assert.equal(boot.category, "feet");
    assert.equal(boot.geometryResFilePath, "res:/example/boot.black");
    assert.equal(boot.variation, "v01");
    assert.equal(boot.soleLift, 0.0625);
    assert.equal(boot.solePitch, 8);
    assert.equal(boot.maps.get("_d"), "res:/example/boot_d.png");
    const brown = mgr.GetColorSetData(boot.colorSets[0]);
    assert.deepEqual(brown.colors[0], Float32Array.of(0.2, 0.1, 0.05, 1));
    assert.deepEqual(brown.specularColors[0], Float32Array.of(0.4, 0.3, 0.2, 0.5));
    assert.equal(brown.specularColors[1], null, "an area with no row is unset");

    assert.equal(mgr.SetData(new CjsAvatarLibData()), false);
    assert.equal(mgr.HasSexData("female"), false);
    assert.equal(mgr.HasColorSetData("brown"), false);
    assert.equal(mgr.GetGenericData(), null);
});

test("the generic, head meshes and area batches are installed as copies", () =>
{
    const data = library();
    const batch = new CjsAvatarLibDataAreaBatch();
    batch.effect = "^hairshader_";
    batch.drawBatchType = "TRIBATCHTYPE_TRANSPARENT";
    data.female.partTypes[0].areaBatches.push(batch);
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    assert.deepEqual(mgr.GetSexData("female").headSkinMeshes, [ "headshape" ]);
    assert.deepEqual(mgr.GetPartTypeData("female", "feet").areaBatches, [
        { effect: "^hairshader_", batchType: "", drawBatchType: "TRIBATCHTYPE_TRANSPARENT" }
    ]);

    const generic = mgr.GetGenericData();
    assert.equal(generic.coverageChannel, "DiffuseMap");
    data.generic.coverageChannel = "NormalMap";
    assert.equal(mgr.GetGenericData(), generic);
    assert.equal(generic.coverageChannel, "DiffuseMap");
    assert.equal(mgr.UpdateGeneric(data.generic), true);
    assert.equal(mgr.GetGenericData().coverageChannel, "NormalMap");
});

test("edits reach the derived records only when the corresponding item is installed again", () =>
{
    const data = library();
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    const boot = data.female.parts[0];
    const brown = data.colorSets[0];
    const original = mgr.GetPartData("female", "boot");
    boot.numColorAreas = 3;
    boot.maps[0].resFilePath = "res:/example/new_d.png";
    brown.colors[0].value[0] = 0.75;
    assert.equal(mgr.GetPartData("female", "boot"), original);
    assert.equal(original.numColorAreas, 2);
    assert.equal(original.maps.get("_d"), "res:/example/boot_d.png");

    assert.equal(mgr.UpdatePart("female", "boot", boot), true);
    const edited = mgr.GetPartData("female", "boot");
    assert.equal(edited.numColorAreas, 3);
    assert.equal(edited.maps.get("_d"), "res:/example/new_d.png");
    assert.equal(mgr.GetColorSetData("brown").colors[0][0], Math.fround(0.2));
    assert.equal(mgr.UpdateColorSet("brown", brown), true);
    assert.equal(mgr.GetColorSetData("brown").colors[0][0], 0.75);
});

test("a whole sex update replaces its parts and any individually installed types", () =>
{
    const data = library();
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    const female = data.female;
    const type = new CjsAvatarLibDataPartType();
    type.name = "hair";
    const boot = mgr.GetPartData("female", "boot");
    type.buildKind = "hair";
    female.soleBones.pop();
    assert.equal(mgr.UpdatePartType("female", "hair", type), true);
    assert.equal(mgr.GetPartTypeData("female", "hair").buildKind, "hair");
    assert.equal(mgr.GetPartData("female", "boot"), boot);
    assert.deepEqual(mgr.GetSexData("female").soleBones.map(row => row.name), [ "LeftFoot", "RightFoot" ]);

    female.parts.pop();
    assert.equal(mgr.UpdateSex("female", female), true);
    assert.deepEqual(mgr.GetSexData("female").soleBones.map(row => row.name), [ "LeftFoot" ]);
    assert.equal(mgr.HasPartData("female", "boot"), false);
    assert.equal(mgr.HasPartTypeData("female", "hair"), false);
    assert.equal(mgr.HasPartTypeData("female", "feet"), true);
    assert.equal(mgr.HasColorSetData("brown"), true);
});

test("SetData rejects duplicate names in each table", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    const data = library();
    const other = library();
    data.male = other.female;
    assert.equal(mgr.SetData(data), false);
    data.male.name = "male";
    assert.equal(mgr.SetData(data), true);
    assert.equal(mgr.HasPartData("male", "boot"), true);

    for (const table of [ "parts", "partTypes" ])
    {
        const duplicate = library();
        duplicate.female[table].push(other.female[table][0]);
        assert.equal(mgr.SetData(duplicate), false, table);
        assert.equal(mgr.HasSexData("female"), false);
    }

    data.colorSets.push(other.colorSets[0]);
    assert.equal(mgr.SetData(data), false);
    assert.equal(mgr.HasSexData("female"), true);
});

test("a ready-made GetValues JSON document installs the same records in a fresh manager", () =>
{
    const data = library();
    const original = new CjsAvatarLibDataMgr();
    assert.equal(original.SetData(data), true);

    const json = JSON.parse(JSON.stringify(data.GetValues()));
    const restored = CjsAvatarLibData.from(json, { source: "json" });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(restored), true);
    assert.deepEqual(mgr.GetSexData("female"), original.GetSexData("female"));
    assert.deepEqual(mgr.GetColorSetData("brown"), original.GetColorSetData("brown"));
    assert.equal(mgr.GetSexData("male"), null);
});
