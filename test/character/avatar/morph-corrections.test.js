// The morph corrections: `CjsAvatarBuildMorph`'s correction statics on synthetic offsets, and
// the shipped corrections as the catalogue hands them to the bake (`CjsAvatarDataMgr.GetMorphCorrectionData`). The bake
// on real content, corrections on and off, is morph.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarBuildMorph, CjsAvatarDataMgr, CjsCharacterDataMorphCorrection, CjsCharacterDataMorphCorrectionMesh, CjsCharacterDataWeightCorrection } from "../../../npm/dist/character/index.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/index.js";
import { CjsGr2Format } from "@carbonenginejs/resources/formats/gr2";
import { clientResources } from "../../support/clientResources.js";

/** The catalogue's shipped data, with `edit` applied to its generic first. */
function Mgr(edit = () => {})
{
    const data = CjsAvatarDataMgr.shippedData();
    edit(data.generic);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    return mgr;
}

/** The shipped corrections in force, by name, as the catalogue hands them to the bake. */
const fileRules = () => Mgr().GetMorphCorrectionData();

/** The corrections as the bake holds them (`CjsAvatarMorphCorrectionRule`): each with its morph pattern. */
const Rules = corrections => Object.values(corrections).map(correction => ({ correction, morph: new RegExp(correction.morph, "iu") }));

const { carryOffsets, correctOffsets, findMirrorPartners } = CjsAvatarBuildMorph;
const parameters = { mirrorTolerance: 5e-4, seamPrecision: 1e6, cell: 1 / 2000, carrySmoothing: .005 };
const REGION = [ { center: [ -.01, 0, 0 ], inner: .002, outer: .004 } ];

// A bad vertex at -x with a good partner at +x, a seam copy of the bad vertex, and one far away.
const base = Float32Array.of(-.01, 0, 0, .01, 0, 0, -.01, 0, 0, .1, 0, 0);
const position = Float32Array.of(0, -.004, 0, -.001, .001, .002, 0, -.004, 0, .003, 0, 0);

test("mirror partners are found within the rule's tolerance, and a far vertex has none", () =>
{
    assert.deepEqual(Array.from(findMirrorPartners(base, parameters)), [ 1, 0, 1, -1 ]);
});

test("a region takes the mirrored offset, seam copies agree, and the input stays intact", () =>
{
    const original = position.slice();
    const result = correctOffsets({ base, position, normal: null }, REGION, parameters, findMirrorPartners(base, parameters));
    for (const vertex of [ 0, 2 ]) assert.deepEqual(Array.from(result.position.slice(vertex * 3, vertex * 3 + 3)), [ position[3] * -1, position[4], position[5] ].map(Math.fround));
    for (const vertex of [ 1, 3 ]) assert.deepEqual(Array.from(result.position.slice(vertex * 3, vertex * 3 + 3)), Array.from(position.slice(vertex * 3, vertex * 3 + 3)));
    assert.equal(result.changed, 2);
    assert.deepEqual(position, original);
});

test("an attached mesh takes the smoothed skin change", () =>
{
    const corrected = position.slice();
    corrected[1] = .001;
    const attached = { base: Float32Array.of(-.0101, 0, 0, .1, 0, 0), position: new Float32Array(6) };
    const result = carryOffsets({ base, position }, corrected, attached, parameters);
    assert.equal(result.changed, 1);
    assert.ok(Math.abs(result.position[1] - .0025) < 1e-4);
    assert.equal(result.position[4], 0);
});

test("a right region mirrors the right half from the left and leaves the left untouched", () =>
{
    const base = Float32Array.of(-.01, 0, 0, .01, 0, 0), position = Float32Array.of(0, -.003, 0, -.0002, -.0001, 0);
    const { position: repaired } = correctOffsets({ base, position, normal: null }, [ { name: "right", right: { inner: .004, outer: .0005 } } ], parameters, findMirrorPartners(base, parameters));
    assert.deepEqual(Array.from(repaired.slice(0, 3), value => +value.toFixed(6)), [ .0002, -.0001, 0 ]);
    assert.deepEqual(Array.from(repaired.slice(3)), Array.from(position.slice(3)));
});

