import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataCategory, CjsCharacterGeneric, CjsCharacterLibrary, CjsCharacterLibraryManager } from "../../../npm/dist/character/index.js";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { genericDefaults } from "../../../npm/dist/character/avatar/data/defaults/generic.js";
import { CjsCharacterTextureRoles } from "../../../npm/dist/character/avatar/data/CjsCharacterTextureRoles.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import "../../support/frameLoop.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const MALE = "res:/graphics/character/male/paperdoll/";
const META = "!!python/object:paperDoll.AvatarPartMetaData\n";
const COLOR = "colors: [!!python/tuple [0.5,0,0,1], !!python/tuple [0,0.5,0,1], !!python/tuple [0,0,0.5,1]]\npattern: ''\n";
const OPAQUE = "opaque";

/** A synthetic build of the categories whose rules moved from Graphene: hair and accessories. */
function fixture(t, additions = {})
{
    const text = new Map([
        // A style with a variation folder, its own palette its type does not name, and its colour areas stated.
        [ "hair/hair_bob_02/types/hair_bob_02.type", "!!python/tuple [hair/hair_bob_02, v1, '']\n" ],
        [ "hair/hair_bob_02/metadata.yaml", META + "numColorAreas: 2\n" ],
        [ "hair/hair_bob_02/rbvf.color", COLOR ],
        [ "hair/hair_bob_02/colorize_hair_l.png", OPAQUE ],
        [ "hair/hair_bob_02/colorize_hair_z.png", OPAQUE ],
        [ "hair/hair_bob_02/comp_hair_n.png", OPAQUE ],
        [ "hair/hair_bob_02/v1/colorize_hair_l.png", OPAQUE ],
        // A style whose type names its own palette.
        [ "hair/aura_hp/types/aura_hp.type", "!!python/tuple [hair/aura_hp, '', aura]\n" ],
        [ "hair/aura_hp/metadata.yaml", META + "numColorAreas: 1\n" ],
        [ "hair/aura_hp/aura.color", COLOR ],
        [ "hair/aura_hp/comp_hair_d.png", OPAQUE ],
        [ "hair/colors/brown_a.color", COLOR ],
        [ "hair/colors/brown_bc.color", COLOR ],
        // An accessory with a variation folder and an alternative texture source.
        [ "accessories/glasses/glasses01/types/glasses01.type", "!!python/tuple [accessories/glasses/glasses01, v1, gold]\n" ],
        [ "accessories/glasses/glasses01/metadata.yaml", META + "numColorAreas: 2\nalternativeTextureSourcePath: accessories/shared/Metal\n" ],
        [ "accessories/glasses/glasses01/v1/colorize_head_l.png", OPAQUE ],
        [ "accessories/glasses/glasses01/colorize_acc_z.png", OPAQUE ],
        [ "accessories/glasses/glasses01/normal_n.png", OPAQUE ],
        [ "accessories/glasses/glasses01/gold.color", COLOR ],
        [ "accessories/glasses/glasses01/glasses01.black", OPAQUE ],
        [ "accessories/glasses/glasses01/glasses01_lod1.black", OPAQUE ],
        [ "accessories/glasses/glasses01/stripes.color", COLOR.replace("pattern: ''", "pattern: 'res:/graphics/character/stripes.png'") ],
        // An item whose part ships only a lower LOD is not offered.
        [ "accessories/glasses/glasses02/types/glasses02.type", "!!python/tuple [accessories/glasses/glasses02, '', '']\n" ],
        [ "accessories/glasses/glasses02/glasses02_lod1.black", OPAQUE ],
        [ "accessories/shared/metal/comp_acc_s.png", OPAQUE ],
        [ "accessories/shared/metal/silver.color", COLOR ],
        // A piercing type naming a part in another location; the part has no metadata.
        [ "accessories/piercings/set01/types/stud02.type", "!!python/tuple [accessories/earslow/stud02, '', '']\n" ],
        [ "accessories/piercings/set01/default.color", COLOR ],
        // Lashes ship their maps and no palette; a folder without types/ is not an option.
        [ "makeup/eyelashes/eyelashes_01/types/eyelashes_01.type", "!!python/tuple [makeup/eyelashes/eyelashes_01, '', '']\n" ],
        [ "makeup/eyelashes/eyelashes_01/colorize_head_l.png", OPAQUE ],
        [ "makeup/eyelashes/eyelashes_01/colorize_head_z.png", OPAQUE ],
        [ "makeup/eyelashes/eyelashes_01/comp_head_s.png", OPAQUE ],
        [ "makeup/eyelashes/eyelashes_02/colorize_head_l.png", OPAQUE ],
        [ "accessories/earslow/stud02/comp_acc_d.png", OPAQUE ],
        [ "accessories/earslow/stud02/stud02.black", OPAQUE ],
        // Beards (male): a colourised style with its own default palette, and a baked one with a variation.
        [ MALE + "beard/beard_01/types/beard_01.type", "!!python/tuple [beard/beard_01, '', '']\n" ],
        [ MALE + "beard/beard_01/colorize_head_l.png", OPAQUE ],
        [ MALE + "beard/beard_01/colorize_head_z.png", OPAQUE ],
        [ MALE + "beard/beard_01/comp_head_s.png", OPAQUE ],
        [ MALE + "beard/beard_01/default.color", COLOR ],
        [ MALE + "beard/beard_01/stubble.black", OPAQUE ],
        [ MALE + "beard/fiveoc/types/fiveoc.type", "!!python/tuple [beard/fiveoc, v1, '']\n" ],
        [ MALE + "beard/fiveoc/comp_head_d.png", OPAQUE ],
        [ MALE + "beard/fiveoc/v1/comp_head_d.png", OPAQUE ],
        [ MALE + "beard/fiveoc/v1/default.color", COLOR ]
    ].map(([ path, value ]) => [ path.startsWith("res:") ? path : ROOT + path, value ]));
    for (const [path, value] of Object.entries(additions))
    {
        if (value === null) text.delete(path);
        else text.set(path, value);
    }
    const cache = new RemoteFileCache();
    cache.AddFileIndex([ ...text.keys() ].map((path, index) => `${path},synthetic/${index},checksum,1`).join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => new TextEncoder().encode(text.get(path)) } });
    const library = new CjsCharacterLibraryManager();
    const previous = installBlueServices({ paths, resMan, characterLibrary: library }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    library.Initialize({ resMan });
    return library;
}

