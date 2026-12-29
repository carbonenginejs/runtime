import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2EffectStateManager } from "../../npm/dist/trinity/shader/index.js";
import { programBytesKey } from "../../node_modules/@carbonenginejs/resources/src/shader/reflection/carbonRecordFields.js";

// registerShader takes the bytes' key that the effect read path works out (programBytesKey).
const registerShader = (type, bytes, ...rest) => Tr2EffectStateManager.registerShader(type, bytes, bytes ? programBytesKey(bytes) : "", ...rest);


const { RenderingMode } = Tr2EffectStateManager;

const VERTEX = 0;
const PIXEL = 1;

/** Builds a stage body from a byte list. */
function body(...bytes)
{
  return new Uint8Array(bytes);
}

/** Builds a pass-shaped object carrying authored render states. */
function pass(entries)
{
  return { renderStateValues: entries.map(([ state, value ]) => ({ state, value })) };
}

/** Isolates a test from registrations made by its neighbours. */
function reset()
{
  Tr2EffectStateManager.releaseDeviceResources();
}

test("the first registered shader is handle 0, not 1", () =>
{
  // Carbon returns the raw index and nothing is 1-based, so a consumer testing
  // a handle for truthiness would discard the first shader ever registered.
  reset();

  assert.equal(registerShader(VERTEX, body(1, 2, 3)), 0);
  assert.equal(registerShader(PIXEL, body(4, 5, 6)), 1);
});

test("identical bodies collapse to one handle", () =>
{
  reset();

  const first = registerShader(VERTEX, body(1, 2, 3));
  const second = registerShader(VERTEX, body(1, 2, 3));

  assert.equal(first, second);
  assert.equal(Tr2EffectStateManager.getShaderRecord(first).stageType, VERTEX);
});

test("the same body under a different stage type is a different shader", () =>
{
  reset();

  const vertex = registerShader(VERTEX, body(1, 2, 3));
  const pixel = registerShader(PIXEL, body(1, 2, 3));

  assert.notEqual(vertex, pixel);
});

test("bodies are compared by value, never by identity", () =>
{
  reset();

  const first = registerShader(VERTEX, body(9, 9, 9));
  const sameBytes = registerShader(VERTEX, body(9, 9, 9));
  const oneByteOff = registerShader(VERTEX, body(9, 9, 8));
  const shorter = registerShader(VERTEX, body(9, 9));

  assert.equal(first, sameBytes);
  assert.notEqual(first, oneByteOff);
  assert.notEqual(first, shorter);
});

test("only the sampler signature participates in shader dedupe", () =>
{
  // Carbon compares signature.samplers and nothing else, so two effects sharing
  // bytecode but declaring different registers collapse and the second
  // signature is discarded. Reproduced deliberately.
  reset();

  const samplers = new Map([ [ 0, { filter: "linear" } ] ]);
  const withRegisters = registerShader(
    VERTEX,
    body(7, 7),
    { samplers, registers: [ "a" ] }
  );
  const withOtherRegisters = registerShader(
    VERTEX,
    body(7, 7),
    { samplers, registers: [ "b", "c" ] }
  );
  const withOtherSamplers = registerShader(
    VERTEX,
    body(7, 7),
    { samplers: new Map([ [ 0, { filter: "point" } ] ]) }
  );

  assert.equal(withRegisters, withOtherRegisters);
  assert.notEqual(withRegisters, withOtherSamplers);
});

test("an absent body is refused rather than interned", () =>
{
  reset();

  assert.equal(registerShader(VERTEX, null), Tr2EffectStateManager.Unknown);
  assert.equal(registerShader(VERTEX, body()), Tr2EffectStateManager.Unknown);
});

test("a program is keyed on its exact ordered handle list", () =>
{
  reset();

  const vertex = registerShader(VERTEX, body(1));
  const pixel = registerShader(PIXEL, body(2));

  const program = Tr2EffectStateManager.registerShaderProgram([ vertex, pixel ]);

  assert.equal(Tr2EffectStateManager.registerShaderProgram([ vertex, pixel ]), program);
  // Order-sensitive: Carbon compares the vector elementwise.
  assert.notEqual(Tr2EffectStateManager.registerShaderProgram([ pixel, vertex ]), program);
  // Length-sensitive.
  assert.notEqual(Tr2EffectStateManager.registerShaderProgram([ vertex ]), program);
});

