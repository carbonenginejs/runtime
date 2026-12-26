// The V5 space fast eye (custom/interior/eyeshader_fast.fx and eyeshader_fast_dxt5n.fx, eyeshader.fx with
// AVATAR_EYE_FAST) against the shipped res:/graphics/effect.dx11/managed/interior/avatar/eyeshader_fast.sm_depth and
// eyeshader_fast_dxt5n.sm_depth, translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped fast stage lights by its interior lights alone, each white at full strength: its loop reads each
// light's position and nothing else, no colour, radius, falloff, cone or shadow. It adds the scene ambient times
// DiffuseMap and MaterialDiffuseColor, as it is (not raised to 2.2, as the full eye's is), and saturates the sum, then
// writes it; no power of 1 / 2.2, no parallax, caustic lobe or reflection. Ours reads DiffuseMap unparallaxed and drops
// the caustic and the reflection (EyeShaderSurface.fxh, eyeshader.fx), and lights by V5.
// - The colour compared is the sum the shipped stage saturates, against ours through GetEyeShaderSpaceColor in a test
//   technique. The shipped side's terms are isolated: one interior light, the scene ambient 0; or no light (count 0)
//   and the ambient alone. Ours: the sun of colour 1 along the light; or one local light in the opaque tile list, its
//   colour 1 over its V5 falloff and the sun's colour 0; or the ambient alone; or the sun and a tile light against
//   two shipped lights.
// - The diffuse and the lobe each on their own, and together, normals leaning toward the light and away from it.
// - No parallax: every record's texture coordinate sits 0.45 of a texel from its texel's centre, where our full eye's
//   parallax reads the next DiffuseMap texel at some pixels; the fast eye reads its own texel on both sides.
// - No caustic or reflection: EyeOptions.x and .w, EyeOptions2.y and the reflection cube change neither side.
// - Negative controls change one input of ours and must differ.
// - Coverage: no clip; the shipped Main, our Main and our Depth cover every pixel.
// - The shipped Main vertex stage is the full eye's, byte for byte, so the full eye's test covers ours.
// - _fast_dxt5n: its shipped stage differs from _fast's only in the normal fetch (alpha and green); ours against it on
//   the normal map with red and alpha exchanged.
// Not compared: the shipped light colour, attenuation and shadow (it reads none), the ambient's normal (the shipped
// ambient reads none), the environment map and SH, our sun scale and shadow, fog and the output.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, compileOurs, translateShipped,
    draw, pipeline, uniformBuffer, registers, shippedResources, oursResources, recordOursVS, characterObjectData
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/eyeshader_fast.sm_depth";
const SHIPPED_DXT5N = "res:/graphics/effect.dx11/managed/interior/avatar/eyeshader_fast_dxt5n.sm_depth";
const SHIPPED_FULL = "res:/graphics/effect.dx11/managed/interior/avatar/eyeshader.sm_depth";

/**
 * Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
 *
 * @param {string} entry The entry to include.
 * @returns {string} The tap effect.
 */
const tapSource = entry => `
#include "${entry}"

float4 EyeShaderTapPS( SkinVSOutput input ) : SV_Target0
{
    EyeShaderSurface surface = GetEyeShaderSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetEyeShaderSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeShaderVS();
        PixelShader = compile ps_5_0 EyeShaderTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its saturate takes.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapSaturate(pixel)
{
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = clamp\((.*), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu) ];
    assert.equal(write.length, 1, "the saturated colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${write[0][1]};`);
}

