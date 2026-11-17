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
function model()
{
    const f = new Fixture();
    let reference = 2;
    const area = name => f.Object(reference++, "Tr2MeshArea", [
        [ "name", f.S(name) ], [ "index", i32(3) ], [ "count", i32(2) ],
        [ "effect", f.Object(reference++, "Tr2Effect", [
            [ "effectFilePath", f.S("res:/graphics/effect/managed/interior/avatar/SkinnedAvatarBRDFDoubleLinear.fx") ],
            [ "parameters", f.List([ f.Object(reference++, "Tr2Vector4Parameter", [
                [ "name", f.S("TransformUV0") ], [ "value", floats([ 0, 0, 0.5, 1 ]) ]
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
    assert.deepEqual(values.model, CjsGraph.get(first.model, { roundTrip: true, typeTags: true, full: true }));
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
    const spy = t.mock.method(blue.resMan, "LoadObject", (path, flags) => path === MODEL ? Promise.resolve(null) : load(path, flags));
    await assert.rejects(library.FetchPartBuildInput(option), /Cannot read character model/);
    spy.mock.restore();
    const input = await library.FetchPartBuildInput(option);
    assert.ok(input.model);
    input.model = CjsGraph.get(new Tr2Effect(), { roundTrip: true, typeTags: true, full: true });
    assert.throws(() => CjsCharacterPartBuilder.Build(input), /requires a Tr2SkinnedModel/);
});
