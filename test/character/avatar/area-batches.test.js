// A part type's batch rules (`CjsAvatarDataPartType.areaBatches`): the catalogue gives each area of a part's model the
// batch type its first matching row names (by the area effect's name and, where a row names one, its authored batch
// type), the authored one where no row matches and for a part type with no rows; it refuses a row naming a batch type
// `TriBatchType` does not have, or an effect pattern that does not compile. The build moves each area to the batch type
// it is drawn in through the mesh's area lists and routes it to its consumer group by that batch type.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarBuildLayer, CjsAvatarDataMgr } from "../../../npm/dist/character/index.js";
import { CjsAvatarDataAreaBatch } from "../../../npm/dist/character/avatar/data/CjsAvatarDataAreaBatch.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { Tr2MeshArea } from "../../../npm/dist/trinity/core/mesh/Tr2MeshArea.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_DECAL: DECAL, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT } = TriBatchType;

/** A catalogue over the shipped data, with each named part type's rows replaced where given. */
function Catalogue(rows = {})
{
    const data = CjsAvatarDataMgr.shippedData();
    for (const [ name, list ] of Object.entries(rows))
    {
        data.partType.find(partType => partType.name === name).areaBatches = list.map(row => Object.assign(new CjsAvatarDataAreaBatch(), row));
    }
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    return mgr;
}

/** A mesh with one area per entry, each in its authored batch type, its effect named. */
function Mesh(entries)
{
    const mesh = new Tr2Mesh(), areas = [];
    for (const [ name, batchType ] of entries)
    {
        const area = new Tr2MeshArea(), effect = new Tr2Effect();
        effect.name = name;
        area.name = name;
        area.effect = effect;
        mesh.AddArea(batchType, area);
        areas.push({ mesh, area, record: { batchType, effect: name }, drawBatchType: batchType });
    }
    return { mesh, areas };
}

/** Each of a mesh's three drawn lists, as its areas' names. */
function Lists(mesh)
{
    return [ OPAQUE, DECAL, TRANSPARENT ].map(batchType => Array.from(mesh.GetAreas(batchType), area => area.name));
}

test("the shipped hair row draws hairshader_* areas transparent and leaves every other area as authored", () =>
{
    const mgr = Catalogue();
    const records = [
        { batchType: OPAQUE, effect: "hairshader_0" }, { batchType: OPAQUE, effect: "C_Hair" },
        { batchType: TRANSPARENT, effect: "hairshader_0" }, { batchType: TRANSPARENT, effect: "C_Hair_Head" },
        { batchType: DECAL, effect: "" }
    ];
    assert.deepEqual(mgr.GetAreaBatchData("hair", records), [ TRANSPARENT, OPAQUE, TRANSPARENT, TRANSPARENT, DECAL ]);
});

test("a row matches by effect pattern and authored batch type; an area no row matches keeps its batch", () =>
{
    const mgr = Catalogue({ hair: [ { effect: "^hairshader_", batchType: "TRIBATCHTYPE_OPAQUE", drawBatchType: "TRIBATCHTYPE_TRANSPARENT" } ] });
    const records = [
        { batchType: OPAQUE, effect: "hairshader_0" }, { batchType: DECAL, effect: "hairshader_1" },
        { batchType: OPAQUE, effect: "C_Hair" }, { batchType: OPAQUE, effect: "xhairshader_0" }
    ];
    assert.deepEqual(mgr.GetAreaBatchData("hair", records), [ TRANSPARENT, DECAL, OPAQUE, OPAQUE ]);
});

test("a part type with no rows changes nothing", () =>
{
    const mgr = Catalogue({ hair: [] });
    const records = [ { batchType: OPAQUE, effect: "hairshader_0" }, { batchType: TRANSPARENT, effect: "C_Hair" } ];
    assert.deepEqual(mgr.GetAreaBatchData("hair", records), [ OPAQUE, TRANSPARENT ]);
    assert.deepEqual(mgr.GetAreaBatchData("glasses", records), [ OPAQUE, TRANSPARENT ]);
});

test("SetData refuses a row naming an unknown batch type or an effect pattern that does not compile", () =>
{
    assert.throws(() => Catalogue({ hair: [ { drawBatchType: "TRIBATCHTYPE_DECALS" } ] }), /Part type hair has an unknown area batch drawBatchType "TRIBATCHTYPE_DECALS"/u);
    assert.throws(() => Catalogue({ hair: [ { drawBatchType: "" } ] }), /Part type hair has an unknown area batch drawBatchType ""/u);
    assert.throws(() => Catalogue({ hair: [ { batchType: "OPAQUE", drawBatchType: "TRIBATCHTYPE_DECAL" } ] }), /Part type hair has an unknown area batch batchType "OPAQUE"/u);
    assert.throws(() => Catalogue({ hair: [ { effect: "(", drawBatchType: "TRIBATCHTYPE_DECAL" } ] }), /Part type hair has an area batch effect pattern that does not compile: "\("/u);
});

test("the build draws each area in its drawn batch type and routes it by that batch type", () =>
{
    const { mesh, areas } = Mesh([ [ "hairshader_0", OPAQUE ], [ "Shell", OPAQUE ], [ "kept", OPAQUE ], [ "kept2", TRANSPARENT ] ]);
    areas[0].drawBatchType = TRANSPARENT;
    areas[1].drawBatchType = DECAL;
    for (const entry of areas) entry.record.region = entry.area.name === "hairshader_0" ? "hair" : "head";

    CjsAvatarBuildLayer.drawAreas(areas);
    assert.deepEqual(Lists(mesh), [ [ "kept" ], [ "Shell" ], [ "kept2", "hairshader_0" ] ]);
    for (const { area } of areas) assert.equal(mesh.GetAllAreas().filter(value => value === area).length, 1, area.name + " is in one list once");

    // The hair's routing rows: a head-region area drawn opaque samples the composed head, any other the scalp.
    const rows = [ { region: "hair", batchType: "", consumer: "hair" }, { region: "head", batchType: "TRIBATCHTYPE_OPAQUE", consumer: "hairHead" }, { region: "head", batchType: "", consumer: "hairScalp" } ];
    const data = { consumers: new Map() };
    CjsAvatarBuildLayer.addAreaConsumers(data, rows, areas);
    const group = name => [ ...data.consumers ].filter(([ , effects ]) => effects.includes(areas.find(entry => entry.area.name === name).area.effect)).map(([ key ]) => key);
    assert.deepEqual([ group("hairshader_0"), group("Shell"), group("kept"), group("kept2") ], [ [ "hair" ], [ "hairScalp" ], [ "hairHead" ], [ "hairScalp" ] ]);
});

test("areas drawn in their authored batch types stay where they are", () =>
{
    const { mesh, areas } = Mesh([ [ "hairshader_0", TRANSPARENT ], [ "C_Hair", DECAL ], [ "other", OPAQUE ] ]);
    CjsAvatarBuildLayer.drawAreas(areas);
    assert.deepEqual(Lists(mesh), [ [ "other" ], [ "C_Hair" ], [ "hairshader_0" ] ]);
});
