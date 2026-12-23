// Tr2Material.js loads first in a fresh process. It binds its constants to Carbon's
// CONSTANT_BUFFER_FOR_EFFECT_PARAMETERS (Tr2RenderContextEnum.h:406; Tr2Material.cpp:264), not a renderer constant:
// importing Tr2Renderer.js reached Tr2Blitter.js and Tr2Effect.js, which extends Tr2Material, before it was defined.
// This import must stay this file's first.
import { Tr2Material } from "../../npm/dist/trinity/shader/Tr2Material.js";
import test from "node:test";
import assert from "node:assert/strict";
import { CONSTANT_BUFFER_FOR_EFFECT_PARAMETERS } from "../../npm/dist/trinityal/consts/index.js";

test("Tr2Material loads first and makes an instance", () =>
{
  assert.equal(typeof Tr2Material, "function");
  assert.ok(new Tr2Material());
  assert.equal(CONSTANT_BUFFER_FOR_EFFECT_PARAMETERS, 0);
});
