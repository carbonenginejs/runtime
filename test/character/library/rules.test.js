// The plan's rules against the old ones (`CjsAvatarRules.apply`), for the shipped character-select outfits. The old
// factory reads each outfit's recipe, loads its models (so the mesh copies are measured) and applies its rules; what the
// rules were handed is captured: each worn part's facts (path, occludes, dependants), the body carriers and the measured
// copies. They become library parts and a part list of the parts the old effective outfit wears (its exclusive, held
// and covered rules applied), and the plan must suppress the same parts, show the same carriers and show or hide the
// generic head as the old rules did.
//
// Game files are never committed (org rule): the test reads through tools-core's service and skips when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarRules } from "../../../npm/dist/character/index.js";
import { CjsAvatarLibData, CjsAvatarLibDataMgr, CjsAvatarPartData, CjsAvatarPlan } from "../../../npm/dist/character/avatar/library/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

test("the plan's suppression, carriers and head are the old rules' for the character-select outfits", { skip: resources.skip ?? false, timeout: 1200000 }, async t =>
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

    // The old rules' run, with what they were handed.
    const apply = CjsAvatarRules.apply;
    let captured = null;
    t.mock.method(CjsAvatarRules, "apply", (definition, data, excluded) =>
    {
        const result = apply.call(CjsAvatarRules, definition, data, excluded);
        captured = { data, result };
        return result;
    });

    const folder = "res:/graphics/character/unique/characterselect/";
    const names = Array.from(blue.paths.Filter(folder + "*/blendshapes.yaml")).map(path => path.slice(folder.length, path.lastIndexOf("/"))).sort();
    let compared = 0, suppressedCount = 0, hiddenCarriers = 0, hiddenHeads = 0;
    for (const character of names)
    {
        const recipe = "res:/graphics/character/dnafiles/characterselect/" + character + ".prs";
        if (Array.from(blue.paths.Filter(recipe)).length === 0) continue;
        const definition = await factory.ReadRecipe(recipe);
        await factory.LoadRecords(definition);
        await factory.LoadModels(definition);
        factory.ApplyRules(definition);
        const { data, result } = captured;
        const sex = data.generic.sexes.find(value => value.name === definition.sex);
        const state = CjsAvatarRules.readState(definition, data, sex.root);
        const worn = [ ...result.parts, ...result.suppressed ];

        // The library: the default document's part types, the carriers' own, and a part per worn part and carrier.
        const library = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" }), sexData = library[definition.sex];
        const extra = [ "topinner", "bottominner", "hands" ].map(name => ({ name, buildKind: "skinnedMesh", partCategory: name, consumer: "bodyCarriers" }));
        const partTypes = CjsAvatarLibData.from({ female: { name: "f", partTypes: extra } }, { source: "json" }).female.partTypes;
        for (let i = 0; i < partTypes.length; i++) sexData.partTypes.push(partTypes[i]);
        const typeOf = category => sexData.partTypes.find(type => type.partCategory === category).name;
        const copiesOf = owner => data.copies.filter(copy => copy.owner === owner).map(copy => ({ carrier: copy.carrier, share: copy.share }));

        const parts = [];
        for (const name of worn)
        {
            const facts = state.resolved.get(name);
            parts.push({ name: "worn/" + name, category: name, partPath: facts.path, occludes: facts.occludes, modifierDependants: facts.dependants, meshCopies: copiesOf(name) });
        }
        const nude = data.carriers.filter(carrier => !carrier.garment), garments = data.carriers.filter(carrier => carrier.garment);
        for (const carrier of nude) parts.push({ name: carrier.part, category: typeOf(carrier.category), partPath: carrier.path, meshCopies: copiesOf(carrier.path) });
        for (const carrier of garments) parts.push({ name: carrier.part, category: typeOf(carrier.category), partPath: carrier.path, meshCopies: copiesOf(carrier.path) });
        parts.push({ name: "archetype", category: "archetype", dependants: nude.map(carrier => carrier.part) });
        const installed = CjsAvatarLibData.from({ female: { name: "f", parts } }, { source: "json" }).female.parts;
        for (let i = 0; i < installed.length; i++) sexData.parts.push(installed[i]);
        sexData.genericHead = sex.genericHead;

        const mgr = new CjsAvatarLibDataMgr();
        assert.equal(mgr.SetData(library), true, character);
        const plan = new CjsAvatarPlan();
        plan.Setup(CjsAvatarPartData.from({
            sex: definition.sex,
            parts: [ { category: "archetype", name: "archetype" }, ...worn.map(name => ({ category: name, name: "worn/" + name })) ]
        }, { source: "json" }), mgr);

        // Suppressed parts have no slot; each carrier the old rules show has its part in a slot, and no other does.
        const slotParts = new Set([ ...plan.slots.values() ].filter(slot => slot.part !== null).map(slot => slot.part.name));
        for (const name of worn) assert.equal(slotParts.has("worn/" + name), !result.suppressed.includes(name), character + ": " + name + " suppressed");
        for (const carrier of result.carriers) assert.equal(slotParts.has(carrier.part), carrier.shown, character + ": carrier " + carrier.part);
        assert.equal(plan.GetSlot("archetype").reads[0].shown, result.head.shown, character + ": the generic head");

        compared++;
        suppressedCount += result.suppressed.length;
        hiddenCarriers += result.carriers.filter(carrier => !carrier.shown).length;
        if (!result.head.shown) hiddenHeads++;
    }
    t.diagnostic(compared + " outfits, " + suppressedCount + " suppressed parts, " + hiddenCarriers + " hidden carriers, " + hiddenHeads + " hidden heads");
    assert.ok(compared >= 24);
    assert.ok(suppressedCount > 0 && hiddenCarriers > 0, "the outfits exercise suppression and hidden carriers");
});
