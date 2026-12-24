import assert from "node:assert/strict";
import test from "node:test";
import { classes, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
const { BlueResMan, blue } = await runtime("blue/index.js");
const { CjsYamlFormat } = await runtime("resource/formats/yaml/CjsYamlFormat.js");

test("incomplete prebuilt fails before replacing the live library or its lazy source route", async t =>
{
    const incomplete = new classes.CjsAvatarNextLibrary();
    const row = new classes.CjsAvatarNextPartDataListEntry();
    row.name = "unresolved-shirt";
    incomplete.female.topOuter.listing.push(row);
    let saved = CjsYamlFormat.write(blue.classes.graph.GetValues(incomplete, {skipGUIDs:true})), reads = 0;
    const resMan = new BlueResMan({autoPurgePolicy:false, source:{Read:async () => {reads++;return new TextEncoder().encode(saved);}}});
    await configureResourceManager(resMan);
    const previous = {resMan:blue.resMan};
    Object.assign(blue, {resMan});
    const manager = new classes.CjsAvatarNextDataMgr();
    t.after(() => {manager.Clear(); resMan.Clear(); Object.assign(blue, previous);});
    const working = new classes.CjsAvatarNextLibrary();
    manager.SetData(working);
    const lazy = new classes.CjsAvatarNextPartDataListEntry();
    lazy.name = "live-lazy-shirt";
    working.female.topOuter.listing.push(lazy);
    let builds = 0;
    const builder = {BuildItem: async () => {builds++; return new classes.CjsAvatarNextPartDataTopOuterItem();}};
    manager._builder = builder;
    const unrelated = {promise: Promise.resolve({value:7}), value: {value:7}};
    manager._sourceData.set("res:/unrelated.type", unrelated);
    const rejected = await Promise.allSettled([manager.LoadData("res:/synthetic/incomplete.cjsavatar"), manager.LoadData("res:/synthetic/incomplete.cjsavatar")]);
    for (const result of rejected) {assert.equal(result.status,"rejected");assert.match(result.reason.message,/female\.topouter\/unresolved-shirt/);}
    assert.equal(manager.GetLibrary(), working);
    assert.equal(manager._builder, builder);
    assert.equal(working.female.topOuter.Has("live-lazy-shirt"), true);
    await working.female.topOuter.Fetch("live-lazy-shirt");
    assert.equal(builds, 1);
    assert.equal(manager._sourceData.get("res:/unrelated.type"), unrelated);
    assert.equal(reads, 1, "concurrent loads share the rejected acquisition");
    incomplete.female.topOuter.Set("unresolved-shirt", new classes.CjsAvatarNextPartDataTopOuterItem());
    saved = CjsYamlFormat.write(blue.classes.graph.GetValues(incomplete, {skipGUIDs:true}));
    assert.equal(await manager.LoadData("res:/synthetic/incomplete.cjsavatar"), true);
    assert.equal(reads, 2, "same-path repaired content is reacquired without resetting the manager");
    assert.ok(await manager.GetLibrary().female.topOuter.Fetch("unresolved-shirt"));
});

test("emission rejects unresolved rows across all lists but accepts nullable item fields and empty lists", () =>
{
    const library = new classes.CjsAvatarNextLibrary();
    const a = new classes.CjsAvatarNextPartDataListEntry(); a.name = "shirt";
    const b = new classes.CjsAvatarNextPartDataPaletteListEntry(); b.name = "red";
    const c = new classes.CjsAvatarNextPartDataPatternListEntry(); c.name = "stripe";
    const d = new classes.CjsAvatarNextPartDataListEntry(); d.name = "head/support";
    library.female.topOuter.listing.push(a);
    library.palettes.listing.push(b);
    library.patterns.listing.push(c);
    library.male.parts.listing.push(d);
    assert.throws(() => classes.CjsAvatarNextLibraryBuilder.getValues(library), error => {
        for (const name of ["female.topouter/shirt", "palettes/red", "patterns/stripe", "male.parts/head/support"])
            assert.ok(error.message.includes(name), name);
        return true;
    });
    library.female.topOuter.Set("shirt", new classes.CjsAvatarNextPartDataTopOuterItem());
    library.palettes.Set("red", new classes.CjsAvatarNextPartDataColor());
    library.patterns.Set("stripe", new classes.CjsAvatarNextPartDataPattern());
    library.male.parts.Set("head/support", new classes.CjsAvatarNextFoundationPartItem());
    const values = classes.CjsAvatarNextLibraryBuilder.getValues(library);
    assert.equal(values.female.topOuter.listing[0].item.palette, "");
    assert.equal(values.female.topOuter.listing[0].item.color, null);
    assert.equal(values.male.parts.listing[0].item.metadataResFilePath, "");
    assert.equal(Object.hasOwn(values, "generic"), false);
});
