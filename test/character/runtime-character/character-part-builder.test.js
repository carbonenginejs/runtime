import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterPartBuilder, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { blue } from "../../../npm/dist/blue/blue.js";
import { Tr2Effect, Tr2Mesh, TriTextureParameter } from "../../../npm/dist/trinity/index.js";
import { Fixture, floats, i32 } from "../../support/blackFixture.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const PART = ROOT + "feet/coat/", MODEL = PART + "v1/coat.black";
const META = "!!python/object:paperDoll.AvatarPartMetaData\n";
const IDENTITY = [ 0, 0, 1, 1 ];

/** An authored garment, including a bare area before an effect-bearing area of the same batch. */
function model({ regions = false } = {})
{
    const f = new Fixture();
    let reference = 2;
    const area = name => f.Object(reference++, "Tr2MeshArea", [
        [ "name", f.S(name) ], [ "index", i32(3) ], [ "count", i32(2) ],
        [ "effect", f.Object(reference++, "Tr2Effect", [
            [ "effectFilePath", f.S("res:/graphics/effect/managed/interior/avatar/SkinnedAvatarBRDFDoubleLinear.fx") ],
            [ "parameters", f.List([ f.Object(reference++, "Tr2Vector4Parameter", [
                [ "name", f.S("TransformUV0") ], [ "value", floats(regions && name === "seam" ? [ .5, 0, 1, .5 ] : [ 0, 0, .5, 1 ]) ]
            ]) ]) ],
            [ "resources", f.List([ f.Object(reference++, "TriTextureParameter", [
                [ "name", f.S("ColorNdotLLookupMap") ], [ "resourcePath", f.S("res:/authored.png") ]
            ]) ]) ]
        ]) ]
    ]);
    const mesh = f.Object(reference++, "Tr2Mesh", [
        [ "name", f.S("CoatShape") ], [ "meshIndex", i32(2) ], [ "geometryResPath", f.S("res:/coat.gr2") ],
        [ "opaqueAreas", f.List([
            f.Object(reference++, "Tr2MeshArea", [ [ "name", f.S("bare") ] ]), area("cloth")
        ]) ],
        [ "decalAreas", f.List([ area("seam") ]) ],
        [ "transparentAreas", f.List([ area("shell") ]) ]
    ]);
    return f.Finish(f.Object(1, "Tr2SkinnedModel", [
        [ "name", f.S("AuthoredCoat") ], [ "skeletonName", f.S("Root") ], [ "meshes", f.List([ mesh ]) ]
    ]));
}

async function fixture(t, { geometry = true } = {})
{
    const text = {
        [PART + "types/coat_v1.type"]: "!!python/tuple [feet/Coat, v1, default]\n",
        [PART + "metadata.yaml"]: META + "numColorAreas: 1\ndependantModifiers: [dependants/tuck/basic, dependants/missing/basic]\noccludesModifiers: [outer/other]\n",
        [PART + "default.color"]: "colors: [!!python/tuple [0.2,0.3,0.4,1], !!python/tuple [0.5,0.6,0.7,1], !!python/tuple [0.8,0.9,1,1]]\npattern: ''\n",
        [PART + "colorize_body_l.png"]: "indexed only",
        [PART + "colorize_body_z.png"]: "indexed only",
        [ROOT + "dependants/tuck/basic/v1/metadata.yaml"]: META + "dependantModifiers: [utilityshapes/tuck###0.5]\noccludesModifiers: []\n"
    };
    if (geometry) text[MODEL] = model();
    const installed = installPartsLibrary(t, ROOT, Object.keys(text), { text });
    const [ option ] = await installed.library.FetchOptions("female", "feet");
    return { ...installed, option };
}

