// The V5 space tattoo overlay (custom/interior/skinnedavatartattoobrdf.fx, AvatarTattoo.fxh) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoobrdf.sm_depth, translated to WGSL by the format
// reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped stage reads no light: it projects TattooTextureMap from TattooPosition onto the skin, cylindrically
// (TattooYawPitchRoll.w 1) or planar (any other w of 0 or more), turns and mirrors the image (RotateTattoo), cuts it by
// TattooTextureMask's alpha where TattooDimensions.z is 1 or more, takes the cut mask in by CutMaskInfluence, discards
// where that alpha is 0 or less, and writes the colour times 1 / 0.65 and the alpha times 0.65. Ours writes the same,
// so the whole output is compared, untapped, on both sides.
// - The image coordinate: a tap on each side writes the coordinate the map is read at in place of the map, against a
//   map of ones, so the projection itself is compared without a nearest texel flipping at a boundary. Our cylinder's
//   angle is atan2( z, x ); the shipped stage computes it with a polynomial approximation, about 1.2e-5 radians off,
//   which moves the coordinate by up to 1.2e-5 / ( 2 pi ) times the aspect ratio: the tolerance allows that.
// - The whole output: planar on a random map (no atan, so both sides land on the same texel); cylindrical on a map of
//   one colour, for the atan's error; the mask on and off, CutMaskInfluence 0, 0.4 and 1, and TattooYawPitchRoll.w
//   below 0 (nothing projected, the cut mask alone).
// - RotateTattoo: TattooOptions.x 37 degrees and 180; TattooOptions.y 0, 5, 10 and 12 (each mirroring).
// - Every pixel's world position, normal, texture coordinate and cut-mask coordinate come from one storage record, the
//   positions spread about TattooPosition so the cylinder takes some pixels and not others.
// - The cut mask at ( 0, 0 ): through the real vertex stages, on a skinned grid, our Main writes the shipped Main's
//   texture coordinate, normal and world position, with 0 in TEXCOORD0.zw, where the cut mask is read.
// - Negative controls change one input of ours and must differ.
// Not compared: Picking (the shipped space V5 Picking's, its own test's); the blend and depth states.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, hash, texture, makeRecords, setup,
    draw, pipeline, uniformBuffer, registers, shippedResources, oursResources,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoobrdf.sm_depth";

