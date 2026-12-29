// The library factory on real content: our default document installed through the data manager, a female and a male
// part list planned against it, and each avatar built from its plan (`CjsAvatarLibFactory.BuildFromPlan`). The parts
// stand in for the library builder's: each is a shipped `.black` model read without initializing, under the part type
// the default document gives it. The carriers' part types (`topinner`, `bottominner`, `hands`) are not in the document
// yet, so the test adds them. Checked: the skinned-mesh and hair Setups (copied meshes, hair first, the slot a worn part
// takes from its carrier), and each area's effect set up from the generic (its placement moved into its atlas region,
// the rules' `DecalClip`, the default textures), its batch (a hair style's hair-shader areas drawn transparent) and
// the consumer group it joins on the doll (the head's by the sex's mesh lists, a carrier's, a garment's, hair's by
// region), the composed outputs bound to each group by the binding table, and the foundation's maps each area takes
// by path less those its group binds.
//
// Headless and GPU-free. Game files are never committed (org rule): the test reads through tools-core's service and
// skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    CjsAvatarLibData, CjsAvatarLibDataPart, CjsAvatarLibDataPartType, CjsAvatarLibFactory, CjsAvatarPartData
} from "../../../npm/dist/character/avatar/library/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../../npm/dist/blue/exposure/consts/index.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

/**
 * Each sex's content below its paper doll root: the body model its skeleton facts come from, its carriers by part
 * type, and the boots and hair it wears. Both hair styles author their hair-shader areas opaque; the female's also has
 * a BRDF area in the body region.
 */
const SEXES = {
    female: {
        body: "basenude/basenude.black",
        carriers: { topinner: "topinner/torso_nude/torso_nude.black", bottominner: "bottominner/legs_nude/legs_nude.black", hands: "hands/hands_nude/hands_nude.black", feet: "feet/feet_nude/feet_nude.black" },
        boots: [ "bootsaf01", "feet/bootsaf01/bootsaf01.black" ],
        hair: [ "hair_braidedbun_01", "hair/hair_braidedbun_01/hair_braidedbun_01_lod0.black" ]
    },
    male: {
        body: "topinner/torso_nude/torso_nude.black",
        carriers: { topinner: "topinner/torso_nude/torso_nude.black", bottominner: "bottominner/legs_nude/legs_nude.black", hands: "hands/hands_nude/hands_nude.black", feet: "feet/feet_nude/feet_nude.black" },
        boots: [ "bootsam01", "feet/bootsam01/bootsam01.black" ],
        hair: [ "hair_cornrows_01", "hair/hair_cornrows_01/hair_cornrows_01.black" ]
    }
};

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 */
async function Content(t)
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
}

