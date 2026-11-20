// The catalogue doors layer 8 builds from (character plan, layer 8a): the foundation and bloodline, the area shader
// setup, model areas, mesh dependants, the brow carrier, the eye-wet borrow, the eyelashes, the beard effect and the
// morph corrections move from today's library into `CjsAvatarDataMgr`, each answering over the catalogue's own data.
// While both exist, each new door is compared with today's door on the same input, both sexes, on real content; the
// models a door reads are handed in as resMan loads them (only resMan loads). The build order's rows name only
// registered build classes, existing part types and generic members, and the literals moved into data still equal
// their old sources, so drift shows. The comparison goes at the cutover.
//
// Today's side is a fixture: `fixtures/catalogue-doors/old-literals.json` (the old source literals) and
// `old-doors.json.gz` (each door of `CjsCharacterLibraryManager`, with `CjsPaperDollArchetype.resolve`, on the same content, both sexes),
// captured at runtime cbde4be24 by `fixtures/capture/catalogue-doors.mjs`. Today's library stays installed as Blue's
// character library service until that service goes (cutover step 2); nothing here asks it.
//
// Game files are never committed (org rule). The real-content test reads through tools-core's service and skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsCharacterFactory, CjsCharacterLibraryManager } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { normalizeResPath } from "../../../npm/dist/global/utils/path.js";
import { LOADOBJECT_INIT_FLAG } from "../../../npm/dist/global/consts/blue.js";
import "../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** The values today's code held as literals (`fixtures/capture/catalogue-doors.mjs`, at runtime cbde4be24). */
const LITERALS = ReadFixture("catalogue-doors", "old-literals").answer;

/** A catalogue with the shipped data. */
function Catalogue()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    return mgr;
}

test("the build order's rows name registered build classes, every part type once with its own class, and generic members", () =>
{
    const mgr = Catalogue(), generic = mgr.GetGenericData();
    const partTypes = mgr.ListPartTypeNames(), seen = new Map();

    for (const step of generic.buildOrder)
    {
        assert.notEqual(CjsSchema.getConstructor(step.buildClass), null, "no registered build class " + step.buildClass);
        for (const name of step.partTypes)
        {
            const partType = mgr.GetPartTypeData(name);
            assert.notEqual(partType, null, step.buildClass + " names no part type " + name);
            assert.equal(partType.buildClass, step.buildClass, name + " is built by " + step.buildClass + " but its rules name " + partType.buildClass);
            assert.equal(seen.has(name), false, name + " is in two build steps");
            seen.set(name, step.buildClass);
        }
        for (const source of step.sources) assert.ok(Object.hasOwn(generic, source), step.buildClass + " reads no generic member " + source);
    }
    assert.deepEqual([ ...seen.keys() ].sort(), [ ...partTypes ].sort(), "every part type is built by one step");

    // Seven build classes; the body takes the archetype and the garment the accessories (decision 9), in a step of
    // their own after hair, so the model's meshes, which are draw order within the character
    // (`Tr2IntSkinnedObject::GetBatches`, `Tr2IntSkinnedObject.cpp:195-230`), have the garments, hair, then accessories.
    assert.deepEqual(generic.buildOrder.map(step => step.buildClass), [
        "CjsAvatarBuildBody", "CjsAvatarBuildLayer", "CjsAvatarBuildDrape", "CjsAvatarBuildGarment", "CjsAvatarBuildHair",
        "CjsAvatarBuildGarment", "CjsAvatarBuildBeard", "CjsAvatarBuildMorph"
    ]);
    const stepOf = name => generic.buildOrder.findIndex(step => step.partTypes.includes(name));
    for (const name of partTypes.filter(value => mgr.GetPartTypeData(value).blend === "MESH")) assert.ok(stepOf(name) > stepOf("hair"), name + " builds after hair");
    for (const name of generic.buildOrder[3].partTypes) assert.notEqual(mgr.GetPartTypeData(name).blend, "MESH", name + " is a garment, built before hair");
    assert.equal(seen.get("archetype"), "CjsAvatarBuildBody");
    for (const name of partTypes.filter(value => mgr.GetPartTypeData(value).blend === "MESH")) assert.equal(seen.get(name), "CjsAvatarBuildGarment", name);
});

