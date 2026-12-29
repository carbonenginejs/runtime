// The avatar Beckmann lookup (custom/interior/skinnedavatarbrdfbeckmannlookup.fx, AvatarBlit.fxh) and the V5 space
// sculpting overlays (custom/interior/sculptingoverlay.fx and sculptingoverlay_noz.fx, SculptingOverlay.fxh) against
// the shipped res:/graphics/effect.dx11/managed/interior/avatar/<entry>.sm_depth, translated to WGSL by the format
// reader, on Dawn through support/skinSpaceDawn.js.
//
// - The Beckmann lookup: both real Main passes draw a quad already in clip space whose texture coordinate at each
//   pixel's centre is ( ( x + 1 ) / W, ( y + 1 ) / H ), in ( 0, 1 ]: no cosine and no roughness of 0. Half the tenth
//   root of exp( -tan²θ / m² ) / ( cos⁴θ m² ) is compared over the whole image. Both sides take θ from the same
//   polynomial arc cosine (fxc's, which our printer writes for acos); the shipped stage takes tan θ as sin θ / cos θ
//   where ours calls tan. Each side is also measured against the lookup in double precision, and where the exponential
//   falls below the smallest normal float, which both sides flush to 0, the two must agree.
// - The sculpting overlay: one point per pixel, world heights below -0.025 (nothing written), between -0.025 and 0
//   (faded in) and above; the zone SculptingZoneColor.w names selected, half selected and not selected, and
//   SculptingZoneColor.w 0 (nothing written); the mouse ring at three Time values. The hex grid is read through a
//   wrapping sampler on both sides, as the shipped sampler wraps. Then the skinned grid through both real Main
//   passes. The Main pass states, ZEnable on for sculptingoverlay and off for sculptingoverlay_noz, match the shipped
//   containers'.
// - Negative controls change one input of ours and must differ.
// Not compared: Picking (the shipped space V5 Picking's, its own test's).
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice, getDevice } from "./support/dawn.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { emitRenderState } from "../../node_modules/@carbonenginejs/resources/src/formats/carbonEffect/core/render-states.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import {
    W, H, SENTINEL, hash, texture, makeRecords, setup, draw, pipeline, uniformBuffer, registers, localConstants,
    translateShipped, compileOurs, makeGrid, GRID_LAYOUT, sceneRegisters
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const ROOT = "res:/graphics/effect.dx11/managed/interior/avatar/";

/**
 * Our sculpting effect, plus a Tap technique that is its Main.
 *
 * @param {string} entry "sculptingoverlay" or "sculptingoverlay_noz".
 * @returns {string} The tap effect.
 */
function sculptingSource(entry)
{
    return `
#include "${entry}.fx"

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 SculptingPS();
    }
}
`;
}

/**
 * The shipped Main pixel stage, untapped.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The same stage.
 */
function untapped(pixel)
{
    return pixel;
}

/**
 * Reads, translates and compiles one skin entry through the harness, keeping its pipelines: the harness holds one
 * entry's at a time.
 *
 * @param {string} entry The entry's name.
 * @returns {Promise<{ skip: string|false, shipped?: Map, ours?: Map, pipelines?: object }>} The entry.
 */
async function load(entry)
{
    const r = await setup({ shipped: `${ROOT}${entry}.sm_depth`, path: `/custom/interior/interior-avatar-${entry}-space-tap.fx`, source: sculptingSource(entry), tapShipped: untapped, lit: "Main", material: {}, shippedTextures: [], makeMaps: null });
    if (r.skip) return r;
    return { skip: false, shipped: r.shipped, ours: r.ours, pipelines: { ...r.pipelines } };
}

const sculpting = await load("sculptingoverlay");
const skip = sculpting.skip;
const noz = skip ? null : await load("sculptingoverlay_noz");
const device = skip ? null : await getDevice();
const measured = [];

// Both containers' Main pass states, by name, for each sculpting entry.
const states = {};
if (!skip)
{
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const resources = await clientResources();
    for (const entry of [ "sculptingoverlay", "sculptingoverlay_noz" ])
    {
        const file = `/custom/interior/${entry}.fx`, shippedPath = `${ROOT}${entry}.sm_depth`;
        const { bytes } = CompileEffectFile(file, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
        states[entry] = { shipped: {}, ours: {} };
        const sides = [ [ "ours", readEffectAnalysis(bytes, { source: file }) ], [ "shipped", readEffectAnalysis(await resources.Read(shippedPath), { source: shippedPath }) ] ];
        for (let i = 0; i < sides.length; i++)
        {
            const [ side, analysis ] = sides[i];
            const values = analysis.effectDescription.techniques.find(t => t.name === "Main").passes[0].renderStateValues;
            for (let k = 0; k < values.length; k++)
            {
                const state = emitRenderState({ key: values[k].state, value: values[k].value });
                states[entry][side][state.name] = state.valueName === undefined ? state.value : state.valueName;
            }
        }
    }
}

// The Beckmann lookup, read and compiled directly: its quad is in clip space, not the skins' records.
const BECKMANN = `${ROOT}skinnedavatarbrdfbeckmannlookup.sm_depth`;
const beckmann = skip ? null : {
    shipped: translateShipped(await (await clientResources()).Read(BECKMANN), BECKMANN).get("Main"),
    ours: compileOurs("/custom/interior/interior-avatar-beckmann-space-tap.fx", "#include \"skinnedavatarbrdfbeckmannlookup.fx\"\n").get("Main")
};

/**
 * A W by H rgba32float map from a texel function.
 *
 * @param {(x: number, y: number) => number[]} fill The texel at a pixel.
 * @returns {GPUTextureView} The view.
 */
function rgba(fill)
{
    const data = new Float32Array(W * H * 4);
    for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)), p * 4);
    return texture("rgba32float", W, H, data, 16);
}

