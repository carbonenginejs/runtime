// Captures the old side of panel-doors.test.js: Graphene's panel over today's records, both sexes. For every part type,
// today's options (`CjsCharacterLibraryManager.FetchOptions`) and, per option, the palette menu and secondary menu
// Graphene's rules make from today's palette records (`FetchPalettes`, `FetchPalette`) and today's part class statics
// (`CjsPaperDollDefinition`'s classes, `PaperDollPalettes`, `PaperDollBlend`, `PaperDollPaletteKind`); and today's
// colours (`FetchPalette`) of every palette the colour tests read, by path. The menu rules are the test's, moved here
// with the old classes they branch on.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/panel-doors.mjs
import {
    CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, CjsCharacterLibraryManager, CjsPaperDollDefinition, PaperDollBlend,
    PaperDollPaletteKind, PaperDollPalettes
} from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../../../npm/dist/global/graph/CjsGraph.js";
import "../../../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../../../support/configuredResMan.js";
import "../../../../support/frameLoop.js";
import { clientResources } from "../../../../support/clientResources.js";
import { WriteFixture } from "./fixture.mjs";

const resources = await clientResources();
if (resources.skip) throw new Error(resources.skip);
const base = (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
const cache = new RemoteFileCache();
cache.AddFileIndex(index.join("\n"));
const paths = new BluePaths();
paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
await configureResourceManager(resMan);
const library = new CjsCharacterLibraryManager();
installBlueServices({ paths, resMan, characterLibrary: library }, false);
library.Initialize({ resMan });
CjsCharacterFactory.registerObjectBuilders(resMan);

/** A factory over a new catalogue holding the shipped data, and that catalogue. */
function Factory()
{
    const mgr = new CjsAvatarDataMgr();
    mgr.SetData(CjsAvatarDataMgr.shippedData());
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    return { factory, mgr };
}

const capitalise = name => name[0].toUpperCase() + name.slice(1);
const byLabel = (a, b) => a.label.localeCompare(b.label);
const SHADES = { light: "Light", midlight: "Mid-light", default: "Default", middark: "Mid-dark", dark: "Dark" };

/** Graphene's palette menu for one option over today's records (panel-doors.test.js `TodayMenu`, as it was). */
async function TodayMenu(type, className, name, options, option, root, selectionRoot)
{
    if (type.palettes === PaperDollPalettes.CATALOG)
    {
        const records = [], byValue = new Map(), seen = new Set();
        for (const each of options)
        {
            for (const record of await library.FetchPalettes(each))
            {
                if (seen.has(record.path)) continue;
                seen.add(record.path);
                const key = JSON.stringify((await library.FetchPalette(record.path, { pattern: "reject", neutralSpecular: true })).colors.map(color => Array.from(color)));
                if (byValue.has(key)) continue;
                byValue.set(key, record.path);
                records.push({ path: record.path, label: name === "tattoo" ? capitalise(record.name.replace(/_a$/u, "")) : record.name });
            }
        }
        const counts = new Map();
        for (const record of records) counts.set(record.label, (counts.get(record.label) ?? 0) + 1);
        for (const record of records) if (counts.get(record.label) > 1) record.label += " (" + record.path.split("/").at(-2) + ")";
        return records;
    }

    const records = await library.FetchPalettes(option);
    if (type.palettes === PaperDollPalettes.OWN)
    {
        if (type.blend === PaperDollBlend.MATERIAL) return records.map(record => ({ path: record.path, label: record.path.split("/").at(-2) + " · " + record.name }));
        const swatches = records.some(record => record.kind === PaperDollPaletteKind.AREA_1);
        const label = className === "CjsPaperDollLipstick" ? text => text.split("_").map(capitalise).join(" ") : text => capitalise(text.replace(/_a$/u, ""));
        return records.filter(record => !swatches || record.kind === PaperDollPaletteKind.AREA_1).map(record => ({ path: record.path, label: label(record.name) })).sort(byLabel);
    }
    if (className === "CjsPaperDollSkin")
    {
        return records.map(record =>
        {
            const [ bloodline, shade ] = record.name.split("_");
            return { path: record.path, label: record.name === "default" ? "Neutral" : capitalise(bloodline) + " · " + (SHADES[shade] ?? shade) };
        });
    }
    if (className === "CjsPaperDollHair") return records.filter(record => record.areas.includes(1)).map(record => ({ path: record.path, label: record.name.replace(/_(a|bc)$/u, "") }));
    if (selectionRoot !== "") return records.map(record => ({ path: record.path, label: record.path.slice((root + selectionRoot).length, -".color".length) }));
    return records.map(record => ({ path: record.path, label: record.name }));
}

/** Graphene's secondary menu for one option (panel-doors.test.js `TodaySecondaryMenu`, as it was). */
async function TodaySecondaryMenu(className, option)
{
    const records = (await library.FetchPalettes(option)).filter(record => !record.areas.includes(1));
    if (className === "CjsPaperDollHair") return records.map(record => ({ path: record.path, label: record.name.replace(/_(a|bc)$/u, "") }));
    return records.map(record => ({ path: record.path, label: capitalise(record.name.replace(/_bc$/u, "")) })).sort(byLabel);
}

// The menus: per sex and part type, today's option ids, and per option its menus; a catalog part's one menu spans all.
// Each menu is written once, in `menuTable`, and named by its index there (many options share one).
const definition = new CjsPaperDollDefinition(), classes = new Map();
for (const name of CjsPaperDollDefinition.parts) classes.set(name, definition[name].constructor);
const { factory, mgr } = Factory(), generic = mgr.GetGenericData(), menus = {}, menuTable = [], menuIndex = new Map();
const Index = menu =>
{
    const key = JSON.stringify(menu);
    if (!menuIndex.has(key))
    {
        menuIndex.set(key, menuTable.length);
        menuTable.push(menu);
    }
    return menuIndex.get(key);
};
for (const sex of generic.sexes)
{
    menus[sex.name] = {};
    for (const name of mgr.ListPartTypeNames())
    {
        const partType = mgr.GetPartTypeData(name);
        if (partType.archetype) continue;
        const today = await library.FetchOptions(sex.name, partType.category);
        const type = classes.get(name), className = CjsGraph.getClassInfo(type).classId, catalog = type.palettes === PaperDollPalettes.CATALOG;
        const entry = { options: today.map(option => option.id) };
        if (catalog) entry.catalogMenu = Index(await TodayMenu(type, className, name, today, today[0], sex.root, partType.selectionRoot));
        else
        {
            entry.menus = [];
            for (const option of today) entry.menus.push(Index(await TodayMenu(type, className, name, today, option, sex.root, partType.selectionRoot)));
        }
        if (partType.secondaryPalettes)
        {
            entry.secondaryMenus = [];
            for (const option of today) entry.secondaryMenus.push(Index(await TodaySecondaryMenu(className, option)));
        }
        menus[sex.name][name] = entry;
    }
}

// The colours: every palette the colour tests read, found as the tests find them, read as they read them.
const colours = { specular: {}, plain: {} };
const Read = async (path, specular) =>
{
    const read = await library.FetchPalette(path, specular ? { specular: true } : {});
    (specular ? colours.specular : colours.plain)[path] = specular
        ? { colors: read.colors.map(color => Array.from(color)), specularColors: read.specularColors.map(color => Array.from(color)) }
        : { colors: read.colors.map(color => Array.from(color)) };
};
for (const sex of [ "female", "male" ])
{
    const definition = factory.ReadDefault(sex), root = generic.sexes.find(value => value.name === sex).root;
    await factory.LoadRecords(definition);
    for (const name of definition.GetPartTypeNames())
    {
        const partType = mgr.GetPartTypeData(name), part = definition.GetPart(name);
        if (partType.archetype || part.option === "") continue;
        const where = mgr.GetOptionFolderData(sex, name, part.option, "", "");
        const palettes = mgr.GetPartPaletteData(where.base, root + where.path, where.variation, part.palette, part.colorVariation, where.colorVariant, part.secondaryPalette);
        if (palettes.palette === "" || part.customColors) continue;
        await Read(palettes.palette, true);
    }
    await Read(factory.GetPaletteListData(sex, "skin", definition.GetPart("skin").option).at(-1).path, true);
}
await factory.LoadOptionData("female", "eyeshadow");
const shadow = factory.ListOptionNames("female", "eyeshadow").find(value => factory.GetSecondaryPaletteListData("female", "eyeshadow", value).length > 0);
await Read(factory.GetPaletteListData("female", "eyeshadow", shadow)[0].path, false);
await Read(factory.GetSecondaryPaletteListData("female", "eyeshadow", shadow)[0].path, false);

WriteFixture("panel-doors", "old-panel", {
    capturedFrom: [ "CjsCharacterLibraryManager: FetchOptions, FetchPalettes, FetchPalette; CjsPaperDollDefinition part classes; "
        + "PaperDollPalettes, PaperDollBlend, PaperDollPaletteKind; Graphene's menu rules as the test restated them" ],
    script: "test/character/avatar/fixtures/capture/panel-doors.mjs", clientBuild: resources.build
}, { menus, menuTable, colours });
resMan.Clear();
process.exit(0);
