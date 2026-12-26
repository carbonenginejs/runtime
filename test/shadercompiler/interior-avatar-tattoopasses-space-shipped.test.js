// The V5 space tattoo baking and picking passes (custom/interior/skinnedavatartattoobaking.fx,
// skinnedavatartattoomaskbaking.fx, skinnedavatartattoopickingddu.fx and skinnedavatartattoopickingddv.fx, with
// AvatarTattoo.fxh and AvatarTattooBaking.fxh) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/<entry>.sm_depth, translated to WGSL by the format reader, on Dawn
// through support/skinSpaceDawn.js.
//
// - Baking: the shipped Main vertex stage places the skin at its transformed texture coordinate, moved and scaled by
//   TattooVSUVTransform; its pixel stage writes the tattoo as stored, the alpha lerped toward the cut mask by
//   CutMaskInfluence, with no discard and no scale. Compared: the image coordinate through a tap on each side (as the
//   overlay's test taps it); the whole pixel output over one point per pixel, planar on a random map and cylindrical
//   on a map of one colour, the mask off and on, CutMaskInfluence 0, 0.4 and 1, and nothing projected; and a skinned
//   grid through both real Main passes at four TattooVSUVTransform values, where the raster position must land where
//   the shipped stage puts it: the same pixels covered, the same texture coordinate and world position at each, and
//   the texture coordinate the one that maps back to the pixel.
// - Mask baking: the same vertex stage, white out; the grid at the same transforms, and one point per pixel.
// - Picking ddu and ddv: the shipped Main pixel stage writes the coarse screen derivatives of the tattoo's image
//   coordinate u (or v) times 100, clamped to 0 to 1, in xy; TattooPickingLayer / 32 in z, or 1 where the layer is
//   infinite or the alpha is below 0.01; in w, 1 where the alpha is above 0, lerped toward the cut mask by
//   CutMaskInfluence; and discards where w is below 0.251. A derivative needs whole pixel quads, which one point per
//   pixel does not give (every point's quad reads one value, so xy is 0 on both sides there), so the derivatives are
//   compared on two triangles covering the target whose world position, normal and texture coordinates are linear in
//   the pixel, and on the skinned grid through both real Main passes. One point per pixel compares z, w and the
//   discard: planar on a random map whose alpha is 0, 0.005 or above 0.35, cylindrical on maps of one colour with
//   alpha 0.8, 0.005 and 0; TattooPickingLayer 5, +inf and -inf; CutMaskInfluence 0, 0.4 and 1; nothing projected. A
//   tap on each side writes the coordinate the derivative is taken of, clamped, in place of the derivative.
// - Negative controls change one input of ours and must differ.
// Not compared: Picking (the shipped space V5 Picking's, its own test's); the blend, cull and depth states.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice, getDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, hash, texture, makeRecords, setup, draw, pipeline, uniformBuffer, registers, localConstants,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const ROOT = "res:/graphics/effect.dx11/managed/interior/avatar/";

// Our baking effect, plus a technique whose pixel stage writes what Main writes, but the coordinate the tattoo map is
// read at in place of its colour.
const BAKING_SOURCE = `
#include "skinnedavatartattoobaking.fx"

float4 AvatarTattooBakingTapPS( SkinVSOutput input ) : SV_Target0
{
    float4 color = float4( 0.0, 0.0, 0.0, 0.0 );
    float2 coordinate = float2( 0.0, 0.0 );
    if( TattooYawPitchRoll.w >= 0.0 )
    {
        AvatarTattooProjection projection = ProjectTattoo( input.worldPosition, input.normal, input.texCoord.xy );
        color = projection.color;
        coordinate = TattooYawPitchRoll.w == 1.0 ? projection.coordinate : saturate( 1.0 - projection.coordinate );
    }
    color.a = lerp( color.a, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r, CutMaskInfluence );
    return float4( float3( coordinate, 0.0 ) * color.rgb, color.a );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarTattooBakingTapPS();
    }
}
`;

// Our mask baking effect; its Tap is its Main.
const MASK_SOURCE = `
#include "skinnedavatartattoomaskbaking.fx"

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarTattooBakingVS();
        PixelShader = compile ps_5_0 AvatarTattooMaskBakingPS();
    }
}
`;

/**
 * Our picking effect, plus a technique whose pixel stage writes what Main writes, but the coordinate the derivative is
 * taken of, times 100 and back by 0.01, clamped, in place of each derivative.
 *
 * @param {string} entry "skinnedavatartattoopickingddu" or "skinnedavatartattoopickingddv".
 * @returns {string} The tap effect.
 */
function pickingSource(entry)
{
    return `
#include "${entry}.fx"

float4 AvatarTattooPickingTapPS( SkinVSOutput input ) : SV_Target0
{
    float4 result = float4( 0.0, 0.0, 1.0, 1.0 );
    if( TattooYawPitchRoll.w >= 0.0 )
    {
        AvatarTattooProjection projection = ProjectTattoo( input.worldPosition, input.normal, input.texCoord.xy );
#ifdef AVATAR_TATTOO_DDV
        float coordinate = projection.coordinate.y * 100.0;
#else
        float coordinate = projection.coordinate.x * 100.0;
#endif
        result.xy = saturate( float2( coordinate, coordinate ) * 0.01 );
        bool infiniteLayer = ( asuint( TattooPickingLayer ) & 0x7fffffff ) == 0x7f800000;
        result.z = infiniteLayer || projection.color.a < 0.009999999776482582 ? 1.0 : TattooPickingLayer * 0.03125;
        result.w = projection.color.a > 0.0 ? 1.0 : 0.0;
    }
    result.w = lerp( result.w, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r, CutMaskInfluence );
    if( result.w < 0.25099998712539673 )
    {
        discard;
    }
    return result;
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarTattooPickingTapPS();
    }
}
`;
}