// ---------------------------------------------------------------- the Beckmann lookup
// Per vertex: the clip position and the texture coordinate, 6 floats.
const BLIT_LAYOUT = [ { arrayStride: 24, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x2" } ] } ];

/**
 * A quad covering the target whose texture coordinate at pixel ( x, y )'s centre is ( ( x + 1 ) / W, ( y + 1 ) / H ).
 *
 * @returns {{ vertexBuffer: GPUBuffer, vertexCount: number }} The geometry.
 */
function blitQuad()
{
    const corner = (cx, cy) => [ cx, cy, 0.5, 1, ((cx + 1) / 2 * W + 0.5) / W, ((1 - cy) / 2 * H + 0.5) / H ];
    const data = new Float32Array([ ...corner(-1, -1), ...corner(1, -1), ...corner(1, 1), ...corner(-1, -1), ...corner(1, 1), ...corner(-1, 1) ]);
    const vertexBuffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vertexBuffer, 0, data);
    return { vertexBuffer, vertexCount: 6 };
}

/**
 * The lookup in double precision, θ from the polynomial arc cosine both sides use.
 *
 * @param {number} cosine The cosine, u.
 * @param {number} roughness The roughness, v.
 * @returns {number} The value.
 */
function beckmannValue(cosine, roughness)
{
    const a = Math.abs(cosine), s = Math.sqrt(1 - a);
    const p = ((a * -0.018729299306869507 + 0.07426100224256516) * a - 0.2121143937110901) * a + 1.5707287788391113;
    const angle = p * s + (cosine < 0 ? -2 * s * p + Math.PI : 0);
    const tangent = Math.tan(angle), m2 = roughness * roughness;
    return 0.5 * Math.pow(Math.exp(-tangent * tangent / m2) / (cosine ** 4 * m2), 0.1);
}

// ---------------------------------------------------------------- the sculpting overlay
const MOUSE = [ 0.05, -0.1, 0.02, 0.4 ];
const MATERIAL = {
    TransformUV0: [ 0, 0, 1, 1 ],
    SculptingMousePos: MOUSE,
    SculptingMouseColor: [ 0.2, 0.2, 1, 1 ],
    SculptingZoneColor: [ 0.2, 0.1, 1, 0.2 ],
    SculptingTexture: [ 3.3, 0.1, 0.07, 0 ],
    Time: [ 0.37 ]
};

// The zones: 0.2 (selected at SculptingZoneColor.w 0.2), 0.2005 (half selected), 0.2004, 0.1 and 0.3.
const ZONES = [ 0.2, 0.2005, 0.2004, 0.1, 0.3 ];

/**
 * The maps: ZoneMap's zone from ZONES and a random strength; HexGridMap random.
 *
 * @param {number} seed The hash seed.
 * @returns {Object<string, GPUTextureView>} The texture views by name.
 */
function sculptingMaps(seed)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    return {
        ZoneMap: rgba((x, y) => [ ZONES[Math.floor(r(x, y, 1) * ZONES.length)], r(x, y, 2), 0, 1 ]),
        HexGridMap: rgba((x, y) => [ r(x, y, 3), r(x, y, 4), r(x, y, 5), 1 ])
    };
}

