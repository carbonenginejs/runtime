// Captures the old side of rules.test.js's "for every shipped recipe, apply equals today's statics over the same
// recipe": for each recipe run (every recipe that names a sex; each that names none, with each sex given), the
// definition the avatar factory reads is laid onto today's `CjsPaperDollDefinition`, its options configured from today's
// library (`CjsCharacterLibraryManager.FetchOptions`) and resolved as today's garment source resolves them, and today's
// statics (`CjsPaperDollInstance`: exclusive and held parts, suppression, carriers, fitting, mesh dependants) answer.
// `Today` and `Resolve` are the test's, moved here with the old classes they call.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/rules.mjs
import {
    CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, CjsCharacterLibraryManager, CjsPaperDollDefinition, CjsPaperDollInstance
} from "../../../../../npm/dist/character/index.js";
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
CjsCharacterFactory.registerObjectBuilders(resMan);
const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const factory = new CjsAvatarFactory();
factory.SetDataMgr(mgr);
const generic = mgr.GetGenericData();

/** Today's statics over a definition (rules.test.js `Today`, as it was). */
async function Today(sex, definition)
{
    const today = new CjsPaperDollDefinition();
    today.sex = sex;
    const root = library.GetSexFacts(sex).root;
    for (const name of CjsPaperDollDefinition.parts)
    {
        const component = today[name], part = definition.GetPart(name), category = mgr.GetPartTypeData(name).category;
        const recipe = part !== null && part.option === "" && part.recipePath !== "";
        const options = part !== null && part.option !== "" ? await library.FetchOptions(sex, category) : [];
        component.Configure([ ...options, ...(recipe ? [ { id: "recipe", recipe: true } ] : []) ], { resolve: id => Resolve(sex, root, category, component, options, id) });
        if (part === null)
        {
            component.enabled = false;
            component.option = "";
            continue;
        }
        component.enabled = part.enabled;
        component.option = recipe ? "recipe" : part.option;
        component.recipePath = part.recipePath;
        component.recipeVariation = part.recipeVariation;
        component.overridable = part.overridable;
        if (component.enabled && component.option !== "") await component.ResolveOption(component.option).catch(() => null);
    }

    CjsPaperDollInstance.exclusiveParts(today, new Map(), library.GetExclusiveParts());
    for (const name of CjsPaperDollInstance.heldParts(today))
    {
        const resolving = today[name].SwitchOn();
        if (resolving) await resolving.catch(() => null);
    }
    const suppression = CjsPaperDollInstance.suppress(today);
    const { suppressed, cyclic } = suppression;

    const record = name => today[name].GetOptions().find(value => value.id === today[name].option);
    const worn = CjsPaperDollInstance._Worn(today).map(item => item.name);
    const ownOccludes = worn.filter(name => !suppressed.includes(name)).map(name => record(name).ownOccludes);
    const items = worn.map(name => CjsPaperDollInstance.CreateGarmentFittingItem(name, record(name), ownOccludes));

    const drawn = items.filter(item => !suppressed.includes(item.owner));
    const carriers = (await library.FetchBodyCarriers(sex)).carriers.map(carrier =>
        ({ part: carrier.path, category: carrier.category, path: carrier.path, garment: carrier.garment, occludes: carrier.occludes, utility: carrier.shapes }));
    for (const carrier of carriers)
    {
        carrier.shown = CjsPaperDollInstance.carrierShown(carrier, drawn);
        if (carrier.shown) items.push(CjsPaperDollInstance.CreateFittingItem(carrier.part, carrier.category, carrier));
    }

    let fitting;
    try { fitting = CjsPaperDollInstance.fitting(today, items, suppression); }
    catch (error) { return { error: error.message }; }

    const entries = (await library.FetchMeshDependants(sex)).map(entry => ({ path: entry.path, owner: entry.owner, diffuseOwner: entry.diffuseOwner, state: entry.state }));
    const value = {};
    for (const entry of entries)
    {
        for (const name of [ entry.owner, entry.diffuseOwner || entry.owner ]) value[name] ??= { option: today[name].enabled ? today[name].option : "" };
        if (entry.state) value[entry.owner][entry.state] = today[entry.owner][entry.state];
    }
    const dependantsOf = member => today[member].IsResolved(today[member].option) && record(member) ? record(member).dependants ?? [] : [];
    const dependants = CjsPaperDollInstance.meshDependantStates(entries, value, new Set(suppressed), dependantsOf, ownOccludes);

    return {
        parts: worn.filter(name => !suppressed.includes(name)), suppressed, cyclic,
        carriers: carriers.map(carrier => ({ part: carrier.part, garment: carrier.garment, shown: carrier.shown })),
        dependants, fitting
    };
}

/** One option resolved as today's garment source resolves it (rules.test.js `Resolve`, as it was). */
async function Resolve(sex, root, category, component, options, id)
{
    const option = id === "recipe"
        ? await library.FetchRecipeOption(sex, category, { path: component.recipePath, variation: component.recipeVariation })
        : options.findLast(value => value.id === id);
    const part = await library.FetchOptionPart(option);
    const dependantParts = await Promise.all(part.dependants.map(path => library.FetchDependantPart(sex, path, part.variation)));
    const occludes = [ ...new Set([ ...part.occludes, ...CjsPaperDollInstance.dependantOccludes(dependantParts.filter(Boolean)) ]) ];
    const promoted = { dependants: [], withoutMetadata: [] };
    part.dependants.forEach((path, index) =>
    {
        if (/^utilityshapes\//iu.test(path)) return;
        const record = dependantParts[index];
        if (record) promoted.dependants.push({ path: record.path, ...CjsPaperDollInstance.dependantShapes([ record ]) });
        else promoted.withoutMetadata.push(root + path.toLowerCase() + "/");
    });
    return { path: option.path, occludes, ownOccludes: part.occludes, dependants: part.dependants, fitting: { utility: part.shapes, promoted } };
}

// Every recipe run, as the test lists them.
const runs = [];
for (const sex of Object.keys(generic.defaults)) for (const path of await CjsCharacterFactory.listRecipes(sex)) runs.push({ path, sex, given: "" });
const listed = new Set(runs.map(run => run.path));
for (const path of Array.from(blue.paths.Filter(CjsCharacterFactory.recipeConfiguration.match)).filter(path => !listed.has(path)).sort())
    for (const sex of Object.keys(generic.defaults)) runs.push({ path, sex, given: sex });

const answers = [];
for (const { path, sex, given } of runs)
{
    const definition = await factory.ReadRecipe(path, given);
    await factory.LoadRecords(definition);
    answers.push({ path, sex, given, today: await Today(sex, definition) });
}

WriteFixture("rules", "old-statics", {
    capturedFrom: [ "CjsPaperDollDefinition and its parts' Configure, ResolveOption, SwitchOn; CjsPaperDollInstance: exclusiveParts, heldParts, suppress, _Worn, "
        + "CreateGarmentFittingItem, carrierShown, CreateFittingItem, fitting, meshDependantStates, dependantOccludes, dependantShapes; "
        + "CjsCharacterLibraryManager: GetSexFacts, FetchOptions, FetchRecipeOption, FetchOptionPart, FetchDependantPart, GetExclusiveParts, FetchBodyCarriers, "
        + "FetchMeshDependants; over the definitions CjsAvatarFactory.ReadRecipe reads" ],
    script: "test/character/avatar/fixtures/capture/rules.mjs", clientBuild: resources.build
}, answers);
resMan.Clear();
process.exit(0);