test("the library resolves one garment's selected model, supported colours and dependant metadata", async t =>
{
    const { library, option, reads } = await fixture(t);
    const input = await library.FetchPartBuildInput(option, {
        skeleton: "res:/chosen.gr2", colors: [ [ 1, 0, 0, 1 ], [ 1, 1, 1, 1 ] ],
        specularColors: [ [ 0.5, 0.5, 0.5, 1 ], [ 1, 1, 1, 1 ] ]
    });
    assert.deepEqual([ input.sex, input.category, input.path, input.variation, input.modelPath, input.skeleton ],
        [ "female", "feet", "feet/coat", "v1", MODEL, "res:/chosen.gr2" ]);
    assert.deepEqual(input.colorAreas, [ 1 ]);
    assert.deepEqual(Array.from(input.colors[0]), [ 1, 0, 0, 1 ]);
    assert.deepEqual(input.colors.slice(1), [ null, null ]);
    assert.deepEqual(input.specularColors.slice(1), [ null, null ]);
    assert.deepEqual(input.occludes, [ "outer/other" ]);
    assert.equal(input.dependants[0].facts.metadataPath, ROOT + "dependants/tuck/basic/v1/metadata.yaml");
    assert.equal(input.dependants[0].facts.shapes.requests[0].weight, 0.5);
    assert.deepEqual(input.dependants[1], { path: "dependants/missing/basic", facts: null });
    assert.equal(reads.filter(path => path === MODEL).length, 1, "area facts and construction share the structural read");
    input.meshes[0].name = "changed";
    input.colors[0][0] = 0;
    const again = await library.FetchPartBuildInput(option);
    assert.equal(again.meshes[0].name, "CoatShape");
    assert.equal(again.skeleton, library.GetSexFacts("female").skeleton);
    assert.equal(again.colors[0][0], Math.fround(0.2));
});

test("inert construction applies area facts without reads or initialization and keeps values/object forms equal", async t =>
{
    const { library, option, reads } = await fixture(t);
    const input = await library.FetchPartBuildInput(option), before = structuredClone(input), readCount = reads.length;
    const forbidden = () => { throw new Error("construction crossed the initialization boundary"); };
    const spies = [
        t.mock.method(blue.resMan, "LoadObject", forbidden), t.mock.method(blue.resMan, "GetResource", forbidden),
        t.mock.method(Tr2SkinnedModel.prototype, "Initialize", forbidden),
        t.mock.method(Tr2Mesh.prototype, "Initialize", forbidden),
        t.mock.method(Tr2Effect.prototype, "Initialize", forbidden),
        t.mock.method(TriTextureParameter.prototype, "Initialize", forbidden)
    ];
    const first = CjsCharacterPartBuilder.Build(input), second = CjsCharacterPartBuilder.Build(input);
    const values = CjsCharacterPartBuilder.BuildValues(input);
    assert.deepEqual(values.model, CjsGraph.get(first.model, { roundTrip: true, typeTags: true, full: true, persistOnly: false }));
    assert.deepEqual(input, before, "construction never changes the library result");
    assert.equal(reads.length, readCount);
    assert.ok(spies.every(spy => spy.mock.callCount() === 0));
    assert.equal(first.model.name, "AuthoredCoat");
    assert.equal(first.model.geometryResPath, input.skeleton);
    assert.equal(first.model.geometryRes, null);
    const mesh = first.model.meshes[0];
    assert.deepEqual([ mesh.name, mesh.meshIndex, mesh.geometryResPath ], [ "CoatShape", 2, "res:/coat.gr2" ]);
    assert.equal(mesh.opaqueAreas[0].effect, null);
    assert.deepEqual(mesh.opaqueAreas[0].GetOwnerMeshes(), [ mesh ]);
    for (const area of [ mesh.opaqueAreas[1], mesh.decalAreas[0], mesh.transparentAreas[0] ])
    {
        assert.deepEqual([ area.index, area.count ], [ 3, 2 ]);
        assert.deepEqual(area.GetOwnerMeshes(), [ mesh ], "native owner links exist before initialization");
        assert.deepEqual(Array.from(area.effect.FindParameterByName("TransformUV0").value), IDENTITY);
        assert.equal(area.effect.GetResourceByName("ColorNdotLLookupMap").resourcePath, "res:/authored.png");
        assert.equal(area.effect.GetResourceByName("FresnelLookupMap").resourcePath, "res:/texture/global/brdflibrary.dds");
    }
    assert.equal(mesh.opaqueAreas[1].effect.FindParameterByName("DecalClip"), null);
    assert.deepEqual(Array.from(mesh.decalAreas[0].effect.FindParameterByName("DecalClip").value), [ 1, 0, 0, 0 ]);
    assert.deepEqual(Array.from(mesh.transparentAreas[0].effect.FindParameterByName("DecalClip").value), [ 1, 0, 0, 0 ],
        "the library's decal/transparent rule inserts a new vector only on those batches");
    assert.deepEqual(first.colors.slice(1), [ null, null ]);
    assert.notEqual(first.model, second.model);
    assert.notEqual(first.model.meshes[0], second.model.meshes[0]);
    mesh.opaqueAreas[1].effect.GetResourceByName("FresnelLookupMap").resourcePath = "res:/changed.dds";
    first.colors[0][0] = 0;
    assert.equal(second.model.meshes[0].opaqueAreas[1].effect.GetResourceByName("FresnelLookupMap").resourcePath, "res:/texture/global/brdflibrary.dds");
    assert.equal(second.colors[0][0], Math.fround(0.2));
    for (const spy of spies) spy.mock.restore();
});