/**
 * The per-pixel maps: NormalMap, SpecularMap and DiffuseMap random, every 37th normal (0.99, 0.99); and a cube of
 * random texels for ours (the shipped fast stage reads none).
 *
 * @param {number} seed The hash seed.
 * @param {{ swizzle?: boolean }} [options] Whether NormalMap has red and alpha exchanged, for the dxt5n fetch.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed, { swizzle = false } = {})
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const cube = new Float32Array(8 * 8 * 6 * 4);
    for (let i = 0; i < 8 * 8 * 6; i++) cube.set([ 0.05 + 0.95 * hash(i, 0, seed + 32), 0.05 + 0.95 * hash(i, 0, seed + 33), 0.05 + 0.95 * hash(i, 0, seed + 34), 1 ], i * 4);
    const normal = (x, y, p) => (p % 37 === 0 ? [ 0.99, 0.99, 0, 0.3 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 0.3 ]);
    const maps = {
        NormalMap: rgba((x, y, p) => { const t = normal(x, y, p); return swizzle ? [ t[3], t[1], t[2], t[0] ] : t; }),
        SpecularMap: rgba((x, y) => [ r(x, y, 21), r(x, y, 22), r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        EyeReflectionCube: texture("rgba32float", 8, 8, cube, 16, { layers: 6, dimension: "cube" })
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides: every term on, a specular power of 60 at most.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    EyeOptions: [ 0.5, 1, 1.1347, 2.0662 ],
    EyeOptions2: [ 60, 20, 3.6074, 0 ]
};

const DIFFUSE_ONLY = { EyeOptions: [ 0, 1, 0, 0 ] };
const SPECULAR_ONLY = { EyeOptions: [ 0, 0, 1.1347, 0 ] };

// The shipped Main pixel stage's textures, t0 to t2.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMap", "DiffuseMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-eyefast-space-tap.fx", source: tapSource("eyeshader_fast.fx"), tapShipped: tapSaturate, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// Our full eye's tap, for the parallax it has and the fast eye has not.
let full;
if (!skip)
{
    const tap = compileOurs("/custom/interior/interior-avatar-eyefast-full-tap.fx", tapSource("eyeshader.fx")).get("Tap");
    full = { technique: tap, pipeline: await pipeline(recordOursVS(tap.pixel), tap.pixel, { records: true }) };
}

// ---------------------------------------------------------------- lights
const RADIUS = 100;

/**
 * GetLocalLightFalloff (SpaceObjectLighting.fxh) in double precision.
 *
 * @param {number} distance The distance to the light.
 * @param {number} radius The light's radius.
 * @returns {number} The falloff.
 */
function falloff(distance, radius)
{
    const atRadius = 1 / (radius + 0.001);
    return Math.min(Math.max((1 / (distance + 0.001) - atRadius) / (1 / 0.001 - atRadius), 0), 1) / 0.001;
}

/**
 * The shipped side's per-frame and light blocks: the scene ambient, and lights at the given positions, their colours
 * and radii 0, which the fast loop does not read.
 *
 * @param {object} c The case.
 * @param {number[][]} positions The lights' positions.
 * @param {number[]} [ambient] The scene ambient.
 * @returns {object} cb2 and cb4.
 */
function shippedScene(c, positions, ambient = [ 0, 0, 0 ])
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = positions.length;
    for (let i = 0; i < positions.length; i++) lights.set([ ...positions[i], 0, 0, 0, 0, 0, 0, 0, 0, 0 ], (1 + 6 * i) * 4);
    return {
        cb2: uniformBuffer(registers(10, { 4: [ ...ambient, 0 ], 9: [ 0, 0, 0, c.cull ] })),
        cb4: uniformBuffer(lights)
    };
}

/**
 * Our side's light inputs: the sun along a direction with a colour, the ambient, and local lights in every tile's
 * opaque list, each at a position with a colour.
 *
 * @param {{ sun?: number[], sunColor?: number[], ambient?: number[], tiles?: { position: number[], color: number[] }[] }} lighting
 *   The lighting.
 * @returns {Promise<object>} cb2, cb4, LightBuffer and LightIndexBuffer.
 */