test("the literals moved into data equal their old sources", () =>
{
    const generic = Catalogue().GetGenericData();

    // The beard's fur effect, its file and its length parameter (the binding row of the beard's consumer group).
    assert.match(generic.beardEffectShader, new RegExp(LITERALS.beardEffectShader, "iu"));
    const fur = generic.outputBindings.filter(row => row.consumer === Catalogue().GetPartTypeData("beard").consumer);
    assert.deepEqual(fur.map(row => row.parameter), [ LITERALS.beardLengthParameter ]);
    assert.equal(generic.beardEffectFile, LITERALS.beardEffectFile);

    // The effect paths the build compares are in the catalogue's form, as Carbon normalises a res path.
    assert.equal(normalizeResPath(generic.beardEffectShader), generic.beardEffectShader);
    assert.ok(generic.meshDependantEffects.length > 0);
    for (const entry of generic.meshDependantEffects) assert.equal(normalizeResPath(entry.name), entry.name);

    // The hair's binding regions (the regions its area routing names; an area of another is hidden) and primary area.
    assert.deepEqual(Array.from(new Set(Catalogue().GetPartTypeData("hair").areaConsumers.map(row => row.region))).sort(),
        JSON.parse(LITERALS.hairRegions).sort());
    assert.equal(generic.hairPrimaryArea, Number(LITERALS.hairPrimaryArea));

    // The neutral layers: today's `NeutralLayers` colours by channel, each drawn as today's `Simple` of the colour over the
    // whole target, which is cleared to today's clear (transparent black): the hair maps, the scalp and every accessory
    // output, the outputs a hair or accessory area takes that are not the face's (CjsPaperDollHairSource.js:319-332,
    // CjsPaperDollInstance.js:2316-2331).
    const neutral = JSON.parse(LITERALS.neutralLayers);
    assert.deepEqual(generic.neutralLayers.map(entry => [ entry.name, entry.value ]), neutral.map(([ key, color ]) => [ key, "dynamic:/color/" + color ]));
    assert.equal(LITERALS.neutralOperation, generic.neutralOperation);
    assert.equal(LITERALS.clear, "vec4.create()", "today's clear is transparent black");
    const mgr = Catalogue(), routed = new Set();
    for (const name of mgr.ListPartTypeNames())
    {
        const partType = mgr.GetPartTypeData(name);
        if (name === "hair" || partType.blend === "MESH") for (const row of partType.areaConsumers) routed.add(row.consumer);
    }
    const own = new Set(generic.outputBindings.filter(row => routed.has(row.consumer)).map(row => row.output));
    let neutrals = 0;
    for (const target of generic.targetOrder) for (const output of target.outputs)
    {
        const owned = own.has(output.name) && (output.baseType === "none" || output.baseType === "partType");
        assert.equal(output.neutral, owned, output.name + (owned ? " draws today's neutral" : " has no neutral"));
        if (owned) assert.deepEqual(Array.from(output.clearColor), [ 0, 0, 0, 0 ], output.name + " clears to today's clear");
        if (owned) neutrals++;
    }
    assert.equal(neutrals, 3 + 1 + 108, "the hair maps, the scalp and the 9 accessories' 4 regions by 3 channels");

    // The archetype morph pattern and the digits a morph name loses.
    assert.equal(generic.archetypeMorphPattern, "^{name}" + JSON.parse("\"" + LITERALS.archetypeMorphPattern + "\""));
    assert.equal(generic.morphNameSuffix, LITERALS.morphNameSuffix);
});

