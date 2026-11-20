// Captures the old side of hair-drape-lens.test.js: what today's library (`CjsCharacterLibraryManager`) answers for the
// edit gate's tank top, hair and glasses, both sexes (the texture roles' target sizes, the mesh dependants' diffuse
// sizes, each option's area records, maps, palette and colour areas), today's clear (`CjsPaperDollCompositor.clear`),
// and the default palette and secondary colours of the gate's hair. The test keeps today's binding rules; this records
// the records they run over.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/hair-drape-lens.mjs
import { CjsCharacterFactory, CjsCharacterLibraryManager, CjsPaperDollCompositor } from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../../../npm/dist/blue/blue.js";
import "../../../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../../../support/configuredResMan.js";
import "../../../../support/frameLoop.js";
import { clientResources } from "../../../../support/clientResources.js";
import { WriteFixture } from "./fixture.mjs";

/** The edit gate's options (hair-drape-lens.test.js `GATE`). */
const GATE = {
    female: { topMiddle: "tanktopf01_black", hair: "hair_bob_02", glasses: "glasses_01_red" },
    male: { topMiddle: "tanktopm01_black", hair: "hair_backcombed_01", glasses: "glasses_01_red" }
};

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

/** Today's option entry for a part type's option name (`FetchOptions`; accessories resolve their location). */
async function TodayEntry(sex, name, option)
{
    const category = CjsCharacterLibraryManager.partCategory(name), accessory = name === "glasses";
    const entries = await library.FetchOptions(sex, category, accessory ? { resolveLocation: true } : {});
    const entry = entries.find(value => value.id === option);
    if (entry === undefined) throw new Error("today offers no " + sex + " " + name + " " + option);
    return entry;
}

const roles = library.GetTextureRoles(), sexes = {};
for (const sex of [ "female", "male" ])
{
    const answer = { diffuseSizes: (await library.FetchMeshDependants(sex)).map(entry => entry.diffuseSize) };
    for (const name of [ "hair", "glasses" ])
    {
        const entry = await TodayEntry(sex, name, GATE[sex][name]);
        const input = await library.FetchPartBuildInput(entry, {}), maps = await library.FetchOptionMaps(entry);
        const colors = await library.ResolveColors(entry), areas = await library.FetchColorAreas(entry);
        answer[name] = {
            option: GATE[sex][name],
            // The area records today pairs with the built areas: per mesh, each area's region and batch type.
            meshes: input.meshes.map(mesh => mesh.areas.map(record => ({ region: record.region, batchType: record.batchType }))),
            palette: colors.palette, colorAreaCount: areas.length
        };
        if (name === "hair") answer[name].roles = maps.roles.map(role => ({ family: role.family, region: role.region, suffix: role.suffix, path: role.path }));
        else answer[name].regions = Object.fromEntries(Object.entries(maps.regions).map(([ region, byRole ]) =>
            [ region, Object.fromEntries(Object.entries(byRole).map(([ role, map ]) => [ role, { path: map?.path ?? null } ])) ]));
    }

    // The gate's hair set by the panel: its default palette, its default secondary, and their colours over areas 1-3.
    const entry = await TodayEntry(sex, "hair", GATE[sex].hair);
    const [ resolved, records, areas ] = await Promise.all([ library.ResolveColors(entry), library.FetchPalettes(entry), library.FetchColorAreas(entry) ]);
    const secondaries = records.filter(record => !record.areas.includes(1));
    const primary = await library.FetchPalette(resolved.palette, {}), secondary = secondaries.length > 0 ? await library.FetchPalette(secondaries[0].path, {}) : null;
    answer.hairColours = {
        option: GATE[sex].hair, palette: resolved.palette, colorAreaCount: areas.length, secondaryCount: secondaries.length,
        secondary: secondaries[0]?.path ?? null,
        colours: secondary === null ? null : [ primary.colors[0], secondary.colors[1], secondary.colors[2] ].map(color => Array.from(Float32Array.from(color)))
    };
    sexes[sex] = answer;
}

WriteFixture("hair-drape-lens", "old-library", {
    capturedFrom: [ "CjsCharacterLibraryManager: GetTextureRoles, FetchMeshDependants, FetchOptions, FetchPartBuildInput, FetchOptionMaps, ResolveColors, "
        + "FetchColorAreas, FetchPalettes, FetchPalette; CjsPaperDollCompositor.clear" ],
    script: "test/character/avatar/fixtures/capture/hair-drape-lens.mjs", clientBuild: resources.build
}, {
    clear: Array.from(CjsPaperDollCompositor.clear),
    roles: { accessorySizes: roles.accessorySizes, hairSizes: roles.hairSizes, beardSize: roles.beardSize },
    sexes
});
resMan.Clear();
process.exit(0);