/**
 * Records whose world positions are within 0.5 of the mouse across, and whose heights are, by thirds, below -0.025,
 * between -0.025 and 0, and between 0 and 0.3; texture coordinates at each texel's centre.
 *
 * @param {number} seed The seed.
 * @returns {Float32Array} The records.
 */
function sculptingRecords(seed)
{
    const records = makeRecords(seed, [ 0, 0, 1 ]);
    for (let p = 0; p < W * H; p++)
    {
        const x = p % W, y = Math.floor(p / W);
        const band = hash(x, y, seed + 70), t = 0.02 + 0.96 * hash(x, y, seed + 71);
        const z = band < 1 / 3 ? -0.025 - 0.2 * t : band < 2 / 3 ? -0.025 * t : 0.3 * t;
        records[p * 32 + 24] = Math.fround(MOUSE[0] + (hash(x, y, seed + 72) - 0.5));
        records[p * 32 + 25] = Math.fround(MOUSE[1] + (hash(x, y, seed + 73) - 0.5));
        records[p * 32 + 26] = Math.fround(z);
    }
    return records;
}

let wrap = null;

/**
 * The hex grid's sampler: nearest, wrapping, as the shipped HexGridSampler wraps.
 *
 * @returns {GPUSampler} The sampler.
 */
function wrapSampler()
{
    wrap ??= device.createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "repeat", addressModeV: "repeat" });
    return wrap;
}

/**
 * The shipped side's pixel resources: the material in cb0, t0 ZoneMap, t1 HexGridMap read through s0, which wraps.
 *
 * @param {object} t The shipped Main technique.
 * @param {object} c The case.
 * @returns {object} The resources by name.
 */
function shippedBound(t, c)
{
    return { "pixel:cb0": uniformBuffer(localConstants(t, t.pixel, c.material)), t0: c.maps.ZoneMap, t1: c.maps.HexGridMap, s0: wrapSampler() };
}

/**
 * Our side's pixel resources; c.ours overrides our material. The hex grid's sampler merges with
 * EveSpaceSceneEnvMapSampler, whose states it shares, and takes that name.
 *
 * @param {object} t One of our techniques.
 * @param {object} c The case.
 * @returns {object} The resources by name.
 */
function oursBound(t, c)
{
    return { "pixel:cb0": uniformBuffer(localConstants(t, t.pixel, { ...c.material, ...c.ours })), ...c.maps, HexGridSampler: wrapSampler(), EveSpaceSceneEnvMapSampler: wrapSampler() };
}

/**
 * Compares two targets, all four channels, over the pixels both keep.
 *
 * @param {Float32Array} a The first target.
 * @param {Float32Array} b The second target.
 * @returns {{ kept: number, covOnlyOne: number, nonFinite: number, maxAbs: number, maxRel: number, over: number }}
 *   The comparison: channels over 1e-5 relative plus 1e-6 counted; the largest relative difference over values
 *   above 1e-4.
 */
function compare(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, over: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const keptA = a[p * 4] !== SENTINEL, keptB = b[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
        r.kept++;
        for (let k = 0; k < 4; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 1e-5 * m + 1e-6) r.over++;
        }
    }
    return r;
}

/**
 * Draws a case through an entry's shipped and our Main, one point per pixel.
 *
 * @param {object} e The entry.
 * @param {object} c The case.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawRecords(e, c)
{
    const [ a ] = await draw(e.pipelines.shippedMain, shippedBound(e.shipped.get("Main"), c), { records: c.records });
    const [ b ] = await draw(e.pipelines.oursMain, oursBound(e.ours.get("Main"), c), { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * A sculpting case.
 *
 * @param {number} seed The seed.
 * @param {object} [material] The material over MATERIAL.
 * @returns {{ material: object, maps: object, records: Float32Array }} The case.
 */
function sculptingCase(seed, material = {})
{
    return { material: { ...MATERIAL, ...material }, maps: sculptingMaps(seed), records: sculptingRecords(seed) };
}

// ---------------------------------------------------------------- the skinned grid through both real Main passes
const UV_TRANSFORM = [ 0.1, -0.2, 1.3, 0.9 ];
const scene = skip ? null : sceneRegisters();
const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));
const lastJoints = skip ? null : Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
const grid = skip ? null : makeGrid();

