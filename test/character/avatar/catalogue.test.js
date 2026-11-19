// The avatar catalogue over a real build (character plan, layer 1): its shipped part types and bake order are whole,
// and every item of every part type, both sexes, loads through LoadPartData and answers its facts from GetPartData:
// its part type, and its metadata, types and palettes read as records identified by their files. Every rule the
// catalogue's data took over from code (part class stamps, the target order, the composers' channels, the recipe
// reader's names) and the default DNA it reads from the old files still equals its old source, so drift shows.
//
// Game files are never committed (org rule). The real-content test reads through tools-core's service and skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// The items of a part type are listed here through Blue's paths by the part type's options rule: a folder holding a
// `types/` folder (`type`), a first-level folder (`folder`), or the category folder itself (`self`).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    CjsAvatarDataMgr, CjsCharacterLibraryManager, CjsPaperDollDefinition, CjsPaperDollInstance, PaperDollBlend,
    PaperDollPalettes, PaperDollTarget
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

// One variable for every corpus test: the service's address. The build is the one the service calls latest.
const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/**
 * A part type's items for one sex, listed through Blue's paths by its options rule.
 * @returns {string[]} The part folders, sorted.
 */
function ListItems(root, partType)
{
    const folder = root + partType.category;
    if (partType.options === "self") return [ folder ];
    if (partType.options === "folder")
        return [ ...new Set(blue.paths.Filter(folder + "/", path => path.indexOf("/", folder.length + 1) > 0)
            .map(path => path.slice(0, path.indexOf("/", folder.length + 1)))) ].sort();
    return [ ...new Set(blue.paths.Filter(folder + "/", "**/*.type").map(path => path.slice(0, path.lastIndexOf("/types/")))) ].sort();
}

/** A runtime source file's text, for the values today's code holds as module constants or literals. */
function Source(path)
{
    return readFileSync(new URL("../../../src/character/" + path, import.meta.url), "utf8");
}

/** The one match group of a pattern in a source file's text. */
function SourceValue(path, pattern)
{
    const match = Source(path).match(pattern);
    assert.notEqual(match, null, path + " no longer holds " + pattern);
    return match[1];
}

/** Target names as today's PaperDollTarget bits. */
function TargetBits(names)
{
    return names.reduce((bits, name) => bits | PaperDollTarget[name], 0);
}

/** PaperDollTarget bits as target names, in the enum's order. */
function TargetNames(bits)
{
    return Object.keys(PaperDollTarget).filter(name => (bits & PaperDollTarget[name]) !== 0);
}

test("the shipped part types are whole, and the bake order names every part type that bakes", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData();

    const names = CjsAvatarDataMgr.shippedData().partType.map(partType => partType.name);
    assert.equal(names.length, 36);
    for (const name of names)
    {
        const partType = mgr.GetPartTypeData(name);
        assert.notEqual(CjsSchema.getConstructor(partType.buildClass), null, name + " names no registered build class: " + partType.buildClass);
        assert.ok(partType.options !== "" && partType.category !== "" && partType.partCategory !== "", name + " has no options rule or category");
    }
    for (const name of generic.bakeOrder) assert.notEqual(mgr.GetPartTypeData(name), null, "the bake order names " + name);
    assert.deepEqual([ ...generic.bakeOrder ].sort(), names.filter(name => mgr.GetPartTypeData(name).targets.length > 0).sort());
    assert.deepEqual(names.filter(name => mgr.GetPartTypeData(name).archetype), [ "archetype" ]);
    for (const { reads } of generic.targetOrder)
        for (const name of reads) assert.ok(generic.targetOrder.some(target => target.target === name), "a target reads " + name);

    // A part category with no rule row of its own reads the one below it with a maps rule.
    assert.equal(mgr.GetPartTypeData("tattoo").category, "tattoo/head");
    assert.equal(mgr.GetPartTypeData("tattoo").partCategory, "tattoo");
    assert.equal(mgr.GetPartTypeData("skin").category, "skintone/basic");
    assert.deepEqual(generic.sexes.map(sex => sex.name), [ "female", "male" ]);
    assert.deepEqual(Object.keys(generic.defaults).sort(), [ "female", "male" ]);

    // The generic is the caller's copy, down to the default DNA.
    generic.defaults.female.parts.skin.option = "changed";
    generic.targetOrder[0].reads.push("BODY");
    assert.equal(mgr.GetGenericData().defaults.female.parts.skin.option, "basic");
    assert.deepEqual(mgr.GetGenericData().targetOrder[0].reads, []);
});

