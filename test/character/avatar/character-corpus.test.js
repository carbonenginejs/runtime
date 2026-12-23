// The character readers drop nothing, over a real build.
// Every key of every shipped `metadata.yaml`, `.type`, `.proj` and `.prs` under `res:/graphics/character/` is
// compared, read independently of our reader, with the record our reader gives: the avatar catalogue's
// (`CjsAvatarDataMgr.loadRecord`, with the builders its index registers) and, for a recipe, the avatar factory's
// (`CjsAvatarFactory.fetchRecipe`). A key that reaches no field and a value that does not arrive each fail, unless
// `DROPS` lists it with its proof.
//
// Game files are never committed (org rule). The test reads through tools-core's service and skips when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Every .proj is read. The metadata.yaml, .type and .prs files are fixed samples (METADATA, TYPES and RECIPES of
// them, every Nth path in sorted order), which keeps the file inside a full run's time. Raise the three numbers
// to read every file.
import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterLibraryConfiguration } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { CjsCharacterYamlFormat } from "../../../npm/dist/resource/formats/character/index.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

// One variable for every corpus test: the service's address. The build is the one the service calls latest.
const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** How many of the build's metadata.yaml, .type and .prs files are read. */
const METADATA = 300, TYPES = 400, RECIPES = 30;

/** A fixed sample of sorted paths: every Nth, at most `count`. */
const Sample = (paths, count) => paths.length <= count ? paths : Array.from({ length: count }, (_, i) => paths[Math.floor(i * paths.length / count)]);

/**
 * Keys a reader may leave out, each with its proof: `<record class>.<file key>`. Empty: nothing is dropped.
 * @type {Object<string, string>}
 */
