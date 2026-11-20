// Captures the old side of catalogue-stage.test.js: the backdrop folder literal (`CjsCharacterBackdrops.directory`),
// today's light rig lists, all and per light set (`CjsCharacterLibraryManager.ListLightNames`), each rig's values
// (`GetLight`, as the graph writes them) and the backdrops (`CjsCharacterBackdrops.list`), on the same index the test
// reads (the build's files below the character source roots).
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/catalogue-stage.mjs
import {
    CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterBackdrops, CjsCharacterLibraryConfiguration, CjsCharacterLibraryManager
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
const roots = CjsCharacterLibraryConfiguration.shipped().roots;
const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => roots.some(root => line.startsWith(root)));
const cache = new RemoteFileCache();
cache.AddFileIndex(index.join("\n"));
const paths = new BluePaths();
paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
const resMan = new BlueResMan({ source: { Read: path => resources.Read(path) } });
await configureResourceManager(resMan);
const library = new CjsCharacterLibraryManager();
installBlueServices({ paths, resMan, characterLibrary: library }, false);
library.Initialize({ resMan });
CjsAvatarFactory.registerObjectBuilders(resMan);
const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());

/** A record's values, as the graph writes them (the test's `Values`). */
function Values(record)
{
    return CjsGraph.get(record, { roundTrip: true, typeTags: true, full: true, persistOnly: false });
}

const all = await library.ListLightNames();
const sets = {};
for (const set of mgr.GetGenericData().lightSets) sets[set.name] = await library.ListLightNames(set.name);
const rigs = {};
for (const name of all) rigs[name] = Values(await library.GetLight(name));

WriteFixture("catalogue-stage", "old-stage", {
    capturedFrom: [ "CjsCharacterBackdrops.directory and list", "CjsCharacterLibraryManager: ListLightNames (all and per light set), GetLight" ],
    script: "test/character/avatar/fixtures/capture/catalogue-stage.mjs", clientBuild: resources.build
}, { backdropDirectory: CjsCharacterBackdrops.directory, lightNames: all, lightSetNames: sets, rigs, backdrops: CjsCharacterBackdrops.list() });
resMan.Clear();
process.exit(0);