const local = path => path.slice(ROOT.length);

/** Synthetic redirects into and out of glasses, with conflicting palette choices and repeated basename ids. */
function locationFixture(t, sex = "female", extra = {})
{
    const root = `res:/graphics/character/${sex}/paperdoll/`;
    const text = Object.fromEntries(Object.entries({
        "accessories/glasses/first/types/shared.type": "!!python/tuple [accessories/glasses/first, v1, GoLd]\n",
        "accessories/glasses/first/types/empty.type": "!!python/tuple [accessories/glasses/first, v1, '']\n",
        "accessories/glasses/first/types/missing.type": "!!python/tuple [accessories/glasses/first, v1, missing]\n",
        "accessories/glasses/first/first.black": OPAQUE,
        "accessories/glasses/first/metadata.yaml": META + "numColorAreas: 2\n",
        "accessories/glasses/first/v1/metadata.yaml": META + "numColorAreas: 1\n",
        "accessories/glasses/first/0pattern.color": COLOR.replace("pattern: ''", "pattern: 'res:/synthetic.png'"),
        "accessories/glasses/first/a.color": COLOR,
        "accessories/glasses/first/default.color": COLOR,
        "accessories/glasses/first/default_a.color": COLOR,
        "accessories/glasses/first/gold.color": COLOR,
        "accessories/glasses/second/types/shared.type": "!!python/tuple [accessories/glasses/second, '', '']\n",
        "accessories/glasses/second/second.black": OPAQUE,
        "accessories/glasses/outward/types/nose.type": "!!python/tuple [accessories/nose/pin, '', '']\n",
        "accessories/nose/pin/pin.black": OPAQUE,
        "accessories/glasses/lod/types/lod.type": "!!python/tuple [accessories/glasses/lod, '', '']\n",
        "accessories/glasses/lod/lod_lod1.black": OPAQUE,
        "accessories/piercings/set01/types/shared.type": "!!python/tuple [accessories/glasses/first, v1, '']\n",
        ...extra
    }).map(([ path, value ]) => [ root + path, value ]));
    return { ...installPartsLibrary(t, root, Object.keys(text), { text }), root };
}

/** Replace the library through its public installation path, preserving the fixture's loaded/source records. */
function installGeneric(library, generic)
{
    const data = library.GetLibrary();
    data.generic = CjsGraph.from(CjsCharacterGeneric, generic, { initialize: false });
    library.InstallLibrary(data);
}

test("location options are opt-in, preserve raw recipes and source identities, and do not share returned state", async t =>
{
    for (const sex of [ "female", "male" ]) await t.test(sex, async t =>
    {
        const { library } = locationFixture(t, sex);
        const raw = await library.FetchOptions(sex, "accessories/glasses");
        const recipe = await library.ResolveRecipeEntry(sex, { path: "accessories/glasses/first", variation: "v1", colorVariation: "" });
        const [ routed, again ] = await Promise.all([
            library.FetchOptions(sex, "accessories/glasses", { resolveLocation: true }),
            library.FetchOptions(sex, "accessories/glasses", { resolveLocation: true })
        ]);
        assert.deepEqual(routed.map(value => value.selectionId), [ "glasses/first/empty", "glasses/first/missing", "glasses/first/shared",
            "glasses/second/shared", "piercings/set01/shared" ]);
        assert.ok(raw.some(value => value.id === "nose"), "an outward redirect stays in the raw source listing");
        assert.ok(!raw.some(value => value.id === "lod"));
        assert.ok(raw.every(value => !Object.hasOwn(value, "selectionId") && !Object.hasOwn(value, "destinationCategory")));
        const incoming = routed.at(-1);
        assert.equal(incoming.id, "shared");
        assert.equal(incoming.category, "accessories/piercings");
        assert.equal(incoming.destinationCategory, "accessories/glasses");
        assert.ok(incoming.typePath.endsWith("/accessories/piercings/set01/types/shared.type"));
        assert.equal(routed.filter(value => value.id === "shared").length, 3, "basename ids are not selection keys");
        assert.deepEqual(await library.FetchOptions(sex, "accessories/glasses"), raw);
        assert.deepEqual(await library.ResolveRecipeEntry(sex, { path: "accessories/glasses/first", variation: "v1", colorVariation: "" }), recipe);
        assert.deepEqual(await library.ResolveRecipeEntry(sex, { path: "accessories/nose/pin" }), { category: "accessories/nose", option: null });
        routed[0].typePaths.length = 0;
        assert.equal(again[0].typePaths.length, 1);
        assert.equal((await library.FetchOptions(sex, "accessories/glasses", { resolveLocation: true }))[0].typePaths.length, 1);
    });
});

