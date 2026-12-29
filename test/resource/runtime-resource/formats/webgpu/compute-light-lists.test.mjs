// computelightlists (Tr2LightManager's tile light lists) through the WebGPU
// translator, from the shipped dx11 .sm_depth (real client files through
// clientResources).
//
// Its Clear technique (one signed typed counter UAV, 1x1x1, store 0) has the
// exact shape of the GPU particle system's counter reset. Both lower through
// the general compute path, and each counter is signed by its typed view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { CjsWebgpuFormat } from "@carbonenginejs/resources/formats/webgpu";
import { readEffectAnalysis } from "../../../../../node_modules/@carbonenginejs/resources/src/formats/webgpu/core/effectAnalysis.js";
import { buildWgslBindingPlan } from "../../../../../node_modules/@carbonenginejs/resources/src/formats/webgpu/core/wgsl/buildWgslBindingPlan.js";
import { clientResources } from "../../../../support/clientResources.js";
import { fixtureWgsl, rawGroupSharedFixture } from "../../../../support/computeOpFixtures.js";

const client = await clientResources();
const skip = client.skip ?? false;
const LIGHT_LISTS = "res:/graphics/effect.dx11/managed/space/system/computelightlists.sm_depth";
const PARTICLES = "res:/graphics/effect.dx11/managed/space/specialfx/particles/gpu/";

const sha256 = value => createHash("sha256").update(value).digest("hex");

async function lightListsClearIr()
{
    const analysis = readEffectAnalysis(await client.Read(LIGHT_LISTS), { source: LIGHT_LISTS });
    const bytes = analysis.stageBytecodeByKey.get("Clear.pass0.compute").bytes;
    return CjsWebgpuFormat.buildShaderIr(bytes, { source: LIGHT_LISTS });
}

test("computelightlists' Clear lowers through the general path, its counter signed by its typed view", { skip }, async () =>
{
    const ir = await lightListsClearIr();

    // LightIndexCount is R32_SINT (Tr2LightManager.cpp:665; carbonTypedViews).
    const bindingPlan = buildWgslBindingPlan([ ir ], { typedViews: { "storage-resource:0:0": "R32_SINT" } });
    const code = CjsWebgpuFormat.buildWgsl(ir, { bindingPlan }).code;
    assert.ok(code.includes("var<storage, read_write> u0: array<atomic<i32>>"), code);
    // The general path's guarded typed store.
    assert.ok(code.includes("let store_address0: u32 = 0x00000000u;"), code);
    assert.ok(code.includes("atomicStore(&u0[store_address0], bitcast<i32>(0x00000000u));"), code);
});

// Each shipped GPU particle effect's whole translation (every body's WGSL and
// status) at one client build, as [ source hash, translation hash ]. A
// different client build changes the source hash, and that file is skipped
// rather than compared. Pinned against client build 3724492.
const PARTICLE_TRANSLATIONS = {
    clear: [ "ee0fc6e52394ad7782b7e97125979d638ae563abf563db22962ab6ad5f3080d2", "2ae70084bddd0a1c8c5ec3465c73cb7f7bebdf309e186da05d0ba2f454653ba7" ],
    emit: [ "a836efd86724b198dd9bd7fdae1b305d78304731aef5327faabc4a7f10433a7a", "83d63950aca3b99f49c80c7cdbaf649eca37f8e55485bee289c9ae0955487829" ],
    quads: [ "0e73c43fe0c3378df386655e626d5bbb4647b9c02b9cdc138d7f0e6d8999a3ad", "4e6c088168d2b66101ee8a61a1c7f9e067cbec233fbf74d2fbc23ceab15fd925" ],
    setdrawparameters: [ "71355cc79dbfd1ff80aebc706da569e5fd5cce414762997446dbec974f9f3477", "c8ea51e67c404f67215c4aa4ef73b52d67c3793e09587411052be04c84c03a1a" ],
    setsortargs: [ "c4305a4bcde69dbc412e953b1c26e7932ea1e716441014066202ac0cdd4c17bd", "7d4b5c5eeb1d753072abc593a491691081055f7518bec67923160d507305d723" ],
    sort: [ "ee283a7b3ccdd00911f36dce0bf160be3f274f5b44601359b3f2263849bacceb", "8d8f084ab5397bd1f752d26a8f8a9cd79d0ab021e09bde5f626d00baefefad49" ],
    sortinner: [ "43fde8ff6263e2b926ae9e54237b35b19efa708b3de9b2c6ab88a1d5414b2c65", "023ab82d917b0f1bd87aa9fe90a8283e7aa11f781a94976b3694df383f4f9b06" ],
    sortstep: [ "5069847d993a27f027834bb83660a92fbc5b9cb209ebbaac5f7996b29691e108", "519daf2f040729de6c382e2856f2adba9a18811898dd19bee3f23dcb37d419c7" ],
    update: [ "3077a4843d176bb2182188240691b1eb5a5d3767375fb05591824230bfbed861", "3706871ef21e23c2f9b840637cc1b3ccd2699509e8df7bd51f426b6908a5a507" ]
};