/**
 * The shipped baking Main pixel stage, reading the coordinate in place of TattooTextureMap's colour, alpha 1: the
 * cylinder's and the plane's reads.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapCoordinate(pixel)
{
    const reads = [ ...pixel.matchAll(/textureSample\(t2, s1, (vec2<f32>\([^()]*\))\)/gu) ];
    assert.equal(reads.length, 2, "the two tattoo map reads");
    let tapped = pixel;
    for (let i = 0; i < reads.length; i++) tapped = tapped.replace(reads[i][0], `vec4<f32>(${reads[i][1]}, 0.0, 1.0)`);
    return tapped;
}

/**
 * The shipped picking Main pixel stage, writing the coordinate times 100 back by 0.01 in place of each coarse
 * derivative of it: the cylinder's two and the plane's two.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapDerivatives(pixel)
{
    const derivatives = [ ...pixel.matchAll(/dpd[xy]Coarse\((value\d+)\)/gu) ];
    assert.equal(derivatives.length, 4, "the four derivatives");
    return pixel.replace(/dpd[xy]Coarse\((value\d+)\)/gu, "($1 * 0.01)");
}

/**
 * The mask baking's shipped Main pixel stage, untapped.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The same stage.
 */
function untapped(pixel)
{
    return pixel;
}

/**
 * Reads, translates and compiles one entry through the harness, keeping its pipelines: the harness holds one entry's
 * at a time.
 *
 * @param {string} entry The entry's name.
 * @param {string} source Our tap effect.
 * @param {(pixel: string) => string} tapShipped The shipped tap.
 * @returns {Promise<{ skip: string|false, shipped?: Map, ours?: Map, pipelines?: object }>} The entry.
 */
async function load(entry, source, tapShipped)
{
    const r = await setup({ shipped: `${ROOT}${entry}.sm_depth`, path: `/custom/interior/interior-avatar-${entry}-space-tap.fx`, source, tapShipped, lit: "Main", material: {}, shippedTextures: [], makeMaps: null });
    if (r.skip) return r;
    return { skip: false, shipped: r.shipped, ours: r.ours, pipelines: { ...r.pipelines } };
}

const baking = await load("skinnedavatartattoobaking", BAKING_SOURCE, tapCoordinate);
const skip = baking.skip;
const mask = skip ? null : await load("skinnedavatartattoomaskbaking", MASK_SOURCE, untapped);
const ddu = skip ? null : await load("skinnedavatartattoopickingddu", pickingSource("skinnedavatartattoopickingddu"), tapDerivatives);
const ddv = skip ? null : await load("skinnedavatartattoopickingddv", pickingSource("skinnedavatartattoopickingddv"), tapDerivatives);
const device = skip ? null : await getDevice();
const measured = [];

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

/**
 * The maps: TattooTextureMap random, of ones, or of one colour with an alpha; for picking, random with its alpha 0,
 * 0.005 or above 0.35; TattooTextureMask's alpha random; CutMaskMap random.
 *
 * @param {number} seed The hash seed.
 * @param {string|number} [map] "random", "ones", "picking", or the alpha of a map of one colour.
 * @returns {Object<string, GPUTextureView>} The texture views by name.
 */
function makeMaps(seed, map = "random")
{
    const r = (x, y, k) => hash(x, y, seed + k);
    let tattoo;
    if (typeof map === "number") tattoo = () => [ 0.6, 0.4, 0.2, map ];
    else if (map === "ones") tattoo = () => [ 1, 1, 1, 1 ];
    else if (map === "picking")
    {
        tattoo = (x, y) =>
        {
            const a = r(x, y, 4);
            return [ r(x, y, 1), r(x, y, 2), r(x, y, 3), a < 0.2 ? 0 : a < 0.35 ? 0.005 : a ];
        };
    }
    else tattoo = (x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 0.1 + 0.9 * r(x, y, 4) ];
    return {
        TattooTextureMap: rgba(tattoo),
        TattooTextureMask: rgba((x, y) => [ r(x, y, 5), r(x, y, 6), r(x, y, 7), r(x, y, 8) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 9), 0, 0, 1 ])
    };
}

const POSITION = [ 0.1, 0.2, -0.1, 0.3 ];

// The overlay test's cylinder: turned by yaw, pitch and roll, radius 0.5, height 1.2; the image turned 37 degrees,
// offset, stretched.
const CYLINDER = {
    TattooPosition: POSITION,
    TattooOptions: [ 37, 0, 0.15, 0.1 ],
    TattooDimensions: [ 0.5, 1.2, 0 ],
    TattooYawPitchRoll: [ 0.3, -0.5, 0.8, 1 ],
    TattooAspectRatio: [ 1.3 ],
    CutMaskInfluence: [ 0 ],
    TattooPickingLayer: [ 5 ]
};

// The overlay test's plane: along a turned axis, faded from cos( 1.2 ) by twice N.axis; the image turned and offset.
const PLANE = {
    TattooPosition: POSITION,
    TattooOptions: [ 37, 0, 0.05, -0.1 ],
    TattooDimensions: [ 1.2, 2, 0 ],
    TattooYawPitchRoll: [ 0.3, 0.8, -0.5, 0 ],
    TattooAspectRatio: [ 1 ],
    CutMaskInfluence: [ 0 ],
    TattooPickingLayer: [ 5 ]
};

/**
 * A shape with TattooPosition.w set: the image scaled down, so its coordinate changes by less per pixel.
 *
 * @param {object} shape CYLINDER or PLANE.
 * @param {number} w TattooPosition.w.
 * @param {number[]} [center] TattooPosition.xyz.
 * @returns {object} The material.
 */
