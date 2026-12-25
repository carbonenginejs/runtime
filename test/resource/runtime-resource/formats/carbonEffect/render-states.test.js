import test from "node:test";
import assert from "node:assert/strict";

import { emitRenderState } from "../../../../../src/resource/formats/carbonEffect/core/render-states.js";

test("a float render state reads its value's bits as a float32", () =>
{
    // RS_DEPTHBIAS (195) holding the bits of 1.0f, RS_SLOPESCALEDEPTHBIAS (175) those of -0.5f.
    assert.equal(emitRenderState({ key: 195, value: 0x3f800000 }).valueFloat, 1);
    assert.equal(emitRenderState({ key: 175, value: 0xbf000000 }).valueFloat, -0.5);
    assert.equal(emitRenderState({ key: 195, value: 0x3f800000 }).name, "RS_DEPTHBIAS");
});
