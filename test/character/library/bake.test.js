// The bake Setup on the default document: an archetype and a skin part, planned against it, give their bake layers to
// the doll (`CjsAvatarLibFactory.SetupBake`): the archetype its foundation's bases, the skin its composed maps, each
// map at the size `characterTextureQuality` sets. The doll here holds no built areas, so no output is sampled and
// nothing is composed; the compositor still hands the doll the generic it composes from.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibFactory, CjsAvatarPartData } from "../../../npm/dist/character/avatar/library/index.js";
import { CjsAvatarDoll } from "../../../npm/dist/character/index.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

/** A factory with the default document and two female parts: the archetype's foundation maps and a skin's. */
function Factory()
{
    const json = structuredClone(documentJson);
    json.female.parts = [
        { name: "base", category: "archetype", maps: [
            { name: "head_d", resFilePath: "res:/f/basenude/head_d.png", tiers: [ "_4k", "_512" ] },
            { name: "body_d", resFilePath: "res:/f/basenude/body_d.png" }
        ] },
        { name: "skin_basic", category: "skin", partPath: "skintone/basic", maps: [
            { name: "head_d", resFilePath: "res:/f/skintone/basic/comp_head_d.png", tiers: [ "_4k" ] }
        ] }
    ];
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    return factory;
}

/** Bakes the archetype and the skin into a new doll at a quality. */
function Bake(quality)
{
    const factory = Factory();
    const plan = factory.CreatePlan(CjsAvatarPartData.from({
        sex: "female", parts: [ { category: "archetype", name: "base" }, { category: "skin", name: "skin_basic" } ]
    }, { source: "json" }));
    const doll = new CjsAvatarDoll(), previous = CjsAvatarLibFactory.characterTextureQuality;
    CjsAvatarLibFactory.characterTextureQuality = quality;
    try
    {
        factory.SetupBake(plan, plan.GetSlot("composition"), doll, []);
    }
    finally
    {
        CjsAvatarLibFactory.characterTextureQuality = previous;
    }
    return { plan, doll };
}

const texturesOf = slot => slot.layers.map(layer => layer.textures.texture).filter(path => path !== undefined);

test("each part's layers go into the doll slot of its part type, at the quality's size", () =>
{
    const { plan, doll } = Bake("4k");
    assert.deepEqual(plan.GetSlot("composition").reads.map(read => read.part.name), [ "base", "skin_basic" ]);
    assert.ok(texturesOf(doll.GetUpdateSlot("archetype")).includes("res:/f/basenude/head_d_4k.png"));
    assert.ok(texturesOf(doll.GetUpdateSlot("archetype")).includes("res:/f/basenude/body_d.png"), "a map with no 4k file takes the base");
    assert.deepEqual(texturesOf(doll.GetUpdateSlot("skin")), [ "res:/f/skintone/basic/comp_head_d_4k.png" ]);
    assert.equal(doll.GetCompositionGeneric(), plan.genericData);
});

test("a map missing at the size takes the nearest smaller, then the nearest larger", () =>
{
    const { doll } = Bake("512");
    assert.ok(texturesOf(doll.GetUpdateSlot("archetype")).includes("res:/f/basenude/head_d_512.png"));
    assert.deepEqual(texturesOf(doll.GetUpdateSlot("skin")), [ "res:/f/skintone/basic/comp_head_d.png" ]);
});

test("the size order is the quality's own, each smaller, then each larger; the base always ships", () =>
{
    const path = "res:/x/map_d.png";
    assert.equal(CjsAvatarLibFactory.getTierPath(path, [], "4k"), path);
    assert.equal(CjsAvatarLibFactory.getTierPath(path, [ "_4k", "_256" ], "2k"), path);
    assert.equal(CjsAvatarLibFactory.getTierPath(path, [ "_4k", "_256" ], "512"), "res:/x/map_d_256.png");
    assert.equal(CjsAvatarLibFactory.getTierPath(path, [ "_4k" ], "256"), path);
    assert.throws(() => CjsAvatarLibFactory.getTierPath(path, [], "8k"), /Unknown character texture quality 8k/u);
});

test("a part without its own colours takes its colour set as the palette, an unset area null; its own colours stay custom", () =>
{
    const area = Float32Array.of(0.5, 0.25, 0.125, 1), specular = Float32Array.of(0.2, 0.2, 0.2, 1);
    const colorSet = { name: "set", colors: [ area, null, null ], specularColors: [ specular, null, null ] };
    const partType = { defaultColors: [ [ 1, 1, 1, 1 ], [ 0.5, 0.5, 0.5, 1 ] ] };

    const fromSet = { colors: [], colorSet, pattern: null, partType, weight: 1 };
    assert.equal(CjsAvatarLibFactory.getPartSettings(fromSet).customColors, false);
    const palette = CjsAvatarLibFactory.getPaletteData(fromSet);
    assert.equal(palette.palette, "set");
    assert.deepEqual(palette.colors, [ area, null, null ]);
    assert.deepEqual(palette.specularColors, [ specular, null, null ]);

    const own = [ [ 0, 1, 0, 1 ], [ 0, 0, 1, 1 ], [ 1, 0, 0, 1 ] ];
    const custom = { colors: own, colorSet, pattern: null, partType, weight: 1 };
    const settings = CjsAvatarLibFactory.getPartSettings(custom);
    assert.equal(settings.customColors, true);
    assert.deepEqual([ settings.color1, settings.specularColor1, settings.specularColor2, settings.specularColor3 ], [ own[0], specular, partType.defaultColors[1], own[2] ]);
    assert.equal(CjsAvatarLibFactory.getPaletteData(custom).palette, "");
});
