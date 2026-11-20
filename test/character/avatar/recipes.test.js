// The avatar reads every shipped recipe (character plan, layer 2): the factory reads each `.prs` into a definition
// whose parts and kept modifiers account for every entry, each applied entry selecting the option today's library
// resolves for it; the entries it keeps unapplied are, outside the parts today's reader refuses (`notAppliedYet`),
// the entries today's reader names as unapplied; and the controller's Load resolves once the catalogue holds every
// record the definition names.
//
// Game files are never committed (org rule). The real-content test reads through tools-core's service and skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarFactory, CjsAvatarPart, CjsCharacterFactory,
    CjsCharacterLibraryManager
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import { LogType, RegisterLogEcho, UnregisterLogEcho } from "../../../npm/dist/global/logging/ccpLog.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/** Removes one value equal to `value` from a list; whether one was there. */
function Take(list, value)
{
    const index = list.indexOf(value);
    if (index < 0) return false;
    list.splice(index, 1);
    return true;
}

test("a definition holds one part per part type, each pointing back at it", () =>
{
    const definition = new CjsAvatarDefinition(), part = new CjsAvatarPart();
    assert.equal(definition.GetPart("hair"), null);
    definition.SetPart("hair", part);
    assert.equal(definition.GetPart("hair"), part);
    assert.equal(part._definition, definition);
    assert.deepEqual(definition.GetPartTypeNames(), [ "hair" ]);

    const members = CjsSchema.getSchema(CjsAvatarPart).members.map(member => member.key);
    for (const name of [ "enabled", "option", "weight", "palette", "secondaryPalette", "colorVariation", "customColors", "color1", "color2", "color3",
        "specularColor1", "specularColor2", "specularColor3", "overridable", "recipePath", "recipeVariation" ])
        assert.ok(members.includes(name), "CjsAvatarPart has no member " + name);
});