test("the rules come from data: the shipped generic's records, in the form the corrections engine reads", () =>
{
    const rules = fileRules();
    assert.deepEqual(Object.keys(rules), [ "male-head-weight-face", "male-head-weight-mouth" ]);
    const face = rules["male-head-weight-face"], mouth = rules["male-head-weight-mouth"];
    assert.deepEqual(Object.keys(face.meshes), [ "meshShape", "Eyelashes_GeoShape", "EyeWet_GeoShape", "EyeShadow_GeoShape", "Tearducts_GeoShape" ]);
    assert.deepEqual(face.meshes.Eyelashes_GeoShape, { carry: "meshShape" });
    assert.deepEqual(face.meshes.meshShape.mirror[0], { name: "right nostril", center: [ -0.016, 1.728, 0.13 ].map(Math.fround), inner: Math.fround(0.012), outer: Math.fround(0.022) });
    assert.deepEqual(mouth.meshes.Tongue_GeoShape.mirror, [ { name: "right half of the mouth", right: { inner: Math.fround(0.004), outer: Math.fround(0.0005) } } ]);
    assert.deepEqual(face.meshes.meshShape.mirror[1], { name: "left upper lid", center: [ 0.0375, 1.771, 0.12 ].map(Math.fround), inner: Math.fround(0.006), outer: Math.fround(0.014) });
    assert.deepEqual(Object.keys(mouth.meshes), [ "TeethLower_GeoShape", "Tongue_GeoShape", "TeethUpper_GeoShape" ]);
    assert.deepEqual(mouth.meshes.TeethUpper_GeoShape, mouth.meshes.TeethLower_GeoShape);
    const model = "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2";
    assert.deepEqual([ face.model, face.morph, mouth.model, mouth.morph ], [ model, "^fatShape", model, "^fatShape" ]);
    const tuning = { mirrorTolerance: Math.fround(0.0005), seamPrecision: 1000000, cell: Math.fround(0.0005), carrySmoothing: Math.fround(0.005) };
    assert.deepEqual([ face.parameters, mouth.parameters ], [ tuning, tuning ]);
    const mgr = Mgr();
    assert.notEqual(mgr.GetMorphCorrectionData(), mgr.GetMorphCorrectionData(), "a new object per call");
});

test("offsetsFor applies a rule in force to its model and mesh only", () =>
{
    const base = Float32Array.of(-.01, 0, 0, .01, 0, 0), position = Float32Array.of(0, -.003, 0, -.0002, -.0001, 0);
    const source = { GetMeshName: () => "TeethLower_GeoShape", GetMeshMorphName: () => "fatShape", GetMorphTargetOffsets: () => ({ base, position, normal: null }) };
    // The bake hands the path normalised (`normalizeResPath`), as the catalogue normalises each correction's model.
    const path = "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2";
    const rules = Rules(fileRules());
    assert.ok(CjsAvatarBuildMorph.offsetsFor(source, path, 0, 0, rules, new Map()).changed > 0);
    assert.equal(CjsAvatarBuildMorph.offsetsFor(source, "res:/other.gr2", 0, 0, rules, new Map()), null);
    assert.equal(CjsAvatarBuildMorph.offsetsFor(source, path, 0, 0, [], new Map()), null);
});