/**
 * Installs Blue's services reading the character content from tools-core, today's library (the service, still) and the
 * catalogue, for one test; they are put back after it.
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const library = new CjsCharacterLibraryManager();
    const previous = installBlueServices({ paths, resMan, characterLibrary: library }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    library.Initialize({ resMan });
    CjsCharacterFactory.registerObjectBuilders(resMan);
    const mgr = Catalogue();
    return { mgr, generic: mgr.GetGenericData() };
}

test("each catalogue door answers as today's library door, both sexes, on real content", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { mgr, generic } = await Content(t);
    // Today's answers (`fixtures/capture/catalogue-doors.mjs`, at runtime cbde4be24, from `CjsCharacterLibraryManager`).
    const today = ReadFixture("catalogue-doors", "old-doors");
    if (today.clientBuild !== resources.build) t.diagnostic("today's answers are build " + today.clientBuild + "'s; the content is build " + resources.build + "'s");
    const old = today.answer;
    const load = path => blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    // A model's authored values, read as today's library read them for its area door (`_FetchModelValues`): built
    // without initializing through resMan, its values copied whole.
    const model = async path => CjsGraph.from(null, CjsGraph.get(await load(path), { roundTrip: true, typeTags: true, full: true, persistOnly: false }), { initialize: false });
    const counts = [];

    // The morph corrections are the same for every sex.
    assert.deepEqual(mgr.GetMorphCorrectionData(), old.morphCorrections);

    for (const sex of generic.sexes)
    {
        const root = sex.root, count = {}, was = old.sexes[sex.name];

        // Every archetype's bloodline.
        const archetypes = mgr.ListPartNames(sex.name, "archetype");
        for (const archetype of archetypes)
        {
            assert.equal(await mgr.LoadFoundationData(sex.name, archetype), true, archetype);
            assert.deepEqual(mgr.GetBloodlineData(sex.name, archetype), was.bloodlines[archetype], archetype);
        }
        count.archetypes = archetypes.length;

        // Every offered foundation, resolved, with its brow carrier and that carrier's areas; an unoffered one refused.
        for (const option of was.foundations)
        {
            const resolved = option.resolved, foundation = mgr.GetFoundationData(sex.name, root + option.id);
            const { bindings, origins, supportBindings, models, dependencies, genericHeadCategory, ...fetched } = foundation;
            assert.deepEqual(fetched, option.foundation, option.id);
            assert.equal(genericHeadCategory, CjsAvatarDataMgr.partPathCategory(option.foundation.genericHead), option.id + ": the generic head's category");
            assert.deepEqual({ bindings, origins, supportBindings, models, dependencies }, {
                bindings: resolved.bindings, origins: resolved.origins, supportBindings: resolved.supportBindings,
                models: resolved.models, dependencies: resolved.dependencies
            }, option.id);

            const carrier = mgr.GetBrowCarrierData(foundation);
            assert.deepEqual(carrier, option.browCarrier, option.id);
            assert.deepEqual(mgr.GetModelAreaData(carrier.modelPath, await model(carrier.modelPath), carrier.category).meshes, option.browCarrierMeshes, carrier.modelPath);
        }
        for (const id of was.unavailable) assert.throws(() => mgr.GetFoundationData(sex.name, root + id), /Unknown foundation/u, id);
        count.foundations = was.foundations.length;
        count.unoffered = was.unavailable.length;

        // The mesh dependants, and each version's areas; the body carriers', the generic head's and every hair style's
        // areas (today's list of them is the fixture's).
        const dependants = mgr.GetMeshDependantData(sex.name);
        assert.deepEqual(dependants, was.meshDependants);
        const headPath = root + sex.genericHead + "/" + generic.foundationHeadModel;
        for (const [ path, category ] of was.models)
        {
            assert.deepEqual(mgr.GetModelAreaData(path, await model(path), category), was.modelAreas[path + "|" + category], path);
        }
        count.models = was.models.length;

        // The eye-wet borrow, over the two models resMan reads.
        assert.deepEqual(mgr.GetEyeWetData(sex.name, await load(headPath), await load(sex.eyeWetReference)), was.eyeWet);

        // The eyelashes' option and maps (their colours read texels: the compositor's).
        const lashData = mgr.GetEyelashData(sex.name);
        assert.deepEqual({ option: lashData.option, folder: lashData.folder, ...lashData.maps, width: lashData.width, height: lashData.height }, was.eyelashes);

        // Every beard style's fur effect, and that effect's setup.
        let furs = 0;
        for (const option of was.beards)
        {
            const path = mgr.GetBeardEffectData(root + option.part, option.variation);
            assert.equal(path, option.path, option.id);
            if (path === "") continue;

            const effect = await load(path);
            assert.equal(normalizeResPath(effect.effectFilePath), generic.beardEffectShader);
            assert.deepEqual(mgr.GetEffectSetup(effect, option.category, TriBatchType[generic.beardEffectBatch]), option.setup, path);
            furs++;
        }
        count.furs = furs;
        counts.push(sex.name + " " + JSON.stringify(count));
    }
    t.diagnostic(counts.join("; "));
});