test("a program over an unregistered or sentinel handle is refused", () =>
{
  reset();

  const vertex = registerShader(VERTEX, body(1));

  assert.equal(
    Tr2EffectStateManager.registerShaderProgram([]),
    Tr2EffectStateManager.Unknown
  );
  assert.equal(
    Tr2EffectStateManager.registerShaderProgram([ vertex, 99 ]),
    Tr2EffectStateManager.Unknown
  );
  // The sentinel is caught by the same range check, not by a special case.
  assert.equal(
    Tr2EffectStateManager.registerShaderProgram([ Tr2EffectStateManager.Unknown ]),
    Tr2EffectStateManager.Unknown
  );
});

test("render-state handles start after the reserved built-in modes", () =>
{
  // Carbon seeds the table with RM_COUNT rendering-mode setups so handle i is
  // mode i. The slots are reserved here so those handles stay stable when the
  // mode state lists are ported.
  reset();

  const handle = Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 22, 1 ] ]));

  assert.equal(handle, Tr2EffectStateManager.RenderingMode.RM_COUNT);
});

test("an unauthored setup interns to RM_ANY at handle 0", () =>
{
  reset();

  assert.equal(Tr2EffectStateManager.registerRenderStateSetup(pass([])), 0);
});

test("render-state setups are keyed on authored pairs, order-independently", () =>
{
  reset();

  const left = Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 22, 1 ], [ 27, 1 ] ]));
  const right = Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 27, 1 ], [ 22, 1 ] ]));
  const different = Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 22, 2 ], [ 27, 1 ] ]));

  assert.equal(left, right);
  assert.notEqual(left, different);
});

test("a registered setup exposes its interpreted form", () =>
{
  reset();

  // RS_CULLMODE = 22, CULLMODE_NONE = 1.
  const handle = Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 22, 1 ] ]));

  assert.equal(Tr2EffectStateManager.getRenderStateSetup(handle).cull, "none");
});

test("a rendering mode IS a render-state handle, and carries Carbon's own list", () =>
{
  // The built-in slots are no longer reserved placeholders: Carbon's mode
  // setups occupy handles 0..RM_COUNT-1, so the enum value is the handle
  // (Tr2EffectStateManager.cpp:379-410).
  const opaque = Tr2EffectStateManager.getRenderStateSetup(RenderingMode.RM_OPAQUE);

  assert.equal(opaque.cull, "cw");
  assert.equal(opaque.depth.test, true);
  assert.equal(opaque.depth.write, true);
  assert.equal(opaque.depth.compare, "lessEqual");
  assert.equal(opaque.blend, null, "opaque does not blend");

  const additive = Tr2EffectStateManager.getRenderStateSetup(RenderingMode.RM_ALPHA_ADDITIVE);

  assert.equal(additive.cull, "none");
  assert.equal(additive.depth.write, false, "additive tests depth but never writes it");
  assert.equal(additive.colorWrite.alpha, false, "additive writes RGB only");

  const depthOnly = Tr2EffectStateManager.getRenderStateSetup(RenderingMode.RM_DEPTH_ONLY);

  assert.equal(depthOnly.depth.write, true);
  assert.equal(depthOnly.colorWrite.red, false, "depth-only writes no colour at all");
});

test("RM_ANY contributes nothing, which is its meaning", () =>
{
  // "The caller does not care", not "no state" - Carbon leaves whatever was
  // last applied in place.
  assert.deepEqual(Tr2EffectStateManager.getRenderStateSetup(RenderingMode.RM_ANY).Key().length > 0, true);
  assert.equal(Tr2EffectStateManager.resolveRenderStates(RenderingMode.RM_ANY), null);
});

test("a pass's states are merged OVER its rendering mode's, never instead of", () =>
{
  reset();

  // Carbon re-applies the mode's standard states before the pass's own, every
  // time (cpp:703-720). A pass that authors only a cull mode must still get the
  // mode's depth state, or the pipeline is missing most of its state.
  const handle = Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 22, 1 ] ]));
  const merged = Tr2EffectStateManager.resolveRenderStates(RenderingMode.RM_OPAQUE, handle);

  assert.equal(merged.cull, "none", "the pass overrides the mode");
  assert.equal(merged.depth.compare, "lessEqual", "and inherits everything it did not author");
  assert.equal(merged.depth.write, true);
});

test("vertex declarations delegate to the existing intern table", () =>
{
  const elements = [ { usage: 0, usageIndex: 0, type: "Float32", offset: 0 } ];

  const first = Tr2EffectStateManager.getVertexDeclarationHandle(elements);
  const again = Tr2EffectStateManager.getVertexDeclarationHandle(elements);

  assert.equal(first, again);
  assert.equal(typeof first, "number");
});

test("an out-of-range handle reads as null rather than throwing", () =>
{
  reset();

  assert.equal(Tr2EffectStateManager.getShaderRecord(0), null);
  assert.equal(Tr2EffectStateManager.getShaderProgramRecord(0), null);
  assert.equal(Tr2EffectStateManager.getShaderRecord(Tr2EffectStateManager.Unknown), null);
});