function scaled(shape, w, center = POSITION)
{
    return { ...shape, TattooPosition: [ center[0], center[1], center[2], w ] };
}

/**
 * Records whose world positions are spread within 0.7 of TattooPosition along each axis, their normals leaning toward
 * a direction; texture coordinates at each texel's centre in xy and zw.
 *
 * @param {number} seed The seed.
 * @param {number[]} toward The direction normals lean to.
 * @returns {Float32Array} The records.
 */
function tattooRecords(seed, toward)
{
    const records = makeRecords(seed, toward);
    for (let p = 0; p < W * H; p++)
    {
        const x = p % W, y = Math.floor(p / W);
        for (let k = 0; k < 3; k++) records[p * 32 + 24 + k] = Math.fround(POSITION[k] + 1.4 * (hash(x, y, seed + 60 + k) - 0.5));
    }
    return records;
}

/**
 * A case.
 *
 * @param {number} seed The seed.
 * @param {object} material The material.
 * @param {string|number} [map] The tattoo map, as makeMaps takes it.
 * @returns {{ material: object, maps: object, records: Float32Array }} The case.
 */
function tattooCase(seed, material, map = "random")
{
    return { material, maps: makeMaps(seed, map), records: tattooRecords(seed, [ 0.3, 0.8, -0.5 ]) };
}

/**
 * The shipped side's pixel resources: the material in cb0, t0 to t2 the cut mask, the texture mask and the tattoo map.
 *
 * @param {object} t The shipped Main technique.
 * @param {object} c The case.
 * @returns {object} The resources by name.
 */
function shippedBound(t, c)
{
    return { "pixel:cb0": uniformBuffer(localConstants(t, t.pixel, c.material)), t0: c.maps.CutMaskMap, t1: c.maps.TattooTextureMask, t2: c.maps.TattooTextureMap };
}

/**
 * Our side's pixel resources; c.ours overrides our material.
 *
 * @param {object} t One of our techniques.
 * @param {object} c The case.
 * @returns {object} The resources by name.
 */
function oursBound(t, c)
{
    return { "pixel:cb0": uniformBuffer(localConstants(t, t.pixel, { ...c.material, ...c.ours })), ...c.maps };
}

/**
 * Compares two targets, all four channels, over the pixels both keep; x and y also on their own, where picking writes
 * its derivatives.
 *
 * @param {Float32Array} a The first target.
 * @param {Float32Array} b The second target.
 * @returns {{ kept: number, covOnlyOne: number, nonFinite: number, maxAbs: number, over: number, maxAbsZW: number,
 *   overZW: number, overPixelsXY: number, maxAbsXY: number }} The comparison: channels over 1e-5 relative plus 1e-6
 *   counted, over all four and over z and w; the pixels whose x or y is over, and the largest x or y difference.
 */
function compare(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, over: 0, maxAbsZW: 0, overZW: 0, overPixelsXY: 0, maxAbsXY: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const keptA = a[p * 4] !== SENTINEL, keptB = b[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
        r.kept++;
        let overXY = false;
        for (let k = 0; k < 4; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y);
            const over = d > 1e-5 * Math.max(Math.abs(x), Math.abs(y)) + 1e-6;
            r.maxAbs = Math.max(r.maxAbs, d);
            if (over) r.over++;
            if (k >= 2)
            {
                r.maxAbsZW = Math.max(r.maxAbsZW, d);
                if (over) r.overZW++;
            }
            else
            {
                r.maxAbsXY = Math.max(r.maxAbsXY, d);
                if (over) overXY = true;
            }
        }
        if (overXY) r.overPixelsXY++;
    }
    return r;
}

/**
 * The largest coordinate difference of two coordinate taps over the pixels both keep, and the kept pixels; the other
 * channels to 1e-6.
 *
 * @param {Float32Array} a The first tap.
 * @param {Float32Array} b The second tap.
 * @param {number} channels The coordinate channels, from x.
 * @returns {{ kept: number, covOnlyOne: number, coordinate: number, rest: number }} The comparison.
 */