test("routed palette precedence is provided then case-normalized variant then first offered, while raw precedence stays unchanged", async t =>
{
    const { library, root } = locationFixture(t);
    const routed = await library.FetchOptions("female", "accessories/glasses", { resolveLocation: true });
    const get = id => routed.find(value => value.selectionId === "glasses/first/" + id);
    const palette = name => root + "accessories/glasses/first/" + name + ".color";
    assert.deepEqual((await library.FetchPalettes(get("shared"))).map(value => value.name), [ "a", "default", "default_a", "gold" ]);
    assert.equal((await library.ResolveColors(get("shared"))).palette, palette("gold"));
    assert.equal((await library.ResolveColors(get("shared"), { palette: "default" })).palette, palette("default"));
    for (const id of [ "empty", "missing" ]) assert.equal((await library.ResolveColors(get(id))).palette, palette("a"));
    const raw = (await library.FetchOptions("female", "accessories/glasses")).find(value => value.id === "empty");
    assert.equal((await library.ResolveColors(raw)).palette, palette("default"));
    const colors = await library.ResolveColors(get("empty"), { colors: [ [ 1, 0, 1, 1 ], null, [ 1, 1, 1, 1 ] ] });
    assert.deepEqual(colors.colors.map(value => value && Array.from(value)), [ [ 1, 0, 1, 1 ], [ 0, .5, 0, 1 ], null ]);
    assert.equal((await library.ResolveColors(routed.find(value => value.selectionId === "glasses/second/shared"))).palette, null);
});

test("old installed category records inherit new location fields only, and route caches change on installation", async t =>
{
    const { library } = locationFixture(t);
    const before = await library.FetchOptions("female", "accessories/glasses", { resolveLocation: true });
    const old = { name: "accessories/glasses", options: "type", maps: "accessory", palettes: "folders", areas: "stated", requiresModel: true };
    installGeneric(library, { categories: [ old ] });
    const rules = library.GetCategoryRules().get(old.name);
    assert.deepEqual(rules.paletteOrder, [ "provided", "variant", "first" ]);
    assert.equal(rules.selectionRoot, "accessories/");
    assert.equal(rules.occlusionSource, "base");
    assert.equal(rules.skipPatternedPalettes, false, "existing fields still replace rather than inherit");
    assert.equal(rules.partFailure, "", "existing fields retain their neutral storage default");
    assert.deepEqual(await library.FetchOptions("female", old.name, { resolveLocation: true }), before);
    installGeneric(library, { categories: [ { ...old, optionSources: [ "accessories/piercings", old.name, "accessories/piercings" ],
        paletteOrder: [ "first" ], occlusionSource: "base", selectionRoot: "accessories/" } ] });
    const reordered = await library.FetchOptions("female", old.name, { resolveLocation: true });
    assert.equal(reordered[0].selectionId, "piercings/set01/shared", "a repeated source keeps first insertion position");
    assert.equal(reordered.length, before.length, "repeated sources do not duplicate selections");
    assert.deepEqual(library.GetCategoryRules().get(old.name).paletteOrder, [ "first" ]);
});

test("location configuration and failed queries remain explicit and retryable", async t =>
{
    const { library } = locationFixture(t);
    await assert.rejects(library.FetchOptions("female", "hair", { resolveLocation: true }), /Incomplete location/);
    await assert.rejects(library.FetchOptions("female", "accessories/glasses", { resolveLocation: "yes" }), /boolean/);
    const spy = t.mock.method(library, "FetchOptionPart", async () => { throw new Error("transient type read"); });
    await assert.rejects(library.FetchOptions("female", "accessories/glasses", { resolveLocation: true }), /transient/);
    spy.mock.restore();
    assert.equal((await library.FetchOptions("female", "accessories/glasses", { resolveLocation: true })).length, 5);
    installGeneric(library, { categories: [ { name: "accessories/glasses", paletteOrder: [ "unknown" ] } ] });
    assert.throws(() => library.GetCategoryRules(), /Unknown palette order/);
});

test("location resolution accepts category-direct types and rejects malformed or out-of-root identities", async t =>
{
    await t.test("category-direct type", async t =>
    {
        const { library } = locationFixture(t, "female", {
            "accessories/glasses/types/direct.type": "!!python/tuple [accessories/glasses/first, v1, GoLd]\n"
        });
        const raw = (await library.FetchOptions("female", "accessories/glasses")).find(value => value.id === "direct");
        const routed = (await library.FetchOptions("female", "accessories/glasses", { resolveLocation: true }))
            .find(value => value.selectionId === "glasses/direct");
        assert.deepEqual(routed, { ...raw, selectionId: "glasses/direct", destinationCategory: "accessories/glasses" });
    });
    await t.test("empty type basename", async t =>
    {
        const { library } = locationFixture(t, "female", {
            "accessories/glasses/bad/types/.type": "!!python/tuple [accessories/glasses/first, '', '']\n"
        });
        assert.ok((await library.FetchOptions("female", "accessories/glasses")).some(value => value.id === ""));
        await assert.rejects(library.FetchOptions("female", "accessories/glasses", { resolveLocation: true }), /Invalid location option type path/);
    });
    await t.test("source outside the configured identity root", async t =>
    {
        const { library } = locationFixture(t, "female", {
            "hair/outside/types/outside.type": "!!python/tuple [accessories/glasses/first, '', '']\n"
        });
        await library.FetchOptions("female", "hair");
        installGeneric(library, { categories: [ { name: "accessories/glasses", options: "type", optionSources: [ "hair" ] } ] });
        assert.equal((await library.FetchOptions("female", "hair")).length, 1);
        await assert.rejects(library.FetchOptions("female", "accessories/glasses", { resolveLocation: true }), /Invalid location option type path/);
    });
});

