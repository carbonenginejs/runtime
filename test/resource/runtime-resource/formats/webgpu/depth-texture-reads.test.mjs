// The sun's cascade atlas is read without filtering, so the backend binds the depth itself instead of a copy of it.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsWebgpuFormat } from "@carbonenginejs/resources/formats/webgpu";
import { DepthTextureReadHelpers, IsDepthTextureRead, withDepthTextureReads } from "../../../../../node_modules/@carbonenginejs/resources/src/formats/webgpu/core/wgsl/depthTextureReads.js";
import { clientResources } from "../../../../support/clientResources.js";

const client = await clientResources();
const skip = client.skip ?? false;

const SAMPLER = { isDynamic: false, comparison: false, minFilter: 2, magFilter: 1, mipFilter: 1, addressU: 3, addressV: 3, addressW: 3 };

function stage({ name = "EveSpaceSceneCascadedShadowMap", opcode = "sample", sampler = {} } = {})
{
    const operands = [ {}, {}, { typeName: "resource", registerIndex: 4 }, { typeName: "sampler", registerIndex: 1 } ];
    return [ { instructions: [ { isDeclaration: true }, { isDeclaration: false, opcodeName: opcode, operands } ] }, [
        { kind: "resource", registerIndex: 4, metadataName: name },
        { kind: "sampler", registerIndex: 1, carbon: { sampler: { ...SAMPLER, ...sampler } } }
    ] ];
}

test("the cascade atlas is named where every read is one the helpers write", () =>
{
    for (const opcode of [ "sample", "sample_l" ])
    {
        const program = withDepthTextureReads(...stage({ opcode }));
        assert.equal(IsDepthTextureRead(program, 4), true);
        assert.equal(IsDepthTextureRead(program, 5), false);
    }
});

test("any other texture, read or sampler leaves the program as it is", () =>
{
    for (const other of [ { name: "DepthMap" }, { opcode: "gather4" }, { sampler: { magFilter: 2 } }, { sampler: { minFilter: 1 } },
        { sampler: { addressU: 1 } }, { sampler: { isDynamic: true } }, { sampler: { comparison: true } } ])
    {
        const [ program, bindings ] = stage(other);
        assert.equal(withDepthTextureReads(program, bindings), program, JSON.stringify(other));
    }
});

test("a module that only samples at a level gets no derivative", () =>
{
    assert.equal(DepthTextureReadHelpers(new Set([ "cjsDepthSampleLevel" ])).some(line => line.includes("dpdx")), false);
    assert.equal(DepthTextureReadHelpers(new Set([ "cjsDepthSample" ])).some(line => line.includes("dpdx")), true);
});

/** Translates a shipped effect and returns its code and the sample type of its first texture, the atlas. */
async function build(path, permutation = [])
{
    const source = `res:/graphics/effect.dx11/managed/space/${path}.sm_depth`;
    const { wgsl } = CjsWebgpuFormat.buildEffect(await client.Read(source), { source, permutation });
    return wgsl.shaders.map(shader => shader.code).join("\n");
}

test("the shadow pass reads the atlas through the helper, and never through a sampler", { skip }, async () =>
{
    const code = await build("system/shadowdepth");
    assert.match(code, /= cjsDepthSample\(t0, /u);
    assert.doesNotMatch(code, /textureSample\w*\(t0, /u);
});

test("a cloud that receives shadows reads it at a level", { skip }, async () =>
{
    const cloud = await build("specialfx/volumetric/basiccloud", [ { name: "CLOUD_SHADOWS", value: "CLOUD_SHADOWS_RECEIVE" } ]);
    assert.match(cloud, /cjsDepthSampleLevel\(t\d+, /u);
    assert.doesNotMatch(cloud, /fn cjsDepthSample\(/u);
});
