// NON-CARBON EXTENSION. Carbon selects a backend at link time and has no WebGL
// target at all, so there is no Carbon class to port here. This exists because
// a library must be able to answer "is WebGL2 available" as a fact of its own,
// not as the negation of a WebGPU probe: `capabilities.webgpu === false` says
// only that WebGPU is absent, which is not the same statement as "WebGL2 is
// present" and cannot select an engine.
//
// PROBING IS THE LIBRARY'S JOB, NOT AN ENGINE'S. An engine that probes is an
// engine that will disagree with its library about what it is running on, so
// this reports and an engine is told.
//
// The probe creates a throwaway context and gives it back. Browsers cap the
// number of live WebGL contexts per page (commonly sixteen) and evict the
// oldest, so a probe that held its context would cost a real renderer one.
import { ProveWebGLFormats } from "./webglFormatProofs.js";
import { COMPRESSED, UncompressedLayout } from "../../trinityal/webgl2/textureLayout.js";
import { PixelFormatFromCanonical } from "../../trinityal/consts/formats.js";
import { finiteNumber } from "./browserHelpers.js";
import { meta } from "#schema";


/**
 * The WebGL2 parameters a renderer plans against, by their GL names rather than
 * invented camel-case: these are the spellings that can be re-checked against
 * the specification and against a live context in one step.
 *
 * `MAX_TEXTURE_IMAGE_UNITS` is the load-bearing one. WebGL2 guarantees sixteen
 * per stage and the v5 quad `.sm_depth` family lands at exactly fifteen and
 * sixteen after lowering, with zero headroom.
 */
export const WEBGL2_PARAMETERS = Object.freeze([
    "MAX_TEXTURE_IMAGE_UNITS",
    "MAX_VERTEX_TEXTURE_IMAGE_UNITS",
    "MAX_COMBINED_TEXTURE_IMAGE_UNITS",
    "MAX_TEXTURE_SIZE",
    "MAX_CUBE_MAP_TEXTURE_SIZE",
    "MAX_3D_TEXTURE_SIZE",
    "MAX_ARRAY_TEXTURE_LAYERS",
    "MAX_RENDERBUFFER_SIZE",
    "MAX_SAMPLES",
    "MAX_DRAW_BUFFERS",
    "MAX_COLOR_ATTACHMENTS",
    "MAX_VERTEX_ATTRIBS",
    "MAX_VERTEX_UNIFORM_VECTORS",
    "MAX_FRAGMENT_UNIFORM_VECTORS",
    "MAX_VARYING_VECTORS",
    "MAX_VERTEX_UNIFORM_BLOCKS",
    "MAX_FRAGMENT_UNIFORM_BLOCKS",
    "MAX_UNIFORM_BUFFER_BINDINGS",
    "MAX_UNIFORM_BLOCK_SIZE",
    "UNIFORM_BUFFER_OFFSET_ALIGNMENT",
    "MAX_ELEMENTS_INDICES",
    "MAX_ELEMENTS_VERTICES"
]);


/** A privacy-safe snapshot of one WebGL2 context's advertised capabilities. */
export class CjsWebGLProbe
{
    /**
     * Whether a WebGL2 context was acquired.
     * @type {boolean}
     */
    available = false;

    /**
     * The context type that was acquired, or null.
     * @type {string|null}
     */
    contextType = null;

    /**
     * Advertised WebGL2 parameters by GL name.
     * @type {Object<string, number>}
     */
    limits = {};

    /**
     * Advertised extension names, sorted.
     * @type {string[]}
     */
    extensions = [];

    /**
     * Probe failure message, or null.
     * @type {string|null}
     */
    probeError = null;

    /** Advertised support by canonical format and usage; these are not proofs. */
    formatClaims = {};

    /** Independent outcomes for tested usages; untested usages remain unproven. */
    formatProofs = {};

    /** Number of batched readbacks performed by opt-in proofs. */
    proofReadbacks = 0;

    /** Optional extensions actually enabled during this probe's proofs. */
    enabledExtensions = [];

    /**
     * Creates a WebGL2 capability snapshot from already-read values.
     *
     * The snapshot keeps copies: limits and arrays are copied, claims and proofs are cloned, and extensions are
     * sorted.
     *
     * @param {object} [values={}] Already-read values; each absent one takes its default.
     * @param {boolean} [values.available] Whether a WebGL2 context was acquired; only literal true counts.
     * @param {string|null} [values.contextType=null] The context type that was acquired.
     * @param {Object<string, number>} [values.limits={}] Advertised WebGL2 parameters by GL name.
     * @param {Iterable<string>} [values.extensions=[]] Advertised extension names.
     * @param {string|null} [values.probeError=null] Probe failure message.
     * @param {object} [values.formatClaims={}] Advertised support by canonical format and usage.
     * @param {object} [values.formatProofs={}] Outcomes of tested usages.
     * @param {number} [values.proofReadbacks=0] Number of batched proof readbacks.
     * @param {string[]} [values.enabledExtensions=[]] Extensions enabled during the proofs.
     */
    constructor(values = {})
    {
        this.available = values.available === true;
        this.contextType = values.contextType ?? null;
        this.limits = { ...(values.limits ?? {}) };
        this.extensions = Array.from(values.extensions ?? [], String).sort();
        this.probeError = values.probeError ?? null;
        this.formatClaims = structuredClone(values.formatClaims ?? {});
        this.formatProofs = structuredClone(values.formatProofs ?? {});
        this.proofReadbacks = values.proofReadbacks ?? 0;
        this.enabledExtensions = [ ...(values.enabledExtensions ?? []) ];
    }

