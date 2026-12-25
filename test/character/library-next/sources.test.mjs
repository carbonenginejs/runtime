import assert from "node:assert/strict";
import test from "node:test";
import { classes, ClassInfo, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
const { BluePaths, BlueResMan, BlueResFileSystemRemote, CjsLoadingObject, RemoteFileCache, blue } = await runtime("blue/index.js");
await runtime("trinity/index.js");
const { CjsAvatarNextDataMgr, CjsAvatarNextLibrary } = classes;
const resources = await clientResources();
const root = "res:/graphics/character/female/paperdoll/";
const folder = root + "bottomouter/sample/";
const typePath = folder + "types/sample.type";
const files = new Map([
    [ typePath, "!!python/tuple [bottomouter/sample, v1, red]" ],
    [ folder + "metadata.yaml", "numColorAreas: 2\ndependantModifiers: []\noccludesModifiers: []" ],
    [ folder + "v1/metadata.yaml", "numColorAreas: 1\nforcesLooseTop: true\ndependantModifiers: [{path: utilityshapes/tuckshape, weight: 0.5}, {path: dependants/drape, weight: 0}]\noccludesModifiers: [{path: topouter/hidden}, {path: utilityshapes/tuckshape}]" ],
    [ folder + "red.color", "colors: [[0.25, 0.5, 0.75, 1], [0, 0, 0, 1], [0, 0, 0, 1]]\npattern: camo" ],
    [ folder + "colorize_body_l.png", "" ],
    [ folder + "v1/colorize_body_l.png", "" ],
    [ folder + "v1/colorize_body_l_4k.png", "" ],
    [ folder + "sample.red", "" ],
    [ root + "dependants/drape/metadata.yaml", "{}" ],
    [ root + "eyes/colors/red.color", "colors: [[1, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0, 1]]" ],
    [ "res:/graphics/character/patterns/camo_z.dds", "" ]
]);

async function content(t, paths, read)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex(paths.map((path, i) => `${path},synthetic/${i},checksum,1`).join("\n"));
    const indexed = new BluePaths();
    indexed.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: read } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths: indexed, resMan });
    t.after(() => { Object.assign(blue, previous); resMan.Clear(); });
    return resMan;
}

test("lazy lists load nothing; concurrent Fetch shares each typed source request and returns owned copies", async t =>
{
    const resMan = await content(t, [...files.keys()], async path => new TextEncoder().encode(files.get(path)));
    const original = resMan.LoadObject.bind(resMan), calls = new Map();
    t.mock.method(resMan, "LoadObject", (...args) => { calls.set(args[0], (calls.get(args[0]) ?? 0) + 1); return original(...args); });
    const mgr = new CjsAvatarNextDataMgr();
    t.after(() => mgr.Clear());
    assert.equal(await mgr.LoadSources(true), true);
    const library = mgr.GetLibrary();
    assert.equal(calls.size, 0);
    assert.deepEqual(library.female.bottomOuter.ListNames(), ["sample"]);
    assert.equal(library.female.bottomOuter.Has("sample"), true);
    assert.equal(calls.size, 0);
    const [a, b] = await Promise.all([library.female.bottomOuter.Fetch("sample"), library.female.bottomOuter.Fetch("sample")]);
    assert.ok(a !== null && b !== null);
    assert.equal(calls.get(typePath), 1);
    assert.ok([...calls.values()].every(count => count === 1));
    assert.equal(ClassInfo.exposeToBlue(a.constructor).classId, "CjsAvatarNextPartDataBottomOuterItem");
    assert.equal(a.folder, "bottomouter/sample");
    assert.equal(a.model, folder + "sample.black");
    assert.equal(a.numColorAreas, 1);
    assert.equal(a.flags.forcesLooseTop, true);
    assert.equal(a.shapes.requests[0].path, "utilityshapes/tuckshape");
    assert.equal(a.shapes.requests[0].weight.value, 0.5);
    assert.equal(a.shapes.occlusions[0].weight.value, 1);
    assert.equal(a.dependantParts[0].path, "dependants/drape");
    assert.equal(a.dependantParts[0].weight.value, 0);
    assert.equal(a.dependants[0].str, "dependants/drape");
    assert.equal(a.occludes[0].str, "topouter/hidden");
    assert.equal(a.color.color1[0], 0.25);
    assert.equal(a.color.pattern, "camo");
    assert.equal(a.palette, "");
    assert.equal(a.offeredPalettes.length, 0);
    assert.deepEqual(a.maps.find(row => row.role === "l").tiers.map(row => row.path), [folder + "v1/colorize_body_l.png", folder + "v1/colorize_body_l_4k.png"]);
    a.color.color1[0] = 1;
    assert.equal(b.color.color1[0], 0.25);
    assert.equal((await library.female.bottomOuter.Fetch("sample")).color.color1[0], 0.25);
    assert.equal(library.patterns.Has("camo"), true);
    const pattern = await library.patterns.Fetch("camo");
    assert.equal(pattern.layer1.textureResFilePath, "res:/graphics/character/patterns/camo_z.dds");
    assert.equal(calls.has(pattern.layer1.textureResFilePath), false, "texture paths are not decoded or downloaded");
});