function compareCoordinates(a, b, channels)
{
    const r = { kept: 0, covOnlyOne: 0, coordinate: 0, rest: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const keptA = a[p * 4] !== SENTINEL, keptB = b[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
        r.kept++;
        for (let k = 0; k < 4; k++)
        {
            const d = Math.abs(a[p * 4 + k] - b[p * 4 + k]);
            if (k < channels) r.coordinate = Math.max(r.coordinate, d);
            else r.rest = Math.max(r.rest, d);
        }
    }
    return r;
}

/**
 * The x and y channels of a picking output's kept pixels that are strictly between 0 and 1: where a derivative is
 * taken and not clamped.
 *
 * @param {Float32Array} a The output.
 * @returns {number} The channels.
 */
function unclamped(a)
{
    let n = 0;
    for (let p = 0; p < W * H; p++)
    {
        if (a[p * 4] === SENTINEL) continue;
        for (let k = 0; k < 2; k++) if (a[p * 4 + k] > 0 && a[p * 4 + k] < 1) n++;
    }
    return n;
}

/**
 * Draws a case through an entry's shipped Main (or tapped Main) and our technique of the same name, one point per
 * pixel.
 *
 * @param {object} e The entry.
 * @param {string} kind "Main" or "Tap".
 * @param {object} c The case.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawRecords(e, kind, c)
{
    const [ a ] = await draw(e.pipelines[`shipped${kind}`], shippedBound(e.shipped.get("Main"), c), { records: c.records });
    const [ b ] = await draw(e.pipelines[`ours${kind}`], oursBound(e.ours.get(kind), c), { records: c.records });
    return { all: compare(a, b), a, b };
}

// ---------------------------------------------------------------- two triangles, varyings linear in the pixel
// Per vertex: the clip position, the texture coordinates, the normal and the world position, 12 floats.
const SCREEN_LAYOUT = [ { arrayStride: 48, attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x2" }, { shaderLocation: 1, offset: 8, format: "float32x4" },
    { shaderLocation: 2, offset: 24, format: "float32x3" }, { shaderLocation: 3, offset: 36, format: "float32x3" } ] } ];

const SCREEN_IN = "struct In { @location(0) clip: vec2<f32>, @location(1) uv: vec4<f32>, @location(2) n: vec3<f32>, @location(3) p: vec3<f32> };";

// The shipped pixel stages read TEXCOORD0 (texture coordinates), TEXCOORD1 (normal) and TEXCOORD5 (world position) at
// locations 1, 2 and 6.
const SHIPPED_SCREEN_VS = `${SCREEN_IN}
struct Out { @builtin(position) pos: vec4<f32>, @location(1) o1: vec4<f32>, @location(2) o2: vec4<f32>, @location(6) o6: vec4<f32> };
@vertex fn main(v: In) -> Out
{
    var o: Out;
    o.pos = vec4<f32>(v.clip, 0.5, 1.0);
    o.o1 = v.uv;
    o.o2 = vec4<f32>(v.n, 0.0);
    o.o6 = vec4<f32>(v.p, 0.0);
    return o;
}`;

/**
 * The two-triangle vertex stage for one of our pixel stages: texture coordinates, normal and world position from the
 * vertex, every other varying it reads 0.
 *
 * @param {string} pixel Our pixel WGSL.
 * @returns {string} The vertex WGSL.
 */
function oursScreenVS(pixel)
{
    const stageIn = /struct cjs__StageInData_p\d{4}\s*\{([^}]*)\}/u.exec(pixel)[1];
    const members = [ ...stageIn.matchAll(/@location\((\d+)\) cjs__(\w+?)_p\d{4} : (vec[34])<f32>,/gu) ];
    const from = { texCoord: "v.uv", normal: "v.n", worldPosition: "v.p" };
    const fields = members.map(([ , location, name, type ]) => `@location(${location}) ${name}: ${type}<f32>`).join(", ");
    const writes = members.map(([ , , name, type ]) => `o.${name} = ${from[name] ?? `${type}<f32>()`};`).join("\n    ");
    return `${SCREEN_IN}
struct Out { @builtin(position) pos: vec4<f32>, ${fields} };
@vertex fn main(v: In) -> Out
{
    var o: Out;
    o.pos = vec4<f32>(v.clip, 0.5, 1.0);
    ${writes}
    return o;
}`;
}

/**
 * Two triangles covering the target whose texture coordinates are the pixel over the target's size, in xy and zw, and
 * whose normal and world position change linearly across it: at pixel q, base + q.x * dx + q.y * dy.
 *
 * @param {{ p: number[][], n: number[][] }} plane The world position's and normal's base, dx and dy.
 * @returns {{ vertexBuffer: GPUBuffer, vertexCount: number }} The geometry.
 */
function screenGeometry(plane)
{
    const at = (v, qx, qy) => [ 0, 1, 2 ].map(k => v[0][k] + qx * v[1][k] + qy * v[2][k]);
    const corner = (cx, cy) =>
    {
        const qx = (cx + 1) / 2 * W, qy = (1 - cy) / 2 * H;
        return [ cx, cy, qx / W, qy / H, qx / W, qy / H, ...at(plane.n, qx, qy), ...at(plane.p, qx, qy) ];
    };
    const data = new Float32Array([ ...corner(-1, -1), ...corner(1, -1), ...corner(1, 1), ...corner(-1, -1), ...corner(1, 1), ...corner(-1, 1) ]);
    const vertexBuffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vertexBuffer, 0, data);
    return { vertexBuffer, vertexCount: 6 };
}

/**
 * The world position and normal across the target: centred on a point, about 0.02 apart from pixel to pixel along
 * turned directions; the normal leaning to the plane's axis.
 *
 * @param {number[]} center The world position at the target's centre.
 * @returns {{ p: number[][], n: number[][] }} The bases and gradients.
 */
function screenPlane(center)
{
    const dx = [ 0.018, 0.006, -0.008 ], dy = [ -0.005, 0.017, 0.009 ];
    const p0 = [ 0, 1, 2 ].map(k => center[k] - W / 2 * dx[k] - H / 2 * dy[k]);
    return { p: [ p0, dx, dy ], n: [ [ 0.3, 0.8, -0.5 ], [ 0.004, -0.002, 0.003 ], [ -0.003, 0.001, 0.005 ] ] };
}

/**
 * Draws a case through an entry's shipped and our Main pixel stages on the two triangles.
 *
 * @param {object} e The entry.
 * @param {object} c The case, with its geometry.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawScreen(e, c)
{
    const s = e.shipped.get("Main"), o = e.ours.get("Main");
    e.screen ??= {
        shipped: await pipeline(SHIPPED_SCREEN_VS, s.pixel, { buffers: SCREEN_LAYOUT }),
        ours: await pipeline(oursScreenVS(o.pixel), o.pixel, { buffers: SCREEN_LAYOUT })
    };
    const [ a ] = await draw(e.screen.shipped, shippedBound(s, c), c.geometry);
    const [ b ] = await draw(e.screen.ours, oursBound(o, c), c.geometry);
    return { all: compare(a, b), a, b };
}

// ---------------------------------------------------------------- the skinned grid through both real Main passes
const UV_TRANSFORM = [ 0.1, -0.2, 1.3, 0.9 ];
const scene = skip ? null : sceneRegisters();
const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));
const lastJoints = skip ? null : Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
const grid = skip ? null : makeGrid();
const GRID_GEOMETRY = skip ? null : { vertexBuffer: grid.buffer, vertexCount: grid.count };

/**
 * A technique's vertex stage as localConstants takes a stage.
 *
 * @param {object} t The technique.
 * @returns {{ constants: object[], defaults: Uint8Array }} The vertex constants and defaults.
 */