test("device loss clears the shader tables and truncates render states", () =>
{
  reset();

  registerShader(VERTEX, body(1));
  Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 22, 1 ] ]));

  Tr2EffectStateManager.releaseDeviceResources();

  assert.equal(Tr2EffectStateManager.getShaderRecord(0), null);
  // Carbon truncates back to the built-in modes rather than emptying, so the
  // next registration lands on RM_COUNT again.
  assert.equal(
    Tr2EffectStateManager.registerRenderStateSetup(pass([ [ 27, 1 ] ])),
    Tr2EffectStateManager.RenderingMode.RM_COUNT
  );
});

test("the two sentinels are distinct and are not minus one", () =>
{
  assert.equal(Tr2EffectStateManager.Unknown, 0xFFFFFFFF);
  assert.equal(Tr2EffectStateManager.NullDeclaration, 0xFFFFFFFE);
  assert.notEqual(Tr2EffectStateManager.Unknown, Tr2EffectStateManager.NullDeclaration);
});

/** A minimal reflected pass carrying two stages in an explicit file order. */
function stagedPass(vertexBytes, pixelBytes, stageOrder = [ VERTEX, PIXEL ])
{
  const stage = bytes => ({ exists: true, shader: 0xFFFFFFFF, signature: null, sourceProgram: { bytes } });
  const stageInputs = [];
  stageInputs[VERTEX] = stage(vertexBytes);
  stageInputs[PIXEL] = stage(pixelBytes);
  return { stageInputs, stageOrder, renderStateValues: [], shaderProgram: 0, renderStates: 0 };
}

/** A shader-shaped object over one technique. */
function shaderOver(passes)
{
  return { GetEffect: () => ({ techniques: [ { passes } ] }), ProcessEffect() {} };
}

test("stamping assigns stage, program and render-state handles to every pass", () =>
{
  reset();

  const pass = stagedPass(body(1, 1), body(2, 2));
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ pass ]));

  assert.equal(pass.stageInputs[VERTEX].shader, 0);
  assert.equal(pass.stageInputs[PIXEL].shader, 1);
  assert.equal(pass.shaderProgram, 0);
  assert.equal(pass.renderStates, 0);
  assert.notEqual(pass.stageInputs[VERTEX].shader, Tr2EffectStateManager.Unknown);
});

test("stamping is idempotent, so a rebuild does not grow the tables", () =>
{
  reset();

  const first = stagedPass(body(1, 1), body(2, 2));
  const second = stagedPass(body(1, 1), body(2, 2));

  Tr2EffectStateManager.registerShaderHandles(shaderOver([ first ]));
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ second ]));

  assert.equal(second.stageInputs[VERTEX].shader, first.stageInputs[VERTEX].shader);
  assert.equal(second.shaderProgram, first.shaderProgram);
});

test("a shader is stamped once until the tables are released", () =>
{
  reset();

  let processed = 0;
  const pass = stagedPass(body(1, 1), body(2, 2));
  const shader = { GetEffect: () => ({ techniques: [ { passes: [ pass ] } ] }), ProcessEffect() { processed += 1; } };

  Tr2EffectStateManager.registerShaderHandles(shader);
  pass.stageInputs[VERTEX].shader = 99;
  Tr2EffectStateManager.registerShaderHandles(shader);
  assert.equal(processed, 1);
  assert.equal(pass.stageInputs[VERTEX].shader, 99);

  reset();
  Tr2EffectStateManager.registerShaderHandles(shader);
  assert.equal(processed, 2);
  assert.equal(pass.stageInputs[VERTEX].shader, 0);
});

test("program members follow the pass's authored stage order, not stage type", () =>
{
  // The program key is order-sensitive and Carbon fills its array by position
  // while reading. Tr2Pass.stageOrder exists because that order is authored:
  // measured over the shipped corpus, some passes put geometry before pixel.
  reset();

  const forward = stagedPass(body(1), body(2), [ VERTEX, PIXEL ]);
  const reversed = stagedPass(body(1), body(2), [ PIXEL, VERTEX ]);

  Tr2EffectStateManager.registerShaderHandles(shaderOver([ forward ]));
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ reversed ]));

  assert.notEqual(forward.shaderProgram, reversed.shaderProgram);
  assert.deepEqual(
    Tr2EffectStateManager.getShaderProgramRecord(reversed.shaderProgram).shaderHandles,
    [ ...Tr2EffectStateManager.getShaderProgramRecord(forward.shaderProgram).shaderHandles ].reverse()
  );
});

