// Captures the old side of edit-doors.test.js, both sexes, from today's library (`CjsCharacterLibraryManager`): every
// archetype's sculpt limits (`FetchSculptingLimits`), and for every part type, today's options by name (`FetchOptions`,
// the first of each name) and per option its colour areas (`FetchColorAreas`, or that it throws), its tuck states
// (Graphene's rule over `FetchMeshDependants` and `FetchOptionPart`, as the test restated it) and, for a part type of
// the `folders` palettes rule, its palettes (`FetchPalettes`).
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/edit-doors.mjs
import { CjsAvatarDataMgr, CjsCharacterFactory, CjsCharacterLibraryManager } from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../../../npm/dist/blue/index.js";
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
const resMan = new BlueResMan({ source: { Read: path => resources.Read(path) } });
await configureResourceManager(resMan);
const library = new CjsCharacterLibraryManager();
installBlueServices({ paths, resMan, characterLibrary: library }, false);
library.Initialize({ resMan });
CjsCharacterFactory.registerObjectBuilders(resMan);
const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const generic = mgr.GetGenericData();

const sexes = {};
for (const sex of generic.sexes)
{
    // Every archetype's sculpt limits file, and each file's limits once, in the spelling the bake keys by.
    const archetype = mgr.ListPartTypeNames().find(name => mgr.GetPartTypeData(name).archetype), sculptLimits = {}, limitFiles = {};
    for (const path of mgr.ListPartNames(sex.name, archetype))
    {
        const today = await library.FetchSculptingLimits(sex.name, path.slice(sex.root.length));
        const limits = today.limits.map(limit => ({ name: limit.name.toLowerCase(), min: limit.min, max: limit.max }));
        if (Object.hasOwn(limitFiles, today._pdpID) && JSON.stringify(limitFiles[today._pdpID]) !== JSON.stringify(limits)) throw new Error(today._pdpID + " answers two limit lists");
        limitFiles[today._pdpID] = limits;
        sculptLimits[path] = today._pdpID;
    }

    const dependants = await library.FetchMeshDependants(sex.name), partTypes = {};
    for (const name of mgr.ListPartTypeNames())
    {
        const partType = mgr.GetPartTypeData(name);
        if (partType.archetype) continue;
        const byName = new Map();
        for (const option of await library.FetchOptions(sex.name, partType.category)) if (!byName.has(option.id)) byName.set(option.id, option);
        const options = {};
        for (const [ id, own ] of byName)
        {
            const answer = {};
            if (partType.palettes === "folders") answer.palettes = (await library.FetchPalettes(own)).map(palette => palette.path);
            try
            {
                const garment = await library.FetchOptionPart(own);
                const listed = dependants.find(entry => entry.owner === name && garment.dependants.includes(entry.path));
                answer.tuck = listed ? listed.versions.map(version => version.name) : [ "standard" ];
            }
            catch (error) { answer.tuck = { error: error.message }; }
            try { answer.areas = await library.FetchColorAreas(own); }
            catch { answer.areas = "throws"; }
            options[id] = answer;
        }
        partTypes[name] = options;
    }
    sexes[sex.name] = { sculptLimits, limitFiles, partTypes };
}

WriteFixture("edit-doors", "old-library", {
    capturedFrom: [ "CjsCharacterLibraryManager: FetchSculptingLimits, FetchMeshDependants, FetchOptions, FetchPalettes, FetchOptionPart, FetchColorAreas" ],
    script: "test/character/avatar/fixtures/capture/edit-doors.mjs", clientBuild: resources.build
}, sexes);
resMan.Clear();
process.exit(0);