test("eager and lazy builds agree; content-only document reload and session edits preserve ownership", async t =>
{
    await content(t, [...files.keys()], async path => new TextEncoder().encode(files.get(path)));
    const lazy = new CjsAvatarNextDataMgr();
    await lazy.LoadSources(true);
    const expected = await lazy.GetLibrary().female.bottomOuter.Fetch("sample");
    lazy.Clear();
    const eager = new CjsAvatarNextDataMgr();
    t.after(() => eager.Clear());
    await eager.LoadSources(false);
    const library = eager.GetLibrary();
    const actual = await library.female.bottomOuter.Fetch("sample");
    assert.deepEqual(blue.classes.graph.GetValues(actual, {skipGUIDs:true}), blue.classes.graph.GetValues(expected, {skipGUIDs:true}));
    assert.ok(library.palettes.listing.every(entry => entry.item !== null));
    assert.ok(library.patterns.listing.every(entry => entry.item !== null));
    const values = blue.classes.graph.GetValues(library, {skipGUIDs:true});
    assert.equal(Object.hasOwn(values, "generic"), false);
    const restored = blue.classes.graph.ClassFrom(CjsAvatarNextLibrary, values);
    const mgr = new CjsAvatarNextDataMgr();
    t.after(() => mgr.Clear());
    assert.equal(mgr.SetData(restored), true);
    const edit = await restored.female.bottomOuter.Fetch("sample");
    edit.numColorAreas = 2;
    restored.female.bottomOuter.Set("sample", edit);
    edit.numColorAreas = 3;
    assert.equal((await restored.female.bottomOuter.Fetch("sample")).numColorAreas, 2);
});

test("clearing overlapping managers restores the original loader without reviving a cleared owner", async t =>
{
    const resMan = await content(t, [...files.keys()], async path => new TextEncoder().encode(files.get(path)));
    const before = CjsLoadingObject.getObjectLoader("type");
    const first = new CjsAvatarNextDataMgr(), second = new CjsAvatarNextDataMgr();
    t.after(() => { first.Clear(); second.Clear(); });
    await first.LoadSources(true);
    const firstLoader = CjsLoadingObject.getObjectLoader("type");
    await second.LoadSources(true);
    const secondLoader = CjsLoadingObject.getObjectLoader("type");
    assert.notEqual(firstLoader, secondLoader);
    first.Clear();
    assert.equal(CjsLoadingObject.getObjectLoader("type"), secondLoader);
    second.Clear();
    assert.equal(CjsLoadingObject.getObjectLoader("type"), before);
});

test("missing named colour retains offers; required-model failure stays listed and skips the build", async t =>
{
    const changed = new Map(files);
    changed.set(typePath, "!!python/tuple [bottomouter/sample, v1, absent]");
    const missing = root + "accessories/glasses/absent/types/absent.type";
    changed.set(missing, "!!python/tuple [accessories/glasses/absent, '', '']");
    await content(t, [...changed.keys()], async path => new TextEncoder().encode(changed.get(path)));
    const mgr = new CjsAvatarNextDataMgr();
    t.after(() => mgr.Clear());
    await mgr.LoadSources(true);
    const library = mgr.GetLibrary();
    const item = await library.female.bottomOuter.Fetch("sample");
    assert.equal(item.color, null);
    assert.deepEqual(item.offeredPalettes.map(row => row.name), ["red"]);
    assert.equal(await library.female.glasses.Fetch("absent"), null);
    assert.equal(library.female.glasses.Has("absent"), true);
});