const vertexStage = t => ({ constants: t.vertexConstants.constants, defaults: t.vertexConstants.defaults });

/**
 * The shipped vertex resources: TransformUV0 and TattooVSUVTransform where it has it, the scene and the joints.
 *
 * @param {object} t The shipped Main technique.
 * @param {number[]} transform TattooVSUVTransform.
 * @returns {object} The resources by name.
 */
function shippedVertexBound(t, transform)
{
    return {
        "vertex:cb0": uniformBuffer(localConstants(vertexStage(t), t.vertex, { TransformUV0: UV_TRANSFORM, TattooVSUVTransform: transform })),
        cb1: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })),
        cb3: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) }))
    };
}

/**
 * Our vertex resources, as the shipped side's.
 *
 * @param {object} t Our Main technique.
 * @param {number[]} transform TattooVSUVTransform.
 * @returns {object} The resources by name.
 */
function oursVertexBound(t, transform)
{
    return {
        "vertex:cb0": uniformBuffer(localConstants(vertexStage(t), t.vertex, { TransformUV0: UV_TRANSFORM, TattooVSUVTransform: transform })),
        cb1: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })),
        cb3: uniformBuffer(registers(427, { ...scene.joints, ...rows(scene.world, 207), ...lastJoints, ...rows(scene.world, 423) }))
    };
}