test("accessory target dimensions round-trip, use independent installed defaults and never alter atlas facts", t =>
{
    const library = fixture(t), expected = { body: [ 512, 1024 ], head: [ 1024, 512 ], hair: [ 512, 512 ], acc: [ 512, 512 ] };
    const initial = library.GetTextureRoles();
    assert.deepEqual(initial.accessorySizes, expected);
    const values = { accessoryBodySize: [ 256, 768 ], accessoryHeadSize: [ 0, 0 ], accessoryHairSize: [ 128, 256 ], accessoryAccSize: [ 64, 128 ],
        categories: [ { name: "accessories/glasses", optionSources: [ "accessories/glasses" ], selectionRoot: "accessories/",
            paletteOrder: [ "variant", "first" ], occlusionSource: "base" } ] };
    const generic = CjsGraph.from(CjsCharacterGeneric, values, { initialize: false });
    const roundTrip = CjsGraph.from(CjsCharacterGeneric, CjsGraph.get(generic, { full: true, roundTrip: true }), { initialize: false });
    assert.deepEqual(Array.from(roundTrip.accessoryBodySize), values.accessoryBodySize);
    assert.deepEqual(Array.from(roundTrip.categories[0].optionSources), values.categories[0].optionSources);
    assert.deepEqual(Array.from(roundTrip.categories[0].paletteOrder), values.categories[0].paletteOrder);
    assert.equal(roundTrip.categories[0].selectionRoot, "accessories/");
    assert.equal(roundTrip.categories[0].occlusionSource, "base");
    installGeneric(library, values);
    const changed = library.GetTextureRoles();
    assert.deepEqual(changed.accessorySizes, { body: [ 256, 768 ], head: expected.head, hair: [ 128, 256 ], acc: [ 64, 128 ] });
    assert.deepEqual(changed.atlas, initial.atlas);
    assert.deepEqual(changed.table, initial.table);
    changed.accessorySizes.body[0] = 1;
    assert.equal(library.GetTextureRoles().accessorySizes.body[0], 256);
    for (const size of [ [ 0, 1 ], [ -1, 2 ], [ 1.5, 2 ], [ Infinity, 2 ], [ NaN, 2 ] ])
    {
        installGeneric(library, { accessoryBodySize: size });
        assert.throws(() => library.GetTextureRoles(), /two positive integers/);
    }
    installGeneric(library, {});
    assert.deepEqual(library.GetTextureRoles().accessorySizes, expected);
});

test("hair: one option per .type, maps from the variation folder else the style's, palettes and areas by its type and metadata", async t =>
{
    const library = fixture(t);
    const options = await library.FetchOptions("female", "hair");
    assert.deepEqual(options.map(option => [ option.id, local(option.folder) ]).sort(), [
        [ "aura_hp", "hair/aura_hp/" ],
        [ "hair_bob_02", "hair/hair_bob_02/" ]
    ]);
    const [ aura, bob ] = [ "aura_hp", "hair_bob_02" ].map(id => options.find(option => option.id === id));

    const maps = await library.FetchOptionMaps(bob);
    assert.deepEqual(maps.roles.map(role => local(role.path)).sort(), [
        "hair/hair_bob_02/colorize_hair_z.png",
        "hair/hair_bob_02/comp_hair_n.png",
        "hair/hair_bob_02/v1/colorize_hair_l.png"
    ], "a name in the variation folder replaces the style folder's");
    assert.deepEqual((await library.FetchOptionMaps(aura)).roles.map(role => local(role.path)), [ "hair/aura_hp/comp_hair_d.png" ]);

    assert.deepEqual((await library.FetchPalettes(bob)).map(record => [ local(record.path), record.areas ]), [
        [ "hair/colors/brown_a.color", [ 1 ] ],
        [ "hair/colors/brown_bc.color", [ 2, 3 ] ]
    ], "a style whose type names no palette of its own takes the shared swatches");
    assert.deepEqual((await library.FetchPalettes(aura)).map(record => local(record.path)), [ "hair/aura_hp/aura.color" ],
        "a style whose type names its own palette is coloured from its folder");

    assert.deepEqual(await library.FetchColorAreas(bob), [ 1, 2 ]);
    assert.deepEqual(await library.FetchColorAreas(aura), [ 1 ]);
    assert.equal(local((await library.ResolveColors(bob)).palette), "hair/colors/brown_a.color", "with no palette named, the first area-1 swatch");
    assert.equal(local((await library.ResolveColors(aura)).palette), "hair/aura_hp/aura.color");
});

test("a library's generic category overrides the shipped default of that name", async t =>
{
    const library = fixture(t);
    const installed = library.GetLibrary();
    installed.generic.categories.push(Object.assign(new CjsCharacterDataCategory(), { name: "hair", options: "type", maps: "", palettes: "own", areas: "none" }));
    library.InstallLibrary(installed);
    await assert.rejects(library.FetchOptionMaps({ sex: "female", category: "hair", id: "x" }), /No maps rule for the paper doll category hair/);
    assert.equal(library.GetCategoryRules().get("hair").maps, "", "the rules in force are the generic's");
    const reread = new CjsCharacterLibrary().SetData(installed.GetData()).generic.categories.find(category => category.name === "hair");
    assert.equal(CjsSchema.getClassName(reread.constructor), "CjsCharacterDataCategory", "an installed category reads back as a record");
    assert.equal(new CjsCharacterLibraryManager(installed.GetData()).GetCategoryRules().get("hair").maps, "", "and stays in force");
    assert.equal(new CjsCharacterLibraryManager().GetCategoryRules().get("hair").maps, "variation", "the defaults are not changed");
    const rules = library.GetCategoryRules();
    rules.get("outer").maps = "changed";
    assert.equal(library.GetCategoryRules().get("outer").maps, "garment", "the caller's own copy");
    assert.equal(CjsCharacterLibraryManager.categories, undefined, "no public table: the library answers the rules in force");
});