/** A shipped model, read without initializing. */
async function Model(sex, path)
{
    const model = await blue.resMan.LoadObject("res:/graphics/character/" + sex + "/paperdoll/" + path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    assert.ok(model, sex + " " + path + " loads");
    return model;
}

/** A part of a part type, with its model and dependants. */
function Part(name, category, model, dependants = [])
{
    const part = new CjsAvatarLibDataPart();
    part.name = name;
    part.category = category;
    part.model = model;
    part.dependants = dependants;
    return part;
}

/** The default document, with each sex's carrier part types, skeleton facts and parts added. */
async function Library()
{
    const data = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" });
    for (const [ sex, content ] of Object.entries(SEXES))
    {
        const sexData = data[sex], body = await Model(sex, content.body);
        sexData.skeletonResFilePath = "res:/graphics/character/" + sex + "/skeleton/masterskeleton" + sex + ".gr2";
        sexData.skeletonName = body.skeletonName;
        sexData.skinScale = Array.from(body.skinScale);
        sexData.eyeWetEffect = new Tr2Effect();
        sexData.eyeWetEffect.name = "eyeWetBorrowed";
        sexData.eyeWetEffect.effectFilePath = "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdf.fx";

        for (const name of [ "topinner", "bottominner", "hands" ])
        {
            const partType = new CjsAvatarLibDataPartType();
            partType.name = name;
            partType.buildKind = "skinnedMesh";
            partType.bake = "composition";
            partType.consumer = "bodyCarriers";
            partType.partCategory = name;
            sexData.partTypes.push(partType);
        }

        const carriers = [];
        for (const [ category, path ] of Object.entries(content.carriers))
        {
            const name = path.split("/")[1];
            carriers.push(name);
            sexData.parts.push(Part(name, category, await Model(sex, path)));
        }
        const brow = Part("browbase_cd", "accessories/browbase", await Model(sex, "accessories/browbase/cd/cd.black"));
        brow.partPath = "accessories/browbase/cd";
        sexData.parts.push(brow);
        const eyebrows = Part("eyebrows_01", "eyebrows", null);
        eyebrows.partPath = "makeup/eyebrows/eyebrows_01";
        sexData.parts.push(eyebrows);
        sexData.parts.push(Part("cdshape", "archetype", await Model(sex, "head/head_generic/head_generic.black"), [ ...carriers, "browbase_cd" ]));
        sexData.parts.push(Part(content.boots[0], "feet", await Model(sex, content.boots[1])));
        sexData.parts.push(Part(content.hair[0], "hair", await Model(sex, content.hair[1])));
    }
    return data;
}

/** A sex's part list: the archetype, the boots and the hair. */
function Recipe(sex)
{
    return CjsAvatarPartData.from({
        sex,
        parts: [
            { category: "archetype", name: "cdshape" },
            { category: "eyebrows", name: "eyebrows_01" },
            { category: "feet", name: SEXES[sex].boots[0] },
            { category: "hair", name: SEXES[sex].hair[0] }
        ]
    }, { source: "json" });
}

/** Every area of a mesh with its batch type, in batch order. */
function Areas(mesh)
{
    const areas = [];
    for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++)
    {
        const list = mesh.GetAreas(batchType);
        if (list !== undefined) for (const area of list) areas.push({ batchType, area });
    }
    return areas;
}

/** A Vector4 parameter's value as plain numbers, or null when the effect has none by that name. */
function Vector(effect, name)
{
    const parameter = effect.parameters.find(entry => entry.name === name);
    return parameter === undefined ? null : Array.from(parameter.value);
}