/**
 * Draws the grid through an entry's shipped and our Main passes, vertex and pixel.
 *
 * @param {object} e The entry.
 * @param {object} c The case: material, maps, TattooVSUVTransform, and c.oursTransform for ours where it differs.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawGrid(e, c)
{
    const s = e.shipped.get("Main"), o = e.ours.get("Main");
    e.grid ??= {
        shipped: await pipeline(s.vertex, s.pixel, { buffers: GRID_LAYOUT }),
        ours: await pipeline(o.vertex, o.pixel, { buffers: GRID_LAYOUT })
    };
    const pixelA = c.material ? shippedBound(s, c) : {};
    const pixelB = c.material ? oursBound(o, c) : {};
    const [ a ] = await draw(e.grid.shipped, { ...shippedVertexBound(s, c.transform), ...pixelA }, GRID_GEOMETRY);
    const [ b ] = await draw(e.grid.ours, { ...oursVertexBound(o, c.oursTransform ?? c.transform), ...pixelB }, GRID_GEOMETRY);
    return { all: compare(a, b), a, b };
}

// The TattooVSUVTransform values: none; moved and stretched, partly off the target; within it; mirrored in u.
const TRANSFORMS = [ [ 0, 0, 1, 1 ], [ -0.2, 0.1, 0.7, 1.2 ], [ 0.15, -0.3, 0.6, 0.5 ], [ -1.5, 0.25, -0.5, 0.8 ] ];

// The tattoo on the grid: about the grid's middle, TattooPosition.w 9 so the image coordinate changes by about 0.005 a
// pixel; the cylinder 0.8 wide and 2 high.
const GRID_CENTER = [ 0.05, 0, 0.1 ];
const GRID_PLANE = { ...scaled(PLANE, 9, GRID_CENTER), TattooYawPitchRoll: [ 0.2, 0.3, 1, 0 ] };
const GRID_CYLINDER = { ...scaled(CYLINDER, 9, GRID_CENTER), TattooDimensions: [ 0.8, 2, 0 ], TattooYawPitchRoll: [ 0.2, 0.3, 0.1, 1 ] };

// The cylinder's coordinate tolerance: the shipped atan approximation's 1.2e-5 radians over 2 pi, times the aspect
// ratio, with room for the float rounding of the frame and the rotation.
const ATAN_TOLERANCE = 1.2e-5 / (2 * Math.PI) * 1.3 + 2e-6;

// ---------------------------------------------------------------- baking
test("baking, the coordinate: our cylinder's and plane's image coordinates match the shipped baking stage's, the cylinder within the shipped atan approximation's error", { skip }, async () =>
{
    const results = [];
    for (const [ name, shape ] of [ [ "cylinder", CYLINDER ], [ "plane", PLANE ] ])
    {
        for (const options of [ [ 37, 0 ], [ 37, 12 ], [ 180, 5 ] ])
        {
            const material = { ...shape, TattooOptions: [ options[0], options[1], shape.TattooOptions[2], shape.TattooOptions[3] ] };
            const { a, b } = await drawRecords(baking, "Tap", tattooCase(101, material, "ones"));
            const r = compareCoordinates(a, b, 3);
            results.push([ `${name}, options ${options.join(" ")}`, name, r ]);
            measured.push([ `baking coordinate, ${name}, options ${options.join(" ")}`, 101, r ]);
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, name, r ] = results[i];
        assert.equal(r.covOnlyOne, 0, label);
        assert.equal(r.kept, W * H, `${label}: ${r.kept} pixels`);
        assert.ok(r.coordinate <= (name === "cylinder" ? ATAN_TOLERANCE : 2e-6), `${label}: coordinate off by ${r.coordinate}`);
        assert.ok(r.rest <= 1e-6, `${label}: alpha off by ${r.rest}`);
    }
});

test("baking, the whole pixel output, planar on a random map and cylindrical on a map of one colour: the mask off and on, CutMaskInfluence 0, 0.4 and 1, nothing projected; every pixel written, the same colour and alpha to 1e-5", { skip }, async () =>
{
    const results = [];
    for (const [ name, shape, map ] of [ [ "plane", PLANE, "random" ], [ "cylinder", CYLINDER, 0.8 ], [ "nothing", { ...CYLINDER, TattooYawPitchRoll: [ 0.3, -0.5, 0.8, -1 ] }, "random" ] ])
    {
        for (const masked of [ 0, 1 ])
        {
            for (const influence of [ 0, 0.4, 1 ])
            {
                const material = { ...shape, TattooDimensions: [ shape.TattooDimensions[0], shape.TattooDimensions[1], masked ], CutMaskInfluence: [ influence ] };
                const { all } = await drawRecords(baking, "Main", tattooCase(202, material, map));                const label = `${name}, mask ${masked}, influence ${influence}`;
                results.push([ label, all ]);
                measured.push([ `baking output, ${label}`, 202, all ]);
            }
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, r ] = results[i];
        assert.equal(r.covOnlyOne, 0, label);
        assert.equal(r.nonFinite, 0, label);
        assert.equal(r.kept, W * H, `${label}: ${r.kept} pixels`);
        assert.equal(r.over, 0, `${label}: largest difference ${r.maxAbs}`);
    }
});

test("baking on a skinned grid through both real Main passes: at each TattooVSUVTransform the same pixels are covered, at the texture coordinate that maps back to the pixel, with the same texture coordinate, world position and normal, and the same output on the plane and the cylinder", { skip }, async () =>
{
    const s = baking.shipped.get("Main"), o = baking.ours.get("Main");
    for (let t = 0; t < TRANSFORMS.length; t++)
    {
        const transform = TRANSFORMS[t];
        // The rasterizer snaps vertex positions to 1/256 of a pixel, which moves the interpolated coordinate by up to
        // 1/256 of a pixel's step in it.
        const placeU = 1 / (256 * W * Math.abs(transform[2])), placeV = 1 / (256 * H * Math.abs(transform[3]));
        let worst = 0, coverageMismatch = 0, covered = 0, worstPlace = 0;
        for (const names of [ [ "uv", "n" ], [ "p", "uv" ] ])
        {
            const a = await draw(await pipeline(s.vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedVertexBound(s, transform), GRID_GEOMETRY);
            const b = await draw(await pipeline(o.vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursVertexBound(o, transform), GRID_GEOMETRY);
            for (let target = 0; target < 2; target++)
            {
                const width = names[target] === "uv" ? 4 : 3;
                for (let p = 0; p < W * H; p++)
                {
                    const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                    if (coveredA !== coveredB) { coverageMismatch++; continue; }
                    if (!coveredA) continue;
                    for (let k = 0; k < width; k++) worst = Math.max(worst, Math.abs(a[target][p * 4 + k] - b[target][p * 4 + k]) / Math.max(1, Math.abs(a[target][p * 4 + k])));
                    if (names[target] !== "uv") continue;
                    covered++;
                    // The pixel's centre in clip space, back through TattooVSUVTransform: the texture coordinate there.
                    const x = p % W + 0.5, y = Math.floor(p / W) + 0.5;
                    const u = ((x / W * 2 - 1) + 1) / (2 * transform[2]) - transform[0];
                    const v = transform[1] - ((1 - y / H * 2) - 1) / (2 * transform[3]);
                    // In units of the snapping bound: at most 1.
                    worstPlace = Math.max(worstPlace, Math.abs(a[target][p * 4] - u) / placeU, Math.abs(a[target][p * 4 + 1] - v) / placeV, Math.abs(b[target][p * 4] - u) / placeU, Math.abs(b[target][p * 4 + 1] - v) / placeV);
                }
            }
        }
        measured.push([ `baking grid varyings, transform ${transform.join(" ")}`, 0, { worst, coverageMismatch, covered, worstPlace } ]);
        assert.equal(coverageMismatch, 0, `transform ${transform.join(" ")}`);
        assert.ok(covered > 300, `transform ${transform.join(" ")}: ${covered} pixels`);
        assert.ok(worst < 2e-6, `transform ${transform.join(" ")}: varyings differ by ${worst}`);
        assert.ok(worstPlace <= 1, `transform ${transform.join(" ")}: the texture coordinate is ${worstPlace} snapping steps from the pixel's`);
        for (const [ name, shape ] of [ [ "plane", GRID_PLANE ], [ "cylinder", GRID_CYLINDER ] ])
        {
            const { all } = await drawGrid(baking, { transform, material: { ...shape, CutMaskInfluence: [ 0.4 ] }, maps: makeMaps(303, 0.8) });
            measured.push([ `baking grid output, ${name}, transform ${transform.join(" ")}`, 303, all ]);
            assert.equal(all.covOnlyOne, 0, `${name}, transform ${transform.join(" ")}`);
            assert.equal(all.nonFinite, 0, `${name}, transform ${transform.join(" ")}`);
            assert.equal(all.over, 0, `${name}, transform ${transform.join(" ")}: largest difference ${all.maxAbs}`);
            assert.ok(all.kept > 300, `${name}, transform ${transform.join(" ")}: ${all.kept} pixels`);
        }
    }
});

// ---------------------------------------------------------------- mask baking
test("mask baking: white over the pixels the shipped stage covers, on the grid at each TattooVSUVTransform and at one point per pixel", { skip }, async () =>
{
    for (let t = 0; t < TRANSFORMS.length; t++)
    {
        const { all, a } = await drawGrid(mask, { transform: TRANSFORMS[t] });
        let white = 0;
        for (let p = 0; p < W * H; p++) if (a[p * 4] === 1 && a[p * 4 + 1] === 1 && a[p * 4 + 2] === 1 && a[p * 4 + 3] === 1) white++;
        measured.push([ `mask grid, transform ${TRANSFORMS[t].join(" ")}`, 0, { ...all, white } ]);
        assert.equal(all.covOnlyOne, 0);
        assert.equal(all.over, 0);
        assert.equal(white, all.kept);
        assert.ok(all.kept > 300, `${all.kept} pixels`);
    }
    const records = tattooRecords(404, [ 0.3, 0.8, -0.5 ]);
    const [ a ] = await draw(mask.pipelines.shippedMain, {}, { records });
    const [ b ] = await draw(mask.pipelines.oursMain, {}, { records });
    const all = compare(a, b);
    measured.push([ "mask points", 404, all ]);
    assert.equal(all.kept, W * H);
    assert.equal(all.over, 0);
    assert.equal(a[0], 1);
});

// ---------------------------------------------------------------- picking
const ENTRIES = skip ? [] : [ [ "ddu", ddu ], [ "ddv", ddv ] ];
const LAYERS = [ 5, Infinity, -Infinity ];

test("picking, the coordinate the derivative is taken of: ours matches the shipped stage's, u for ddu and v for ddv, the cylinder within the shipped atan approximation's error; z and w to 1e-6", { skip }, async () =>
{
    const results = [];
    for (let i = 0; i < ENTRIES.length; i++)
    {
        const [ label, e ] = ENTRIES[i];
        for (const [ name, shape, map ] of [ [ "cylinder", CYLINDER, 0.8 ], [ "plane", PLANE, "picking" ] ])
        {
            for (const options of [ [ 37, 0 ], [ 37, 12 ], [ 180, 5 ] ])
            {
                const material = { ...shape, TattooOptions: [ options[0], options[1], shape.TattooOptions[2], shape.TattooOptions[3] ] };
                const { a, b } = await drawRecords(e, "Tap", tattooCase(101, material, map));
                const r = compareCoordinates(a, b, 2);
                results.push([ `${label}, ${name}, options ${options.join(" ")}`, name, r ]);
                measured.push([ `picking coordinate, ${label}, ${name}, options ${options.join(" ")}`, 101, r ]);
            }
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, name, r ] = results[i];
        assert.equal(r.covOnlyOne, 0, label);
        assert.ok(r.kept > 300 && r.kept < W * H - 300, `${label}: ${r.kept} pixels`);
        assert.ok(r.coordinate <= (name === "cylinder" ? ATAN_TOLERANCE : 2e-6), `${label}: coordinate off by ${r.coordinate}`);
        assert.ok(r.rest <= 1e-6, `${label}: z or w off by ${r.rest}`);
    }
});

test("picking at one point per pixel, z, w and the discard: planar on a map whose alpha is 0, 0.005 or above 0.35, cylindrical at alpha 0.8, 0.005 and 0, nothing projected; TattooPickingLayer 5, +inf and -inf; CutMaskInfluence 0, 0.4 and 1; the same pixels kept and the same output to 1e-5", { skip }, async () =>
{
    const results = [];
    const shapes = [
        [ "plane", PLANE, "picking" ], [ "cylinder 0.8", CYLINDER, 0.8 ], [ "cylinder 0.005", CYLINDER, 0.005 ], [ "cylinder 0", CYLINDER, 0 ],
        [ "nothing", { ...CYLINDER, TattooYawPitchRoll: [ 0.3, -0.5, 0.8, -1 ] }, 0.8 ]
    ];
    for (let i = 0; i < ENTRIES.length; i++)
    {
        const [ label, e ] = ENTRIES[i];
        for (const [ name, shape, map ] of shapes)
        {
            for (const layer of LAYERS)
            {
                for (const influence of [ 0, 0.4, 1 ])
                {
                    const material = { ...shape, TattooDimensions: [ shape.TattooDimensions[0], shape.TattooDimensions[1], name === "plane" ? 1 : 0 ], TattooPickingLayer: [ layer ], CutMaskInfluence: [ influence ] };
                    const { all, a } = await drawRecords(e, "Main", tattooCase(505, material, map));
                    let layered = 0;
                    for (let p = 0; p < W * H; p++) if (a[p * 4] !== SENTINEL && a[p * 4 + 2] === Math.fround(5 * 0.03125)) layered++;
                    const caseLabel = `${label}, ${name}, layer ${layer}, influence ${influence}`;
                    results.push([ caseLabel, name, layer, influence, all, layered ]);
                    measured.push([ `picking points, ${caseLabel}`, 505, { ...all, layered } ]);
                }
            }
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, name, layer, influence, r, layered ] = results[i];
        assert.equal(r.covOnlyOne, 0, label);
        assert.equal(r.nonFinite, 0, label);
        assert.equal(r.over, 0, `${label}: largest difference ${r.maxAbs}`);
        if (name === "cylinder 0" && influence === 0) assert.equal(r.kept, 0, `${label}: alpha 0 discards every pixel`);
        else if (name !== "cylinder 0" || influence === 1) assert.ok(r.kept > 300, `${label}: ${r.kept} pixels`);
        if (Number.isFinite(layer) && (name === "plane" || name === "cylinder 0.8")) assert.ok(layered > 100, `${label}: ${layered} pixels at layer / 32`);
        else assert.equal(layered, 0, `${label}: ${layered} pixels at layer / 32`);
    }
});

/**
 * Asserts a picking comparison: the same pixels kept, z and w to 1e-5, then x and y, the derivatives, within what the
 * coordinate's own tolerance allows them. Each is the coordinate times 100 differenced across a pixel quad, so a
 * coordinate off by e on each side of the quad moves it by up to 200 e: two ulp on the plane, and on the cylinder the
 * shipped atan approximation the coordinate test bounds.
 *
 * @param {string} label The case.
 * @param {object} r The comparison.
 * @param {number} coordinateTolerance The coordinate's tolerance for this shape.
 */