test("lashes: one option per .type, their composed maps, no palette, so the category's default colours", async t =>
{
    const library = fixture(t);
    const options = await library.FetchOptions("female", "makeup/eyelashes");
    assert.deepEqual(options.map(option => option.id), [ "eyelashes_01" ]);
    assert.deepEqual((await library.FetchOptionMaps(options[0])).roles.map(role => local(role.path)).sort(), [
        "makeup/eyelashes/eyelashes_01/colorize_head_l.png",
        "makeup/eyelashes/eyelashes_01/colorize_head_z.png",
        "makeup/eyelashes/eyelashes_01/comp_head_s.png"
    ]);
    assert.deepEqual(await library.FetchPalettes(options[0]), []);
    t.mock.method(library, "FetchMaterialMaskAreas__Zone", async () => [ 1, 2, 3 ]);
    const resolved = await library.ResolveColors(options[0]);
    assert.equal(resolved.palette, null);
    assert.deepEqual(resolved.colors.map(color => Array.from(color)), [ [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ] ]);
});

test("accessories: maps by region across the item's folders, palettes of those folders, areas as its metadata states", async t =>
{
    const library = fixture(t);
    const listed = await library.FetchOptions("female", "accessories/glasses");
    assert.deepEqual(listed.map(option => option.id), [ "glasses01" ], "an item whose part ships no mesh but a lower LOD is not offered");
    const [ glasses ] = listed;
    const [ stud ] = await library.FetchOptions("female", "accessories/piercings");
    const maps = await library.FetchOptionMaps(glasses);
    assert.deepEqual(maps.folders.map(local), [ "accessories/glasses/glasses01/v1/", "accessories/glasses/glasses01/", "accessories/shared/metal/" ]);
    const head = Object.fromEntries(Object.entries(maps.regions.head).map(([ role, map ]) => [ role, map && [ local(map.path), map.fallback ] ]));
    assert.deepEqual(head, {
        l: [ "accessories/glasses/glasses01/v1/colorize_head_l.png", false ],
        z: [ "accessories/glasses/glasses01/colorize_acc_z.png", true ],
        d: null,
        n: [ "accessories/glasses/glasses01/normal_n.png", true ],
        s: [ "accessories/shared/metal/comp_acc_s.png", true ]
    }, "the region's name, else the accessory name, else an unqualified one");
    assert.equal(maps.regions.body.l, null, "another region's named map never stands in");
    assert.deepEqual((await library.FetchPalettes(glasses)).map(record => local(record.path)), [ "accessories/glasses/glasses01/gold.color", "accessories/shared/metal/silver.color" ]);
    assert.deepEqual(await library.FetchColorAreas(glasses), [ 1, 2 ]);

    assert.deepEqual((await library.FetchOptionMaps(stud)).folders.map(local), [ "accessories/earslow/stud02/", "accessories/piercings/set01/" ], "a piercing's maps follow the part its type names");
    assert.deepEqual((await library.FetchPalettes(stud)).map(record => local(record.path)), [ "accessories/piercings/set01/default.color" ]);
    assert.deepEqual(await library.FetchColorAreas(stud), [], "no metadata is no colour");
});

test("the unqualified accessory map fallback is a setting, on by default", async t =>
{
    assert.equal(CjsCharacterTextureRoles.characterAccessoryMapFallback, true);
    CjsCharacterTextureRoles.characterAccessoryMapFallback = false;
    t.after(() => { CjsCharacterTextureRoles.characterAccessoryMapFallback = true; });
    const library = fixture(t);
    const [ glasses ] = await library.FetchOptions("female", "accessories/glasses");
    const { regions } = await library.FetchOptionMaps(glasses);
    assert.equal(regions.head.n, null);
    assert.equal(local(regions.head.s.path), "accessories/shared/metal/comp_acc_s.png", "the accessory name still stands in");
});

test("beards: maps from the variation folder else the style's, every style's default palette with its own first", async t =>
{
    const library = fixture(t);
    const male = path => path.slice(MALE.length);
    const options = await library.FetchOptions("male", "beard");
    assert.deepEqual(options.map(option => option.id).sort(), [ "beard_01", "fiveoc" ]);
    const [ beard, fiveoc ] = [ "beard_01", "fiveoc" ].map(id => options.find(option => option.id === id));
    assert.deepEqual((await library.FetchOptionMaps(fiveoc)).roles.map(role => male(role.path)), [ "beard/fiveoc/v1/comp_head_d.png" ]);
    assert.deepEqual((await library.FetchOptionMaps(beard)).roles.map(role => male(role.path)).sort(), [
        "beard/beard_01/colorize_head_l.png", "beard/beard_01/colorize_head_z.png", "beard/beard_01/comp_head_s.png"
    ]);
    assert.deepEqual((await library.FetchPalettes(fiveoc)).map(record => male(record.path)), [ "beard/fiveoc/v1/default.color", "beard/beard_01/default.color" ]);
    assert.deepEqual((await library.FetchPalettes(beard)).map(record => male(record.path)), [ "beard/beard_01/default.color", "beard/fiveoc/v1/default.color" ]);
    assert.equal(male((await library.ResolveColors(fiveoc)).palette), "beard/fiveoc/v1/default.color", "a style takes its own default");
    assert.deepEqual(await library.FetchColorAreas(fiveoc), [], "a baked style paints no colour areas");
});