test("a correction that would compute nothing throws instead: tuning not above 0, or a mesh with neither carry nor region", () =>
{
    const correction = Object.assign(new CjsCharacterDataMorphCorrection(), { name: "custom", model: "res:/custom.gr2", morph: "^fatShape" });
    const mgr = Mgr(generic => generic.morphCorrections.push(correction));
    assert.throws(() => mgr.GetMorphCorrectionData(), /Morph correction custom needs every tuning number above 0/);
    Object.assign(correction, { mirrorTolerance: .0005, seamPrecision: 1e6, cell: .0005, carrySmoothing: .005 });
    correction.meshes.push(Object.assign(new CjsCharacterDataMorphCorrectionMesh(), { name: "meshShape" }));
    assert.throws(() => mgr.GetMorphCorrectionData(), /gives mesh meshShape neither a carry nor a region/);
});

// The skin weight corrections: `CjsAvatarBuildMorph.mirrorWeights` on synthetic influences, the shipped row as the
// catalogue hands it to the bake (`GetWeightCorrectionData`), and the row on the shipped female body.

const BONES = [ "Hips", "LeftUpLeg", "RightUpLeg", "fj_leftCheek", "fj_rightCheek" ];

test("a listed vertex takes its partner's influences with each bone mirrored, and the input stays intact", () =>
{
    // Vertex 0 at +x on Hips only; its partner, vertex 1 at -x, on Hips, RightUpLeg and fj_rightCheek.
    const base = Float32Array.of(.01, 0, 0, -.01, 0, 0);
    const blendIndice = Float32Array.of(0, 0, 0, 0, 0, 2, 4, 0), blendWeight = Float32Array.of(1, 0, 0, 0, .7, .2, .1, 0);
    const original = [ blendIndice.slice(), blendWeight.slice() ];
    const result = CjsAvatarBuildMorph.mirrorWeights({ blendIndice, blendWeight, bones: BONES }, [ 0 ], findMirrorPartners(base, parameters));
    assert.deepEqual(Array.from(result.blendIndice), [ 0, 1, 3, 0, 0, 2, 4, 0 ]);
    assert.deepEqual(Array.from(result.blendWeight), Array.from(Float32Array.of(.7, .2, .1, 0, .7, .2, .1, 0)));
    assert.deepEqual([ blendIndice, blendWeight ], original);
});

test("a vertex with no partner, a vertex the mesh lacks or a mirrored bone it does not bind throws", () =>
{
    const base = Float32Array.of(.01, 0, 0, -.01, 0, 0, .2, 0, 0), partners = findMirrorPartners(base, parameters);
    const weights = { blendIndice: Float32Array.of(0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0), blendWeight: new Float32Array(12), bones: BONES };
    assert.throws(() => CjsAvatarBuildMorph.mirrorWeights(weights, [ 2 ], partners), /no mirror partner for vertex 2/);
    assert.throws(() => CjsAvatarBuildMorph.mirrorWeights(weights, [ 3 ], partners), /names vertex 3 of a mesh with 3/);
    assert.throws(() => CjsAvatarBuildMorph.mirrorWeights({ ...weights, bones: [ "Hips", "x", "RightUpLeg" ] }, [ 0 ], partners), /does not bind: LeftUpLeg/);
});

// The vertex indices belong to each GR2. PlugShape shares its rim with LegsShape.
const root = "res:/graphics/character/female/paperdoll/";
const bodyPairs = [ [ 194, 600 ], [ 196, 601 ], [ 197, 602 ], [ 883, 889 ], [ 884, 890 ] ];
const hips = [
    [ "female-body-weight-hip", "basenude/basenude.gr2", "BasenudeShape", 0, 0.0005, bodyPairs ],
    [ "female-legs-weight-hip", "bottominner/legs_nude/legs_nude.gr2", "LegsShape", 0, 0.0005, bodyPairs ],
    [ "female-plug-weight-hip", "bottominner/legs_nude/legs_nude.gr2", "PlugShape", 1, 0.0005, [ [ 1, 11 ], [ 3, 12 ], [ 4, 13 ], [ 22, 28 ], [ 23, 29 ], [ 40, 12 ] ] ],
    [ "female-pantsalf_01-weight-hip", "bottomouter/pantsalf_01/pantsalf_01.gr2", "LegsShape", 1, 0.002, [ [ 70, 147 ], [ 178, 198 ] ] ],
    [ "female-pantscorpbusinessf01-weight-hip", "bottomouter/pantscorpbusinessf01/pantscorpbusinessf01.gr2", "LegsShape", 1, 0.002, [ [ 162, 181 ] ] ],
    [ "female-pantsslf_01-weight-hip", "bottomouter/pantsslf_01/pantsslf_01.gr2", "LegsShape", 1, 0.002, [ [ 70, 147 ], [ 178, 198 ] ] ]
];