async function oursLights({ sun = [ 0, 0, 1 ], sunColor = [ 0, 0, 0 ], ambient = [ 0, 0, 0 ], tiles = [] })
{
    const device = await getDevice();
    const storage = data =>
    {
        const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, data);
        return buffer;
    };
    const lightData = new Float32Array(Math.max(1, tiles.length) * 12);
    for (let i = 0; i < tiles.length; i++)
    {
        lightData.set([ ...tiles[i].position, RADIUS, ...tiles[i].color ], i * 12);
        new Uint32Array(lightData.buffer)[i * 12 + 7] = 1 << 16;
    }
    const tileCount = Math.ceil(W / 16) * Math.ceil(H / 16);
    const HEADS = tileCount * 3;
    const index = new Uint32Array(HEADS + 2 * tiles.length + 4);
    for (let t = 0; t < tileCount && tiles.length; t++) index[t * 3] = HEADS;
    for (let i = 0; i < tiles.length; i++) index.set([ i, i + 1 < tiles.length ? HEADS + 2 * (i + 1) : 0 ], HEADS + 2 * i);
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...sun, 0 ], 13: [ ...sunColor, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        "pixel:cb4": characterObjectData({ ambient: [ ...ambient, 0 ] }),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

/**
 * A white tile light at a position: colour 1 over its falloff at the origin, so the light reaching the records is 1.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinLight} light The light.
 * @returns {{ position: number[], color: number[] }} The tile light.
 */
function whiteTile(light)
{
    const k = 1 / falloff(light.distance, RADIUS);
    return { position: light.position, color: [ k, k, k ] };
}

// ---------------------------------------------------------------- cases and comparisons
/**
 * The records moved 0.45 of a texel toward +u and +v.
 *
 * @param {Float32Array} records The records.
 * @returns {Float32Array} The moved records.
 */
function offsetRecords(records)
{
    const moved = records.slice();
    for (let p = 0; p < W * H; p++)
    {
        moved[p * 32 + 4] += 0.45 / W;
        moved[p * 32 + 5] += 0.45 / H;
    }
    return moved;
}

/**
 * A case: maps, offset records whose normals lean toward the light or away from it.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean }} [options] The options.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function eyeCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false } = {})
{
    const toward = direction(light).map(v => (behind ? -v : v));
    return { light, cull, material, maps: makeMaps(seed).maps, records: offsetRecords(makeRecords(seed, toward)) };
}

/**
 * Compares two colour targets over the pixels both cover.
 *
 * @param {Float32Array} a The first colour.
 * @param {Float32Array} b The second colour.
 * @returns {{ cases: number, covOnlyOne: number, nonFinite: number, maxAbs: number, maxRel: number, overSpecular: number,
 *   differing: number }} The comparison, with the pixels that differ at all.
 */
function compare(a, b)
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0, differing: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const coveredA = a[p * 4] !== SENTINEL, coveredB = b[p * 4] !== SENTINEL;
        if (coveredA !== coveredB) { r.covOnlyOne++; continue; }
        if (!coveredA) continue;
        r.cases++;
        let differs = false;
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 2e-4 * m + 1e-6) r.overSpecular++;
            if (d > 0) differs = true;
        }
        if (differs) r.differing++;
    }
    return r;
}

/**
 * Draws a case through the shipped tap, lit by lights at positions and an ambient, and our tap, lit as given.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {number[][]} positions The shipped lights' positions.
 * @param {object} lighting Our lighting, as oursLights takes it.
 * @param {number[]} [ambient] The shipped scene ambient.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both colours.
 */