    /**
     * Reports whether a named WebGL extension is advertised by the context.
     *
     * @param {string} name The extension name; converted to a string.
     * @returns {boolean} Whether the extension is in `extensions`.
     */
    HasExtension(name)
    {
        return this.extensions.includes(String(name));
    }

    /**
     * Returns one advertised WebGL2 parameter, or the supplied fallback.
     *
     * @param {string} name The GL parameter name, such as `MAX_TEXTURE_SIZE`.
     * @param {number} [fallback=0] Returned when the parameter is absent or not finite.
     * @returns {number} The parameter's value, or `fallback`.
     */
    GetLimit(name, fallback = 0)
    {
        return finiteNumber(this.limits[name], fallback);
    }

    // These are Carbon's Tr2PlatformInfo static caps answered for WebGL2, which
    // is a genuinely different answer from WebGPU's and is why the engines
    // diverge where they do. WebGL2 has no compute stage, no shader storage
    // buffers and no image load/store, so the three compute-family caps are
    // false by the API's definition rather than by measurement - which is
    // exactly why a WebGL2 engine must lower Carbon's structured buffers to
    // data textures where the runtime WebGPU engine layer binds them natively.

    /**
     * Returns Carbon's static-capability vocabulary as WebGL2 answers it.
     *
     * @returns {Object<string, boolean>} A new record keyed by PlatformStaticCap name: texture arrays and MSAA follow
     *   the probed limits, every other capability is false.
     */
    GetStaticCaps()
    {
        return {
            // WebGL2 buffer uploads are synchronous against the context.
            NON_SYNCHRONIZED_LOCKS: false,
            BUFFER_SHADER_RESOURCES: false,
            UNORDERED_ACCESS: false,
            COMPUTE: false,
            TEXTURE_ARRAYS: this.available && this.GetLimit("MAX_ARRAY_TEXTURE_LAYERS") > 1,
            MSAA_SAMPLE: this.available && this.GetLimit("MAX_SAMPLES") > 1,
            // TAA is an application feature, not a browser API capability.
            TAA: false
        };
    }

    /**
     * The capability keys this probe contributes to a library. They are named
     * for WebGL rather than sharing the WebGPU keys, because a consumer must be
     * able to read the two facts independently.
     *
     * @returns {{webgl2: boolean, webgl2Limits: Object<string, number>, webgl2Extensions: string[]}} A new record that
     *   shares this probe's limits and extensions.
     */
    GetCapabilities()
    {
        return {
            webgl2: this.available,
            webgl2Limits: this.limits,
            webgl2Extensions: this.extensions
        };
    }

    /**
     * The probe's data: a detached record of what it found.
     * @returns {{ available: boolean, contextType: ?string, limits: object, extensions: string[], probeError: ?string, formatClaims: object, formatProofs: object, proofReadbacks: number, enabledExtensions: string[] }} The record.
     */
    GetData()
    {
        return {
            available: this.available,
            contextType: this.contextType,
            limits: { ...this.limits },
            extensions: [ ...this.extensions ],
            probeError: this.probeError,
            formatClaims: structuredClone(this.formatClaims),
            formatProofs: structuredClone(this.formatProofs),
            proofReadbacks: this.proofReadbacks,
            enabledExtensions: [ ...this.enabledExtensions ]
        };
    }

    // Synchronous, unlike the WebGPU probe: WebGL context acquisition has no
    // asynchronous form. Tr2PlatformInfo.Detect stays async because its WebGPU
    // half is, and awaits nothing here.

