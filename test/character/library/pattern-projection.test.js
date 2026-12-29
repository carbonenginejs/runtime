// A library supplied as JSON with a root pattern and a projected part (a head tattoo with its .proj record): the data
// manager's pattern record, and the part record's projection values, as compose reads them.
import assert from "node:assert/strict";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";

/** A female sex with one tattoo part, a pattern, and an empty generic. */
function libraryJson()
{
    return {
        generic: {},
        female: {
            name: "female",
            partTypes: [ { name: "tattoo", bake: "composition", projectionMode: 1 } ],
            parts: [ {
                name: "tattoo_01", category: "tattoo",
                projectedDecal: { _type: "paperDoll.ProjectedDecal", mode: 1, headEnabled: true, texturePath: "res:/example/tattoo_d.png", posx: 0.25, scale: 2 }
            } ]
        },
        patterns: [ {
            name: "stripes", resFilePath: "res:/example/stripes_z.dds",
            colors: [ [ 1, 0, 0, 1 ], [ 0, 1, 0, 1 ], [ 0, 0, 1, 1 ] ], areaColors: [ [ 0.5, 0.5, 0.5, 1 ], [ 0.25, 0.25, 0.25, 1 ] ],
            transform: [ 0.5, 0, 2, 2 ], rotation: 45
        } ]
    };
}

test("a pattern installs as a record keyed by name", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(libraryJson(), { source: "json" })), true);
    assert.equal(mgr.HasPatternData("stripes"), true);
    const pattern = mgr.GetPatternData("stripes");
    assert.equal(pattern.resFilePath, "res:/example/stripes_z.dds");
    assert.deepEqual(pattern.colors.map(color => Array.from(color)), [ [ 1, 0, 0, 1 ], [ 0, 1, 0, 1 ], [ 0, 0, 1, 1 ] ]);
    assert.deepEqual(pattern.areaColors.map(color => Array.from(color)), [ [ 0.5, 0.5, 0.5, 1 ], [ 0.25, 0.25, 0.25, 1 ] ]);
    assert.deepEqual(Array.from(pattern.transform), [ 0.5, 0, 2, 2 ]);
    assert.equal(pattern.rotation, 45);
    assert.equal(mgr.GetPatternData("none"), null);
});

test("a repeated pattern name fails the install, as a repeated colour set does", () =>
{
    const json = libraryJson();
    json.patterns.push(structuredClone(json.patterns[0]));
    assert.equal(new CjsAvatarLibDataMgr().SetData(CjsAvatarLibData.from(json, { source: "json" })), false);
});

test("a projected part's record carries its projection's values; another part's is null", () =>
{
    const json = libraryJson();
    json.female.parts.push({ name: "plain", category: "tattoo" });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    const decal = mgr.GetPartData("female", "tattoo_01").projectedDecal;
    assert.equal(decal.mode, 1);
    assert.equal(decal.headEnabled, true);
    assert.equal(decal.texturePath, "res:/example/tattoo_d.png");
    assert.equal(decal.posx, 0.25);
    assert.equal(decal.scale, 2);
    assert.equal(mgr.GetPartData("female", "plain").projectedDecal, null);
});

test("UpdatePattern installs one pattern in place of the record of its name", () =>
{
    const data = CjsAvatarLibData.from(libraryJson(), { source: "json" });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    const pattern = data.patterns[0];
    pattern.rotation = 90;
    assert.equal(mgr.UpdatePattern("stripes", pattern), true);
    assert.equal(mgr.GetPatternData("stripes").rotation, 90);
});
