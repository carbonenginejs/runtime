import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { TriDevice } from "../core/device/TriDevice.js";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";
import { TriStorageFlags } from "#consts/graphics";
import { blue as blueService } from "#blue/blue";
import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/Tr2EffectRes.h
// Source: trinity/trinity/Resources/Tr2EffectRes.cpp
// Source: trinity/trinity/Resources/Tr2EffectRes_Blue.cpp
import { BlueAsyncRes } from "#blue/resman/BlueAsyncRes";
import { ICacheable } from "#blue/interfaces/ICacheable";
import { IBlueResource } from "#blue/interfaces/IBlueResource";
import { validateResourcePayload } from "../resources/resourceBoundary.js";
import { CjsCarbonEffectFormat } from "#resource/formats/carbonEffect";
import { Tr2Shader } from "./Tr2Shader.js";
import { EffectCarriesBackendBlock, EffectPlatformFromPath } from "#utils/effectPath";
import * as CcpLog from "#logging";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";
import { BeCallbackMan, BlueCallbackMan } from "../../blue/services/BlueCallbackMan.js";
import { TRANSLATE_EFFECT_CALLBACK, TranslatedEffectOf } from "#resource/shader/effect-translate-job";
import { getWgslDeviceFeatures } from "#resource/format/wgsl-device-features";

const globalEffectOptions = [];

/**
 * What this instance's effects are prepared for, committed once by the
 * orchestrator (`Tr2EffectRes.CommitBackend`); null until then.
 *
 * @type {?{source: string, target: string, translator: ?{buildEffect: Function}, translatorOptions: object, permutations: string}}
 */
let effectBackend = null;

/**
 * Tr2EffectRes resource record.
 *
 * This stores effect/shader payload facts. Engine-gpu decides shader module,
 * pipeline, bind group, and sampler realization.
 */
export class Tr2EffectRes extends BlueAsyncRes
{
  /** Carbon: BLUE_REGISTER_RESOURCE_EXTENSION (trinity/trinity/Resources/Tr2EffectRes.cpp:25-34). */
  static extensions = ["SM_1_1", "SM_2_0_LO", "SM_2_0_HI", "SM_3_0_LO", "SM_3_0_HI", "SM_3_0_DEPTH", "SM_LO", "SM_HI", "SM_DEPTH"];

  /** The Incarna .fxt route reads v3 and v4 effect containers. */
  static additionalExtensions = ["fxt"];

  /** All declared shader extensions use the same retained Carbon effect reader. */
  static extensionFormats = Object.fromEntries(
    [...Tr2EffectRes.extensions, ...Tr2EffectRes.additionalExtensions].map(extension => [extension, CjsCarbonEffectFormat])
  );

  /** @carbon */
  _shaders = new Map();

  /** Ours: the reader over the loaded container's bytes, null until a load and after _OnShutdown. */
  _reader = null;

  /** Whether this container carries per-pass backend blocks; null when unknown. */
  _carriesBackendBlock = null;

  /** Translates one requested permutation on first use; null when every body is present. */
  _translatePermutation = null;

  /** Permutation indices whose body the held container can read; null means all. */
  _translatedIndices = null;

  /** Readers for permutations translated after the load, by permutation index. */
  _permutationReaders = new Map();

  /** Permutations being translated on BeCallbackMan, by the index asked for, to the translation's promise. */
  _pendingPermutations = new Map();