test("beard fur effect discovery is variation-first, falls back to base and ignores other models", async t =>
{
    const library = fixture(t, {
        [MALE + "beard/fiveoc/stubble.black"]: OPAQUE,
        [MALE + "beard/fiveoc/v1/stubble.black"]: OPAQUE,
        [MALE + "beard/fiveoc/v1/other.black"]: OPAQUE
    });
    const options = await library.FetchOptions("male", "beard");
    const fur = options.find(option => option.id === "fiveoc");
    assert.equal(await library.FetchBeardEffectPath(fur), MALE + "beard/fiveoc/v1/stubble.black");
    assert.equal(await library.FetchBeardEffectPath(options.find(option => option.id === "beard_01")), MALE + "beard/beard_01/stubble.black");
    const hair = (await library.FetchOptions("female", "hair"))[0];
    assert.throws(() => library.FetchBeardEffectPath(hair), /beard option/);
});

test("beard fur effect discovery returns base fallback or baked-only null", async t =>
{
    await t.test("base fallback", async child =>
    {
        const library = fixture(child, { [MALE + "beard/fiveoc/stubble.black"]: OPAQUE });
        const fur = (await library.FetchOptions("male", "beard")).find(option => option.id === "fiveoc");
        assert.equal(await library.FetchBeardEffectPath(fur), MALE + "beard/fiveoc/stubble.black");
    });
    await t.test("baked only", async child =>
    {
        const library = fixture(child, { [MALE + "beard/fiveoc/v1/other.black"]: OPAQUE });
        const fur = (await library.FetchOptions("male", "beard")).find(option => option.id === "fiveoc");
        assert.equal(await library.FetchBeardEffectPath(fur), null);
    });
});

test("beard dependencies use authored order and the first matching option's variation diffuse", async t =>
{
    const library = fixture(t, {
        [MALE + "beard/beard_01/metadata.yaml"]: META + "dependantModifiers: [beard/another, beard/fiveoc]\n",
        [MALE + "beard/another/types/another.type"]: "!!python/tuple [beard/another, '', '']\n",
        [MALE + "beard/another/comp_head_d.png"]: OPAQUE,
        [MALE + "beard/fiveoc/types/z_other.type"]: "!!python/tuple [beard/fiveoc, '', '']\n"
    });
    const beard = (await library.FetchOptions("male", "beard")).find(option => option.id === "beard_01");
    assert.deepEqual(await library.FetchBeardDependencyDiffuses(beard), [
        MALE + "beard/another/comp_head_d.png", MALE + "beard/fiveoc/v1/comp_head_d.png"
    ]);
});

test("beard dependencies reject unmatched parts, missing diffuse and model-bearing styles", async t =>
{
    const cases = [
        { name: "unmatched", additions: { [MALE + "beard/beard_01/metadata.yaml"]: META + "dependantModifiers: [beard/absent]\n" } },
        { name: "missing diffuse", additions: { [MALE + "beard/beard_01/metadata.yaml"]: META + "dependantModifiers: [beard/fiveoc]\n",
            [MALE + "beard/fiveoc/comp_head_d.png"]: null, [MALE + "beard/fiveoc/v1/comp_head_d.png"]: null } },
        { name: "model", additions: { [MALE + "beard/beard_01/metadata.yaml"]: META + "dependantModifiers: [beard/fiveoc]\n",
            [MALE + "beard/fiveoc/fiveoc.black"]: OPAQUE } }
    ];
    for (const entry of cases)
    {
        await t.test(entry.name, async child =>
        {
            const library = fixture(child, entry.additions);
            const beard = (await library.FetchOptions("male", "beard")).find(option => option.id === "beard_01");
            await assert.rejects(library.FetchBeardDependencyDiffuses(beard), /Unqualified beard dependency/);
        });
    }
});

test("the shipped categories are records built from the shipped generic, every field carried", () =>
{
    const shipped = CjsGraph.from(CjsCharacterGeneric, genericDefaults).categories;
    assert.equal(CjsSchema.getClassName(shipped[0].constructor), "CjsCharacterDataCategory", "the file is in the generic's own shape");
    const rules = new CjsCharacterLibraryManager().GetCategoryRules();
    assert.equal(rules.size, 45);
    assert.deepEqual(rules.get("makeup/eyelashes"), { options: "type", maps: "composed", palettes: "own", areas: "zone",
        defaultColors: [ [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ] ], requiresModel: false, skipPatternedPalettes: false,
        partFailure: "", optionSources: [], selectionRoot: "", paletteOrder: [], occlusionSource: "" });
    assert.deepEqual([ rules.get("accessories/brow").requiresModel, rules.get("accessories/brow").skipPatternedPalettes ], [ true, true ]);
    assert.deepEqual(rules.get("hair").defaultColors, [], "a category that lists none has none");
    assert.equal(CjsCharacterLibraryManager.partCategory("eyes"), "makeup/eyes", "which category a part reads is its own table");
});

