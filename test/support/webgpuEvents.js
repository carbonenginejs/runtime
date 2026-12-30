// Records what a WebGPU work queue and render context do, by wrapping their methods: the encoder opens and closes,
// frame boundaries, draws, dispatches, transfers and pipeline lookups, in order. The library keeps no such log; a
// test installs this spy on the objects it drives and drains the events it asserts on.
import { EncoderType } from "../../npm/dist/trinityal/webgpu/internal.js";

/**
 * Wraps one method so `after` runs with its arguments once the original returns.
 *
 * @param {object} target The object whose method is wrapped.
 * @param {string} name The method's name.
 * @param {Function|null} before Runs with the arguments before the original, returning a value handed to `after`.
 * @param {Function|null} after Runs with the value from `before`, the arguments and the result.
 */
function wrap(target, name, before, after)
{
  const original = target[name].bind(target);
  target[name] = (...args) =>
  {
    const state = before ? before(...args) : undefined;
    const result = original(...args);
    if (after) after(state, args, result);
    return result;
  };
}

/**
 * Records a work queue's events.
 *
 * @param {object} queue A `CjsWebgpuWorkQueue`.
 * @param {object[]} [events] The list the events go into.
 * @returns {{events: object[], drain: Function}} The events so far, and `drain()`, which returns and empties them.
 */
export function recordQueueEvents(queue, events = [])
{
  const push = event => { events.push(event); };

  wrap(queue, "BeginFrame", null, () => push({ type: "begin-frame" }));
  wrap(queue, "EndFrame", null, () => push({ type: "commit" }));
  wrap(queue, "_ReleaseEncoder", () =>
  {
    if (queue._currentEncoderType !== EncoderType.NONE) push({ type: "close", encoderType: queue._currentEncoderType });
  }, null);
  // The attachments are the ones the queue folds and hands to _describePass. A queue with no command encoder is lent
  // one for the call, whose pass is null, and its encoder state is put back after.
  wrap(queue, "_GetRenderEncoder", () =>
  {
    const lend = queue._commandEncoder === null;
    const describe = queue._describePass;
    const encoderState = queue._encoderState;
    let attachments;
    if (lend) queue._commandEncoder = { beginRenderPass: () => null };
    queue._describePass = folded => { attachments = folded; return lend ? null : describe(folded); };
    return () =>
    {
      queue._describePass = describe;
      if (lend)
      {
        queue._commandEncoder = null;
        queue._encoderState = encoderState;
      }
      return attachments;
    };
  }, restore => push({ type: "open", encoderType: EncoderType.RENDER, attachments: restore() }));
  wrap(queue, "SetCurrentEncoder", () => queue._currentEncoderType, (before, [ encoderType ]) =>
  {
    if (encoderType !== EncoderType.RENDER && before !== encoderType && queue._currentEncoderType === encoderType) push({ type: "open", encoderType });
  });
  wrap(queue, "DrawIndexedPrimitives", null, (_, [ indexCount, instanceCount, startIndex, baseVertex, startInstance ]) =>
    push({ type: "draw", indexed: true, indexCount, instanceCount, startIndex, baseVertex, startInstance }));
  wrap(queue, "DrawPrimitives", null, (_, [ vertexCount, instanceCount, startVertex, startInstance ]) =>
    push({ type: "draw", indexed: false, vertexCount, instanceCount, startVertex, startInstance }));
  wrap(queue, "DrawIndexedPrimitivesIndirect", null, (_, [ , offset ]) => push({ type: "draw", indexed: true, indirect: true, offset }));
  wrap(queue, "DrawPrimitivesIndirect", null, (_, [ , offset ]) => push({ type: "draw", indexed: false, indirect: true, offset }));
  wrap(queue, "DispatchThreadgroups", null, (_, [ x, y, z ]) => push({ type: "dispatch", x, y, z }));
  wrap(queue, "DispatchThreadgroupsIndirect", null, (_, [ , offset ]) => push({ type: "dispatch", indirect: true, offset }));
  wrap(queue, "GenerateMipMaps", null, () => push({ type: "generate-mips" }));
  wrap(queue, "CopyTextureToTexture", null, () => push({ type: "copy-texture" }));
  wrap(queue, "ClearBuffer", null, () => push({ type: "clear-buffer" }));
  wrap(queue, "SampleCounter", null, (_, [ , index ]) => push({ type: "sample-counter", index }));
  wrap(queue, "ResolveCounters", null, () => push({ type: "resolve-counters" }));
  wrap(queue, "_EncodeDepthShadowCopy", texture =>
  {
    const encode = texture.EncodeDepthShadowCopy;
    let copied = false;
    texture.EncodeDepthShadowCopy = encoder => (copied = encode.call(texture, encoder));
    return () => { texture.EncodeDepthShadowCopy = encode; return copied; };
  }, restore => { if (restore()) push({ type: "copy-depth-shadow" }); });

  return { events, drain: () => events.splice(0) };
}

/**
 * Records a render context's events: its work queue's, and a `pipeline` event for each pipeline lookup that binds
 * one, `created` when the lookup made it.
 *
 * @param {object} al A `CjsWebgpuRenderContextAL`.
 * @returns {{events: object[], drain: Function}} The events so far, and `drain()`, which returns and empties them.
 */
export function recordContextEvents(al)
{
  const log = recordQueueEvents(al.GetWorkQueue());
  let created = false;

  wrap(al, "_RenderPipelineDescriptor", () => { created = true; }, null);
  wrap(al, "EmitRenderPipelineState", () =>
  {
    created = false;
    return Boolean(al._webgpu) && (al._pipelineDirty || !al._pipeline);
  }, (lookedUp, _, result) =>
  {
    if (lookedUp && result) log.events.push({ type: "pipeline", created });
  });

  return log;
}