  /** Why a permutation translated on BeCallbackMan has no body, by the index asked for. */
  _permutationErrors = new Map();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2EffectRes.h:27-30).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon DoLoad (Tr2EffectRes.cpp:137-243). Keep the container reader for lazy
   * permutations; browser backend translation occurs before adopting the reader.
   *
   * @adapted A container in the committed source tree is translated first: on BeCallbackMan's workers, and so
   *   awaited, when they run; inline otherwise.
   * @returns {number|Promise<number>} Native LoadingResult.
   * @carbon
   */
  _DoLoad()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2EffectRes::DoLoad");
    // WHAT KIND OF SHADER WAS THIS. The path names the tree the bytes came
    // from. A container in the committed source tree is translated here into
    // the committed target, so its bodies carry the target's backend block; a
    // stored container's tree says whether it has one. Null for a container
    // that arrived without a path - tooling and tests do - and the reader then
    // detects for itself, which is what its parse-twice fallback is for.
    const path = this.GetPath();
    const backend = effectBackend;
    const data = this._dataStream.data;

    if (backend !== null && backend.source !== backend.target && EffectPlatformFromPath(path) === backend.source)
    {
      if (Tr2EffectRes._TranslatesOnCallbackMan())
      {
        TelemetryZone.end(zone);
        return this._LoadTranslated(data, backend);
      }
      this._AdoptTranslation(this._TranslateOnLoad(data, backend, null));
    }
    else
    {
      this._ClearPermutationTranslator();
      this._carriesBackendBlock = EffectCarriesBackendBlock(path);
      this._AdoptContainer(data);
    }
    TelemetryZone.end(zone);
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * DoLoad for a container translated on BeCallbackMan: awaits the
   * translation, which the load's cancellation cancels, then adopts it unless a
   * newer load has started meanwhile. Until then the previous container and its
   * translator stay together.
   *
   * Ours: Carbon's DoLoad reads a container compiled offline.
   *
   * @param {Uint8Array|ArrayBuffer} data The shipped container.
   * @param {object} backend The committed backend.
   * @returns {Promise<number>} Native LoadingResult.
   */
  async _LoadTranslated(data, backend)
  {
    const resMan = blueService.resMan;
    const attempt = resMan._GetResourceLoad(this);
    const translation = await this._TranslateOnLoad(data, backend, resMan._GetResourceRequest(this).signal);
    resMan._AssertResourceLoad(this, attempt);
    this._AdoptTranslation(translation);
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Holds a translated container, with the translator for the permutations it
   * lacks, or none after `permutations: "all"`.
   *
   * Ours: Carbon's containers carry every permutation.
   *
   * @param {{bytes: Uint8Array, indices: number[]|null, translate: ?Function}} translation From `_TranslateOnLoad`.
   * @returns {void}
   */
  _AdoptTranslation(translation)
  {
    if (translation.translate === null) this._ClearPermutationTranslator();
    else this.SetPermutationTranslator(translation.translate, translation.indices);
    this._carriesBackendBlock = true;
    this._AdoptContainer(translation.bytes);
  }

  /**
   * Holds a container's reader and the permutation axes it declares, dropping
   * shaders built from the previous one.
   *
   * Ours: the body of Carbon's DoLoad (Tr2EffectRes.cpp:137-243), shared by a
   * stored container and a translated one.
   *
   * @param {Uint8Array|ArrayBuffer} bytes The container.
   * @returns {void}
   */
  _AdoptContainer(bytes)
  {
    const reader = CjsCarbonEffectFormat.read(bytes, { emit: "raw" });
    this._shaders.clear();
    this._permutationReaders.clear();
    this._reader = reader;
    this._effectInfo = {
      permutations: reader.permutations.map(axis => ({
        name: axis.name.value,
        options: axis.options.map(option => option.value),
        defaultOption: axis.defaultOption,
        description: axis.description.value,
        type: axis.type
      }))
    };
  }




  /**
   * Select and hydrate one canonical shader from the complete permutation
   * graph exposed by a Carbon WebGL/Carbon WebGPU raw package.
   *
   * The index is mixed radix with the first axis least significant, so it is
   * meaningful only against this exact effect's axis order. Per axis:
   * - a global option naming the axis owns it outright; its locals are not
   *   consulted, and an invalid global value keeps the default while still
   *   blocking the locals;
   * - otherwise the last valid local option for the axis wins;
   * - an unmatched or invalid value selects the axis's `defaultOption`, which
   *   is often not 0.
   *
   * @adapted Carbon interns the selected body's handles during the read
   *   (Tr2EffectDescription.cpp:587-666); ours are interned later at the Trinity boundary, so
   *   this returns the hydrated shader graph rather than an already-stamped one.
   * @param {Array<object>|Map<string,string>} options Local name/value choices.
   * @param {number|null} count Number of local entries to consider.
   * @returns {Tr2Shader|null} Selected device-free shader reflection.
   * @carbon
   */
  GetShader(options = [], count = null)
  {
    const index = this._ShaderIndexOf(options, count);

    // Carbon GetShader returns null when reading the selected shader fails
    // (Resources/Tr2EffectRes.cpp:133-136). Browser translation happens here
    // rather than offline and reports failure by exception. Keep that failure
    // local to this shader so notification fanout can rebuild other owners.
    // Exact-index tooling retains GetShaderByIndex's throwing diagnostics.
    try
    {
      return this.GetShaderByIndex(index);
    }
    catch (error)
    {
      // A permutation this device cannot run is not selected, and is not a failure.
      if (error.code === "WGSL_FEATURE_UNAVAILABLE") return null;

      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"),
        "Failed shader permutation %s in %s: %s", index, this.GetPath(), error.message);
      return null;
    }
  }

  /**
   * Whether the permutation `GetShader` selects for these options is still
   * being translated, so its null shader is one that is not ready yet rather
   * than one that failed.
   *
   * Ours: Carbon's containers carry every permutation, so its GetShader's null
   * always means failure.
   *
   * @param {Array<object>|Map<string,string>} options Local name/value choices, as for `GetShader`.
   * @param {number|null} count Number of local entries to consider.
   * @returns {boolean} True while BeCallbackMan translates that permutation.
   */
  IsShaderTranslating(options = [], count = null)
  {
    return this._pendingPermutations.has(this._ShaderIndexOf(options, count));
  }

  /**
   * The permutation index `GetShader` selects: global options own their axes,
   * otherwise the last valid local option wins, and the rest take their
   * defaults.
   *
   * Ours: the selection in Carbon's GetShader, shared with `IsShaderTranslating`.
   *
   * @param {Array<object>|Map<string,string>} options Local name/value choices.
   * @param {number|null} count Number of local entries to consider.
   * @returns {number} The permutation index.
   */
  _ShaderIndexOf(options, count)
  {
    const axes = getPermutationAxes(this._effectInfo);
    const localOptions = normalizeShaderOptions(options);
    const localCount = Number.isSafeInteger(count)
      ? Math.max(0, Math.min(count, localOptions.length))
      : localOptions.length;
    let multiplier = 1;
    let index = 0;

    for (let i = 0; i < axes.length; i++)
    {
      const axis = axes[i];
      let selectedIndex = axis.defaultOption;
      const globalOption = globalEffectOptions.find(
        option => option.name === axis.name
      );
      if (globalOption)
      {
        const requestedIndex = axis.options.indexOf(globalOption.value);
        if (requestedIndex >= 0)
        {
          selectedIndex = requestedIndex;
        }
      }
      else
      {
        for (let optionIndex = 0; optionIndex < localCount; optionIndex += 1)
        {
          const localOption = localOptions[optionIndex];
          if (localOption.name !== axis.name)
          {
            continue;
          }
          const requestedIndex = axis.options.indexOf(localOption.value);
          if (requestedIndex >= 0)
          {
            selectedIndex = requestedIndex;
          }
        }
      }

      index += selectedIndex * multiplier;
      multiplier *= axis.options.length;
    }
    return index;
  }

  /**
   * The container bytes this resource loaded, or null once released.
   *
   * The reader already holds them - a body cannot be read without the arena
   * they live in - so a backend that must read the same container reads THESE
   * rather than fetching the file a second time.
   *
   * @returns {Uint8Array|null}
   */
  GetContainerBytes()
  {
    return this._reader ? this._reader.bytes : null;
  }

  /**
   * Whether this container's bodies carry a per-pass backend block, or null
   * when the resource arrived with no path to tell.
   *
   * @returns {boolean|null}
   */
  CarriesBackendBlock()
  {
    return this._carriesBackendBlock;
  }

  /**
   * Hydrate one exact permutation-table index and cache the resulting runtime
   * graph for this payload.
   *
   * Returns null for an index at or beyond the variant count, or when no
   * reader is retained. It never clamps and never falls back to index 0.
   *
   * Adapted: Carbon selects compiled bodies through GetShader; CarbonEngineJS exposes exact
   * package-index hydration for deterministic package consumers and tests.
   *
   * @implemented
   * @param {number} index Exact non-negative permutation index.
   * @returns {Tr2Shader|null} The shader, or null when the index is past the end or its permutation is still being
   *   translated.
   */
  GetShaderByIndex(index)
  {
    if (!Number.isSafeInteger(index) || index < 0)
    {
      throw new TypeError(
        "Tr2EffectRes shader index must be a non-negative safe integer"
      );
    }
    if (this._shaders.has(index))
    {
      return this._shaders.get(index);
    }

    const payload = this._effectInfo;
    const variantCount = getPermutationVariantCount(payload);
    if (variantCount !== null && index >= variantCount)
    {
      return null;
    }

    if (!this._reader)
    {
      return null;
    }

    const reader = this._ReaderFor(index);
    if (reader === null)
    {
      return null;
    }

    const shader = Tr2Shader.fromCarbonBinary(reader, index, this._carriesBackendBlock);
    this._shaders.set(index, shader);
    return shader;
  }

  /**
   * Hands this resource a way to translate permutations its container lacks.
   *
   * Not Carbon: Carbon's containers are compiled offline with every permutation
   * present. A browser backend translates the shipped dx11 container in
   * memory, and translating every permutation of a large hull shader costs
   * seconds, so the load translates only the default one and the rest are
   * translated here the first time `GetShaderByIndex` asks for them.
   *
   * Called by `_TranslateOnLoad` during `DoLoad`, which clears any earlier
   * translator first, so a container loaded as stored never keeps one.
   *
   * A translator that runs on BeCallbackMan answers with a promise. Until it
   * settles, the permutation has no shader, as before a load; then this
   * resource notifies its targets to rebuild, as a load does.
   *
   * @param {(permutation: Array<{name: string, value: string}>) => ({bytes: Uint8Array, indices: number[]}|Promise<{bytes: Uint8Array, indices: number[]}>)} translate
   *   Translates the named permutation and reports every index the result carries a body for.
   * @param {number[]} translatedIndices Indices the loaded container already carries a body for.
   * @returns {void}
   */
  SetPermutationTranslator(translate, translatedIndices)
  {
    this._translatePermutation = translate;
    this._translatedIndices = new Set(translatedIndices);
    this._permutationReaders.clear();
    this._pendingPermutations.clear();
    this._permutationErrors.clear();
  }

  /**
   * Commits what this instance's effects are prepared for: the effect tree
   * shipped containers come from (`source`, e.g. `dx11`), the backend they are
   * prepared for (`target`, e.g. `webgpu`), and the translator between them.
   *
   * Not Carbon: Carbon loads containers compiled offline for its one platform.
   * A browser translates the shipped containers in memory, and the
   * orchestrator (CjsLibrary's `effects` configuration) says from what, into
   * what and with which format. `DoLoad` then translates a container whose path
   * is in the source tree; the target's own tree (the shader compiler's
   * library, stored overlays) loads as stored; any other tree is read as it is.
   *
   * Once per instance. A resource keeps one container per path, so
   * `effect.dx11/` can only ever hold one translation; committing anything
   * different afterwards throws, and changing it needs a new instance.
   *
   * @param {object} backend The commitment.
   * @param {string} backend.source Effect tree of the shipped containers.
   * @param {string} backend.target Effect tree of the running backend.
   * @param {?{buildEffect: Function}} [backend.translator] Converts a source container into the target's; null when source is target.
   *   While BeCallbackMan's workers run, its job names it by its format id (`getID`), so it must be one the job runs.
   * @param {object} [backend.translatorOptions] Plain options merged into every build's.
   * @param {"onDemand"|"all"} [backend.permutations] Translate the default permutation at load and the rest on first use, or all at load.
   */
  static CommitBackend({ source, target, translator = null, translatorOptions = {}, permutations = "onDemand" })
  {
    const pairs = [ [ "source", source ], [ "target", target ] ];
    for (let i = 0; i < pairs.length; i++)
    {
      const pair = pairs[i], name = pair[0], value = pair[1];
      if (typeof value !== "string" || !/^[a-z0-9_]+$/u.test(value))
      {
        throw new TypeError(`Tr2EffectRes.CommitBackend: ${name} must be an effect tree name, got ${value}.`);
      }
    }
    if (translator !== null && typeof translator.buildEffect !== "function")
    {
      throw new TypeError("Tr2EffectRes.CommitBackend: translator must expose buildEffect.");
    }
    if (translator === null && source !== target)
    {
      throw new TypeError(`Tr2EffectRes.CommitBackend: ${source} containers need a translator into ${target}.`);
    }
    if (permutations !== "onDemand" && permutations !== "all")
    {
      throw new TypeError(`Tr2EffectRes.CommitBackend: permutations must be "onDemand" or "all", got ${permutations}.`);
    }
    if (effectBackend !== null)
    {
      const same = effectBackend.source === source && effectBackend.target === target
        && effectBackend.translator === translator && effectBackend.permutations === permutations
        && JSON.stringify(effectBackend.translatorOptions) === JSON.stringify(translatorOptions);
      if (same) return;
      throw new Error(`Tr2EffectRes.CommitBackend: effects are committed to ${effectBackend.source} -> ${effectBackend.target}; `
        + "a resource holds one container per path, so changing it needs a new instance.");
    }
    effectBackend = { source, target, translator, translatorOptions, permutations };
  }

  /**
   * What this instance's effects are prepared for, or null before
   * `CommitBackend`.
   *
   * @returns {?{source: string, target: string, translator: ?object, permutations: string}}
   */
  static GetBackend()
  {
    return effectBackend === null ? null : { ...effectBackend };
  }

  /**
   * Translates a source-tree container into the committed target: every
   * permutation, or the default one plus a translator for the rest, which
   * `_ReaderFor` runs the first time another permutation is asked for. It
   * installs nothing; `_AdoptTranslation` does, with the container.
   *
   * Ours: Carbon loads containers compiled offline and translates nothing.
   *
   * @param {Uint8Array|ArrayBuffer} data The shipped container.
   * @param {object} backend The committed backend.
   * @param {?AbortSignal} signal Cancels the translation on BeCallbackMan; null for none.
   * @returns {{bytes: Uint8Array, indices: number[]|null, translate: ?Function}|Promise<{bytes: Uint8Array, indices: number[]|null, translate: ?Function}>}
   *   The translated container, the indices its body serves, and the translator for the rest; a promise when
   *   BeCallbackMan translates.
   */
  _TranslateOnLoad(data, backend, signal)
  {
    const source = this.GetPath();
    const all = backend.permutations === "all";
    const translate = all ? null : permutation => Tr2EffectRes._Translate(backend, data, { source, permutation }, null);
    const loaded = Tr2EffectRes._Translate(backend, data, all ? { source, mode: "all" } : { source, permutation: [] }, signal);
    const translation = result => ({ bytes: result.bytes, indices: result.indices, translate });
    return loaded instanceof Promise ? loaded.then(translation) : translation(loaded);
  }

  /**
   * Runs the committed translator on a shipped container: as BeCallbackMan's
   * translation job while its workers run, as Carbon's resMan runs a resource's
   * DoLoad on its background queue; here otherwise.
   *
   * Ours: Carbon translates nothing.
   *
   * @param {object} backend The committed backend.
   * @param {Uint8Array|ArrayBuffer} data The shipped container.
   * @param {object} options The source path, and the permutation or `mode: "all"`.
   * @param {?AbortSignal} signal Cancels the job; null for none.
   * @returns {import("#resource/shader/effect-translate-job").TranslatedEffect|Promise<import("#resource/shader/effect-translate-job").TranslatedEffect>}
   *   The translation; a promise when BeCallbackMan translates.
   */
  static _Translate(backend, data, options, signal)
  {
    const request = { ...backend.translatorOptions, ...options };
    if (!Tr2EffectRes._TranslatesOnCallbackMan())
    {
      return TranslatedEffectOf(backend.translator.buildEffect(data, request), request);
    }
    return Tr2EffectRes._RunTranslationJob(
      { translator: backend.translator.getID(), input: data, options: request, deviceFeatures: getWgslDeviceFeatures() }, signal);
  }

  /**
   * Queues one translation job on BeCallbackMan, cancelled when `signal`
   * aborts, as the image decode's job is (TriTextureRes._decodeImageBitmap).
   *
   * Ours: Carbon translates nothing.
   *
   * @param {object} payload The job's clone-safe request (effectTranslateCallbacks.js TranslateEffect).
   * @param {?AbortSignal} signal Cancels the job; null for none.
   * @returns {Promise<import("#resource/shader/effect-translate-job").TranslatedEffect>} The translation.
   */
  static async _RunTranslationJob(payload, signal)
  {
    const id = { value: 0 };
    const cancel = () => BeCallbackMan.Cancel(id.value);
    if (signal) signal.addEventListener("abort", cancel, { once: true });
    try
    {
      return await BeCallbackMan.Add__Name(TRANSLATE_EFFECT_CALLBACK, payload, BlueCallbackMan.BCBF_NONE, id);
    }
    finally
    {
      if (signal) signal.removeEventListener("abort", cancel);
    }
  }

  /**
   * Whether translations run as BeCallbackMan's job: its own threads run and the
   * job's module is registered. Without workers a job would only wait its turn
   * on this thread, so the translation runs here instead.
   *
   * Ours: Carbon translates nothing.
   *
   * @returns {boolean} True when BeCallbackMan's workers translate.
   */
  static _TranslatesOnCallbackMan()
  {
    return BeCallbackMan.IsRunningOwnThreads() && BeCallbackMan.HasCallbackModule(TRANSLATE_EFFECT_CALLBACK);
  }

  /**
   * Forgets the permutation translator, for a payload that carries every body.
   *
   * @returns {void}
   */
  _ClearPermutationTranslator()
  {
    this._translatePermutation = null;
    this._translatedIndices = null;
    this._permutationReaders.clear();
    this._pendingPermutations.clear();
    this._permutationErrors.clear();
  }

  /**
   * The reader holding `index`'s body, translating it first when the loaded
   * container lacks it.
   *
   * Ours: Carbon's containers carry every body.
   *
   * @param {number} index Permutation index below the variant count.
   * @returns {CjsCarbonEffectReader|null} The reader, or null while BeCallbackMan translates the permutation.
   * @throws {Error} When the permutation's translation failed, or produced no body for it.
   */
  _ReaderFor(index)
  {
    if (!this._translatedIndices || this._translatedIndices.has(index))
    {
      return this._permutationReaders.get(index) ?? this._reader;
    }
    if (this._permutationErrors.has(index))
    {
      throw this._permutationErrors.get(index);
    }
    if (this._pendingPermutations.has(index))
    {
      return null;
    }

    const translate = this._translatePermutation;
    const result = translate(this._PermutationOf(index));
    if (result instanceof Promise)
    {
      this._pendingPermutations.set(index, result);
      result.then(translated => this._SettlePermutation(translate, index, () => this._AdoptPermutation(index, translated)),
        error => this._SettlePermutation(translate, index, () => { throw error; }));
      return null;
    }
    this._AdoptPermutation(index, result);
    return this._permutationReaders.get(index);
  }

  /**
   * Records a permutation BeCallbackMan finished translating, or why it has no
   * body, and notifies the targets to rebuild, as a load does, while the
   * resource is good: a released one tells its targets when it is prepared
   * again. A translation for a translator this resource no longer holds (a
   * newer load) is dropped.
   *
   * Ours: Carbon's containers carry every body.
   *
   * @param {Function} translate The translator the translation was asked of.
   * @param {number} index The index asked for.
   * @param {() => void} adopt Adopts the translation; throws when it has no body.
   * @returns {void}
   */
  _SettlePermutation(translate, index, adopt)
  {
    if (this._translatePermutation !== translate) return;
    this._pendingPermutations.delete(index);
    try
    {
      adopt();
    }
    catch (error)
    {
      this._permutationErrors.set(index, error);
    }
    if (this._isGood) this._NotifyRebuildCachedData();
  }

  /**
   * Holds a translated permutation's reader for every index its body serves.
   *
   * Ours: Carbon's containers carry every body.
   *
   * @param {number} index The index asked for.
   * @param {{bytes: Uint8Array, indices: number[]}} result The translation.
   * @returns {void}
   * @throws {Error} When the translation carries no body for `index`.
   */
  _AdoptPermutation(index, result)
  {
    const reader = CjsCarbonEffectFormat.read(result.bytes, { emit: "raw" });

    const indices = result.indices;
    for (let i = 0; i < indices.length; i++)
    {
      const translated = indices[i];
      if (this._translatedIndices.has(translated)) continue;
      this._translatedIndices.add(translated);
      this._permutationReaders.set(translated, reader);
    }
    if (!this._translatedIndices.has(index))
    {
      throw new Error(`Tr2EffectRes ${this.GetPath()}: translating permutation ${index} produced no body for it`);
    }
  }

  /**
   * The option values a permutation index selects - `GetShader`'s mixed radix,
   * first axis least significant, run backwards.
   *
   * @implemented
   * @param {number} index Permutation index.
   * @returns {Array<{name: string, value: string}>}
   */
  _PermutationOf(index)
  {
    const permutation = [];
    let remainder = index;

    const axes = getPermutationAxes(this._effectInfo);
    for (let i = 0; i < axes.length; i++)
    {
      const axis = axes[i];
      permutation.push({ name: axis.name, value: axis.options[remainder % axis.options.length] });
      remainder = Math.floor(remainder / axis.options.length);
    }
    return permutation;
  }

  /**
   * Return a small JSON-friendly permutation description.
   *
   * @adapted Carbon exposes a Python tuple through Blue; CarbonEngineJS returns a
   *   JSON-friendly plain axis description.
   * @returns {Array<*>}
   */
  GetPermutationDescription()
  {
    const payload = this._effectInfo;
    const axes = getPermutationAxes(payload);
    if (!axes.length && payload && Array.isArray(payload.permutations))
    {
      return payload.permutations.map(permutation => ({ ...permutation }));
    }
    return axes.map(axis => ({
      name: axis.name,
      options: [ ...axis.options ],
      defaultOption: axis.defaultOption,
      description: axis.description,
      type: axis.type
    }));
  }

  /**
   * Carbon ReleaseResources (Tr2EffectRes.cpp:328-341): full storage release
   * clears flags, cancels loading and releases targets' derived shader state.
   *
   * @adapted
   * @param {number} [storage] Native storage mask.
   * @carbon
   */
  ReleaseResources(storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    if ((storage & TriStorageFlags.TRISTORAGE_ALL) !== TriStorageFlags.TRISTORAGE_ALL) return;
    this._isGood = this._isPrepared = false;
    this.CancelPendingLoad();
    this._shaders.clear();
    this._NotifyReleaseCachedData();
  }

  /**
   * Explicit JS teardown of retained container and translated permutation readers.
   *
   * @adapted explicit JS teardown replaces native destruction.
   * @returns {void}
   */
  _OnShutdown()
  {
    this._shaders.clear();
    this._reader = null;
    this._permutationReaders.clear();
    this._ClearPermutationTranslator();
    this._carriesBackendBlock = null;
    this._effectInfo = null;
  }

  /**
   * Carbon `IsMemoryUsageKnown` (Tr2EffectRes.cpp:374-377): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon `GetMemoryUsage` (Tr2EffectRes.cpp:379-384): the container's bytes.
   *
   * @adapted a browser translates permutations into containers of their own
   *   after the load (`SetPermutationTranslator`), and those bytes are held here
   *   too, so each one held is added once. Like Carbon, this leaves out compiled
   *   shaders and pipelines, which the render context keeps whether or not this
   *   resource lives.
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    if (!this._reader) return 0;
    let bytes = this._reader.bytes.byteLength;
    for (const reader of new Set(this._permutationReaders.values()))
    {
      bytes += reader.bytes.byteLength;
    }
    return bytes;
  }

  /**
   * Carbon: Tr2EffectRes::DoPrepare (Tr2EffectRes.cpp:316-326), private virtual. Drops
   * every shader built from the previous load so `GetShader` rebuilds them.
   *
   * @adapted Carbon then answers `Tr2Renderer::IsResourceCreationAllowed()`, which is
   *   false while a device reset is under way and so postpones the prepare. That gate
   *   lives in trinity and the resource layer cannot import it; this layer has no
   *   device to reset, so it answers true.
   * @returns {boolean} Always true.
   * @carbon
   */
  _DoPrepare()
  {
    this._shaders.clear();
    return true;
  }

  /**
   * Restarts loading only when this resource is neither ready nor loading.
   *
   * Carbon: Tr2EffectRes::OnPrepareResources (Tr2EffectRes.cpp:342-364). With effect loads disabled it does nothing and
   * answers true (cpp:344-347).
   *
   * @adapted Carbon's render-context gate (cpp:349-354) is not here: PrepareResources calls this only while resource
   *   creation is allowed, which needs a valid main-thread render context.
   * @returns {boolean} True, including when loading has just been requested.
   * @carbon
   */
  _OnPrepareResources()
  {
    // Tr2Renderer, through TriDevice: this module cannot import it.
    if (TriDevice.Tr2Renderer.isEffectLoadDisabled()) return true;
    if (this.IsGood() || this.IsLoading()) return true;
    this.Initialize(this.path, this.ext);
    return true;
  }

  /**
   * Carbon: Tr2EffectRes::GetDescription (Tr2EffectRes.cpp:366-372), compiled under
   * TRINITYDEV. Appends the resource path in the form `Tr2EffectRes: 'path'`.
   *
   * @adapted Carbon fills a `std::string&` output; the description is the return value.
   * @returns {string} The description.
   * @carbon
   */
  GetDescription()
  {
    return `Tr2EffectRes: '${this.GetPath()}'`;
  }



  /** Native permutation-axis facts derived from the retained container reader. */
  _effectInfo = null;


  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }
}

