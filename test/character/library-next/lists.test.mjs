import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classes, ClassInfo, loadLibrary, runtime } from "./support.mjs";
const { blue } = await runtime("blue/index.js");
const { copyItem } = await runtime("character/avatar/library-next/copyItem.js");

const source = JSON.parse(fs.readFileSync(new URL("../../../src/character/avatar/data/avatarData.json", import.meta.url), "utf8"));
const typeNames = source.partType.map(row => row.name).concat("eyelashes");

test("all 37 sets make, copy and round-trip their own item class", async () =>
{
    const { library } = loadLibrary();
    assert.equal(typeNames.length, 37);
    assert.equal(new Set(typeNames.map(name => library.female[name].part)).size, 37);
    for (const name of typeNames)
    {
        const set = library.female[name], maleSet = library.male[name];
        assert.equal(set.Create("sample", { folder: "sample", shapes: { requests: [ { path: "shape", weight: { value: 0.5 } } ] } }), undefined);
        maleSet.Create("sample", {});
        assert.deepEqual(set.ListNames(), [ "sample" ]);
        const pending = set.Fetch("sample");
        assert.ok(pending instanceof Promise);
        const item = await pending;
        assert.equal(ClassInfo.exposeToBlue(item.constructor).classId, set.itemClass);
        assert.equal("sex" in item, false);
        assert.equal(item.name, "sample");
        assert.equal(item.typeID, null);
        assert.equal(item.excludedRaces, 0);
        assert.equal(item.numColorAreas, -1);
        item.shapes.requests[0].path = "edited";
        assert.equal((await set.Fetch("sample")).shapes.requests[0].path, "shape");
        assert.equal((await set.Fetch("sample")).shapes.requests[0].weight.value, 0.5);
        assert.equal(set.Set("sample", item), undefined);
        item.shapes.requests[0].path = "outside";
        assert.equal((await set.Fetch("sample")).shapes.requests[0].path, "edited");
        assert.throws(() => set.Create("sample", {}), /already exists/);
        assert.throws(() => set.Set("missing", {}), /No entry/);
        await assert.rejects(set.Fetch("missing"), /No entry/);
        const copied = copyItem(set);
        assert.equal(ClassInfo.exposeToBlue((await copied.Fetch("sample")).constructor).classId, set.itemClass);
        set.Remove("sample");
        assert.equal(set.Has("sample"), false);
        assert.equal(maleSet.Has("sample"), true);
    }
});

test("Create and Set isolate plain nested values and colour vectors", async () =>
{
    const { library } = loadLibrary();
    const values = { color: { color1: [ 0.25, 0.5, 0.75, 1 ] }, maps: [ { role: "d", tiers: [ { tier: "", path: "" } ] } ] };
    // Partial nested values receive their constructor defaults through graph hydration.
    library.female.bottomOuter.Create("own", values);
    values.color.color1[0] = 1;
    values.maps[0].tiers[0].tier = "outside";
    const item = await library.female.bottomOuter.Fetch("own");
    assert.equal(item.color.color1[0], 0.25);
    assert.equal(item.maps[0].tiers[0].tier, "");
    assert.deepEqual(Array.from(item.color.color2), [ 0, 0, 0, 1 ]);
    assert.equal(item.palette, "");
    assert.deepEqual(item.covers, []);
    assert.deepEqual(item.removes, []);
    library.female.outer.Create("shared", { palette: "blue" });
    const shared = await library.female.outer.Fetch("shared");
    assert.equal(shared.color, null);
    assert.equal(shared.palette, "blue");
    assert.equal(shared.except, false);
});

test("tattoo projection remains typed while shared patterns hold only definitions", async () =>
{
    const { library } = loadLibrary();
    library.female.tattoo.Create("projected", { projection: { posx: 2, texturePath: "res:/synthetic.dds" } });
    const tattoo = await library.female.tattoo.Fetch("projected");
    assert.equal(ClassInfo.exposeToBlue(tattoo.projection.constructor).classId, "paperDoll.ProjectedDecal");
    assert.equal(tattoo.projection.posx, 2);
    library.patterns.Create("pattern", { layer1: { projectionTypeU: 1, isTargetMtl2: true } });
    const pattern = await library.patterns.Fetch("pattern");
    assert.equal(pattern.layer1.projectionTypeU, 1);
    assert.equal(pattern.layer1.isTargetMtl2, true);
    for (const key of ["placement", "transform", "rotation", "projection", "patternColor1", "patternColor2", "patternColor3"])
        assert.equal(key in pattern.layer1, false, key);

});