test("built values initialize only when their caller requests normal graph construction", async t =>
{
    const { library, option } = await fixture(t);
    const input = await library.FetchPartBuildInput(option);
    const modelInit = t.mock.method(Tr2SkinnedModel.prototype, "Initialize", () => {});
    const meshInit = t.mock.method(Tr2Mesh.prototype, "Initialize", () => {});
    const effectInit = t.mock.method(Tr2Effect.prototype, "Initialize", () => {});
    const textureInit = t.mock.method(TriTextureParameter.prototype, "Initialize", () => {});
    const getResource = t.mock.method(blue.resMan, "GetResource", () => null);
    const values = CjsCharacterPartBuilder.BuildValues(input);
    assert.equal(modelInit.mock.callCount(), 0);
    assert.equal(meshInit.mock.callCount(), 0);
    assert.equal(effectInit.mock.callCount(), 0);
    assert.equal(textureInit.mock.callCount(), 0);
    const model = CjsGraph.from(null, values.model);
    assert.ok(model instanceof Tr2SkinnedModel);
    assert.equal(modelInit.mock.callCount(), 1);
    assert.equal(meshInit.mock.callCount(), 1);
    assert.equal(effectInit.mock.callCount(), 3);
    assert.ok(textureInit.mock.callCount() >= 6);
    for (const spy of [ modelInit, meshInit, effectInit, textureInit, getResource ]) spy.mock.restore();
});

test("a geometryless option retains final facts and explicit absence without inventing a model", async t =>
{
    const { library, option } = await fixture(t, { geometry: false });
    const input = await library.FetchPartBuildInput(option);
    assert.equal(input.model, null);
    assert.equal(input.modelPath, null);
    assert.deepEqual(input.meshes, []);
    const part = CjsCharacterPartBuilder.Build(input);
    assert.deepEqual(part, input);
    assert.deepEqual(CjsCharacterPartBuilder.BuildValues(input), part);
    assert.notEqual(part.dependants, input.dependants);
});

test("failed model reads reject and can retry; unsupported model kinds fail construction explicitly", async t =>
{
    const { library, option } = await fixture(t);
    const load = blue.resMan.LoadObject.bind(blue.resMan);
    const spy = t.mock.method(blue.resMan, "LoadObject", (...args) => args[0] === MODEL ? Promise.resolve(null) : load(...args));
    await assert.rejects(library.FetchPartBuildInput(option), /Cannot read character model/);
    spy.mock.restore();
    const input = await library.FetchPartBuildInput(option);
    assert.ok(input.model);
    input.model = CjsGraph.get(new Tr2Effect(), { roundTrip: true, typeTags: true, full: true });
    assert.throws(() => CjsCharacterPartBuilder.Build(input), /requires a Tr2SkinnedModel/);
});

/** A redirected glasses model with deliberately different base and variation facts and source/destination shader rules. */
function glassesFixture(t, { base = true, variation = true } = {})
{
    const part = ROOT + "accessories/glasses/test/", type = ROOT + "accessories/piercings/source/types/test.type";
    const text = {
        [type]: "!!python/tuple [accessories/glasses/test, v1, default]\n",
        [part + "test.black"]: model({ regions: true }),
        [part + "default.color"]: "colors: [!!python/tuple [0.2,0.3,0.4,1], !!python/tuple [0.5,0.6,0.7,1], !!python/tuple [0.8,0.9,1,1]]\npattern: ''\n",
        [part + "colorize_acc_l.png"]: "indexed only",
        [part + "colorize_acc_z.png"]: "indexed only"
    };
    if (base) text[part + "metadata.yaml"] = META + "numColorAreas: 2\noccludesModifiers: [accessories/nose]\ndependantModifiers: []\n";
    if (variation) text[part + "v1/metadata.yaml"] = META + "numColorAreas: 1\noccludesModifiers: [head]\ndependantModifiers: [utilityshapes/lefteyemissingshape]\n";
    const installed = installPartsLibrary(t, ROOT, Object.keys(text), { text });
    return { ...installed, part };
}