test("every rule and default the data took over equals today's source of it", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData(), definition = new CjsPaperDollDefinition();
    const nudeSuffix = SourceValue("library/CjsCharacterLibraryManager.js", /lower\.endsWith\("([^"]+)"\) \? \{ category, option: null, nude: true \}/u);

    // Each paper doll part class's static stamps, its member default, and the recipe reader's rules.
    for (const name of CjsPaperDollDefinition.parts)
    {
        const partType = mgr.GetPartTypeData(name), part = definition[name], Class = part.constructor;
        assert.notEqual(partType, null, "no part type " + name);
        assert.equal(TargetBits(partType.targets), Class.targets, name + " targets");
        assert.equal(PaperDollBlend[partType.blend], Class.blend, name + " blend");
        assert.equal(partType.paperDollPalettes === "" ? undefined : PaperDollPalettes[partType.paperDollPalettes], Class.palettes, name + " palettes");
        assert.equal(partType.weighted, Class.weighted === true, name + " weighted");
        assert.equal(partType.carrier, Class.carrier === true, name + " carrier");
        for (const stamp of [ "shapeDependent", "optionNamesPalette", "paletteSpecular", "secondaryPalettes" ])
            assert.equal(partType[stamp], Class[stamp], name + " " + stamp);
        assert.equal(partType.overridable, part.overridable, name + " overridable");
        assert.equal(partType.archetype, false, name + " archetype");
        // readRecipe: a part whose category's maps rule is garment takes the recipe option.
        assert.equal(partType.recipeOption, partType.maps === "garment", name + " recipeOption");
        assert.equal(partType.nudeSuffix, nudeSuffix, name + " nudeSuffix");
    }

    // The archetype: a definition member, and the category readRecipe tests for.
    const archetype = mgr.GetPartTypeData("archetype");
    assert.equal(archetype.archetype, true);
    assert.equal(archetype.partCategory, SourceValue("factory/CjsCharacterFactory.js", /found\.category === "([^"]+)"/u));
    assert.equal(typeof definition.archetype, "object");
    assert.deepEqual(archetype.targets, []);
    assert.equal(archetype.recipeOption, false);
    assert.equal(archetype.nudeSuffix, "");

    // The bake order: the parts by their class's layer rank, unranked first, ties in the paper doll's part order.
    const ranked = [ ...CjsPaperDollDefinition.parts ].sort((a, b) =>
        (definition[a].constructor.layer ?? -Infinity) - (definition[b].constructor.layer ?? -Infinity) || 0);
    assert.deepEqual(generic.bakeOrder, ranked);

    // The target order and each target's channels.
    assert.deepEqual(generic.targetOrder.map(({ target, binding, whenSelected, reads }) => ({ target, binding, whenSelected, reads })),
        CjsPaperDollInstance.targetOrder.map(({ target, binding, whenSelected, reads }) =>
            ({ target: TargetNames(target)[0], binding, whenSelected, reads: TargetNames(reads) })));
    const channels = path => JSON.parse(SourceValue(path, /const CHANNELS = (\[[^\]]*\]);/u));
    const byTarget = Object.fromEntries(generic.targetOrder.map(target => [ target.target, target.channels ]));
    assert.deepEqual(byTarget, {
        SKIN: [], SURFACE: channels("application/composers/CjsPaperDollSurfaceComposer.js"),
        EYES: channels("application/composers/CjsPaperDollEyesComposer.js"), HEAD: [], BODY: []
    });

    // The default DNA per sex, keyed by the sexes readRecipe names.
    const sexes = SourceValue("factory/CjsCharacterFactory.js", /if \(recipeSex !== ("[a-z]+" && recipeSex !== "[a-z]+")\)/u)
        .split(" && recipeSex !== ").map(value => JSON.parse(value));
    assert.deepEqual(Object.keys(generic.defaults).sort(), sexes.sort());
    for (const sex of sexes) assert.deepEqual(generic.defaults[sex], CjsCharacterLibraryManager.defaultPaperDoll(sex));
});

test("SetData with a repeated part name logs and fails", () =>
{
    const data = CjsAvatarDataMgr.shippedData();
    const [ first ] = data.partType;
    data.partType.push(first);
    assert.equal(new CjsAvatarDataMgr().SetData(data), false);
});

test("every item of every part type, both sexes, resolves to its facts", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });

    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const failures = [], counts = [];

    for (const sex of mgr.GetGenericData().sexes)
    {
        for (const { name: partTypeName } of CjsAvatarDataMgr.shippedData().partType)
        {
            const partType = mgr.GetPartTypeData(partTypeName);
            const items = ListItems(sex.root, partType);
            counts.push(sex.name + " " + partTypeName + " " + items.length);
            if (!await mgr.LoadPartData(items)) failures.push(sex.name + " " + partTypeName + ": LoadPartData failed");

            for (const item of items)
            {
                const part = mgr.GetPartData(item);
                if (part === null) { failures.push(item + ": no part"); continue; }
                if (part._pdpID !== item) failures.push(item + ": _pdpID " + part._pdpID);
                if (part.partType !== partTypeName) failures.push(item + ": part type " + part.partType);

                const metadataPath = item + "/metadata.yaml";
                if (paths.FileExists(metadataPath) && (part.metadata === null || part.metadata._pdpID !== metadataPath))
                    failures.push(item + ": metadata not resolved");
                if (partType.options === "type" && part.types.length === 0) failures.push(item + ": no types");
                for (const record of [ ...part.types, ...part.colorVariations, ...part.projectedDecals ])
                {
                    if (!record._pdpID.startsWith(item + "/")) failures.push(item + ": a record identified as " + record._pdpID);
                }
                for (const record of part.types)
                {
                    if (typeof record.partPath !== "string" || record.partPath === "") failures.push(record._pdpID + ": names no part");
                }
            }
        }
    }

    t.diagnostic("items: " + counts.join(", "));
    assert.deepEqual(failures, []);
});