for (const [member, className, values] of [
    [ "palettes", "CjsAvatarNextPartDataColor", { color1: [ 0.5, 0.5, 0.5, 1 ] } ],
    [ "patterns", "CjsAvatarNextPartDataPattern", { layer1: {} } ]
])
{
    test(member + " use their own shared name-only typed list", async () =>
    {
        const { library } = loadLibrary();
        const list = library[member];
        list.Create("shared", values);
        assert.ok(list.Has("shared"));
        assert.deepEqual(list.ListNames(), [ "shared" ]);
        assert.throws(() => list.Create("shared", {}), /already exists/);
        assert.throws(() => list.Set("missing", {}), /No entry/);
        const item = await list.Fetch("shared");
        assert.equal(ClassInfo.exposeToBlue(item.constructor).classId, className);
        assert.equal("sex" in item, false);
        assert.equal("bySex" in list, false);
        list.Set("shared", item);
        item.name = "outside";
        assert.equal((await list.Fetch("shared")).name, "shared");
        list.Remove("shared");
        assert.equal(list.Has("shared"), false);
    });
}

test("listing queries are synchronous and never build lazy data", async () =>
{
    const { library } = loadLibrary();
    const entry = new classes.CjsAvatarNextPartDataListEntry();
    entry.name = "lazy";
    library.female.hair.listing.push(entry);
    let built = 0;
    library.female.hair.SetDataMgr({ async BuildItem(itemClass, row)
    {
        built++;
        return blue.classes.graph.ClassFrom(blue.classes.GetClassRegistration(itemClass).type, { name: row.name });
    } }, library.female);
    assert.ok(library.female.hair.Has("lazy"));
    assert.deepEqual(library.female.hair.ListNames(), [ "lazy" ]);
    assert.equal(built, 0);
    const item = await library.female.hair.Fetch("lazy");
    assert.equal(built, 1);
    assert.notEqual(item, entry.item);
    await library.female.hair.Fetch("lazy");
    assert.equal(built, 1);
});

test("saved library holds content, never class-owned rules or UI", async () =>
{
    const { library } = loadLibrary();
    library.female.bottomOuter.Create("one", { color: { color1: [ 0.25, 0.5, 0.75, 1 ] } });
    library.palettes.Create("paint", {});
    library.patterns.Create("pattern", { layer1: {} });
    library.female.bottomOuter.folder = "changed locally";
    const values = blue.classes.graph.GetValues(library, { skipGUIDs: true });
    assert.equal("generic" in values, false);
    assert.equal("foundation" in values, false);
    for (const name of typeNames)
    {
        assert.deepEqual(Object.keys(values.female[name]).filter(key => !key.startsWith("_")), [ "listing" ], name);
    }
    const restored = blue.classes.graph.ClassFrom(classes.CjsAvatarNextLibrary, values);
    assert.equal(restored.female.bottomOuter.folder, "bottomouter");
    assert.equal((await restored.female.bottomOuter.Fetch("one")).color.color1[0], 0.25);
    assert.equal(ClassInfo.exposeToBlue((await restored.palettes.Fetch("paint")).constructor).classId, "CjsAvatarNextPartDataColor");
    const changed = blue.classes.graph.ClassFrom(classes.CjsAvatarNextPartDataBottomOuter, { folder: "injected" });
    assert.equal(changed.folder, "bottomouter");
    for (const name of typeNames)
    {
        for (const key of [ "paletteMenu", "paletteLabel", "optionLabel", "optionNamesPalette", "sectionFields" ]) assert.equal(key in restored.female[name], false, name + "." + key);
    }
    for (const row of restored.generic.animationLayers) { assert.equal("title" in row, false); assert.equal("layerClass" in row, false); }
    for (const key of [ "sculptControls", "sculptGroups" ]) for (const row of restored.generic[key]) assert.equal("title" in row, false);
});
