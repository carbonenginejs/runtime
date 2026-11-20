// Captures the old side of recipes.test.js: for every recipe run (every recipe that names a sex; each that names none,
// with each sex given), what today's library resolves for each of the recipe's entries
// (`CjsCharacterLibraryManager.ResolveRecipeEntry`, by the entry's index in the recipe), and what today's paper doll
// reader (`CjsCharacterFactory.readRecipe`) refuses: the entries it names as unapplied outside the parts it refuses
// until R6, and how many of those; and today's reader's `notAppliedYet` part types.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/recipes.mjs
import { CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, CjsCharacterLibraryManager } from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../../../npm/dist/blue/blue.js";
import "../../../../support/frameLoop.js";
import { clientResources } from "../../../../support/clientResources.js";
import { WriteFixture } from "./fixture.mjs";

const resources = await clientResources();
if (resources.skip) throw new Error(resources.skip);
const base = (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
const cache = new RemoteFileCache();
cache.AddFileIndex(index.join("\n"));
const paths = new BluePaths();
paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
const library = new CjsCharacterLibraryManager();
installBlueServices({ paths, resMan, characterLibrary: library }, false);
library.Initialize({ resMan });
CjsAvatarFactory.registerObjectBuilders(resMan);
const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const generic = mgr.GetGenericData();

const runs = [];
for (const sex of Object.keys(generic.defaults)) for (const path of await CjsAvatarFactory.listRecipes(sex)) runs.push({ path, sex, given: "" });
const listed = new Set(runs.map(run => run.path));
for (const path of Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).filter(path => !listed.has(path)).sort())
    for (const sex of Object.keys(generic.defaults)) runs.push({ path, sex, given: sex });

const answers = [];
for (const { path, sex, given } of runs)
{
    const recipe = await CjsAvatarFactory.fetchRecipe(path), resolved = [];
    for (const entry of recipe.modifiers)
    {
        let today;
        try { today = await library.ResolveRecipeEntry(sex, entry); }
        catch (error)
        {
            resolved.push({ entry: entry.path, error: error.message });
            continue;
        }
        resolved.push(today === null ? null : { entry: entry.path, option: today.option, path: today.path, nude: today.nude });
    }

    // Today's reader: the entries it names as unapplied outside the R6 refusals, or the error it fails with otherwise.
    const reader = { today: [], refused: 0, error: null };
    try { await CjsCharacterFactory.readRecipe(path, given); }
    catch (error)
    {
        const match = /^No paper doll rule for \d+ entries of the recipe \S+: (.*)$/su.exec(error.message);
        if (match === null) reader.error = error.message;
        else for (const item of match[1].split("; "))
        {
            if (item.endsWith("is not applied until the instance owns meshes (R6)")) reader.refused++;
            else reader.today.push(item.slice(0, item.indexOf(": ")));
        }
    }
    answers.push({ path, sex, given, resolved, reader });
}

WriteFixture("recipes", "old-reader", {
    capturedFrom: [ "CjsCharacterLibraryManager.ResolveRecipeEntry; CjsCharacterFactory.readRecipe (today's paper doll reader) and notAppliedYet" ],
    script: "test/character/avatar/fixtures/capture/recipes.mjs", clientBuild: resources.build
}, { notAppliedYet: CjsCharacterFactory.notAppliedYet, runs: answers });
resMan.Clear();
process.exit(0);