test("the factory builds both sexes on real content, setting up every area from the generic", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    const data = await Library();
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(data), true);
    const generic = factory.dataMgr.GetGenericData();

    for (const sex of [ "female", "male" ])
    {
        const plan = factory.CreatePlan(Recipe(sex));
        assert.notEqual(plan, null, sex + " plans");
        const avatar = factory.BuildFromPlan(plan), doll = avatar._front, model = avatar.visualModel;
        const sources = data[sex].parts;

        // Skinned-mesh and hair Setups: copied meshes, hair first, the boots in the feet slot in place of its carrier.
        const hair = sources.find(part => part.category === "hair").model, boots = sources.find(part => part.name === SEXES[sex].boots[0]).model;
        assert.equal(model.geometryResPath, data[sex].skeletonResFilePath);
        assert.equal(model.meshes[0].name, hair.meshes[0].name, sex + ": the hair draws first");
        for (const mesh of model.meshes) for (const part of sources) if (part.model !== null) assert.equal(part.model.meshes.includes(mesh), false, sex + ": " + mesh.name + " is a copy");
        assert.deepEqual(doll.GetSlot("feet").built.map(mesh => mesh.name), boots.meshes.map(mesh => mesh.name), sex + ": the boots take the feet slot");
        assert.equal(model.meshes.some(mesh => mesh.name === "FeetShape"), false, sex + ": the feet carrier is not drawn under boots");
        assert.ok(model.meshes.some(mesh => mesh.name === "meshShape"), sex + ": the generic head is drawn");

        // Hair's batch row: its hair-shader areas move to the transparent batch; the library's model keeps them opaque.
        const source = hair.meshes.find(mesh => Areas(mesh).some(({ area }) => /^hairshader_/u.test(area.effect.name)));
        const built = model.meshes.find(mesh => mesh.name === source.name);
        assert.equal(Areas(built).some(({ batchType, area }) => /^hairshader_/u.test(area.effect.name) && batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT), false, sex + ": every hair-shader area draws transparent");
        assert.ok(built.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).some(area => /^hairshader_/u.test(area.effect.name)));
        assert.ok(source.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE).some(area => /^hairshader_/u.test(area.effect.name)), sex + ": the source authors them opaque");

        // Each authored placement is a whole atlas region or the whole texture, so every area samples its region whole.
        let placed = 0;
        for (const mesh of model.meshes)
        {
            for (const { area } of Areas(mesh))
            {
                const transform = Vector(area.effect, generic.textureAtlasParameter);
                if (transform === null) continue;
                assert.deepEqual(transform, [ 0, 0, 1, 1 ], sex + ": " + mesh.name + " " + area.effect.name + " is placed in its region");
                placed++;
            }
        }
        assert.ok(placed > 10, sex + ": areas are placed");

        // The rules: DecalClip on the torso's decal and transparent DoubleLinear areas, none on the boots' opaque area.
        const torso = model.meshes.filter(mesh => /^Torso\d*Shape$/u.test(mesh.name));
        const clipped = torso.flatMap(mesh => Areas(mesh)).filter(({ batchType, area }) => batchType !== TriBatchType.TRIBATCHTYPE_OPAQUE && /(doublelinear|singlepassskin_double)\.fx$/iu.test(area.effect.effectFilePath));
        assert.ok(clipped.length > 0, sex + ": the torso has decal or transparent DoubleLinear areas");
        for (const { area } of clipped) assert.deepEqual(Vector(area.effect, "DecalClip"), [ 1, 0, 0, 0 ], sex + ": " + area.effect.name + " clips");
        for (const { area } of Areas(model.meshes.find(mesh => mesh.name === boots.meshes[0].name))) assert.equal(Vector(area.effect, "DecalClip"), null, sex + ": the boots do not clip");

        // Routing: each area's effect joins its group on the doll.
        const group = name => doll.consumers.get(name) ?? [];
        const effectsOf = mesh => Areas(mesh).map(({ area }) => area.effect);
        const joined = (name, mesh) => effectsOf(mesh).every(effect => group(name).includes(effect));
        assert.ok(joined("headSkinMeshes", model.meshes.find(mesh => mesh.name === "meshShape")), sex + ": the head's skin mesh joins headSkinMeshes");
        assert.ok(joined("headEyeMeshes", model.meshes.find(mesh => mesh.name === "Eyeball_Left_GeoShape")), sex + ": an eye joins headEyeMeshes");
        for (const mesh of torso) assert.ok(joined("bodyCarriers", mesh), sex + ": " + mesh.name + " joins bodyCarriers");
        assert.ok(joined("garment", model.meshes.find(mesh => mesh.name === boots.meshes[0].name)), sex + ": the boots join garment");
        const hairGroups = data[sex].partTypes.find(type => type.name === "hair").areaConsumers.map(row => row.consumer).filter((name, i, all) => all.indexOf(name) === i);
        // A hair area drawn joins one of hair's groups; one its rows route nowhere (a whole-texture placement) is hidden.
        let drawn = 0;
        for (const { area } of Areas(built))
        {
            assert.equal(hairGroups.filter(name => group(name).includes(area.effect)).length, area.display ? 1 : 0, sex + ": " + area.effect.effectFilePath);
            if (area.display) drawn++;
        }
        assert.ok(drawn > 0, sex + ": the hair draws");
        assert.equal(group("headSkinMeshes").includes(built.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT)[0].effect), false);

        // The brow carrier, dressed by the eyebrows: its areas join its group and draw the body's baked effects.
        const browSlot = doll.GetSlot("accessories/browbase");
        assert.notEqual(browSlot, null, sex + ": the brow carrier is built");
        for (const mesh of browSlot.built)
        {
            for (const { area } of Areas(mesh))
            {
                assert.ok(group("browCarrier").includes(area.effect), sex + ": a brow area joins browCarrier");
                assert.equal(generic.bodyEffects.some(row => row.name === area.effect.effectFilePath.toLowerCase()), false, sex + ": a brow area draws the body's baked effect");
            }
        }

        // The eye-wet area draws a copy of the sex's eye-wet effect and joins no group.
        const wet = model.meshes.find(mesh => mesh.name === data[sex].eyeWetMesh).GetAreas(TriBatchType[generic.eyeWetBatch])[0].effect;
        assert.equal(wet.name, "eyeWetBorrowed", sex + ": the eye-wet area draws the borrowed effect");
        assert.notEqual(wet, data[sex].eyeWetEffect, sex + ": as a copy");
        assert.equal([ ...doll.consumers.values() ].some(effects => effects.includes(wet)), false, sex + ": in no group");

        // Bindings: each binding row's composed output is bound to its parameter on every effect of its group.
        let bound = 0;
        for (const row of generic.outputBindings)
        {
            const texture = doll.GetTarget(row.output);
            if (texture === null) continue;
            for (const effect of group(row.consumer))
            {
                const parameter = effect.resources.find(entry => entry.name === row.parameter);
                assert.equal(parameter.resource, texture, sex + ": " + row.consumer + " " + row.parameter + " samples " + row.output);
                bound++;
            }
        }
        assert.ok(bound > 0, sex + ": outputs are bound");

        // The foundation's maps by path: an eye takes the generic's eye maps, held in the head's doll slot; a carrier takes
        // none its group has bound (the body's cut mask is a composed output there).
        for (const row of generic.eyeMaps)
        {
            for (const effect of effectsOf(model.meshes.find(mesh => mesh.name === "Eyeball_Left_GeoShape")))
            {
                assert.equal(effect.resources.find(entry => entry.name === row.name).resourcePath, row.value, sex + ": an eye samples " + row.name);
            }
            assert.notEqual(doll.GetSlot("archetype").GetTextureByPath(row.value), null, sex + ": the head's slot holds " + row.value);
        }
        for (const mesh of torso) for (const effect of effectsOf(mesh)) assert.notEqual(effect.resources.find(entry => entry.name === "CutMaskMap").resourcePath, "dynamic:/color/1,1,1,1");

        // The nude carriers: no backing area keeps a cutout weight, every cut-mask area clips, and the shells are hidden.
        let clipped2 = 0;
        for (const mesh of torso)
        {
            for (const { batchType, area } of Areas(mesh))
            {
                const cutout = area.effect.parameters.find(entry => entry.name === generic.backingCutoutParameter);
                if (cutout !== undefined && (batchType === TriBatchType.TRIBATCHTYPE_OPAQUE || batchType === TriBatchType.TRIBATCHTYPE_DECAL)) assert.ok(cutout.value[3] <= generic.backingCutoutAlpha, sex + ": " + mesh.name + " " + area.effect.name + " cutout weight");
                const influence = area.effect.parameters.find(entry => entry.name === generic.cutMaskClipInfluence);
                if (influence === undefined || influence.GetValue() <= generic.cutMaskClipAbove || area.effect.resources.find(entry => entry.name === generic.cutMaskClipResource) === undefined) continue;
                assert.deepEqual(Vector(area.effect, generic.cutMaskClipParameter), Array.from(generic.cutMaskClipValue), sex + ": " + mesh.name + " " + area.effect.name + " clips by the cut mask");
                clipped2++;
            }
        }
        assert.ok(clipped2 > 0, sex + ": the cut mask clips carrier areas");
        if (sex === "female")
        {
            for (const name of [ "Torso4Shape", "Torso5Shape", "BridgeShape" ]) assert.equal(model.meshes.find(mesh => mesh.name === name).display, false, name + " is a hidden shell");
            assert.equal(model.meshes.find(mesh => mesh.name === "TorsoShape").display, true);
        }

        // The baked effects: no body area (the head's, a carrier's) draws an effect the body table swaps, nor any other
        // part's one the garment table swaps; a swapped area holds its setup's textures and values.
        let swapped = 0;
        for (const mesh of model.meshes)
        {
            const body = mesh.name === "meshShape" || torso.includes(mesh) || sources.find(part => part.category === "archetype").model.meshes.some(own => own.name === mesh.name);
            for (const { area } of Areas(mesh))
            {
                const file = area.effect.effectFilePath.toLowerCase();
                assert.equal((body ? generic.bodyEffects : generic.garmentEffects).some(row => row.name === file), false, sex + ": " + mesh.name + " draws a swapped effect");
                const setup = generic.swapEffectSetups.find(row => row.effect === file);
                if (setup === undefined) continue;
                for (const texture of setup.textures) assert.equal(area.effect.resources.find(entry => entry.name === texture.name).resourcePath, texture.resFilePath);
                swapped++;
            }
        }
        assert.ok(swapped > 0, sex + ": areas draw the baked effects");

        // Default textures: every BRDF area holds its shader's default lookup maps, unless it authors its own; one it takes
        // from the generic is requested, held by a doll slot.
        const slots = [ ...plan.slots.keys() ].map(name => doll.GetSlot(name)).filter(slot => slot !== null);
        let defaulted = 0;
        for (const mesh of model.meshes)
        {
            for (const { area } of Areas(mesh))
            {
                const file = area.effect.effectFilePath.slice(area.effect.effectFilePath.lastIndexOf("/") + 1).toLowerCase();
                const shader = generic.areaShaders.find(row => row.shader === file);
                if (shader === undefined || area.effect.name === "eyeWetBorrowed") continue; // a swapped effect takes its swap setup, the borrowed eye-wet effect nothing
                for (const texture of shader.defaultTextures)
                {
                    const parameter = area.effect.resources.find(entry => entry.name === texture.name);
                    assert.ok(parameter !== undefined && parameter.resourcePath !== "", sex + ": " + area.effect.name + " has " + texture.name);
                    if (parameter.resourcePath === texture.resFilePath) assert.ok(slots.some(slot => slot.GetTextureByPath(texture.resFilePath) !== null), sex + ": " + texture.resFilePath + " is requested by a doll slot");
                    if (parameter.resourcePath === texture.resFilePath) defaulted++;
                }
            }
        }
        assert.ok(defaulted > 0, sex + ": areas take default textures");
    }

    // For V5 scene inputs, every area whose effect a V5 row keys draws the row's entry instead.
    const v5Rows = generic.v5Effects;
    for (const sex of [ "female", "male" ])
    {
        const avatar = factory.BuildFromPartData(Recipe(sex), 1);
        assert.equal(avatar.sceneInputs, 1);
        let entries = 0;
        for (const mesh of avatar.visualModel.meshes)
        {
            for (const { area } of Areas(mesh))
            {
                const file = area.effect.effectFilePath.toLowerCase();
                assert.equal(v5Rows.some(row => row.effect.toLowerCase() === file), false, sex + ": " + mesh.name + " keeps a shipped effect a V5 row keys");
                if (v5Rows.some(row => row.entry === area.effect.effectFilePath || row.transparentEntry === area.effect.effectFilePath)) entries++;
            }
        }
        assert.ok(entries > 0, sex + ": areas draw V5 entries");

        // Each group the generic gives a space reflection holds it on every effect.
        for (const row of generic.spaceReflections)
        {
            const effects = avatar._front.consumers.get(row.name) ?? [];
            assert.ok(effects.length > 0, sex + ": " + row.name + " has effects");
            for (const effect of effects) assert.deepEqual(Array.from(effect.parameters.find(entry => entry.name === "MaterialSpaceReflection").value), Array.from(row.value).map(Math.fround), sex + ": " + row.name);
        }
    }

    // The female hair's head-shell BRDF area lies in the body region, where the hair rule clips it.

    const female = factory.BuildFromPlan(factory.CreatePlan(Recipe("female"))).visualModel;
    const shell = female.meshes.find(mesh => mesh.name === "DaShape");
    assert.ok(shell !== undefined);
    for (const { area } of Areas(shell)) assert.deepEqual(Vector(area.effect, "DecalClip"), [ 1, 0, 0, 0 ], "the female hair's shell clips");
});
