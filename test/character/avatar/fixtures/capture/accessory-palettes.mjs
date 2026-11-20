// Captures the old side of accessory-palettes.test.js: for every recipe run that wears an accessory (a part type of the
// `folders` palettes rule with an option), today's library's answer for that option and the recipe's colours
// (`CjsCharacterLibraryManager.FetchOptions`, `FetchPalettes`, `ResolveColors`, `FetchColorAreas`). The inputs, the run,
// the part type and the recipe part's option and colours, are kept beside each answer.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/accessory-palettes.mjs
import { CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, CjsCharacterLibraryManager } from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../../../npm/dist/blue/blue.js";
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
const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const factory = new CjsAvatarFactory();
factory.SetDataMgr(mgr);
const generic = mgr.GetGenericData();

/** A colour list as plain numbers, null kept. */
function Plain(colors)
{
    return colors.map(color => color === null || color === undefined ? null : Array.from(color));
}

const runs = [];
for (const sex of Object.keys(generic.defaults)) for (const path of await CjsCharacterFactory.listRecipes(sex)) runs.push({ path, sex, given: "" });
const listed = new Set(runs.map(run => run.path));
for (const path of Array.from(blue.paths.Filter(CjsCharacterFactory.recipeConfiguration.match)).filter(value => !listed.has(value)).sort())
{
    for (const sex of Object.keys(generic.defaults)) runs.push({ path, sex, given: sex });
}

const answers = [];
for (const { path, sex, given } of runs)
{
    const definition = await factory.ReadRecipe(path, given);
    for (const name of definition.GetPartTypeNames())
    {
        const part = definition.GetPart(name), partType = mgr.GetPartTypeData(name);
        if (partType.palettes !== "folders" || part.option === "") continue;
        const option = (await library.FetchOptions(sex, partType.category)).find(value => value.id === part.option);
        const own = part.customColors ? {
            colors: [ part.color1, part.color2, part.color3 ], specularColors: [ part.specularColor1, part.specularColor2, part.specularColor3 ]
        } : {};
        const [ palettes, colors, areas ] = await Promise.all([
            library.FetchPalettes(option), library.ResolveColors(option, { palette: part.colorVariation, ...own }), library.FetchColorAreas(option)
        ]);
        answers.push({
            path, sex, given, partType: name, option: part.option, colorVariation: part.colorVariation, customColors: part.customColors,
            palettes: palettes.map(value => value.path), palette: colors.palette, patternIsNull: colors.pattern === null,
            colors: Plain(colors.colors), specularColors: Plain(colors.specularColors), areas
        });
    }
}

WriteFixture("accessory-palettes", "old-palettes", {
    capturedFrom: [ "CjsCharacterLibraryManager: FetchOptions, FetchPalettes, ResolveColors, FetchColorAreas, over the parts CjsAvatarFactory.ReadRecipe reads" ],
    script: "test/character/avatar/fixtures/capture/accessory-palettes.mjs", clientBuild: resources.build
}, answers);
resMan.Clear();
process.exit(0);