test("routed build facts use base occludes and variation shapes without changing raw facts or reading render resources", async t =>
{
    for (const settings of [ {}, { base: false }, { variation: false } ]) await t.test(JSON.stringify(settings), async t =>
    {
        const { library, part, reads } = glassesFixture(t, settings);
        const forbidden = () => { throw new Error("library requested a render texture"); };
        const spy = t.mock.method(blue.resMan, "GetResource", forbidden);
        const [ raw ] = await library.FetchOptions("female", "accessories/piercings");
        const [ routed ] = await library.FetchOptions("female", "accessories/glasses", { resolveLocation: true });
        const partFacts = await library.FetchOptionPart(raw);
        const rawInput = await library.FetchPartBuildInput(raw);
        const input = await library.FetchPartBuildInput(routed);
        assert.deepEqual(input.occludes, settings.base === false ? [] : [ "accessories/nose" ]);
        assert.deepEqual(rawInput.occludes, settings.variation === false ? [ "accessories/nose" ] : [ "head" ]);
        assert.deepEqual(input.shapes, partFacts.shapes);
        assert.deepEqual(await library.FetchOptionPart(routed), partFacts, "raw metadata provenance is not overwritten");
        assert.equal(partFacts.metadataPath, part + (settings.variation === false ? "metadata.yaml" : "v1/metadata.yaml"));
        assert.equal(input.selectionId, "piercings/source/test");
        assert.equal(input.category, "accessories/piercings");
        assert.equal(input.destinationCategory, "accessories/glasses");
        assert.ok(!Object.hasOwn(rawInput, "selectionId"));
        assert.deepEqual(input.colorAreas, settings.base === false ? [] : [ 1, 2 ]);
        assert.equal(spy.mock.callCount(), 0);
        const count = reads.length;
        const built = CjsCharacterPartBuilder.Build(input);
        assert.equal(reads.length, count, "the builder stays acquisition-free");
        assert.equal(built.model.constructor, Tr2SkinnedModel);
        input.occludes.length = 0;
        assert.deepEqual((await library.FetchPartBuildInput(routed)).occludes, settings.base === false ? [] : [ "accessories/nose" ]);
        spy.mock.restore();
    });
});

test("routed area setup uses destination category while maps keep source rules and inert model values stay isolated", async t =>
{
    const { library } = glassesFixture(t);
    // Start lazy indexing before installing overrides on the same library, preserving its source index.
    const [ raw ] = await library.FetchOptions("female", "accessories/piercings");
    const data = library.GetLibrary();
    CjsGraph.set(data.generic, {
        categories: [ { name: "accessories/glasses", options: "type", maps: "", palettes: "", areas: "" } ],
        areaShaders: [ { shader: "skinnedavatarbrdfdoublelinear.fx", rules: [
            { categories: [ { str: "accessories/piercings" } ], parameters: [ { name: "DecalClip", value: [ .25, 0, 0, 0 ] } ] },
            { categories: [ { str: "accessories/glasses" } ], parameters: [ { name: "DecalClip", value: [ .75, 0, 0, 0 ] } ] }
        ] } ]
    }, { initialize: false });
    library.InstallLibrary(data);
    const [ routed ] = await library.FetchOptions("female", "accessories/glasses", { resolveLocation: true });
    const [ sourceAreas, destinationAreas, maps ] = await Promise.all([
        library.FetchOptionAreas(raw), library.FetchOptionAreas(routed), library.FetchOptionMaps(routed)
    ]);
    assert.deepEqual(destinationAreas.meshes[0].areas.filter(area => area.shader).map(area => area.region), [ "body", "head", "body" ]);
    assert.equal(sourceAreas.meshes[0].areas[1].setup.parameters.DecalClip[0], .25);
    assert.equal(destinationAreas.meshes[0].areas[1].setup.parameters.DecalClip[0], .75);
    assert.ok(maps.regions.acc.l.path.endsWith("colorize_acc_l.png"), "source category supplies maps despite empty destination map rule");
    const input = await library.FetchPartBuildInput(routed);
    const original = structuredClone(input.model);
    const built = CjsCharacterPartBuilder.Build(input);
    assert.equal(built.model.meshes[0].opaqueAreas[1].effect.FindParameterByName("DecalClip").value[0], .75);
    assert.deepEqual(input.model, original);
    destinationAreas.meshes[0].areas[1].setup.parameters.DecalClip[0] = 0;
    assert.equal((await library.FetchOptionAreas(raw)).meshes[0].areas[1].setup.parameters.DecalClip[0], .25);
    assert.equal((await library.FetchPartBuildInput(routed)).meshes[0].areas[1].setup.parameters.DecalClip[0], .75);
});