test("piercing destination rules preserve redirects, identity and palette choices for both sexes", async t =>
{
    for (const [ member, location ] of [ [ "earsLow", "earslow" ], [ "earsHigh", "earshigh" ], [ "nose", "nose" ], [ "lips", "lips" ], [ "chin", "chin" ], [ "brow", "brow" ] ])
    for (const sex of [ "female", "male" ]) await t.test(member + " " + sex, async t =>
    {
        const root = `res:/graphics/character/${sex}/paperdoll/`;
        const files = {
            "accessories/glasses/first/first.black": OPAQUE,
            "accessories/glasses/ear/types/shared.type": "!!python/tuple [accessories/earslow/ear, v1, GoLd]\n",
            "accessories/earslow/ear/types/shared.type": "!!python/tuple [accessories/earslow/ear, v1, '']\n",
            "accessories/earslow/out/types/glass.type": "!!python/tuple [accessories/glasses/first, v1, GoLd]\n",
            "accessories/piercings/ear/types/shared.type": "!!python/tuple [accessories/earslow/ear, v1, missing]\n",
            "accessories/earslow/ear/ear.black": OPAQUE,
            "accessories/earslow/ear/metadata.yaml": META + "numColorAreas: 2\n",
            "accessories/earslow/ear/a.color": COLOR,
            "accessories/earslow/ear/default.color": COLOR,
            "accessories/earslow/ear/gold.color": COLOR,
            "accessories/earslow/ear/pattern.color": COLOR.replace("pattern: ''", "pattern: 'res:/synthetic.png'")
        };
        const text = Object.fromEntries(Object.entries(files).map(([ path, value ]) => [
            root + path.replaceAll("earslow", location), typeof value === "string" ? value.replaceAll("earslow", location) : value
        ]));
        const { library } = installPartsLibrary(t, root, Object.keys(text), { text });
        const category = "accessories/" + location;
        const raw = await library.FetchOptions(sex, category);
        const routed = await library.FetchOptions(sex, category, { resolveLocation: true });
        assert.deepEqual(routed.map(value => value.selectionId), [ "glasses/ear/shared", location + "/ear/shared", "piercings/ear/shared" ]);
        assert.deepEqual(routed.map(value => value.category), [ "accessories/glasses", category, "accessories/piercings" ]);
        assert.ok(routed.every(value => value.destinationCategory === category && value.id === "shared"));
        assert.deepEqual(await library.FetchOptions(sex, category), raw);
        assert.ok(raw.some(value => value.id === "glass"));
        const glasses = await library.FetchOptions(sex, "accessories/glasses", { resolveLocation: true });
        assert.ok(glasses.some(value => value.selectionId === location + "/out/glass"));
        assert.ok(!glasses.some(value => value.selectionId === "glasses/ear/shared"));
        const palette = name => root + "accessories/" + location + "/ear/" + name + ".color";
        assert.equal((await library.ResolveColors(routed[0])).palette, palette("gold"));
        assert.equal((await library.ResolveColors(routed[0], { palette: "default" })).palette, palette("default"));
        for (const value of routed.slice(1)) assert.equal((await library.ResolveColors(value)).palette, palette("a"));
        assert.deepEqual((await library.FetchPalettes(routed[0])).map(value => value.name), [ "a", "default", "gold" ]);
        assert.equal((await library.ResolveColors(raw.find(value => value.id === "shared"))).palette, palette("default"));
        assert.equal(library.GetCategoryRules().get(category).occlusionSource, "base");
        assert.equal(library.GetGarmentRules(category).failure, "skip");
        installGeneric(library, { categories: [{ name: category, options: "type", maps: "accessory", palettes: "folders", areas: "stated", requiresModel: true }] });
        assert.deepEqual(await library.FetchOptions(sex, category, { resolveLocation: true }), routed);
        assert.equal(library.GetGarmentRules(category).failure, "skip", "old installed data inherits the shipped failure rule");
    });
});

test("custom ears retain palette-free and first-palette options with body-region accessory maps", async t =>
{
    const files = {};
    for (const name of [ "plain", "tinted" ])
    {
        const folder = ROOT + "accessories/ears/" + name + "/";
        files[folder + "types/" + name + ".type"] = "!!python/tuple [accessories/ears/" + name + ", '', '']\n";
        files[folder + name + ".black"] = OPAQUE;
        for (const map of [ "colorize_acc_l", "colorize_acc_z", "colorize_acc_n", "spec_acc_s" ]) files[folder + map + ".png"] = OPAQUE;
    }
    const tinted = ROOT + "accessories/ears/tinted/";
    files[tinted + "metadata.yaml"] = META + "numColorAreas: 1\noccludesModifiers: []\n";
    files[tinted + "black.color"] = COLOR;
    files[tinted + "default.color"] = COLOR;
    // Legacy masks and cross-location types remain raw sources, not implicit destinations.
    files[ROOT + "accessories/masks/source/types/inward.type"] = "!!python/tuple [accessories/ears/tinted, '', '']\n";
    files[ROOT + "accessories/ears/outward/types/mask.type"] = "!!python/tuple [accessories/masks/specimen, '', '']\n";
    files[ROOT + "accessories/masks/specimen/specimen.black"] = OPAQUE;
    files[ROOT + "accessories/masks/specimen/comp_head_m.png"] = OPAQUE;
    const { library } = installPartsLibrary(t, ROOT, Object.keys(files), { text: files });
    const raw = await library.FetchOptions("female", "accessories/ears");
    const options = await library.FetchOptions("female", "accessories/ears", { resolveLocation: true });
    assert.deepEqual(options.map(value => value.selectionId), [ "masks/source/inward", "ears/plain/plain", "ears/tinted/tinted" ]);
    assert.ok(raw.some(value => value.id === "mask"), "outward redirects stay in the raw source catalogue");
    assert.deepEqual(await library.FetchOptions("female", "accessories/ears"), raw);
    assert.deepEqual(await library.FetchOptions("male", "accessories/ears", { resolveLocation: true }), []);
    const plain = options.find(value => value.selectionId === "ears/plain/plain"), colored = options.find(value => value.selectionId === "ears/tinted/tinted");
    assert.deepEqual(await library.FetchPalettes(plain), []);
    assert.deepEqual(await library.FetchColorAreas(plain), []);
    assert.equal((await library.ResolveColors(plain)).palette, null);
    assert.deepEqual(await library.FetchColorAreas(colored), [ 1 ]);
    assert.equal((await library.ResolveColors(colored)).palette, tinted + "black.color");
    assert.equal((await library.ResolveColors(colored, { palette: "default" })).palette, tinted + "default.color");
    const roles = library.GetTextureRoles();
    assert.deepEqual(CjsCharacterTextureRoles.placeInRegion(roles, [ 0, 0, .5, 1 ]), { region: "body", transform: [ 0, 0, 1, 1 ] });
    for (const option of [ plain, colored ])
    {
        const { regions } = await library.FetchOptionMaps(option);
        const folder = ROOT + (await library.FetchOptionPart(option)).part + "/";
        assert.deepEqual(regions.body, {
            l: { path: folder + "colorize_acc_l.png", fallback: true },
            z: { path: folder + "colorize_acc_z.png", fallback: true }, d: null, n: null,
            s: { path: folder + "spec_acc_s.png", fallback: true }
        }, "the existing picker keeps colorize_acc_n unselected");
    }
    const mask = raw.find(value => value.id === "mask");
    const maskMaps = await library.FetchOptionMaps(mask);
    assert.ok(Object.values(maskMaps.regions.head).every(value => value === null), "the existing D/N/S path does not apply a head-cut map");
    assert.deepEqual((await library.FetchOptions("female", "accessories/masks", { resolveLocation: true })).map(value => value.selectionId), [ "ears/outward/mask" ]);
    assert.equal(library.GetGarmentRules("accessories/ears").failure, "skip");
});

