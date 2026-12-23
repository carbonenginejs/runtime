// Source: blue/src/BlueResMan.cpp:110 - m_threadQueues[BRMQ_BACKGROUND] = BeCallbackMan
//
// The callback module BeCallbackMan translates effects from: "effect.translate"
// translates a shipped effect container into a browser backend's, the work
// Tr2EffectRes's DoLoad does for a container in the committed source tree.
// Carbon runs a resource's DoLoad on resMan's background queue, which is
// BeCallbackMan, so the effect resource queues the translation there, on
// BeCallbackMan's worker slots. A worker imports this module the first time
// the job runs there; Update mode imports it on the main thread. Registered
// through EFFECT_TRANSLATE_CALLBACK_MODULES.
import { CjsWebgpuFormat } from "../formats/webgpu/CjsWebgpuFormat.js";
import { CjsWebglFormat } from "../formats/webgl/CjsWebglFormat.js";
import { setWgslDeviceFeatures } from "../format/carbonEffect/wgslDeviceFeatures.js";

/** The job's name on BeCallbackMan. */
export const TRANSLATE_EFFECT_CALLBACK = "effect.translate";

/** The translators the job runs, by format id. */
export const EFFECT_TRANSLATORS = new Map([ CjsWebgpuFormat, CjsWebglFormat ].map(Format => [ Format.getID(), Format ]));

/**
 * The module for BeCallbackMan's composition to register
 * (`RegisterCallbackModule`), by callback name; resolved here, once, so a
 * worker and Update mode import the same URL.
 */
export const EFFECT_TRANSLATE_CALLBACK_MODULES = {
  [TRANSLATE_EFFECT_CALLBACK]: new URL(import.meta.url).href
};

/**
 * @typedef {object} TranslatedEffect
 * @property {Uint8Array} bytes The translated container.
 * @property {number[]|null} indices Every permutation index the translated body serves; null for `mode: "all"`,
 *   whose container carries every body.
 */

/**
 * Translates one effect container.
 *
 * @param {object} payload The job's clone-safe request.
 * @param {string} payload.translator The translator format's id, a key of `EFFECT_TRANSLATORS`.
 * @param {Uint8Array} payload.input The shipped container.
 * @param {object} payload.options The build options: the committed translator options, the source path, and the
 *   permutation or `mode: "all"`.
 * @param {string[]} payload.deviceFeatures The WebGPU device's features. A worker has no device, so this module's
 *   feature list is set from them before the build.
 * @returns {TranslatedEffect} The translation.
 * @throws {TypeError} For a translator the job does not run.
 */
export function TranslateEffect(payload)
{
  const Translator = EFFECT_TRANSLATORS.get(payload.translator);
  if (Translator === undefined) throw new TypeError(`effect.translate: no translator "${payload.translator}"`);
  setWgslDeviceFeatures(payload.deviceFeatures);
  return TranslatedEffectOf(Translator.buildEffect(payload.input, payload.options), payload.options);
}

/**
 * What a `buildEffect` result gives the effect resource: the container, and
 * every permutation index the translated body serves, all the indices that
 * share it. A `mode: "all"` build carries every body, so it names none.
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

/** This module's callbacks, by name, for BlueCallbackManWorker and Update mode. */
export const callbacks = { [TRANSLATE_EFFECT_CALLBACK]: TranslateEffect };