const DROPS = {};

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/** A shipped YAML file as plain values, read without our reader: its Python tags are taken off and the rest parsed. */
async function Raw(path)
{
    return parse(new TextDecoder().decode(await Bytes(path)).replace(/!!python\/[^\s[{]+[ \t]*/gu, ""), { uniqueKeys: false });
}

/** A raw value that states nothing: null, empty, zero or false. */
function Empty(value)
{
    return value === null || value === undefined || value === "" || value === 0 || value === false || Array.isArray(value) && value.length === 0;
}

/** The record fields a file key fills, by the class's list forms. */
function FieldsOf(lists, key)
{
    const form = lists[key];
    if (form === undefined) return [ key ];
    if (typeof form === "string") return [ form ];
    if (Array.isArray(form)) return form;
    return [ form.list, ...form.pattern ];
}

/**
 * Weights typed by hand in a form Python does not write (`###0.10`, `###1`): they decode to their numbers and write
 * back as Python writes them (`###0.1`, `###1.0`), so only the number's text differs (the normalized gate). Each
 * spelling met is collected here and reported.
 * @type {Set<string>}
 */
const handTypedWeights = new Set();

/** The one entry ending in a bare `#`: it states no weight and writes back without the `#`. */
const KNOWN_BARE = "utilityshapes/pinchrightouterlowerhipsshape#";

/** Occlusions written with a dependant's `###` (build 3693310): they write back with the occlusion's `#`. */
const KNOWN_TRIPLE_OCCLUSIONS = [ "topunderwear###1" ];

/**
 * Checks a metadata file's modifier lists against its record's: each entry as written decodes
 * (`CjsCharacterYamlFormat.decodeModifier`) to the record's entry, an entry that states no weight to the record's
 * default weight, 1 (`CjsCharacterModifier.weight`); and the decoded entry writes back as its own text
 * (`joinModifier`), unless it is one of the known hand-typed forms. The record's lists are then set to the written
 * strings for `Compare`.
 * @returns {string[]} The failures.
 */
function CompareModifiers(label, raw, values)
{
    const failures = [];
    for (const [ list, separator ] of Object.entries(CjsCharacterYamlFormat.modifierLists))
    {
        // An empty file parses to null.
        if (raw === null) continue;
        const written = raw[list];
        if (!Array.isArray(written)) continue;
        written.forEach((text, i) =>
        {
            const entry = values[list][i] && { path: values[list][i].path, weight: values[list][i].weight };
            const decoded = CjsCharacterYamlFormat.decodeModifier(text, separator, label);
            const expected = { path: decoded.path, weight: decoded.weight === null ? 1 : decoded.weight };
            if (JSON.stringify(expected) !== JSON.stringify(entry)) failures.push(label + ": " + list + " " + text + " arrived as " + JSON.stringify(entry));
            const joined = CjsCharacterYamlFormat.joinModifier(decoded, separator);
            const stated = decoded.weight !== null && text.startsWith(decoded.path + separator) ? text.slice(decoded.path.length + separator.length) : null;
            const handTyped = stated !== null && Number(stated) === decoded.weight;
            if (joined !== text && handTyped) handTypedWeights.add(stated);
            const known = text === KNOWN_BARE || KNOWN_TRIPLE_OCCLUSIONS.includes(text) || handTyped;
            if (joined !== text && !known) failures.push(label + ": " + list + " " + text + " writes back as " + joined);
        });
        values[list] = written;
    }
    return failures;
}

/**
 * Compares one file mapping with its record's values: every key fills a field, and a stated value arrives (a scalar
 * or a list of scalars as written, anything else as a field that is not its empty default).
 * @returns {string[]} The failures.
 */
function Compare(label, className, raw, values, empty, lists = {})
{
    const failures = [];
    for (const [ key, value ] of Object.entries(raw ?? {}))
    {
        if (Object.hasOwn(DROPS, className + "." + key)) continue;
        const fields = FieldsOf(lists, key);
        const missing = fields.filter(field => !Object.hasOwn(empty, field));
        if (missing.length) { failures.push(label + ": " + key + " fills no field of " + className); continue; }
        if (Empty(value)) continue;
        const scalar = value => [ "string", "number", "boolean" ].includes(typeof value);
        if (fields.length === 1 && (scalar(value) || Array.isArray(value) && value.every(scalar)))
        {
            if (JSON.stringify(values[fields[0]]) !== JSON.stringify(value)) failures.push(label + ": " + key + " " + JSON.stringify(value) + " arrived as " + JSON.stringify(values[fields[0]]));
        }
        else if (fields.every(field => JSON.stringify(values[field]) === JSON.stringify(empty[field]))) failures.push(label + ": " + key + " " + JSON.stringify(value).slice(0, 80) + " arrived empty");
    }
    return failures;
}

test("the character readers keep every field of a real build", { skip: resources.skip ?? false, timeout: 1800000 }, async t =>
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    // The catalogue's index registers the character builders on resMan, each path answering its kind.
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    assert.equal(mgr.HasFolderData("res:/graphics/character"), true);
    CjsAvatarFactory.registerObjectBuilders(resMan);
    const files = suffix => index.map(line => line.slice(0, line.indexOf(","))).filter(path => path.endsWith(suffix)).sort();
    const emptyOf = name => blue.classes.CreateInstanceFromName(name).GetValues();
    const kinds = CjsCharacterLibraryConfiguration.kinds;
    const failures = [];

    // metadata.yaml: weighted occlusions (`#2.0`) included, every list entry as written.
    const metadataEmpty = emptyOf(kinds.avatarPartMetaData.className);
    for (const path of Sample(files("/metadata.yaml"), METADATA))
    {
        const raw = await Raw(path), values = (await CjsAvatarDataMgr.loadRecord(path)).GetValues();
        failures.push(...CompareModifiers(path, raw, values), ...Compare(path, kinds.avatarPartMetaData.className, raw, values, metadataEmpty));
    }

    // .proj
    const decalEmpty = emptyOf(kinds.projectedDecals.className);
    for (const path of files(".proj"))
        failures.push(...Compare(path, kinds.projectedDecals.className, await Raw(path), (await CjsAvatarDataMgr.loadRecord(path)).GetValues(), decalEmpty));

    // .type: a tuple, one item per slot.
    const slots = kinds.types.slots;
    for (const path of Sample(files(".type"), TYPES))
    {
        const raw = await Raw(path), values = (await CjsAvatarDataMgr.loadRecord(path)).GetValues();
        if (!Array.isArray(raw) || raw.length > slots.length) { failures.push(path + ": " + JSON.stringify(raw) + " has items no slot reads"); continue; }
        raw.forEach((value, i) =>
        {
            if (!Empty(value) && JSON.stringify(values[slots[i]]) !== JSON.stringify(value)) failures.push(path + ": " + slots[i] + " " + JSON.stringify(value) + " arrived as " + JSON.stringify(values[slots[i]]));
        });
    }

    // .prs: the avatar factory's recipe reader, every entry as written.
    const lists = CjsAvatarFactory.recipeConfiguration.sourceLists.CjsCharacterRecipeModifier;
    const modifierEmpty = emptyOf("CjsCharacterRecipeModifier");
    for (const path of Sample(files(".prs"), RECIPES))
    {
        const raw = (await Raw(path)).filter(item => item !== null && typeof item === "object" && !Array.isArray(item));
        const recipe = await CjsAvatarFactory.fetchRecipe(path);
        if (recipe.modifiers.length !== raw.length) { failures.push(path + ": " + raw.length + " entries, the recipe reads " + recipe.modifiers.length); continue; }
        raw.forEach((entry, i) =>
        {
            const label = path + " [" + i + "] " + entry.path;
            failures.push(...Compare(label, "CjsCharacterRecipeModifier", entry, recipe.modifiers[i].GetValues(), modifierEmpty, lists));
        });
    }

    t.diagnostic("hand-typed modifier weights (only their text differs): " + [ ...handTypedWeights ].sort().join(", "));
    assert.deepEqual(failures, []);
});
