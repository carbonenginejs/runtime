import assert from "node:assert/strict";
import test from "node:test";
import { Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Effect, Tr2Mesh, Tr2MeshArea, Tr2Vector4Parameter } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

function fixture(t)
{
    const { library } = installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []);
    const calls = [], model = new Tr2SkinnedModel(), mesh = new Tr2Mesh();
    for (const uv of [ [ .25, .5, .5, .25 ], null ])
    {
        const area = new Tr2MeshArea(), effect = new Tr2Effect();
        effect.effectFilePath = "res:/drape.fx";
        if (uv)
        {
            const parameter = new Tr2Vector4Parameter();
            parameter.name = "TransformUV0";
            parameter.value.set(uv);
            effect.parameters.push(parameter);
        }
        area.effect = effect;
        mesh.decalAreas.push(area);
    }
    model.meshes.push(mesh);
    const values = CjsGraph.get(model, { roundTrip: true, typeTags: true, full: true });
    // Determine the native decal batch from the same model API used by the query.
    const batchType = Array.from({ length: 12 }, (_, index) => index).find(index => mesh.GetAreas(index) === mesh.decalAreas);
    assert.notEqual(batchType, undefined);
    const meshes = [ { name: "hem", areas: [ 0, 1 ].map(() => ({ batchType, shader: "drape.fx",
        setup: { textures: {}, parameters: { TransformUV0: [ 0, 0, 1, 1 ], DecalClip: [ 1, 0, 0, 0 ] } } })) } ];
    t.mock.method(library, "FetchModelAreas", async (...args) => { calls.push([ "areas", ...args ]); return { meshes }; });
    t.mock.method(library, "_FetchModelValues", async path => { calls.push([ "model", path ]); return values; });
    const entry = { path: "dependants/drape", category: "dependants/drape", versions: [
        { index: 0, name: "standard", model: "res:/standard.black" }, { index: 1, name: "tuck", model: "res:/v1/tuck.black" } ] };
    const foundation = { skeleton: "res:/actual-skeleton.gr2", supportBindings: { CutMaskMap: "res:/mask.dds", ignored: "unused" } };
    return { library, calls, entry, foundation, values, meshes };
}

test("dependant input validates the actual version before reading", async t =>
{
    const f = fixture(t);
    for (const index of [ -1, 2, .5, NaN ])
        await assert.rejects(f.library.FetchMeshDependantInput(f.entry, index, f.foundation), RangeError);
    f.entry.versions[1].index = 7;
    await assert.rejects(f.library.FetchMeshDependantInput(f.entry, 1, f.foundation), RangeError);
    assert.deepEqual(f.calls, []);
});

test("dependant input retains actual model, skeleton, setup and nullable authored UV as independent facts", async t =>
{
    const f = fixture(t), result = await f.library.FetchMeshDependantInput(f.entry, 1, f.foundation);
    assert.deepEqual(f.calls, [ [ "areas", "res:/v1/tuck.black", "dependants/drape" ], [ "model", "res:/v1/tuck.black" ] ]);
    assert.equal(result.part, f.entry.path);
    assert.equal(result.category, f.entry.category);
    assert.deepEqual(result.version, f.entry.versions[1]);
    assert.equal(result.modelPath, result.version.model);
    assert.equal(result.skeleton, f.foundation.skeleton);
    assert.deepEqual(result.supportBindings, { CutMaskMap: "res:/mask.dds" });
    assert.deepEqual(result.meshes[0].areas.map(area => area.authoredUV), [ [ .25, .5, .5, .25 ], null ]);
    assert.deepEqual(result.meshes[0].areas[0].setup.parameters.TransformUV0, [ 0, 0, 1, 1 ]);
    result.version.name = "changed";
    result.model.name = "changed";
    result.meshes[0].areas[0].setup.parameters.DecalClip[0] = 9;
    const next = await f.library.FetchMeshDependantInput(f.entry, 1, f.foundation);
    assert.equal(next.version.name, "tuck");
    assert.notEqual(next.model.name, "changed");
    assert.equal(next.meshes[0].areas[0].setup.parameters.DecalClip[0], 1);
});

test("dependant input propagates read failures and rejects replaced libraries", async t =>
{
    const f = fixture(t), failure = Error("read failed");
    t.mock.method(f.library, "_FetchModelValues", async () => { throw failure; });
    await assert.rejects(f.library.FetchMeshDependantInput(f.entry, 0, f.foundation), error => error === failure);
    t.mock.method(f.library, "FetchModelAreas", async () => { f.library.InstallLibrary(f.library.GetLibrary()); return { meshes: [] }; });
    await assert.rejects(f.library.FetchMeshDependantInput(f.entry, 0, f.foundation), /replaced during a mesh dependant load/);
});