test("the weight rules come from the shipped models, and a row that would compute nothing throws", () =>
{
    const rules = Mgr().GetWeightCorrectionData();
    assert.equal(Object.keys(rules).length, hips.length);
    for (const [ name, model, mesh, , tolerance, pairs ] of hips)
    {
        assert.deepEqual(rules[name], {
            model: root + model, mesh, vertices: pairs.map(pair => pair[0]),
            parameters: { mirrorTolerance: Math.fround(tolerance), cell: Math.fround(tolerance) }
        });
    }
    const correction = Object.assign(new CjsCharacterDataWeightCorrection(), { name: "custom", model: "res:/custom.gr2", mesh: "meshShape" });
    const mgr = Mgr(generic => generic.weightCorrections.push(correction));
    assert.throws(() => mgr.GetWeightCorrectionData(), /Weight correction custom needs every tuning number above 0/);
    Object.assign(correction, { mirrorTolerance: .0005, cell: .0005 });
    assert.throws(() => mgr.GetWeightCorrectionData(), /Weight correction custom lists no vertices/);
});

const resources = await clientResources();

for (const [ name, model, mesh, index, , mirrors ] of hips)
{
    test(name + " replaces just the listed vertices with their mirrored influences", { skip: resources.skip ?? false }, async () =>
    {
        const path = root + model;
        const bytes = await resources.Read(path);
        // The source as TriGrannyRes holds it: the gr2 read with its options, the bake's data its CMF projection.
        const payload = new CjsGr2Format(TriGrannyRes.formatOptions).Read(bytes);
        const source = { GetMeshName: () => mesh, GetGrannyFile: () => payload, GetVertexWeights: TriGrannyRes.prototype.GetVertexWeights };
        const own = source.GetVertexWeights(index);

        // A row names vertices by index in the file, so the bake's data keeps the file's vertex and bone order.
        const file = CjsGr2Format.read(CjsGr2Format.readRaw(bytes), { emit: "json" }).meshes[index];
        assert.equal(file.name, mesh);
        assert.deepEqual(own.base, Float32Array.from(Object.values(file.vertex.position)));
        assert.deepEqual(own.bones, file.boneBindings.map(binding => binding.name));

        const result = CjsAvatarBuildMorph.skinWeightsFor(source, path, index, Mgr().GetWeightCorrectionData());
        assert.ok(result, path + " " + mesh);
        const pairs = new Map(mirrors);
        const mirror = name => name.replace(/Left|Right/gu, word => word === "Left" ? "Right" : "Left");
        for (let vertex = 0; vertex < own.base.length / 3; vertex++)
        {
            const partner = pairs.get(vertex);
            for (let k = 0; k < 4; k++)
            {
                const got = [ own.bones[result.blendIndice[vertex * 4 + k]], result.blendWeight[vertex * 4 + k] ];
                if (partner === undefined) assert.deepEqual(got, [ own.bones[own.blendIndice[vertex * 4 + k]], own.blendWeight[vertex * 4 + k] ]);
                else assert.deepEqual(got, [ mirror(own.bones[own.blendIndice[partner * 4 + k]]), own.blendWeight[partner * 4 + k] ], "vertex " + vertex);
            }
        }
        assert.equal(CjsAvatarBuildMorph.skinWeightsFor(source, "res:/other.gr2", index, Mgr().GetWeightCorrectionData()), null);
    });
}