function assertPicking(label, r, coordinateTolerance)
{
    assert.equal(r.covOnlyOne, 0, label);
    assert.equal(r.nonFinite, 0, label);
    assert.ok(r.kept > 300, `${label}: ${r.kept} pixels`);
    assert.equal(r.overZW, 0, `${label}: z or w off by ${r.maxAbsZW}`);
    assert.ok(r.maxAbsXY <= 200 * coordinateTolerance, `${label}: the derivatives off by up to ${r.maxAbsXY}, at ${r.overPixelsXY} of ${r.kept} pixels over 1e-5`);
}

test("picking derivatives on two triangles whose world position changes linearly across the target: ddu and ddv, planar and cylindrical, the image turned 37 and 217 degrees, CutMaskInfluence 0 and 0.4; the same pixels kept, z and w to 1e-5, the derivatives within 200 times the coordinate tolerance", { skip }, async () =>
{
    const results = [];
    const geometry = screenGeometry(screenPlane(POSITION));
    for (let i = 0; i < ENTRIES.length; i++)
    {
        const [ label, e ] = ENTRIES[i];
        for (const [ name, shape, map ] of [ [ "plane", scaled(PLANE, 3), "picking" ], [ "cylinder", scaled(CYLINDER, 3), 0.8 ] ])
        {
            let inside = 0;
            for (const turn of [ 37, 217 ])
            {
                for (const influence of [ 0, 0.4 ])
                {
                    const material = { ...shape, TattooOptions: [ turn, 0, shape.TattooOptions[2], shape.TattooOptions[3] ], CutMaskInfluence: [ influence ] };
                    const { all, a } = await drawScreen(e, { material, maps: makeMaps(606, map), geometry });
                    const channels = unclamped(a);
                    inside += channels;
                    const caseLabel = `${label}, ${name}, turn ${turn}, influence ${influence}`;
                    results.push([ caseLabel, all, name === "cylinder" ? ATAN_TOLERANCE : 2e-6 ]);
                    measured.push([ `picking triangles, ${caseLabel}`, 606, { ...all, unclamped: channels } ]);
                }
            }
            assert.ok(inside > 400, `${label}, ${name}: ${inside} derivatives between 0 and 1`);
        }
    }
    for (let i = 0; i < results.length; i++) assertPicking(results[i][0], results[i][1], results[i][2]);
});

