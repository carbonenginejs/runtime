// What the effect resource needs of BeCallbackMan's effect-translation job: its
// name, the module that runs it, and what a translation hands back. Kept apart
// from that module (effectTranslateCallbacks.js), which imports the
// translators, so only the worker that runs the job loads them: a page imports
// only the codecs it registers.

/** The job's name on BeCallbackMan. */
export const TRANSLATE_EFFECT_CALLBACK = "effect.translate";

/**
 * The module for BeCallbackMan's composition to register
 * (`RegisterCallbackModule`), by callback name, resolved beside this file. A
 * single-file bundle cannot resolve it and names the runtime's
 * `effect-translate.worker.bundle.js` in its own `callbackModules`.
 */
export const EFFECT_TRANSLATE_CALLBACK_MODULES = {
  [TRANSLATE_EFFECT_CALLBACK]: new URL("./effectTranslateCallbacks.js", import.meta.url).href
};

/**
 * @typedef {object} TranslatedEffect
 * @property {Uint8Array} bytes The translated container.
 * @property {number[]|null} indices Every permutation index the translated body serves; null for `mode: "all"`,
 *   whose container carries every body.
 */

/**
 * What a `buildEffect` result gives the effect resource: the container, and
 * every permutation index the translated body serves, all the indices that
 * share it. A `mode: "all"` build carries every body, so it names none.
 *
 * Ours: Carbon compiles every permutation offline; this reads the browser
 * translator's own result.
 *
 * @param {object} built The `buildEffect` result.
 * @param {object} options The build options.
 * @returns {TranslatedEffect} The translation.
 */
export function TranslatedEffectOf(built, options)
{
  if (options.mode === "all") return { bytes: built.bytes, indices: null };

  const { variants } = built.permutationGraph;
  const bodyKey = variants.find(variant => variant.permutationIndex === built.metadata.bodyIndex).bodyKey;
  return {
    bytes: built.bytes,
    indices: variants.filter(variant => variant.bodyKey === bodyKey).map(variant => variant.permutationIndex)
  };
}
