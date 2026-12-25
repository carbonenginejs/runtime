import { StreamType } from "../../consts/streamType.js";
import { asUint8Array } from "../../format/bytes.js";
import { CjsFormat } from "../../format/CjsFormat.js";
import { CjsFormatResourceCache } from "../../format/CjsFormatResourceCache.js";
import {
    buildSoundbanksCatalog,
    isSoundbanksInfo,
    joinSoundbanksInfo,
    parseSoundbanksInfo,
    wwiseIdFromName
} from "./core/soundbanksInfo.js";
import {
    DEFAULT_VALUES,
    HIRC_TYPE_NAMES,
    HIRC_V150_TYPE_NAMES,
    OUTPUT_BNK_JSON,
    OUTPUT_JSON,
    OUTPUT_MEDIA,
    OUTPUT_RAW,
    extractMedia,
    inspectWithValues,
    isBNK,
    probeSupportWithValues,
    normalizeValues,
    readWithValues,
    toJsonValue
} from "./core/helpers.js";
import { eventMediaFromBanks } from "./core/graph.js";
import { parseEventAction } from "./core/eventAction.js";
import { parseGlobalSettings } from "./core/globalSettings.js";
import {
    busNodesFromBanks,
    parseBusNode
} from "./core/busNodes.js";
import {
    effectNodesFromBanks,
    parseEffectNode
} from "./core/effectNodes.js";
import {
    musicNodesFromBanks,
    parseMusicPlaylist,
    parseMusicSegment,
    parseMusicSwitch,
    parseMusicTrack
} from "./core/musicNodes.js";
import {
    parseSfxActorMixer,
    parseSfxAttenuation,
    parseSfxLayer,
    parseSfxRandomSequence,
    parseSfxSwitch,
    sfxNodesFromBanks
} from "./core/sfxNodes.js";

const FORMAT_NAME = "CjsBnkFormat";

/**
 * Reader for Audiokinetic Wwise soundbank (.bnk) containers.
 *
 * Inspection decodes the bank header, embedded media index, exact v150 global
 * settings, object hierarchy listing (with version-stable typed fields), and
 * referenced bank names without copying payloads. Read can emit the raw bank,
 * debug JSON, or the embedded media items undecoded. The read path stays a
 * pure container reader; the Wwise-domain toolkit (SoundbanksInfo catalog
 * helpers, id hash, event -> media graph resolution) is grouped under the
 * `wwise` static.
 */
export class CjsBnkFormat extends CjsFormat
{
    /** Parsed DIDX entries and source bounds only; payload bytes belong to resources. */
    static resCache = new CjsFormatResourceCache();

    /** The profile's values (BnkValues), merged and normalized by SetConfiguration. */
    _values = DEFAULT_VALUES;

    /**
     * Browser-worker module declaration consumed by CjsResManWorkerLoader.
     */
    static worker = {
        module: import.meta.url,
        exportName: "CjsBnkFormat",
        outputTypes: [ OUTPUT_RAW, OUTPUT_MEDIA, OUTPUT_BNK_JSON ],
        defaultOutput: OUTPUT_RAW
    };

    /**
     * Create a reusable bnk format profile.
     *
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Default read/inspect options.
     */
    constructor(options = {})
    {
        super();
        this.SetConfiguration(options);
    }

    /**
     * Merge options into this profile.
     *
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Values to merge.
     * @returns {CjsBnkFormat} This format profile.
     */
    SetConfiguration(options = {})
    {
        this._values = normalizeValues(this._values, options, FORMAT_NAME);
        return this;
    }

    /**
     * Get normalized profile values with optional per-call overrides.
     *
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Per-call values.
     * @returns {import("./core/helpers.js").BnkValues} Normalized read values.
     */
    GetConfiguration(options = {})
    {
        return normalizeValues(this._values, options, FORMAT_NAME);
    }

    /**
     * Read soundbank bytes with this profile.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Per-call values.
     * @returns {import("./core/helpers.js").BnkReadResult|import("./core/helpers.js").BnkInspection} GPU-free raw/debug/media payload for the selected emit target.
     */
    Read(input, options = {})
    {
        return readWithValues(input, this.GetConfiguration(options));
    }

    /**
     * Read soundbank bytes asynchronously with this profile.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Per-call values.
     * @returns {Promise<import("./core/helpers.js").BnkReadResult|import("./core/helpers.js").BnkInspection>} GPU-free raw/debug/media payload for the selected emit target.
     */
    async ReadAsync(input, options = {})
    {
        return this.Read(input, options);
    }

    /**
     * Inspect soundbank bytes without copying media payloads.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Per-call values.
     * @returns {import("./core/helpers.js").BnkInspection} Soundbank metadata.
     */
    Inspect(input, options = {})
    {
        return inspectWithValues(input, this.GetConfiguration(options));
    }

    /**
     * Convert format output into JSON-compatible debug data.
     *
     * @param {any} value Format output.
     * @returns {any} JSON-compatible value.
     */
    ToJSON(value)
    {
        return toJsonValue(value);
    }

    /**
     * One-shot soundbank read.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Read options.
     * @returns {import("./core/helpers.js").BnkReadResult|import("./core/helpers.js").BnkInspection} GPU-free raw/debug/media payload for the selected emit target.
     */
    static read(input, options = {})
    {
        return readWithValues(input, normalizeValues(DEFAULT_VALUES, options, FORMAT_NAME));
    }