/**
 * The permutation axes an attached payload declares.
 *
 * @param {object|null} payload Attached payload.
 * @returns {Array<object>} Normalized axes, empty when there are none.
 */
function getPermutationAxes(payload)
{
  if (!payload || !Array.isArray(payload.permutations))
  {
    return [];
  }
  return payload.permutations.map(normalizePermutationAxis);
}

/**
 * Normalize and validate one permutation axis.
 *
 * @param {object} axis Candidate axis.
 * @returns {object} Owned, validated axis.
 */
function normalizePermutationAxis(axis)
{
  if (!axis || typeof axis !== "object" || Array.isArray(axis)
    || typeof axis.name !== "string" || !axis.name
    || !Array.isArray(axis.options) || !axis.options.length
    || axis.options.some(option => typeof option !== "string" || !option)
    || !Number.isSafeInteger(axis.defaultOption)
    || axis.defaultOption < 0
    || axis.defaultOption >= axis.options.length)
  {
    throw new TypeError("Tr2EffectRes permutation axis is malformed");
  }
  return {
    name: axis.name,
    options: [ ...axis.options ],
    defaultOption: axis.defaultOption,
    description: String(axis.description ?? ""),
    type: Number(axis.type ?? 0)
  };
}

/**
 * The number of permutations the axes describe - the product of their option
 * counts, which is also the number of offset-table rows a dense container has.
 *
 * @param {object|null} payload Attached payload.
 * @returns {number|null} Permutation count, or null when no axes are declared.
 */