test("every shipped recipe reads into a definition, and Load resolves with every record it names loaded", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
    const library = new CjsCharacterLibraryManager();
    const previous = installBlueServices({ paths, resMan, characterLibrary: library }, false);
    const logs = [];
    const echo = (channel, type, data, message) => logs.push(message);
    RegisterLogEcho(echo, LogType.LOGTYPE_WARN);
    t.after(() =>
    {
        UnregisterLogEcho(echo);
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    library.Initialize({ resMan });
    CjsCharacterFactory.registerObjectBuilders(resMan);

    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const generic = mgr.GetGenericData();
    const roots = Object.fromEntries(generic.sexes.map(sex => [ sex.name, sex.root ]));

    // Every recipe that names a sex, by sex; each that names none, read with each sex given.
    const runs = [];
    for (const sex of Object.keys(generic.defaults)) for (const path of await CjsCharacterFactory.listRecipes(sex)) runs.push({ path, sex, given: "" });
    const listed = new Set(runs.map(run => run.path));
    const unnamed = Array.from(blue.paths.Filter(CjsCharacterFactory.recipeConfiguration.match)).filter(path => !listed.has(path)).sort();
    for (const path of unnamed)
    {
        await assert.rejects(factory.ReadRecipe(path), /names no sex the catalogue knows/u, path + " names no sex");
        for (const sex of Object.keys(generic.defaults)) runs.push({ path, sex, given: sex });
    }

    const failures = [], report = [], applies = [], totals = { recipes: 0, entries: 0, kept: 0, comparable: 0, today: 0 };
    for (const { path, sex, given } of runs)
    {
        logs.length = 0;
        const definition = await factory.ReadRecipe(path, given), recipe = await CjsCharacterFactory.fetchRecipe(path);
        const root = roots[sex], label = path + " (" + sex + ")";
        if (definition.sex !== sex) failures.push(label + ": sex " + definition.sex);

        // Every kept modifier is one of the recipe's entries, and the rest are each their part type's one applied entry.
        const values = entry => JSON.stringify(CjsGraph.get(entry, { full: true, persistOnly: false }));
        const remaining = recipe.modifiers.map(values);
        for (const kept of definition.modifiers) if (!Take(remaining, values(kept))) failures.push(label + ": kept " + kept.path + " is not an entry");
        const applied = recipe.modifiers.filter(entry => remaining.includes(values(entry)) && Take(remaining, values(entry)));
        if (applied.length + definition.modifiers.length !== recipe.modifiers.length) failures.push(label + ": entries unaccounted for");
        const byPartType = new Map();
        for (const entry of applied)
        {
            const partType = mgr.GetPartTypeName(root + entry.path.toLowerCase());
            if (partType === "" || definition.GetPart(partType) === null) failures.push(label + ": " + entry.path + " applied to no part");
            if (byPartType.has(partType)) failures.push(label + ": two entries applied to " + partType);
            byPartType.set(partType, entry);
        }

        // Each applied entry selects what today's library resolves for it, unless the default is not overridable.
        for (const [ partType, entry ] of byPartType)
        {
            const part = definition.GetPart(partType), lower = entry.path.toLowerCase();
            const today = await library.ResolveRecipeEntry(sex, entry);
            const archetype = mgr.GetPartTypeData(partType).archetype;
            if (today !== null && today.option !== null && part.option !== (archetype ? today.path : today.option))
                failures.push(label + ": " + entry.path + " selects " + part.option + ", today " + (archetype ? today.path : today.option));
            else if (today !== null && today.option === null && today.nude === true && part.enabled !== false) failures.push(label + ": " + entry.path + " is not off");
            else if (today !== null && today.option === null && today.nude !== true && part.recipePath !== lower) failures.push(label + ": " + entry.path + " recipe folder " + part.recipePath);
        }

        // The logged unapplied entries against today's reader's, outside the parts it refuses until R6.
        const unapplied = logs.map(message => /: (.+) is in no part type; kept$/u.exec(message) ?? /: no (\S+) option presets (.+) \(variation/u.exec(message))
            .filter(match => match !== null).map(match => match.length === 2 ? { path: match[1], partType: "" } : { path: match[2], partType: match[1] });
        if (unapplied.length + logs.filter(message => / replaces .+; kept$| is not overridable; .+ kept$/u.test(message)).length !== definition.modifiers.length)
            failures.push(label + ": " + definition.modifiers.length + " kept, the log names others");
        const comparable = unapplied.filter(entry => !CjsCharacterFactory.notAppliedYet.includes(entry.partType)).map(entry => entry.path).sort();
        let today = [], refused = 0;
        try { await CjsCharacterFactory.readRecipe(path, given); }
        catch (error)
        {
            const match = /^No paper doll rule for \d+ entries of the recipe \S+: (.*)$/su.exec(error.message);
            if (match === null) { failures.push(label + ": today's reader: " + error.message); continue; }
            for (const item of match[1].split("; "))
            {
                if (item.endsWith("is not applied until the instance owns meshes (R6)")) refused++;
                else today.push(item.slice(0, item.indexOf(": ")));
            }
        }

        // The reader keeps no entry today's applies; an entry today's refuses and the reader applies is reported. Today's
        // matches an entry's category with a trailing slash (`CjsCharacterLibraryManager.js:1737`), so it refuses an
        // entry that names a `self` category's folder itself (`skintone/basic`), which the catalogue resolves.
        const todayOnly = today.sort().slice();
        for (const entry of comparable) if (!Take(todayOnly, entry)) failures.push(label + ": " + entry + " is kept, and today's reader applies it");
        if (todayOnly.length) applies.push(label + ": " + todayOnly.join(", "));

        totals.recipes++;
        totals.entries += recipe.modifiers.length;
        totals.kept += definition.modifiers.length;
        totals.comparable += comparable.length;
        totals.today += today.length;
        report.push(label + ": " + recipe.modifiers.length + " entries, " + definition.GetPartTypeNames().length + " parts, " + definition.modifiers.length
            + " kept, " + unapplied.length + " logged unapplied (" + comparable.length + " outside notAppliedYet); today " + (today.length + refused)
            + " unapplied, " + today.length + " outside notAppliedYet");
    }

    // Records: once the factory has read a recipe and loaded its records, every record the definition names is in the
    // catalogue. (Building the avatar from them is build.test.js.)
    for (const { path, sex, given } of runs)
    {
        const definition = await factory.ReadRecipe(path, given);
        await factory.LoadRecords(definition);
        const root = roots[sex], label = path + " (" + sex + ")";
        for (const partType of definition.GetPartTypeNames())
        {
            // Every item of a part type whose options are `.type`s is read, for its `.type`s; of any other, the chosen one.
            const part = definition.GetPart(partType), rules = mgr.GetPartTypeData(partType);
            const items = mgr.ListPartNames(sex, partType);
            if (rules.options === "type") for (const item of items) if (mgr.GetPartData(item) === null) failures.push(label + ": " + item + " not loaded");
            if (part.recipePath !== "" && mgr.GetPartData(root + part.recipePath) === null) failures.push(label + ": recipe folder " + part.recipePath + " not loaded");
            if (part.option === "") continue;
            if (rules.options !== "type")
            {
                const chosen = rules.archetype ? root + part.option : mgr.GetOptionFolderData(sex, partType, part.option, "", "").base;
                if (!items.includes(chosen) || mgr.GetPartData(chosen) === null) failures.push(label + ": " + partType + " option " + part.option + " is no loaded item");
                continue;
            }
            const type = items.flatMap(item => mgr.GetPartData(item).types).find(value => CjsAvatarDataMgr.optionName(value._pdpID) === part.option);
            if (type === undefined) failures.push(label + ": " + partType + " option " + part.option + " is no loaded type");
            else if (mgr.GetPartData(root + type.partPath.toLowerCase()) === null) failures.push(label + ": " + type.partPath + " not loaded");
        }
    }

    t.diagnostic("per recipe: " + report.join("\n"));
    t.diagnostic("applied, refused by today's reader: " + applies.join("\n"));
    t.diagnostic("totals: " + JSON.stringify(totals));
    assert.deepEqual(failures, []);
});