/**
 * Draws the grid through an entry's shipped and our Main passes, vertex and pixel.
 *
 * @param {object} e The entry.
 * @param {object} c The case: material and maps.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawGrid(e, c)
{
    const s = e.shipped.get("Main"), o = e.ours.get("Main");
    e.grid ??= {
        shipped: await pipeline(s.vertex, s.pixel, { buffers: GRID_LAYOUT }),
        ours: await pipeline(o.vertex, o.pixel, { buffers: GRID_LAYOUT })
    };
    const shippedVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: UV_TRANSFORM })),
        cb1: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })),
        cb3: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) }))
    };
    const oursVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: UV_TRANSFORM })),
        cb1: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })),
        cb3: uniformBuffer(registers(427, { ...scene.joints, ...rows(scene.world, 207), ...lastJoints, ...rows(scene.world, 423) }))
    };
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };
    const [ a ] = await draw(e.grid.shipped, { ...shippedVS, ...shippedBound(s, c) }, geometry);
    const [ b ] = await draw(e.grid.ours, { ...oursVS, ...oursBound(o, c) }, geometry);
    return { all: compare(a, b), a, b };
}

// ---------------------------------------------------------------- tests
test("the Beckmann lookup over u and v in ( 0, 1 ]: the whole image against the shipped stage, and each side against the lookup in double precision", { skip }, async () =>
{
    const quad = blitQuad();
    const [ a ] = await draw(await pipeline(beckmann.shipped.vertex, beckmann.shipped.pixel, { buffers: BLIT_LAYOUT }), {}, quad);
    const [ b ] = await draw(await pipeline(beckmann.ours.vertex, beckmann.ours.pixel, { buffers: BLIT_LAYOUT }), {}, quad);
    const all = compare(a, b);
    // Against double precision, over the pixels a side writes above 0; and the pixels where a side writes 0 but the
    // lookup is 1e-4 or more, where exp( -tan²θ / m² ) is below the smallest normal float.
    let worstShipped = 0, worstOurs = 0, positive = 0, underflowShipped = 0, underflowOurs = 0, worstAt = null;
    let worstDiff = 0;
    for (let p = 0; p < W * H; p++)
    {
        const u = (p % W + 1) / W, v = (Math.floor(p / W) + 1) / H;
        const expected = beckmannValue(u, v);
        if (a[p * 4] > 0) worstShipped = Math.max(worstShipped, Math.abs(a[p * 4] - expected) / expected);
        else if (expected >= 1e-4) underflowShipped++;
        if (b[p * 4] > 0) worstOurs = Math.max(worstOurs, Math.abs(b[p * 4] - expected) / expected);
        else if (expected >= 1e-4) underflowOurs++;
        const d = Math.abs(a[p * 4] - b[p * 4]);
        if (d > worstDiff) { worstDiff = d; worstAt = { u, v, shipped: a[p * 4], ours: b[p * 4], expected }; }
        if (a[p * 4] > 0) positive++;
    }
    measured.push([ "beckmann", 0, { ...all, worstShipped, worstOurs, positive, underflowShipped, underflowOurs, worstAt } ]);
    assert.equal(underflowOurs, underflowShipped);
    assert.equal(all.kept, W * H);
    assert.equal(all.covOnlyOne, 0);
    assert.equal(all.nonFinite, 0);
    assert.ok(positive > W * H / 2, `${positive} pixels above 0`);
    assert.equal(all.over, 0, `largest difference ${all.maxAbs} absolute, ${all.maxRel} relative, at ${JSON.stringify(worstAt)}`);
});

test("the sculpting overlay's Main pass states are the shipped containers': ZEnable on for sculptingoverlay and off for sculptingoverlay_noz, added, no culling, no depth write, depth test always passing", { skip }, () =>
{
    measured.push([ "states", 0, states ]);
    for (const entry of [ "sculptingoverlay", "sculptingoverlay_noz" ])
    {
        const names = Object.keys(states[entry].shipped);
        assert.ok(names.length >= 8, `${entry}: ${names.length} shipped states`);
        for (let i = 0; i < names.length; i++) assert.equal(states[entry].ours[names[i]], states[entry].shipped[names[i]], `${entry}: ${names[i]}`);
        assert.deepEqual(Object.keys(states[entry].ours).sort(), names.sort(), entry);
    }
    assert.equal(states.sculptingoverlay.ours.RS_ZENABLE, "D3DZB_TRUE");
    assert.equal(states.sculptingoverlay_noz.ours.RS_ZENABLE, "D3DZB_FALSE");
});

test("the sculpting overlay at one point per pixel: heights below, within and above the fade; the zone selected, half selected and not; SculptingZoneColor.w 0; the mouse ring at Time 0, 0.37 and 2.81; both entries, the same output to 1e-5 at every pixel", { skip }, async () =>
{
    const results = [];
    const entries = [ [ "sculptingoverlay", sculpting ], [ "sculptingoverlay_noz", noz ] ];
    for (let i = 0; i < entries.length; i++)
    {
        const [ entry, e ] = entries[i];
        for (const [ name, material ] of [
            [ "zone 0.2, time 0", { Time: [ 0 ] } ], [ "zone 0.2, time 0.37", {} ], [ "zone 0.2, time 2.81", { Time: [ 2.81 ] } ],
            [ "zone 0.3", { SculptingZoneColor: [ 0.2, 0.1, 1, 0.3 ] } ], [ "zone 0", { SculptingZoneColor: [ 0.2, 0.1, 1, 0 ] } ]
        ])
        {
            const c = sculptingCase(909, material);
            const { all, a } = await drawRecords(e, c);
            let cut = 0, cutZero = 0, faded = 0, written = 0;
            for (let p = 0; p < W * H; p++)
            {
                const z = c.records[p * 32 + 26];
                const zero = a[p * 4] === 0 && a[p * 4 + 1] === 0 && a[p * 4 + 2] === 0 && a[p * 4 + 3] === 0;
                if (z < Math.fround(-0.025)) { cut++; if (zero) cutZero++; }
                else if (z < 0 && !zero) faded++;
                if (!zero) written++;
            }
            const label = `${entry}, ${name}`;
            results.push([ label, name, all, { cut, cutZero, faded, written } ]);
            measured.push([ `sculpting points, ${label}`, 909, { ...all, cut, cutZero, faded, written } ]);
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, name, r, counts ] = results[i];
        assert.equal(r.kept, W * H, label);
        assert.equal(r.covOnlyOne, 0, label);
        assert.equal(r.nonFinite, 0, label);
        assert.equal(r.over, 0, `${label}: largest difference ${r.maxAbs} absolute, ${r.maxRel} relative`);
        assert.equal(counts.cutZero, counts.cut, `${label}: below -0.025 writes 0`);
        if (name === "zone 0") assert.equal(counts.written, 0, label);
        else assert.ok(counts.faded > 300, `${label}: ${counts.faded} faded pixels written`);
    }
});

test("the sculpting overlay on a skinned grid through both real Main passes: the same output to 1e-5 at every covered pixel", { skip }, async () =>
{
    const entries = [ [ "sculptingoverlay", sculpting ], [ "sculptingoverlay_noz", noz ] ];
    for (let i = 0; i < entries.length; i++)
    {
        const [ entry, e ] = entries[i];
        const { all, a } = await drawGrid(e, { material: { ...MATERIAL, TransformUV0: UV_TRANSFORM, SculptingMousePos: [ 0, 0, 0.1, 0.6 ] }, maps: sculptingMaps(1010) });
        let written = 0;
        for (let p = 0; p < W * H; p++) if (a[p * 4] !== SENTINEL && (a[p * 4] > 0 || a[p * 4 + 1] > 0 || a[p * 4 + 2] > 0)) written++;
        measured.push([ `sculpting grid, ${entry}`, 1010, { ...all, written } ]);
        assert.equal(all.covOnlyOne, 0, entry);
        assert.equal(all.nonFinite, 0, entry);
        assert.ok(all.kept > 300, `${entry}: ${all.kept} pixels`);
        assert.ok(written > 100, `${entry}: ${written} pixels written`);
        assert.equal(all.over, 0, `${entry}: largest difference ${all.maxAbs} absolute, ${all.maxRel} relative`);
    }
});

test("negative controls: our Time, zone, mouse radius or mouse colour changed differ from the shipped stage", { skip }, async () =>
{
    const c = sculptingCase(1111);
    const controls = [
        [ "time", await drawRecords(sculpting, { ...c, ours: { Time: [ 0.47 ] } }) ],
        [ "zone", await drawRecords(sculpting, { ...c, ours: { SculptingZoneColor: [ 0.2, 0.1, 1, 0.2005 ] } }) ],
        [ "radius", await drawRecords(noz, { ...c, ours: { SculptingMousePos: [ 0.05, -0.1, 0.02, 0.45 ] } }) ],
        [ "mouse colour", await drawRecords(noz, { ...c, ours: { SculptingMouseColor: [ 1.2, 0.2, 1, 1 ] } }) ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, drawn ] = controls[i];
        measured.push([ name, 1111, drawn.all ]);
        // The mouse colour reaches only the pixels near the mouse, where the ring is bright: some tens.
        assert.ok(drawn.all.over > 20, `${name}: ${drawn.all.over} channels over`);
    }
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