test("manager forgets null and rejected fetches; reset separates old pending failures from new requests", async t =>
{
    const previous = blue.resMan;
    t.after(() => { blue.resMan = previous; });
    let count = 0;
    blue.resMan = { LoadObject: async () => { count++; return count === 1 ? null : {value:2}; } };
    try
    {
    const mgr = new CjsAvatarNextDataMgr();
    mgr.SetData(new CjsAvatarNextLibrary());
    assert.equal(await mgr.LoadSourceData("res:/null.type"), null);
    assert.deepEqual(await mgr.LoadSourceData("res:/null.type"), {value:2});
    await mgr.LoadSourceData("res:/null.type");
    assert.equal(count, 2);
    let rejectOld;
    blue.resMan.LoadObject = () => new Promise((resolve, reject) => { rejectOld = reject; });
    const pending = mgr.LoadSourceData("res:/throw.type");
    const rejected = assert.rejects(pending, /old request/);
    await Promise.resolve();
    mgr.SetData(new CjsAvatarNextLibrary());
    blue.resMan.LoadObject = async () => ({value:3});
    const next = mgr.LoadSourceData("res:/throw.type");
    rejectOld(new Error("old request"));
    await rejected;
    assert.deepEqual(await next, {value:3});
    assert.equal(mgr.LoadSourceData("res:/throw.type"), next);
    let throws = 0;
    blue.resMan.LoadObject = async () => { if (++throws === 1) throw new Error("retry"); return {value:4}; };
    await assert.rejects(mgr.LoadSourceData("res:/retry.type"), /retry/);
    assert.deepEqual(await mgr.LoadSourceData("res:/retry.type"), {value:4});
    assert.equal(throws, 2);
    }
    finally { blue.resMan = previous; }
});

test("a prebuilt YAML library loads through resMan and keeps typed editable items", async t =>
{
    const path = "res:/library-next-test.yaml";
    const yaml = `_type: CjsAvatarNextLibrary
female:
  bottomOuter:
    _type: CjsAvatarNextPartDataBottomOuter
    listing:
    - _type: CjsAvatarNextPartDataListEntry
      name: saved
      item:
        _type: CjsAvatarNextPartDataBottomOuterItem
        name: saved
        folder: bottomouter/saved
        numColorAreas: 2
`;
    const resMan = await content(t, [path], async () => new TextEncoder().encode(yaml));
    const original = resMan.LoadObject.bind(resMan);
    const load = t.mock.method(resMan, "LoadObject", (...args) => original(...args));
    const mgr = new CjsAvatarNextDataMgr();
    t.after(() => mgr.Clear());
    assert.deepEqual(await Promise.all([mgr.LoadData(path), mgr.LoadData(path)]), [true, true]);
    assert.equal(load.mock.calls.length, 1);
    const library = mgr.GetLibrary();
    const item = await library.female.bottomOuter.Fetch("saved");
    assert.equal(ClassInfo.exposeToBlue(item.constructor).classId, "CjsAvatarNextPartDataBottomOuterItem");
    assert.equal(item.folder, "bottomouter/saved");
    assert.equal(item.numColorAreas, 2);
    assert.equal(library.female.bottomOuter.folder, "bottomouter");
    item.numColorAreas = 3;
    library.female.bottomOuter.Set("saved", item);
    assert.equal((await library.female.bottomOuter.Fetch("saved")).numColorAreas, 3);
});

test("real tools-core content: unloaded listing, concurrent item build, source values and eager sample", {skip:resources.skip ?? false, timeout:600000}, async t =>
{
    const paths = resources.Paths(".type").concat(resources.Paths(".yaml"), resources.Paths(".color"), resources.Paths(".base"), resources.Paths(".proj"), resources.Paths(".png"), resources.Paths(".red"), resources.Paths(".black"), resources.Paths(".dds"), resources.Paths(".gr2"));
    const resMan = await content(t, paths, path => resources.Read(path));
    const original = resMan.LoadObject.bind(resMan), counts = new Map();
    t.mock.method(resMan, "LoadObject", (...args) => { counts.set(args[0], (counts.get(args[0]) ?? 0) + 1); return original(...args); });
    const mgr = new CjsAvatarNextDataMgr();
    t.after(() => mgr.Clear());
    await mgr.LoadSources(true);
    const library = mgr.GetLibrary();
    assert.equal(counts.size, 0);
    for (const sex of ["female", "male"]) assert.equal(library[sex].eyelashes.ListNames().length, 1, sex + " eyelashes");
    const name = library.female.bottomOuter.ListNames()[0];
    assert.ok(name);
    const [a,b] = await Promise.all([library.female.bottomOuter.Fetch(name), library.female.bottomOuter.Fetch(name)]);
    assert.ok(a !== null && b !== null);
    assert.notEqual(a,b);
    const entry = library.female.bottomOuter.listing.find(row => row.name === name);
    const source = await mgr.LoadSourceData(entry.path);
    assert.equal(a.folder, source.partPath.toLowerCase());
    assert.equal(a.variation, source.variation.toLowerCase());
    assert.ok([...counts.values()].every(count => count === 1));
    assert.ok(![...counts.keys()].some(path => path.endsWith(".fsdbinary")));
    // Eagerly materialize a bounded real-content listing; the whole corpus runs with the corpus proofs, not here.
    for (const owner of [library.female, library.male])
      for (const value of Object.values(owner))
        if (blue.classes.DynamicCast(value, classes.CjsAvatarNextPartData) !== null)
            while (value.listing.length > (owner === library.female ? 1 : 0)) value.listing.Remove(value.listing.length - 1);
    while (library.palettes.listing.length > 2) library.palettes.listing.Remove(library.palettes.listing.length - 1);
    while (library.patterns.listing.length > 2) library.patterns.listing.Remove(library.patterns.listing.length - 1);
    await mgr._builder.BuildAll(mgr);
    assert.ok(library.female.eyelashes.listing[0].item !== null);
    assert.ok(library.female.skin.listing[0].item.bases.length > 0);
    assert.ok(library.female.archetype.listing[0].item.head !== "");
    assert.ok(library.palettes.listing.every(row => row.item !== null));
    assert.ok(library.patterns.listing.every(row => row.item !== null));
    assert.ok([...counts.values()].every(count => count === 1));
    console.log("tools-core build", resources.build, "real sources requested", counts.size);
});