async function drawCase(c, positions, lighting, ambient)
{
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, positions, ambient) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await oursLights(lighting) }, { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * The sun of colour 1 along the case's light, against the shipped light at its position.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both colours.
 */
const drawSun = c => drawCase(c, [ c.light.position ], { sun: direction(c.light), sunColor: [ 1, 1, 1 ] });

/**
 * Asserts a comparison covers every pixel and is within the specular tolerance.
 *
 * @param {string} name The case.
 * @param {object} r The comparison.
 */
function assertMatch(name, r)
{
    assert.equal(r.cases, W * H, name);
    assert.equal(r.covOnlyOne, 0, name);
    assert.equal(r.nonFinite, 0, name);
    assert.equal(r.overSpecular, 0, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
}

/**
 * The pixels with any colour.
 *
 * @param {Float32Array} target A colour target.
 * @returns {number} The pixels.
 */
function lit(target)
{
    let count = 0;
    for (let p = 0; p < W * H; p++) if (target[p * 4] > 0 || target[p * 4 + 1] > 0 || target[p * 4 + 2] > 0) count++;
    return count;
}

// ---------------------------------------------------------------- tests
test("the shipped fast stage's textures are the three material maps, with no cube, spot shadow or noise map; its vertex stage is the full eye's", { skip }, async () =>
{
    const resources = await clientResources();
    const fullShipped = translateShipped(await resources.Read(SHIPPED_FULL), SHIPPED_FULL);
    assert.equal(shipped.get("Main").vertex, fullShipped.get("Main").vertex);
    const textures = [ ...shipped.get("Main").pixel.matchAll(/var (t\d+): texture/gu) ].map(m => m[1]);
    assert.deepEqual(textures, [ "t0", "t1", "t2" ]);
    assert.deepEqual(shipped.get("Main").constants.map(k => k.name).sort(), Object.keys(MATERIAL).sort());
});

test("the sun of colour 1 against the shipped light: the diffuse, the lobe and both, in front and behind, within the specular tolerance", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        for (const [ term, material ] of [ [ "diffuse", DIFFUSE_ONLY ], [ "specular", SPECULAR_ONLY ], [ "both", {} ] ])
        {
            const { all, b } = await drawSun(eyeCase(seed, { light, cull, material, behind }));
            measured.push([ `sun, ${term}, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
            assertMatch(term, all);
            assert.ok(lit(b) > 200, `${term}: ${lit(b)} pixels lit`);
        }
    }
});

test("one local light in the opaque tile list, its colour 1 over its falloff, against the shipped light, in front and behind", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 303, LIGHTS[0], 1, false ], [ 404, LIGHTS[1], -1, true ] ])
    {
        const c = eyeCase(seed, { light, cull, behind });
        const { all, b } = await drawCase(c, [ light.position ], { tiles: [ whiteTile(light) ] });
        measured.push([ `local light, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
        assertMatch("local light", all);
        assert.ok(lit(b) > 200);
    }
});

test("two lights: our sun and a tile light against the shipped stage's two lights, summed before its saturate", { skip }, async () =>
{
    const c = eyeCase(505, { light: LIGHTS[0], cull: 1 });
    const { all } = await drawCase(c, [ LIGHTS[0].position, LIGHTS[1].position ], { sun: direction(LIGHTS[0]), sunColor: [ 1, 1, 1 ], tiles: [ whiteTile(LIGHTS[1]) ] });
    measured.push([ "two lights", 505, all ]);
    assertMatch("two lights", all);
});

test("the ambient alone: the shipped scene ambient as it is against our AmbientColor of the same value, times DiffuseMap and MaterialDiffuseColor", { skip }, async () =>
{
    const ambient = [ 0.6, 0.45, 0.3 ];
    const c = eyeCase(606, { light: LIGHTS[0], cull: 1 });
    const { all, b } = await drawCase(c, [], { ambient }, ambient);
    measured.push([ "ambient", 606, { ...all, lit: lit(b) } ]);
    assertMatch("ambient", all);
    assert.equal(lit(b), W * H);
    // Our MaterialDiffuseColor changed: the ambient moves.
    const tinted = await drawCase({ ...c, ours: { MaterialDiffuseColor: [ 0.5, 0.8, 0.9, 1 ] } }, [], { ambient }, ambient);
    measured.push([ "ambient, ours tinted", 606, tinted.all ]);
    assert.ok(tinted.all.maxRel > 1e-2 && tinted.all.overSpecular > 100);
});

test("no parallax: on records 0.45 of a texel off centre both sides read DiffuseMap at the pixel's own texel; our full eye's parallax reads the next texel at some pixels", { skip }, async () =>
{
    const c = eyeCase(707, { light: LIGHTS[0], cull: 1, material: DIFFUSE_ONLY });
    const { all, a, b } = await drawSun(c);
    // Ours on centred records: the same colour, bit for bit.
    const centred = { ...c, records: makeRecords(707, direction(LIGHTS[0])) };
    const [ bCentred ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), centred), ...await oursLights({ sun: direction(LIGHTS[0]), sunColor: [ 1, 1, 1 ] }) }, { records: centred.records });
    // Our full eye, diffuse alone, on the offset records.
    const [ parallaxed ] = await draw(full.pipeline, { ...oursResources(full.technique, c), ...await oursLights({ sun: direction(LIGHTS[0]), sunColor: [ 1, 1, 1 ] }) }, { records: c.records });
    const centredSame = compare(b, bCentred), fullMoved = compare(b, parallaxed);
    measured.push([ "parallax", 707, { all, centredSame, fullMoved } ]);
    assertMatch("offset", all);
    assert.equal(centredSame.maxAbs, 0);
    assert.ok(fullMoved.differing > 100 && fullMoved.differing < W * H, `${fullMoved.differing} pixels parallaxed`);
    assert.ok(a.length > 0);
});

test("no caustic or reflection: EyeOptions.x and .w, EyeOptions2.y and the reflection cube change neither side", { skip }, async () =>
{
    const c = eyeCase(808, { light: LIGHTS[0], cull: 1, material: { EyeOptions: [ 0, 1, 1.1347, 0 ], EyeOptions2: [ 60, 1, 3.6074, 0 ] } });
    const off = await drawSun(c);
    const on = await drawSun({ ...c, material: {}, maps: { ...c.maps, EyeReflectionCube: makeMaps(818).maps.EyeReflectionCube } });
    const shippedSame = compare(off.a, on.a), oursSame = compare(off.b, on.b);
    measured.push([ "caustic and reflection weights", 808, { off: off.all, on: on.all, shippedSame, oursSame } ]);
    assertMatch("off", off.all);
    assertMatch("on", on.all);
    assert.equal(shippedSame.maxAbs, 0);
    assert.equal(oursSame.maxAbs, 0);
});

