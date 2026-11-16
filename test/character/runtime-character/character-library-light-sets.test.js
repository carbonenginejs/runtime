import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterLibrary, CjsCharacterLibraryManager, CjsCharacterLightRig } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { CjsCharacterDataNamedValue } from "../../../npm/dist/character/model/source/CjsCharacterDataNamedValue.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const CREATOR = "res:/graphics/character/global/paperdolllibrary/lights/";
const CINEMATIC = "res:/animation_gstate/scenes/synthetic/lights.yaml";

test("the first creator light listing starts the lazy index without reading records", async t =>
{
    const { library, reads } = installPartsLibrary(t, CREATOR, [ CREATOR + "default.yaml", CINEMATIC ]);
    assert.deepEqual(await library.ListLightNames("creator"), [ CREATOR + "default.yaml" ]);
    assert.deepEqual(await library.ListLightNames(), [ CINEMATIC, CREATOR + "default.yaml" ]);
    assert.deepEqual(reads, [], "listing paths must not load the light rigs");
});

test("named light sets keep creator choices separate without hiding cinematic rigs", async () =>
{
    const library = new CjsCharacterLibrary();
    for (const name of [ CREATOR + "wide.yaml", CINEMATIC, CREATOR + "default.yaml" ])
        library.AddKind("lights", name, new CjsCharacterLightRig());
    const manager = new CjsCharacterLibraryManager(library);
    assert.deepEqual(await manager.ListLightNames("creator"), [ CREATOR + "default.yaml", CREATOR + "wide.yaml" ]);
    assert.deepEqual(await manager.ListLightNames(), [ CINEMATIC, CREATOR + "default.yaml", CREATOR + "wide.yaml" ]);
    await assert.rejects(manager.ListLightNames("missing"), /Unknown character light set missing/);
});

test("installed light sets override the default and survive the library values round trip", async () =>
{
    const library = new CjsCharacterLibrary();
    library.AddKind("lights", CINEMATIC, new CjsCharacterLightRig());
    library.AddKind("lights", CREATOR + "default.yaml", new CjsCharacterLightRig());
    library.generic.lightSets.push(CjsGraph.from(CjsCharacterDataNamedValue, { name: "creator", value: "res:/animation_gstate/scenes/" }));
    const manager = new CjsCharacterLibraryManager(library.GetData());
    assert.deepEqual(await manager.ListLightNames("creator"), [ CINEMATIC ]);
    const installed = manager.GetLibrary();
    installed.generic.lightSets[0].value = "res:/animation_gstate/scenes";
    manager.InstallLibrary(installed);
    await assert.rejects(manager.ListLightNames("creator"), /trailing slash/);
});