test("picking on a skinned grid through both real Main passes: ddu and ddv, planar and cylindrical; the same pixels kept, z and w to 1e-5, the derivatives within 200 times the coordinate tolerance", { skip }, async () =>
{
    const results = [];
    for (let i = 0; i < ENTRIES.length; i++)
    {
        const [ label, e ] = ENTRIES[i];
        for (const [ name, shape ] of [ [ "plane", GRID_PLANE ], [ "cylinder", GRID_CYLINDER ] ])
        {
            const { all, a } = await drawGrid(e, { transform: TRANSFORMS[0], material: { ...shape, CutMaskInfluence: [ 0.4 ] }, maps: makeMaps(707, 0.8) });
            const inside = unclamped(a);
            const caseLabel = `${label}, ${name}`;
            results.push([ caseLabel, all, inside, name === "cylinder" ? ATAN_TOLERANCE : 2e-6 ]);
            measured.push([ `picking grid, ${caseLabel}`, 707, { ...all, unclamped: inside } ]);
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, r, inside, tolerance ] = results[i];
        // The grid's u changes fastest around the cylinder, so most of its ddu clamps to 1 (77 of 980 pixels
        // between); the triangle cases above hold the cylinder's ddu in range.
        assert.ok(inside > 50, `${label}: ${inside} derivatives between 0 and 1`);
        assertPicking(label, r, tolerance);
    }
});

// ---------------------------------------------------------------- negative controls
test("negative controls: our ddv against the shipped ddu, our layer, cut-mask influence, TattooPosition.w or TattooVSUVTransform changed differ from the shipped stage", { skip }, async () =>
{
    const geometry = screenGeometry(screenPlane(POSITION));
    const screen = { material: { ...scaled(PLANE, 3), CutMaskInfluence: [ 0 ] }, maps: makeMaps(808, "picking"), geometry };
    const points = tattooCase(808, { ...PLANE, CutMaskInfluence: [ 0.4 ] }, "picking");
    const shippedDdu = (await drawScreen(ddu, screen)).a;
    const oursDdv = (await drawScreen(ddv, screen)).b;
    const controls = [
        [ "ddv for ddu", { all: compare(shippedDdu, oursDdv) } ],
        [ "layer", await drawRecords(ddu, "Main", { ...points, ours: { TattooPickingLayer: [ 6 ] } }) ],
        [ "influence", await drawRecords(ddv, "Main", { ...points, ours: { CutMaskInfluence: [ 0.6 ] } }) ],
        [ "position scale", await drawScreen(ddu, { ...screen, ours: { TattooPosition: [ 0.1, 0.2, -0.1, 4 ] } }) ],
        [ "baking influence", await drawRecords(baking, "Main", { ...tattooCase(808, { ...PLANE, CutMaskInfluence: [ 0.4 ] }), ours: { CutMaskInfluence: [ 0.5 ] } }) ],
        [ "baking transform", await drawGrid(baking, { transform: TRANSFORMS[2], oursTransform: [ 0.2, -0.3, 0.6, 0.5 ], material: GRID_PLANE, maps: makeMaps(808, 0.8) }) ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, drawn ] = controls[i];
        const r = drawn.all;
        measured.push([ name, 808, r ]);
        assert.ok(r.covOnlyOne > 20 || r.over > 100, `${name}: ${r.covOnlyOne} pixels kept on one side, ${r.over} channels over`);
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
