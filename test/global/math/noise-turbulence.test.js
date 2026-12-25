import assert from "node:assert/strict";
import { test } from "node:test";
import { noise } from "../../../npm/dist/global/math/noise.js";
import { random } from "../../../npm/dist/global/math/random.js";

// Pins noise.turbulence's output bits over a spread of positions, so a rewrite of the Noise4D lerp chain
// (Tr2ParticleTurbulenceForce.cpp:55-123) cannot drift. The lookup draws from the CRT stream at the first call,
// so the stream is seeded just before it.
test("turbulence output is pinned bit for bit", () =>
{
    random.crtSrand(1);
    const out = new Float32Array(3), bits = new Uint32Array(out.buffer);
    let hash = 0x811c9dc5;
    for (let i = 0; i < 4096; i++)
    {
        out.fill(0);
        noise.turbulence(out, (i * 7919 % 4001) / 50 - 40, (i * 104729 % 3989) / 50 - 40,
            (i * 1299709 % 3967) / 50 - 40, i / 64, 0.5);
        for (let k = 0; k < 3; k++) hash = Math.imul(hash ^ bits[k], 16777619) >>> 0;
    }
    assert.equal(hash.toString(16), "becb2ff7");
});