test("a stage with no body leaves the pass without a program", () =>
{
  reset();

  const pass = stagedPass(null, body(2));
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ pass ]));

  // registerShader refuses the absent body, and the sentinel member then fails
  // the program's range check rather than interning a half-built program.
  assert.equal(pass.stageInputs[VERTEX].shader, Tr2EffectStateManager.Unknown);
  assert.equal(pass.shaderProgram, Tr2EffectStateManager.Unknown);
});

test("registration packs the shader's sort value from its handles", async () =>
{
  const { Tr2Shader } = await import("../../npm/dist/trinity/shader/Tr2Shader.js");
  reset();

  const shader = new Tr2Shader();
  shader.effect.techniques = [ { passes: [ stagedPass(body(3, 3), body(4, 4)) ] } ];

  Tr2EffectStateManager.registerShaderHandles(shader);

  const [ pass ] = shader.effect.techniques[0].passes;
  assert.equal(shader.sortValue, ((1 << 30) | (pass.stageInputs[PIXEL].shader << 20) | (pass.stageInputs[VERTEX].shader << 10) | pass.renderStates) >>> 0);
});

test("webgl2ProgramLinking: FIRST_USE links nothing at read; EFFECT_READ starts every program and reports refusals naming the effect", async t =>
{
  const { Tr2RenderContext_GetMainThreadRenderContext } = await import("../../npm/dist/trinity/core/index.js");
  const { Webgl2ProgramLinking } = await import("../../npm/dist/trinity/shader/webgl2ProgramLinking.js");
  const CcpLog = await import("../../npm/dist/global/logging/ccpLog.js");
  const esm = Tr2RenderContext_GetMainThreadRenderContext().GetEffectStateManager();
  const previous = Tr2EffectStateManager.webgl2ProgramLinking, getProgram = esm.GetShaderProgram;
  t.after(() =>
  {
    Tr2EffectStateManager.webgl2ProgramLinking = previous;
    esm.GetShaderProgram = getProgram;
    if (Tr2EffectStateManager._pendingLinkTimer !== null) clearTimeout(Tr2EffectStateManager._pendingLinkTimer);
    Tr2EffectStateManager._pendingLinkTimer = null;
    Tr2EffectStateManager._pendingLinks.length = 0;
  });
  reset();
  const asked = [];
  const linking = { valid: true, good: false };
  const linkingProgram = { IsValid: () => linking.valid, IsGood: () => linking.good };
  esm.GetShaderProgram = handle => { asked.push(handle); return handle === 1 ? null : linkingProgram; };

  assert.equal(Tr2EffectStateManager.webgl2ProgramLinking, Webgl2ProgramLinking.FIRST_USE, "the default");
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ stagedPass(body(1), body(2)) ]), "res:/first.fx");
  assert.deepEqual(asked, [], "FIRST_USE links at the first draw");

  Tr2EffectStateManager.webgl2ProgramLinking = Webgl2ProgramLinking.EFFECT_READ;
  const errors = CcpLog.GetLogCounter(CcpLog.LogType.LOGTYPE_ERR);
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ stagedPass(body(1), body(2)), stagedPass(body(3), body(4)) ]), "res:/second.fx");
  assert.deepEqual(asked, [ 0, 1 ], "every pass's program starts at read");
  assert.equal(CcpLog.GetLogCounter(CcpLog.LogType.LOGTYPE_ERR) - errors, 1, "a refusal known at read is reported at read");
  assert.match(CcpLog.GetLastErrorMessage(), /Effect 'res:\/second\.fx': a shader program was refused/u);
  assert.equal(Tr2EffectStateManager._pendingLinks.length, 1, "the program still linking is polled");

  Tr2EffectStateManager._PollPendingLinks();
  assert.equal(Tr2EffectStateManager._pendingLinks.length, 1, "still linking: nothing reported");
  linking.valid = false;
  Tr2EffectStateManager._PollPendingLinks();
  assert.equal(Tr2EffectStateManager._pendingLinks.length, 0);
  assert.equal(CcpLog.GetLogCounter(CcpLog.LogType.LOGTYPE_ERR) - errors, 2, "a link refused later is reported once known");

  linking.valid = true;
  Tr2EffectStateManager.registerShaderHandles(shaderOver([ stagedPass(body(1), body(2)) ]), "res:/third.fx");
  linking.good = true;
  Tr2EffectStateManager._PollPendingLinks();
  assert.equal(Tr2EffectStateManager._pendingLinks.length, 0);
  assert.equal(CcpLog.GetLogCounter(CcpLog.LogType.LOGTYPE_ERR) - errors, 2, "a good link is dropped silently");
});