    /**
     * Probes on a disposable canvas, never the page's canvas or context.
     * Set prove:true for 2D format/usage proofs; tolerances are per-format/usage
     * RGBA8 byte differences, not full floating-point precision guarantees.
     * @adapted Browser backend discovery has no linked Carbon backend; only the probe owns this context.
     * @param {object} [options={}] Probe options; also passed to _createCanvas and ProveWebGLFormats.
     * @param {object} [options.contextAttributes] Attributes for `getContext("webgl2")`.
     * @param {boolean} [options.prove] Only literal true runs the 2D format/usage proofs.
     * @param {object} [options.tolerances] Per-format/usage RGBA8 byte tolerances for the proofs.
     * @returns {CjsWebGLProbe} The snapshot: unavailable without a context, or carrying the probe error when the probe
     *   throws.
     */
    static Detect(options = {})
    {
        let context = null;
        try
        {
            const canvas = CjsWebGLProbe._createCanvas(options);
            if (canvas !== null) context = canvas.getContext("webgl2", options.contextAttributes);
            if (!context) return new CjsWebGLProbe();
            const extensions = context.getSupportedExtensions() ?? [];
            const result = new CjsWebGLProbe({
                available: true,
                contextType: "webgl2",
                limits: CjsWebGLProbe._readLimits(context),
                extensions,
                formatClaims: CjsWebGLProbe._readFormatClaims(context, extensions)
            });
            if (options.prove === true)
            {
                const proof = ProveWebGLFormats(context, result.formatClaims, options);
                result.formatProofs = proof.formatProofs;
                result.proofReadbacks = proof.readbacks;
                result.enabledExtensions = proof.enabledExtensions;
            }
            return result;
        }
        catch (error)
        {
            return new CjsWebGLProbe({ probeError: error instanceof Error ? error.message : String(error) });
        }
        finally
        {
            if (context) CjsWebGLProbe._release(context);
        }
    }

    /**
     * Creates a private canvas; an explicit null canvas requests GPU-free operation.
     *
     * @param {object} options Probe options.
     * @param {HTMLCanvasElement|OffscreenCanvas|null} [options.canvas] Only null is read here: it returns no canvas.
     * @param {Function} [options.OffscreenCanvas] OffscreenCanvas constructor; defaults to the global one.
     * @param {Document} [options.document] Document used when there is no OffscreenCanvas; defaults to the global one.
     * @returns {OffscreenCanvas|HTMLCanvasElement|null} A 1x1 OffscreenCanvas, else a new canvas element, or null.
     */
    static _createCanvas(options)
    {
        if (options.canvas === null) return null;
        const offscreen = options.OffscreenCanvas ?? globalThis.OffscreenCanvas;
        if (typeof offscreen === "function") return new offscreen(1, 1);
        const documentObject = options.document ?? globalThis.document ?? null;
        return documentObject === null ? null : documentObject.createElement("canvas");
    }

    /**
     * Reads the AL's format layouts without enabling optional extensions.
     * @adapted WebGL extension claims replace D3D11 CheckFormatSupport; proofs remain separate.
     * @param {WebGL2RenderingContext} context The probe's own context.
     * @param {string[]} extensions The context's supported extension names.
     * @returns {object} Claims by format name, each with `sample`, `filter`, `render` and `texture3D` flags.
     */
    static _readFormatClaims(context, extensions)
    {
        const claims = {};
        for (const [ name, format ] of Object.entries(PixelFormatFromCanonical))
        {
            const compressed = COMPRESSED.get(format);
            const layout = compressed ? null : UncompressedLayout(context, format, false);
            if (!compressed && !layout) continue;
            const sample = compressed ? extensions.includes(compressed.extension) : true;
            const float32 = name.endsWith("32float");
            const floating = name.endsWith("float");
            claims[name] = {
                sample,
                filter: sample && (!float32 || extensions.includes("OES_texture_float_linear")),
                render: !compressed && (!floating || extensions.includes("EXT_color_buffer_float")
                    || (!float32 && extensions.includes("EXT_color_buffer_half_float"))),
                texture3D: !compressed
            };
        }
        return claims;
    }

    /**
     * Reads every parameter in the catalog, resolving each GL enum off the
     * context itself so an unsupported name is simply absent rather than a
     * hardcoded constant read against the wrong context.
     *
     * @param {WebGL2RenderingContext} context The probe's own context.
     * @returns {Object<string, number>} Finite parameter values by GL name.
     */
    static _readLimits(context)
    {
        const limits = {};

        for (const name of WEBGL2_PARAMETERS)
        {
            const token = context[name];
            if (typeof token !== "number") continue;

            try
            {
                const value = context.getParameter(token);
                if (Number.isFinite(value)) limits[name] = Number(value);
            }
            catch
            {
                // A context can refuse a parameter; absence is the answer.
            }
        }

        return limits;
    }

    // Deliberately does NOT touch WEBGL_debug_renderer_info. The unmasked
    // vendor and renderer strings are a fingerprinting surface, and no
    // backend decision here needs them - matching Tr2VideoAdapter, which
    // keeps only privacy-filtered adapter information.

    /**
     * Returns a probe-created context to the browser.
     *
     * Loses the context through `WEBGL_lose_context` when the extension is available; errors are ignored.
     *
     * @param {WebGL2RenderingContext} context The probe's own context.
     */
    static _release(context)
    {
        try
        {
            const extension = context.getExtension("WEBGL_lose_context");
            if (extension) extension.loseContext();
        }
        catch
        {
            // Releasing is best effort; the context lapses with the canvas.
        }
    }
}


meta.define("CjsWebGLProbe")(CjsWebGLProbe);