for (const [ sex, root ] of [ [ "female", ROOT ], [ "male", MALE ] ])
test("mask catalogue preserves " + sex + " palette, baked and redirect facts without head-cut maps", async t =>
{
    const files = {}, baseOccludes = [ "accessories/chin", "accessories/lips", "accessories/nose", ...(sex === "male" ? [ "beard" ] : []) ];
    for (const name of [ "colored", "baked" ])
    {
        const folder = root + "accessories/masks/" + name + "/";
        files[folder + "types/" + name + ".type"] = "!!python/tuple [accessories/masks/" + name + ", v1, " + (name === "colored" ? "ink" : "''") + "]\n";
        files[folder + "v1/" + name + ".black"] = OPAQUE;
        files[folder + "metadata.yaml"] = META + "numColorAreas: 3\noccludesModifiers: [" + baseOccludes.join(", ") + "]\n";
        files[folder + "v1/metadata.yaml"] = META + "occludesModifiers: [head]\n";
        files[folder + "comp_head_m.png"] = OPAQUE;
        for (const role of name === "colored" ? [ "colorize_acc_l", "colorize_acc_z", "mask_n", "mask_s" ] : [ "mask_d", "mask_n", "mask_s" ])
            files[folder + role + ".png"] = OPAQUE;
        if (name === "colored")
        {
            files[folder + "first.color"] = COLOR;
            files[folder + "ink.color"] = COLOR;
            files[folder + "types/fallback.type"] = "!!python/tuple [accessories/masks/colored, v1, '']\n";
        }
    }
    files[root + "accessories/glasses/source/types/inward.type"] = "!!python/tuple [accessories/masks/baked, v1, '']\n";
    files[root + "accessories/masks/source/types/outward.type"] = "!!python/tuple [accessories/ears/ear, '', '']\n";
    files[root + "accessories/ears/ear/ear.black"] = OPAQUE;
    const { library } = installPartsLibrary(t, root, Object.keys(files), { text: files });
    const raw = await library.FetchOptions(sex, "accessories/masks");
    assert.ok(raw.some(value => value.id === "outward"));
    const options = await library.FetchOptions(sex, "accessories/masks", { resolveLocation: true });
    assert.deepEqual(options.map(value => value.selectionId), [ "glasses/source/inward", "masks/baked/baked", "masks/colored/colored", "masks/colored/fallback" ]);
    assert.deepEqual(await library.FetchOptions(sex, "accessories/masks"), raw);
    assert.deepEqual((await library.FetchOptions(sex, "accessories/ears", { resolveLocation: true })).map(value => value.selectionId), [ "masks/source/outward" ]);
    const colored = options.find(value => value.selectionId === "masks/colored/colored");
    const baked = options.find(value => value.selectionId === "masks/baked/baked");
    const folder = root + "accessories/masks/colored/";
    assert.equal((await library.ResolveColors(colored)).palette, folder + "ink.color");
    assert.equal((await library.ResolveColors(colored, { palette: "first" })).palette, folder + "first.color");
    assert.equal((await library.ResolveColors(options.at(-1))).palette, folder + "first.color");
    assert.deepEqual(await library.FetchColorAreas(colored), [ 1, 2, 3 ]);
    assert.deepEqual(await library.FetchPalettes(baked), []);
    assert.equal((await library.ResolveColors(baked)).palette, null);
    for (const option of [ colored, baked ])
    {
        const part = await library.FetchOptionPart(option);
        assert.deepEqual((await library.FetchPartMetadata([ part.folders.at(-1) ])).occludes, baseOccludes);
        const { regions } = await library.FetchOptionMaps(option);
        assert.ok(Object.values(regions).every(region => Object.values(region).every(value => !value?.path.endsWith("comp_head_m.png"))), "comp_head_m is not a private D/N/S map");
        assert.ok(regions.body.n.path.endsWith("mask_n.png"));
        assert.ok(regions.body.s.path.endsWith("mask_s.png"));
        assert.equal(regions.body.d === null, option === colored);
        assert.equal(regions.body.l === null, option === baked);
    }
    assert.equal(library.GetGarmentRules("accessories/masks").failure, "skip");
});