function getPermutationVariantCount(payload)
{
  const axes = getPermutationAxes(payload);
  if (!axes.length)
  {
    return null;
  }
  return axes.reduce((count, axis) => count * axis.options.length, 1);
}

/**
 * Return an owned snapshot of the current global option overrides.
 *
 * Carbon returns a const reference to the live vector; a JS caller cannot be
 * held to that, so this copies rather than exposing the array for mutation.
 *
 * @returns {Array<{name:string,value:string}>} Global option choices.
 */
export function GetGlobalEffectOptions()
{
  return globalEffectOptions.map(option => ({ ...option }));
}

/**
 * Merge Carbon-style global effect option overrides.
 *
 * An empty value removes the override. Existing Tr2EffectRes shader caches
 * remain valid objects; callers rebuild effects to request the new selection.
 *
 * @param {Array<object>|Map<string,string>} changes Option changes.
 */
export function ModifyGlobalEffectOptions(changes = [])
{
  const normalized = normalizeShaderOptions(changes);
  for (let i = 0; i < normalized.length; i++)
  {
    const change = normalized[i];
    const index = globalEffectOptions.findIndex(
      option => option.name === change.name
    );
    if (!change.value)
    {
      if (index >= 0)
      {
        globalEffectOptions.splice(index, 1);
      }
    }
    else if (index >= 0)
    {
      globalEffectOptions[index] = change;
    }
    else
    {
      globalEffectOptions.push(change);
    }
  }
}

function normalizeShaderOptions(options)
{
  if (options instanceof Map)
  {
    return Array.from(options, ([ name, value ]) => ({
      name: String(name),
      value: String(value)
    }));
  }
  if (!Array.isArray(options))
  {
    return [];
  }
  return options.map(option => ({
    name: String(option.name ?? ""),
    value: String(option.value ?? "")
  }));
}

// Declared imperatively rather than with decorators, so this module stays
// plain ESM that loads from source without a transform. The decorator
// expressions are reused verbatim, so the registered metadata is identical.
// Statics belong in `methods`: decorateMethod targets the prototype and
// would register a static as an instance field.

be.define({
  name: "Tr2EffectRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.METHOD, "GetPermutationDescription", be.WRAP ],
    [ be.ICACHEABLE_METHODS ]
  ],
  // Tr2EffectRes.h:27-30: the C++ base list, in Carbon's order.
  inherit: [ BlueAsyncRes, ICacheable, Tr2DeviceResource ],
})(Tr2EffectRes);
// Tr2EffectRes_Blue.cpp:75-76, in Carbon's order.
// Carbon: Tr2EffectRes::ExposeToBlue (trinity/trinity/Resources/Tr2EffectRes_Blue.cpp:87).