test("uniform sex-owner routing separates identical names in lazy and eager builds", async t =>
{
    const both = new Map(files);
    for (const [path, value] of files)
        if (path.startsWith(root)) both.set(path.replace("/female/", "/male/"), value.replace("0.25", "0.75"));
    const reads = new Map();
    await content(t, [...both.keys()], async path =>
    {
        reads.set(path, (reads.get(path) ?? 0) + 1);
        return new TextEncoder().encode(both.get(path));
    });
    const lazy = new CjsAvatarNextDataMgr();
    t.after(() => lazy.Clear());
    await lazy.LoadSources(true);
    const first = lazy.GetLibrary();
    assert.equal(reads.size, 0);
    for (const sex of ["female", "male"])
        assert.deepEqual(first[sex].bottomOuter.ListNames(), ["sample"]);
    const female = await first.female.bottomOuter.Fetch("sample"), male = await first.male.bottomOuter.Fetch("sample");
    assert.equal(female.color.color1[0], 0.25);
    assert.equal(male.color.color1[0], 0.75);
    assert.match(female.model, /\/female\//);
    assert.match(male.model, /\/male\//);
    assert.ok([...reads.values()].every(count => count === 1));
    lazy.Clear();
    const eager = new CjsAvatarNextDataMgr();
    t.after(() => eager.Clear());
    await eager.LoadSources(false);
    const second = eager.GetLibrary();
    assert.deepEqual(blue.classes.graph.GetValues(await second.female.bottomOuter.Fetch("sample"), { skipGUIDs: true }), blue.classes.graph.GetValues(female, { skipGUIDs: true }));
    assert.deepEqual(blue.classes.graph.GetValues(await second.male.bottomOuter.Fetch("sample"), { skipGUIDs: true }), blue.classes.graph.GetValues(male, { skipGUIDs: true }));
    assert.deepEqual(second.patterns.ListNames(), ["camo"]);
    assert.ok(second.female.bottomOuter.listing.every(row => !("sex" in row) && !("sex" in row.item)));
});

test("shared named palettes remain references for selected and offered colours", async t =>
{
    const selected = root + "makeup/eyes/sample/types/selected.type";
    const offered = root + "makeup/eyes/sample/types/offered.type";
    const palette = root + "makeup/eyes/colors/red.color";
    const sources = new Map(files);
    sources.set(palette, files.get(root + "eyes/colors/red.color"));
    sources.set(selected, "!!python/tuple [makeup/eyes/sample, '', red]");
    sources.set(offered, "!!python/tuple [makeup/eyes/sample, '', '']");
    await content(t, [...sources.keys()], async path => new TextEncoder().encode(sources.get(path)));
    const manager = new CjsAvatarNextDataMgr();
    t.after(() => manager.Clear());
    await manager.LoadSources(true);
    const library = manager.GetLibrary();
    const chosen = await library.female.eyes.Fetch("selected");
    assert.equal(chosen.palette, palette);
    assert.equal(chosen.color, null);
    const choices = await library.female.eyes.Fetch("offered");
    assert.equal(choices.offeredPalettes[0].palette, palette);
    assert.equal(choices.offeredPalettes[0].color, null);
    assert.equal((await library.palettes.Fetch(palette)).color1[0], 1);
});
