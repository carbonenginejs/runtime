// The plan's fitting weights against the old rules' (`CjsAvatarRules.fitting`), for shipped character-select outfits.
// The old factory reads each outfit's recipe and applies its rules; the fitting items and recipe entries it resolves
// are captured, and become library parts (each item's requests and occlusions) and a part list (its worn parts, the
// archetype bringing the carriers the old rules showed, and the recipe's utility entries). The plan's morph slot must
// hold the same weights. Which carriers show is the old rules' choice here; the plan's fitting is what is compared.
//
// Game files are never committed (org rule): the test reads through tools-core's service and skips when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarRules } from "../../../npm/dist/character/index.js";
import {
    CjsAvatarLibData, CjsAvatarLibDataMgr, CjsAvatarPartData, CjsAvatarPlan
} from "../../../npm/dist/character/avatar/library/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

/** Outfits whose recipes carry utility entries of their own, with garments that request and occlude, one per sex. */
const CHARACTERS = [ "amarrfemaleclothing", "intakimaleclothing", "vherokiormaleclothing" ];

/** A utility shape as the library part holds it. */
function Shape(entry)
{
    return { modifierPath: entry.modifierPath, targetName: entry.targetName, weight: entry.weight };
}

test("the plan's morph weights are the old rules' for shipped outfits", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    const old = new CjsAvatarDataMgr();
    assert.equal(old.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(old);

    // The old rules' fitting, with the items and recipe entries it was handed.
    const fitting = CjsAvatarRules.fitting;
    let captured = null;
    t.mock.method(CjsAvatarRules, "fitting", (items, recipeShapes) =>
    {
        captured = { items, recipeShapes };
        return fitting.call(CjsAvatarRules, items, recipeShapes);
    });

    for (const character of CHARACTERS)
    {
        const definition = await factory.ReadRecipe("res:/graphics/character/dnafiles/characterselect/" + character + ".prs");
        await factory.LoadRecords(definition);
        await factory.LoadModels(definition);
        const expected = factory.ApplyRules(definition).fitting.weights;
        const { items, recipeShapes } = captured;
        assert.ok(Object.keys(expected).length > 0, character + " has fitting weights");

        // The items as library parts: a worn item under its part type, a carrier under its category.
        const data = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" }), sexData = data[definition.sex];
        for (const name of [ "topinner", "bottominner", "hands" ])
        {
            sexData.partTypes.push(CjsAvatarLibData.from({ female: { name: "f", partTypes: [ { name, buildKind: "skinnedMesh" } ] } }, { source: "json" }).female.partTypes[0]);
        }
        const worn = items.filter(item => item.dependants !== undefined), carriers = items.filter(item => item.dependants === undefined);
        const partValues = item => ({
            name: item.path, category: item.dependants !== undefined ? item.owner : item.category,
            utilityRequests: item.requests.map(Shape), utilityOcclusions: item.occlusions.map(Shape)
        });
        const archetype = worn.find(item => item.owner === "archetype");
        const parts = worn.map(partValues).concat(carriers.map(partValues));
        if (archetype === undefined) parts.push({ name: "archetype", category: "archetype" });
        parts.find(part => part.category === "archetype").dependants = carriers.map(item => item.path);
        const installed = CjsAvatarLibData.from({ female: { name: "f", parts } }, { source: "json" }).female.parts;
        for (let i = 0; i < installed.length; i++) sexData.parts.push(installed[i]);

        const mgr = new CjsAvatarLibDataMgr();
        assert.equal(mgr.SetData(data), true);

        // The part list: the worn parts, the archetype, and the recipe's own utility entries.
        const entries = worn.map(item => ({ category: item.owner, name: item.path }));
        if (archetype === undefined) entries.push({ category: "archetype", name: "archetype" });
        const partData = CjsAvatarPartData.from({
            sex: definition.sex,
            parts: entries,
            utilityShapes: recipeShapes.map(shape => ({ name: shape.modifierPath, value: shape.weight }))
        }, { source: "json" });

        const plan = new CjsAvatarPlan();
        plan.Setup(partData, mgr);
        const morph = plan.GetSlot(CjsAvatarPlan.MORPH);
        assert.notEqual(morph, null, character + " has a morph slot");
        assert.deepEqual(Object.fromEntries(morph.weights), expected, character + ": the plan's weights are the old rules'");
        t.diagnostic(character + ": " + Object.keys(expected).length + " weights, " + items.length + " items, " + recipeShapes.length + " recipe entries");
    }
});
