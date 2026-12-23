// Source: blue/src/BlueResMan.cpp:110 - m_threadQueues[BRMQ_BACKGROUND] = BeCallbackMan
//
// The callback module BeCallbackMan translates effects from: "effect.translate"
// translates a shipped effect container into a browser backend's, the work
// Tr2EffectRes's DoLoad does for a container in the committed source tree.
// Carbon runs a resource's DoLoad on resMan's background queue, which is
// BeCallbackMan, so the effect resource queues the translation there, on
// BeCallbackMan's worker slots. A worker imports this module the first time
// the job runs there. The job's name, this module's URL and the result's shape
// are in effectTranslateJob.js, which does not import the translators.
import { CjsWebgpuFormat } from "../formats/webgpu/CjsWebgpuFormat.js";
import { CjsWebglFormat } from "../formats/webgl/CjsWebglFormat.js";
import { setWgslDeviceFeatures } from "../format/carbonEffect/wgslDeviceFeatures.js";
import { TRANSLATE_EFFECT_CALLBACK, TranslatedEffectOf } from "./effectTranslateJob.js";

/** The translators the job runs, by format id. */
export const EFFECT_TRANSLATORS = new Map([ CjsWebgpuFormat, CjsWebglFormat ].map(Format => [ Format.getID(), Format ]));

/**
 * Translates one effect container.
 *
 * Ours: Carbon loads containers compiled offline and translates nothing.
 *
 * @param {object} payload The job's clone-safe request.
 * @param {string} payload.translator The translator format's id, a key of `EFFECT_TRANSLATORS`.
 * @param {Uint8Array} payload.input The shipped container.
 * @param {object} payload.options The build options: the committed translator options, the source path, and the
 *   permutation or `mode: "all"`.
 * @param {string[]} payload.deviceFeatures The WebGPU device's features. A worker has no device, so this module's
 *   feature list is set from them before the build.
 * @returns {import("./effectTranslateJob.js").TranslatedEffect} The translation.
 * @throws {TypeError} For a translator the job does not run.
 */
export function TranslateEffect(payload)
{
  const Translator = EFFECT_TRANSLATORS.get(payload.translator);
  if (Translator === undefined) throw new TypeError(`effect.translate: no translator "${payload.translator}"`);
  setWgslDeviceFeatures(payload.deviceFeatures);
  return TranslatedEffectOf(Translator.buildEffect(payload.input, payload.options), payload.options);
}

/** This module's callbacks, by name, for BlueCallbackManWorker and Update mode. */
export const callbacks = { [TRANSLATE_EFFECT_CALLBACK]: TranslateEffect };
