import assert from "node:assert/strict";
import test from "node:test";

import { Tr2RenderContextALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { ALResult } from "../../../npm/dist/trinityal/index.js";
import { Tr2TextureArray } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { Tr2LightProfileRes } from "../../../npm/dist/resource/index.js";
import { CjsIESFormat } from "../../../npm/dist/resource/formats/ies/index.js";
import { FakeWebgl2 } from "./fakeWebgl2.js";

// The light-profile array on WebGL2: Carbon's one 2D texture of `arraySize`
// slices with every mip (Tr2TextureArray.cpp:146-199) is a TEXTURE_2D_ARRAY
// with immutable storage, and its target is what a texture unit binds
// (Tr2RenderContextALWebgl2._ApplyTextureUnits), so a translated
// `sampler2DArray LightProfileArray` reads it.

/** The enums the array texture path reads that the shared fake does not define. Arbitrary, distinct values. */
const ARRAY_ENUMS = {
    TEXTURE_2D_ARRAY: 0xA101, TEXTURE_3D: 0xA102, TEXTURE_CUBE_MAP: 0xA103,
    TEXTURE_BINDING_2D_ARRAY: 0xA104, TEXTURE_BINDING_3D: 0xA105, TEXTURE_BINDING_CUBE_MAP: 0xA106,
    R16F: 0xA107, HALF_FLOAT: 0xA108
};

/** A baked profile as Carbon's bitmap: 1024x1 R16_FLOAT with the full 11-level chain. */
function profileBitmap(peak)
{
    const numbers = [ 1, 100, 1, 2, 1, 1, 1, 0.2, 0.3, 0.4, 1, 0, 60, 0, 180, 0, peak, 0 ];
    const bytes = new TextEncoder().encode(`IESNA:LM-63-1995\nTILT=NONE\n${numbers.join(" ")}\n`);
    return Tr2LightProfileRes.bitmapFromBake(CjsIESFormat.read(bytes, { emit: "lightProfile" }));
}

test("the profile array is a TEXTURE_2D_ARRAY of sixteen R16F slices and eleven levels, uploaded slice by mip", () =>
{
    const { gl, calls } = FakeWebgl2();
    Object.assign(gl, ARRAY_ENUMS);
    const al = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(al.CreateDevice({ mode: { width: 4, height: 4 } }), ALResult.S_OK);

    const context = Tr2RenderContext_GetMainThreadRenderContext();
    context.SetRenderContextAL(al);
    try
    {
        const array = new Tr2TextureArray();
        assert.equal(array.AddElement(profileBitmap(500)).IsValid(), true);
        array._OnPrepareResources();

        const texture = array.GetTexture();
        assert.ok(texture, "the device tick made the texture");
        assert.equal(texture.TrinityALImpl_GetObject().GetTarget(), gl.TEXTURE_2D_ARRAY, "the target a texture unit binds");

        const storage = calls.filter(call => call[0] === "texStorage3D");
        assert.deepEqual(storage.at(-1), [ "texStorage3D", gl.TEXTURE_2D_ARRAY, 11, gl.R16F, 1024, 1, 16 ]);

        // Every slice is uploaded, the unused ones with the filler (Tr2TextureArray.cpp:185-191).
        const uploads = calls.filter(call => call[0] === "texSubImage3D");
        assert.equal(uploads.length, 16 * 11);
        assert.deepEqual(uploads.slice(0, 2).map(call => [ call[1], call[2], call[5] ]), [ [ gl.TEXTURE_2D_ARRAY, 0, 0 ], [ gl.TEXTURE_2D_ARRAY, 1, 0 ] ], "slice 0's mips first");
    }
    finally
    {
        context.SetRenderContextAL(null);
        al.Destroy();
    }
});