// Our effect, plus a technique whose pixel stage writes what Main writes, but the coordinate the tattoo map is read at
// in place of its colour.
const SOURCE = `
#include "skinnedavatartattoobrdf.fx"

float4 AvatarTattooTapPS( SkinVSOutput input ) : SV_Target0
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
    if( !( color.a > 0.0 ) )
    {
        discard;
    }
    return float4( float3( coordinate, 0.0 ) * color.rgb, color.a ) * float4( 1.5384615659713745, 1.5384615659713745, 1.5384615659713745, 0.6499999761581421 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarTattooTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, reading the coordinate in place of TattooTextureMap's colour, alpha 1: the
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
 * The maps: TattooTextureMap random, of ones, or of one colour; TattooTextureMask's alpha random; CutMaskMap random.
 *
 * @param {number} seed The hash seed.
 * @param {string} [map] "random", "ones" or "colour".
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed, map = "random")
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const tattoo = map === "ones" ? () => [ 1, 1, 1, 1 ] : map === "colour" ? () => [ 0.6, 0.4, 0.2, 0.8 ] : (x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 0.1 + 0.9 * r(x, y, 4) ];
    const maps = {
        TattooTextureMap: rgba(tattoo),
        TattooTextureMask: rgba((x, y) => [ r(x, y, 5), r(x, y, 6), r(x, y, 7), r(x, y, 8) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 9), 0, 0, 1 ])
    };
    return { maps, nanNormal: [] };
}

const POSITION = [ 0.1, 0.2, -0.1, 0.3 ];

// The cylinder: turned by yaw, pitch and roll, radius 0.5, height 1.2; the image turned 37 degrees, offset, stretched.
const CYLINDER = {
    TattooPosition: POSITION,
    TattooOptions: [ 37, 0, 0.15, 0.1 ],
    TattooDimensions: [ 0.5, 1.2, 0 ],
    TattooYawPitchRoll: [ 0.3, -0.5, 0.8, 1 ],
    TattooAspectRatio: [ 1.3 ],
    CutMaskInfluence: [ 0 ]
};

// The plane: along a turned axis, faded from cos( 1.2 ) by twice N.axis; the image turned and offset.
const PLANE = {
    TattooPosition: POSITION,
    TattooOptions: [ 37, 0, 0.05, -0.1 ],
    TattooDimensions: [ 1.2, 2, 0 ],
    TattooYawPitchRoll: [ 0.3, 0.8, -0.5, 0 ],
    TattooAspectRatio: [ 1 ],
    CutMaskInfluence: [ 0 ]
};

// The shipped Main pixel stage's textures, t0 to t2.
const SHIPPED_TEXTURES = [ "CutMaskMap", "TattooTextureMask", "TattooTextureMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-tattoo-space-tap.fx", source: SOURCE, tapShipped: tapCoordinate, lit: "Main", material: CYLINDER, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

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
 * @param {object} material The material over CYLINDER.
 * @param {string} [map] The tattoo map, as makeMaps takes it.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function tattooCase(seed, material, map = "random")
{
    return { light: { position: [ 0, 0, 1 ], distance: 1 }, cull: 1, material, maps: makeMaps(seed, map).maps, records: tattooRecords(seed, [ 0.3, 0.8, -0.5 ]) };
}

/**
 * Compares two targets, all four channels, over the pixels both keep.
 *
 * @param {Float32Array} a The first target.
 * @param {Float32Array} b The second target.
 * @returns {{ kept: number, covOnlyOne: number, nonFinite: number, maxAbs: number, over: number }} The comparison:
 *   channels over 1e-5 relative plus 1e-6 counted.
 */
function compare(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, over: 0 };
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
            const d = Math.abs(x - y);
            r.maxAbs = Math.max(r.maxAbs, d);
            if (d > 1e-5 * Math.max(Math.abs(x), Math.abs(y)) + 1e-6) r.over++;
        }
    }
    return r;
}

/**
 * Draws a case through the shipped Main and ours, untapped.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawMain(c)
{
    const [ a ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ b ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * Draws a case through both coordinate taps, against a map of ones.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both outputs.
 */
async function drawTap(c)
{
    const [ a ] = await draw(pipelines.shippedTap, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
    return { all: compare(a, b), a, b };
}

// The cylinder's coordinate tolerance, written times 1 / 0.65: the atan's 1.2e-5 radians over 2 pi, times the aspect
// ratio, with room for the float rounding of the frame and the rotation.
const ATAN_TOLERANCE = 1.2e-5 / (2 * Math.PI) * 1.3 * 1.5384615659713745 + 2e-6;

/**
 * The largest coordinate difference of two coordinate taps over the pixels both keep, and the kept pixels.
 *
 * @param {Float32Array} a The first tap.
 * @param {Float32Array} b The second tap.
 * @returns {{ kept: number, covOnlyOne: number, coordinate: number, alpha: number }} The comparison.
 */
function compareCoordinates(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, coordinate: 0, alpha: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const keptA = a[p * 4] !== SENTINEL, keptB = b[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
        r.kept++;
        for (let k = 0; k < 3; k++) r.coordinate = Math.max(r.coordinate, Math.abs(a[p * 4 + k] - b[p * 4 + k]));
        r.alpha = Math.max(r.alpha, Math.abs(a[p * 4 + 3] - b[p * 4 + 3]));
    }
    return r;
}

// ---------------------------------------------------------------- tests
test("the coordinate: our cylinder's and plane's image coordinates match the shipped stage's, the cylinder within the shipped atan approximation's error, at every TattooOptions.y mirroring and two turns", { skip }, async () =>
{
    const results = [];
    for (const [ name, shape ] of [ [ "cylinder", CYLINDER ], [ "plane", PLANE ] ])
    {
        for (const options of [ [ 37, 0 ], [ 37, 5 ], [ 37, 10 ], [ 37, 12 ], [ 180, 0 ] ])
        {
            const material = { ...shape, TattooOptions: [ options[0], options[1], shape.TattooOptions[2], shape.TattooOptions[3] ] };
            const { a, b } = await drawTap(tattooCase(101, material, "ones"));
            const r = compareCoordinates(a, b);
            results.push([ name, options, r ]);
            measured.push([ `coordinate, ${name}, options ${options.join(" ")}`, 101, r ]);
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ name, options, r ] = results[i];
        const label = `${name}, options ${options.join(" ")}`;
        assert.equal(r.covOnlyOne, 0, label);
        assert.ok(r.kept > 300 && r.kept < W * H - 300, `${label}: ${r.kept} pixels`);
        assert.ok(r.coordinate <= (name === "cylinder" ? ATAN_TOLERANCE : 2e-6), `${label}: coordinate off by ${r.coordinate}`);
        assert.ok(r.alpha <= 1e-6, `${label}: alpha off by ${r.alpha}`);
    }
});

test("the whole output, planar on a random map and cylindrical on a map of one colour: the mask off and on, CutMaskInfluence 0, 0.4 and 1, the same pixels kept and the same colour and alpha to 1e-5", { skip }, async () =>
{
    const results = [];
    for (const [ name, shape, map ] of [ [ "plane", PLANE, "random" ], [ "cylinder", CYLINDER, "colour" ] ])
    {
        for (const mask of [ 0, 1 ])
        {
            for (const influence of [ 0, 0.4, 1 ])
            {
                const material = { ...shape, TattooDimensions: [ shape.TattooDimensions[0], shape.TattooDimensions[1], mask ], CutMaskInfluence: [ influence ] };
                const { all } = await drawMain(tattooCase(202, material, map));
                const label = `${name}, mask ${mask}, influence ${influence}`;
                results.push([ label, influence, all ]);
                measured.push([ `output, ${label}`, 202, all ]);
            }
        }
    }
    for (let i = 0; i < results.length; i++)
    {
        const [ label, influence, r ] = results[i];
        assert.equal(r.covOnlyOne, 0, label);
        assert.equal(r.nonFinite, 0, label);
        assert.equal(r.over, 0, `${label}: largest difference ${r.maxAbs}`);
        assert.ok(r.kept > 300, `${label}: ${r.kept} pixels`);
        if (influence === 1) assert.ok(r.kept > W * H * 0.9, `${label}: the cut mask keeps ${r.kept}`);
    }
});

test("nothing projected: TattooYawPitchRoll.w below 0 writes the cut mask's alpha alone, on both sides; at influence 0 every pixel is discarded", { skip }, async () =>
{
    const off = { ...CYLINDER, TattooYawPitchRoll: [ 0.3, -0.5, 0.8, -1 ] };
    const none = await drawMain(tattooCase(303, { ...off, CutMaskInfluence: [ 0 ] }));
    const cut = await drawMain(tattooCase(303, { ...off, CutMaskInfluence: [ 0.6 ] }));
    let black = 0;
    for (let p = 0; p < W * H; p++) if (cut.a[p * 4] === 0 && cut.a[p * 4 + 1] === 0 && cut.a[p * 4 + 2] === 0) black++;
    measured.push([ "nothing projected", 303, { none: none.all, cut: cut.all, black } ]);
    assert.equal(none.all.kept, 0);
    assert.equal(none.all.covOnlyOne, 0);
    assert.equal(cut.all.covOnlyOne, 0);
    assert.equal(cut.all.over, 0);
    assert.equal(black, cut.all.kept);
    assert.ok(cut.all.kept > W * H * 0.9);
});

test("the 1 / 0.65 scale: where the plane is drawn on a map of ones with the facing saturated, the colour is 1 / 0.65 and the alpha 0.65, on both sides", { skip }, async () =>
{
    // TattooDimensions.y 100 and x 0: the facing is saturate( 100 N.axis + 1 ), 1 wherever N.axis is 0 or more.
    const material = { ...PLANE, TattooDimensions: [ 0, 100, 0 ] };
    const { all, a, b } = await drawMain(tattooCase(404, material, "ones"));
    let full = 0;
    for (let p = 0; p < W * H; p++)
    {
        if (a[p * 4] === SENTINEL || a[p * 4 + 3] !== Math.fround(0.6499999761581421)) continue;
        full++;
        assert.deepEqual([ a[p * 4], a[p * 4 + 1], a[p * 4 + 2] ], [ Math.fround(1.5384615659713745), Math.fround(1.5384615659713745), Math.fround(1.5384615659713745) ]);
    }
    measured.push([ "scale", 404, { ...all, full } ]);
    assert.equal(all.over, 0);
    assert.equal(all.covOnlyOne, 0);
    assert.ok(full > 300, `${full} pixels at full alpha`);
    assert.ok(b.length > 0);
});

test("negative controls: our turn, mirroring, aspect ratio, position scale, cylinder radius or fade changed differ from the shipped stage", { skip }, async () =>
{
    const cylinder = tattooCase(505, CYLINDER, "ones");
    const plane = tattooCase(505, PLANE, "random");
    assert.equal((await drawTap(cylinder)).all.covOnlyOne, 0);
    const controls = [
        [ "turn", await drawTap({ ...cylinder, ours: { TattooOptions: [ 47, 0, 0.15, 0.1 ] } }), true ],
        [ "mirroring", await drawTap({ ...cylinder, ours: { TattooOptions: [ 37, 12, 0.15, 0.1 ] } }), true ],
        [ "aspect ratio", await drawTap({ ...cylinder, ours: { TattooAspectRatio: [ 1 ] } }), true ],
        [ "position scale", await drawMain({ ...plane, ours: { TattooPosition: [ 0.1, 0.2, -0.1, 0.6 ] } }), false ],
        [ "radius", await drawTap({ ...cylinder, ours: { TattooDimensions: [ 0.4, 1.2, 0 ] } }), true ],
        [ "fade", await drawMain({ ...plane, ours: { TattooDimensions: [ 0.6, 2, 0 ] } }), false ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, drawn ] = controls[i];
        const r = drawn.all;
        measured.push([ name, 505, r ]);
        assert.ok(r.covOnlyOne > 20 || r.over > 100, `${name}: ${r.covOnlyOne} pixels kept on one side, ${r.over} channels over`);
    }
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
test("our Main vertex stage gives the shipped Main's texture coordinate, normal and world position on a skinned grid, with 0 in TEXCOORD0.zw, where the cut mask is read", { skip }, async () =>
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const transform = [ 0.1, -0.2, 1.3, 0.9 ];
    const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));
    const shippedVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: transform })),
        cb1: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })),
        cb3: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) }))
    };
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
    const oursVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: transform })),
        cb1: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })),
        cb3: uniformBuffer(registers(427, { ...scene.joints, ...rows(scene.world, 207), ...lastJoints, ...rows(scene.world, 423) }))
    };
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };
    let worst = 0, coverageMismatch = 0, zw = 0;
    for (const names of [ [ "uv", "n" ], [ "p", "uv" ] ])
    {
        const a = await draw(await pipeline(shipped.get("Main").vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedVS, geometry);
        const b = await draw(await pipeline(ours.get("Main").vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursVS, geometry);
        for (let target = 0; target < 2; target++)
        {
            const width = names[target] === "uv" ? 4 : 3;
            for (let p = 0; p < W * H; p++)
            {
                const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                if (coveredA !== coveredB) { coverageMismatch++; continue; }
                if (!coveredA) continue;
                for (let k = 0; k < width; k++) worst = Math.max(worst, Math.abs(a[target][p * 4 + k] - b[target][p * 4 + k]) / Math.max(1, Math.abs(a[target][p * 4 + k])));
                if (names[target] === "uv")
                {
                    assert.deepEqual([ a[target][p * 4 + 2], a[target][p * 4 + 3], b[target][p * 4 + 2], b[target][p * 4 + 3] ], [ 0, 0, 0, 0 ]);
                    zw++;
                }
            }
        }
    }
    measured.push([ "varyings", 0, { worst, coverageMismatch, zw } ]);
    assert.ok(zw > 1000, `${zw} pixels' TEXCOORD0.zw compared`);
    assert.ok(worst < 2e-6, `varyings differ by ${worst}`);
    assert.equal(coverageMismatch, 0);
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