test("negative controls: our diffuse normal scale, specular power, view mirrored or sun turned differ from the shipped stage", { skip }, async () =>
{
    const c = eyeCase(909, { light: LIGHTS[0], cull: 1 });
    assertMatch("control", (await drawSun(c)).all);
    const controls = [
        [ "scale", (await drawSun({ ...c, ours: { EyeOptions2: [ 60, 20, 1, 0 ] } })).all ],
        [ "power", (await drawSun({ ...c, ours: { EyeOptions2: [ 20, 20, 3.6074, 0 ] } })).all ],
        [ "mirrored", (await drawSun({ ...c, oursCull: -1 })).all ],
        [ "turned", (await drawCase(c, [ c.light.position ], { sun: direction(LIGHTS[1]), sunColor: [ 1, 1, 1 ] })).all ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, r ] = controls[i];
        measured.push([ name, 909, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("no clip: the shipped Main and our Main and Depth cover every pixel", { skip }, async () =>
{
    const c = eyeCase(1010);
    const covered = target =>
    {
        let count = 0;
        for (let p = 0; p < W * H; p++) if (target[p * 4] !== SENTINEL) count++;
        return count;
    };
    const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    const counts = { shippedMain: covered(shippedMain), oursMain: covered(oursMain), oursDepth: covered(oursDepth) };
    measured.push([ "coverage", 1010, counts ]);
    assert.deepEqual(Object.values(counts), [ W * H, W * H, W * H ]);
});

test("_fast_dxt5n: the shipped stage differs from _fast's only in the normal fetch; ours matches it on the normal map with red and alpha exchanged, and differs on the original", { skip }, async () =>
{
    const resources = await clientResources();
    const shippedDxt5n = translateShipped(await resources.Read(SHIPPED_DXT5N), SHIPPED_DXT5N);
    const left = shipped.get("Main").pixel.split("\n"), right = shippedDxt5n.get("Main").pixel.split("\n");
    assert.equal(left.length, right.length);
    const differing = [];
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) differing.push(right[i].trim());
    assert.equal(shipped.get("Main").vertex, shippedDxt5n.get("Main").vertex);
    assert.equal(differing.length, 2, differing.join("\n"));
    assert.ok(/textureSample\(t0, s0, .*\)\.yw;$/u.test(differing[0]), differing[0]);

    // Ours _fast_dxt5n, through setup, now on the dxt5n containers.
    const space = await setup({ shipped: SHIPPED_DXT5N, path: "/custom/interior/interior-avatar-eyefast-dxt5n-space-tap.fx", source: tapSource("eyeshader_fast_dxt5n.fx"), tapShipped: tapSaturate, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
    const results = {};
    for (const [ seed, light, cull, behind ] of [ [ 1111, LIGHTS[0], 1, false ], [ 1212, LIGHTS[1], -1, true ] ])
    {
        const toward = direction(light).map(v => (behind ? -v : v));
        const records = offsetRecords(makeRecords(seed, toward));
        const swizzled = { light, cull, material: {}, maps: makeMaps(seed, { swizzle: true }).maps, records };
        const original = { ...swizzled, maps: makeMaps(seed).maps };
        const bound = async c => ({ ...oursResources(space.ours.get("Tap"), c), ...await oursLights({ sun: direction(light), sunColor: [ 1, 1, 1 ] }) });
        const [ a ] = await draw(space.pipelines.shippedTap, { ...shippedResources(space.shipped.get("Main"), swizzled), ...shippedScene(swizzled, [ light.position ]) }, { records });
        const [ b ] = await draw(space.pipelines.oursTap, await bound(swizzled), { records });
        const [ d ] = await draw(space.pipelines.oursTap, await bound(original), { records });
        results[behind ? "behind" : "in front"] = { match: compare(a, b), control: compare(a, d) };
    }
    measured.push([ "_fast_dxt5n", 1111, { differing, ...results } ]);
    for (const [ name, r ] of Object.entries(results))
    {
        assertMatch(name, r.match);
        assert.ok(r.control.maxRel > 1e-2 && r.control.overSpecular > 100, `${name} control: ${r.control.maxRel}`);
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