    /**
     * One-shot asynchronous soundbank read.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Read options.
     * @returns {Promise<import("./core/helpers.js").BnkReadResult|import("./core/helpers.js").BnkInspection>} GPU-free raw/debug/media payload for the selected emit target.
     */
    static async readAsync(input, options = {})
    {
        return CjsBnkFormat.read(input, options);
    }

    /**
     * One-shot soundbank inspection.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Inspect options.
     * @returns {import("./core/helpers.js").BnkInspection} Soundbank metadata.
     */
    static inspect(input, options = {})
    {
        return inspectWithValues(input, normalizeValues(DEFAULT_VALUES, options, FORMAT_NAME));
    }

    /**
     * One-shot soundbank support probe.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {Partial<import("./core/helpers.js").BnkValues>} [options] Probe options.
     * @returns {import("./core/helpers.js").BnkProbeReport} Support/probe report.
     */
    static probeSupport(input, options = {})
    {
        return probeSupportWithValues(input, normalizeValues(DEFAULT_VALUES, options, FORMAT_NAME));
    }

    /**
     * Extract embedded media payloads as views over the soundbank bytes.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Soundbank bytes.
     * @param {number} [mediaId] Optional single media id filter.
     * @returns {import("./core/helpers.js").BnkMediaItem[]} Extracted media items with undecoded bytes.
     */
    static extractMedia(input, mediaId)
    {
        const bytes = asUint8Array(input, "Bnk input");
        const metadata = inspectWithValues(bytes, DEFAULT_VALUES);
        return extractMedia(bytes, metadata, mediaId);
    }

    /**
     * Convert format output into JSON-compatible debug data.
     *
     * @param {any} value Format output.
     * @returns {any} JSON-compatible value.
     */
    static toJSON(value)
    {
        return toJsonValue(value);
    }

    /**
     * Test whether bytes look like a Wwise soundbank.
     *
     * @param {Uint8Array|ArrayBuffer|DataView} input Candidate soundbank bytes.
     * @returns {boolean} True when the BKHD header chunk is present.
     */
    static isBNK(input)
    {
        try
        {
            return isBNK(asUint8Array(input, "Bnk input"));
        }
        catch
        {
            return false;
        }
    }

    /**
     * Wwise-domain toolkit, grouped apart from the container-reading statics -
     * the single home for the SoundbanksInfo catalog helpers
     * (`isSoundbanksInfo`, `parseSoundbanksInfo`, `buildSoundbanksCatalog`,
     * `joinSoundbanksInfo`), the id hash (`wwiseIdFromName`, FNV-1 of the
     * lowercased name), and event-graph resolution.
     *
     * `eventMediaFromBanks(inspections, options)` is graph interpretation over
     * `inspect()` results, not a read path: banks may split events from their
     * target objects (EVE keeps all events in one bank and their sounds in
     * others), so always pass every related bank to one call. Returns
     * `{ eventMedia: Map<eventObjectId, Set<wemId>>, diagnostics }`. See
     * core/graph.js for the walk policy.
     *
     * The interactive-music decoders (`musicNodesFromBanks` and the per-type
     * `parseMusicSegment/Track/Playlist/Switch`) turn the music-hierarchy
     * entries (HIRC 10-13) into typed nodes - children, meter, cue markers,
     * clips, playlist trees, decision trees, and transition rules. See
     * core/musicNodes.js for the anchored, exact-end-validated parse.
     *
     * The v150 authored-SFX decoders (`sfxNodesFromBanks` and the per-type
     * Global Settings, Event Action, Random/Sequence, Switch, Layer,
     * Actor-Mixer, and Attenuation parsers)
     * preserve raw Wwise semantics for the runtime audio layer's optional builder.
     * NodeBase facts, hierarchy-only Actor-Mixers, and attenuation objects
     * remain distinct from playable container behavior.
     *
     * `busNodesFromBanks` and `parseBusNode` expose qualified complete v150
     * Audio Bus and Auxiliary Bus bodies: ancestry, root output device,
     * properties, aux topology, policy, ducking, effect/metadata references,
     * RTPCs, and state values.
     *
     * `effectNodesFromBanks` and `parseEffectNode` expose complete generic
     * v150 Fx ShareSet and Fx Custom bodies while leaving plug-in parameter
     * blocks opaque for separately qualified DSP adapters.
     */
    static wwise = {
        isSoundbanksInfo,
        parseSoundbanksInfo,
        buildSoundbanksCatalog,
        joinSoundbanksInfo,
        wwiseIdFromName,
        eventMediaFromBanks,
        parseGlobalSettings,
        parseEventAction,
        musicNodesFromBanks,
        parseMusicSegment,
        parseMusicTrack,
        parseMusicPlaylist,
        parseMusicSwitch,
        busNodesFromBanks,
        parseBusNode,
        effectNodesFromBanks,
        parseEffectNode,
        sfxNodesFromBanks,
        parseSfxActorMixer,
        parseSfxAttenuation,
        parseSfxRandomSequence,
        parseSfxSwitch,
        parseSfxLayer
    };

    static
    {
      CjsFormat.register(this, "CjsBnkFormat");
    }


    static outputs = CjsFormat.defineOutputs({

        raw: { outputStreams: StreamType.STREAM_AUDIO, default: true, passthrough: true },

        media: { outputStreams: StreamType.STREAM_AUDIO },

        bnkJson: { role: "debug", probes: [ "bnkJson", "raw" ] }

    });

    static extensions = [ ".bnk" ];
}