test("the shipped GPU particle effects translate byte-identically", { skip }, async t =>
{
    for (const [ name, [ sourceHash, translationHash ] ] of Object.entries(PARTICLE_TRANSLATIONS))
    {
        await t.test(name, async st =>
        {
            const path = `${PARTICLES}${name}.sm_depth`;
            const bytes = await client.Read(path);
            if (sha256(bytes) !== sourceHash)
            {
                st.skip("a different client build: the pinned translation does not apply");
                return;
            }
            const all = CjsWebgpuFormat.buildEffect(bytes, { source: path, mode: "all" });
            const translation = JSON.stringify(all.wgsl)
                + JSON.stringify(all.backendBodySet.bodies.map(body => [ body.status, body.reason ?? null ]));
            assert.equal(sha256(translation), translationHash);
        });
    }
});

// Main: the per-tile culling kernel (Tr2LightManager.cpp:435, one 16x16 group
// per tile). Its raw group-shared memory, barriers and group-shared atomics
// lower through the general compute path.
for (const tier of [ "sm_depth", "sm_hi", "sm_lo" ])
{
    test(`computelightlists.${tier} translates whole, Main through the general compute path`, { skip }, async () =>
    {
        const path = `res:/graphics/effect.dx11/managed/space/system/computelightlists.${tier}`;
        const result = CjsWebgpuFormat.buildEffect(await client.Read(path), { source: path });
        assert.equal(result.qualification.packageValid, true);
        const main = result.wgsl.shaders.map(shader => shader.code).find(code => code.includes("@workgroup_size(16, 16, 1)"));
        assert.ok(main, "Main is the 16x16 kernel");

        // dcl_thread_group_shared_memory_raw: the list heads and depth bounds are
        // targets of atomics, so atomic; the tail link and the tile planes are not.
        for (const atomic of [ "g0", "g1", "g2", "g4", "g5", "g6" ])
        {
            assert.ok(main.includes(`var<workgroup> ${atomic}: array<atomic<u32>, 1>;`), atomic);
        }
        assert.ok(main.includes("var<workgroup> g3: array<u32, 1>;"));
        assert.ok(main.includes("var<workgroup> g7: array<u32, 11>;"), "the 44-byte tile record");

        // store_raw/ld_raw on atomic words are atomicStore/atomicLoad; on plain ones, indexing.
        assert.ok(main.includes("atomicStore(&g4[0u], 0x3f800000u);"), "the depth minimum starts at 1.0");
        assert.match(main, /bitcast<f32>\(atomicLoad\(&g4\[0u\]\)\)/u);
        assert.match(main, /g7\[0u\] = bitcast<u32>\(/u);
        // atomic_umin/umax, sync and imm_atomic_exch.
        assert.match(main, /atomicMin\(&g4\[0u\], /u);
        assert.match(main, /atomicMax\(&g5\[0u\], /u);
        assert.ok(main.includes("workgroupBarrier();"));
        for (const head of [ "g0", "g1", "g2" ]) assert.ok(main.includes(`atomicExchange(&${head}[0u], `), head);
        // The node counter is the signed LightIndexCount.
        assert.ok(main.includes("var<storage, read_write> u0: array<atomic<i32>>;"));
        assert.match(main, /atomicAdd\(&u0\[/u);
    });
}

test("raw group-shared access at an immediate address indexes its word, and fails closed past the end", () =>
{
    const code = fixtureWgsl(rawGroupSharedFixture({ address: 8 }));
    assert.ok(code.includes("var<workgroup> g0: array<u32, 4>;"), code);
    assert.ok(code.includes("let value3: u32 = g0[2u];"), code);
    assert.ok(code.includes("g0[2u] = value3;"), code);
    // D3D leaves an out-of-range group-shared access undefined; it is refused, not emitted.
    assert.throws(() => fixtureWgsl(rawGroupSharedFixture({ address: 16 })), /addresses past g0's 16 bytes/u);
});

test("a raw group-shared word an atomic targets is atomic<u32>, and its plain access becomes atomicLoad/atomicStore", () =>
{
    const code = fixtureWgsl(rawGroupSharedFixture({ address: 8, atomic: true }));
    assert.ok(code.includes("var<workgroup> g0: array<atomic<u32>, 4>;"), code);
    assert.ok(code.includes("atomicMax(&g0[2u], 0x00000005u);"), code);
    assert.ok(code.includes("atomicLoad(&g0[2u])"), code);
    assert.ok(code.includes("atomicStore(&g0[2u], value3);"), code);
});

test("a computed raw group-shared address is range-tested and clamped, and reads 0 out of range", () =>
{
    const plain = fixtureWgsl(rawGroupSharedFixture({ address: 8, computed: true }));
    assert.ok(plain.includes("select(0u, g0[min(((value3) >> 2u), 3u)], ((value3) >> 2u) < 4u)"), plain);
    assert.match(plain, /if \(\(\(value3\) >> 2u\) < 4u\)\s*\{\s*g0\[min\(\(\(value3\) >> 2u\), 3u\)\] = value4;/u);

    const atomic = fixtureWgsl(rawGroupSharedFixture({ address: 8, computed: true, atomic: true }));
    assert.match(atomic, /if \(\(\(value3\) >> 2u\) < 4u\)\s*\{\s*atomicMax\(&g0\[min\(\(\(value3\) >> 2u\), 3u\)\], 0x00000005u\);/u);
    assert.ok(atomic.includes("select(0u, atomicLoad(&g0[min(((value3) >> 2u), 3u)]), ((value3) >> 2u) < 4u)"), atomic);
});
