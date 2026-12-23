import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { Tr2DisplayMode } from "./Tr2DisplayMode.js";
import { Tr2PlatformInfo } from "./Tr2PlatformInfo.js";
import { Tr2VideoAdapter } from "./Tr2VideoAdapter.js";

/**
 * Browser adapter/display facade for Carbon's Tr2VideoAdapters surface.
 *
 * Exposes at most the one adapter the browser selects (index 0) and one
 * current-screen display mode. It never enumerates hidden hardware adapters
 * or creates presentation objects. Back-buffer and render-target format
 * support come from the injected `backBufferFormats`/`renderTargetFormats`
 * policies (function, Set-like or array). Without a policy, only the
 * current display mode's format (the configured or browser-preferred canvas
 * format) is a supported back buffer, and no render-target format is.
 */
export class Tr2VideoAdapters extends IRoot
{
    /**
     * Index of the default video adapter (Carbon const DEFAULT_ADAPTER,
     * Tr2VideoAdapters.h:47, initialised from Tr2VideoAdapterInfo::DEFAULT_ADAPTER
     * at Tr2VideoAdapters.cpp:16).
     * @type {number}
     */
    DEFAULT_ADAPTER = Tr2VideoAdapters.DEFAULT_ADAPTER;

    /**
     * Detected adapter snapshots; at most the one the browser selects.
     * @type {Tr2VideoAdapter[]}
     */
    adapters = [];

    /**
     * Current-screen display-mode snapshots; at most one.
     * @type {Tr2DisplayMode[]}
     */
    displayModes = [];

    /**
     * Platform capability snapshot from the last refresh, or null before one.
     * @type {Tr2PlatformInfo|null}
     */
    platformInfo = null;

    /**
     * Adapter request failure message from the last refresh, or null.
     * @type {string|null}
     */
    probeError = null;

    _options = {};

    static DEFAULT_ADAPTER = 0;

    /**
     * Creates an adapter and display-mode facade with optional injected hosts.
     *
     * @param {object} [options={}] Injected hosts and format policies; the facade keeps a shallow copy, and Refresh
     *   merges its own options over it. Refresh lists the keys.
     */
    constructor(options = {})
    {
        super();
        this._options = { ...options };
    }

    /**
     * Refreshes browser adapter, display-mode, and capability snapshots.
     *
     * @adapted requests the browser's adapter asynchronously and rebuilds the snapshots, where Carbon refreshes
     *   Tr2VideoAdapterInfo's cached data
     * @renamed RefreshData
     * @carbon
     * @param {object} [options={}] Options merged over the stored ones and kept for later calls.
     * @param {Navigator} [options.navigator] Navigator whose `gpu` is used; defaults to `globalThis.navigator`.
     * @param {Window} [options.window] Window whose screen and size describe the display mode; defaults to
     *   `globalThis.window`.
     * @param {Screen} [options.screen] Screen for the display mode; defaults to the window's screen.
     * @param {GPU|null} [options.gpu] WebGPU entry point; when the key is present it replaces the navigator's.
     * @param {GPUAdapter|null} [options.adapter] Adapter to use; when the key is present no adapter is requested.
     * @param {GPURequestAdapterOptions} [options.adapterOptions] Options for `requestAdapter`.
     * @param {string} [options.preferredCanvasFormat] Canvas format that replaces the GPU's preferred one.
     * @param {Function|Set<*>|Array<*>} [options.backBufferFormats] Back-buffer format policy.
     * @param {Function|Set<*>|Array<*>} [options.renderTargetFormats] Render-target format policy.
     * @param {boolean} [options.taa] Passed to Tr2PlatformInfo.Detect.
     * @param {CjsWebGLProbe|boolean} [options.webgl] Passed to Tr2PlatformInfo.Detect: `false` skips the WebGL probe,
     *   a probe is reused.
     * @param {HTMLCanvasElement|OffscreenCanvas|null} [options.canvas] Passed to Tr2PlatformInfo.Detect.
     * @param {Document} [options.document] Passed to Tr2PlatformInfo.Detect.
     * @param {WebGLContextAttributes} [options.contextAttributes] Passed to Tr2PlatformInfo.Detect.
     * @returns {Promise<Tr2VideoAdapters>} This facade, with `adapters`, `displayModes`, `platformInfo` and
     *   `probeError` replaced.
     */
    async Refresh(options = {})
    {
        this._options = { ...this._options, ...options };
        const navigatorObject = this._options.navigator ?? globalThis.navigator ?? null;
        const windowObject = this._options.window ?? globalThis.window ?? null;
        const screen = this._options.screen ?? (windowObject === null ? null : windowObject.screen);
        const gpu = Object.prototype.hasOwnProperty.call(this._options, "gpu")
            ? this._options.gpu
            : navigatorObject === null ? null : navigatorObject.gpu;
        let adapter = Object.prototype.hasOwnProperty.call(this._options, "adapter")
            ? this._options.adapter
            : null;
        this.probeError = null;

        if (!Object.prototype.hasOwnProperty.call(this._options, "adapter") && gpu)
        {
            try
            {
                adapter = await gpu.requestAdapter(this._options.adapterOptions);
            }
            catch (error)
            {
                this.probeError = error instanceof Error ? error.message : String(error);
            }
        }

        this.adapters = adapter ? [ await Tr2VideoAdapter.FromGPUAdapter(adapter, { index: 0 }) ] : [];
        this.displayModes = screen ? [ Tr2DisplayMode.FromScreen(screen, windowObject, {
            format: this._preferredCanvasFormat(gpu)
        }) ] : [];
        this.platformInfo = await Tr2PlatformInfo.Detect({
            adapter,
            gpu: null,
            taa: this._options.taa,
            // Forwarded so a caller controls the WebGL probe from one place;
            // `false` skips acquiring a context, and an existing probe is reused.
            webgl: this._options.webgl,
            canvas: this._options.canvas,
            document: this._options.document,
            contextAttributes: this._options.contextAttributes
        });
        if (this.probeError && !this.platformInfo.probeError) this.platformInfo.probeError = this.probeError;
        return this;
    }

    /**
     * Refreshes adapter data using the Carbon-compatible method name.
     *
     * @adapted returns Refresh's promise, as the browser's adapter request is asynchronous
     * @param {object} [options={}] Options passed to Refresh.
     * @returns {Promise<Tr2VideoAdapters>} The result of Refresh.
     */
    RefreshData(options = {})
    {
        return this.Refresh(options);
    }

    /**
     * Returns the number of detected adapters.
     *
     * @adapted counts only the one adapter the browser selects, where Carbon counts every system adapter
     * @returns {number} 0 or 1.
     */
    GetAdapterCount()
    {
        return this.adapters.length;
    }

    /**
     * Returns one detected adapter snapshot, or null when absent.
     *
     * @adapted returns the stored snapshot, where Carbon builds a new Tr2VideoAdapter from the AL query
     * @param {number} adapterIndex The adapter index.
     * @returns {Tr2VideoAdapter|null} The adapter snapshot, or null.
     */
    GetAdapterInfo(adapterIndex)
    {
        return this.adapters[adapterIndex] ?? null;
    }

    /**
     * Returns the browser's current display-mode snapshot for an adapter.
     *
     * @adapted returns the screen snapshot taken at Refresh, where Carbon queries the adapter's current display mode
     * @param {number} [adapterIndex=0] The adapter index.
     * @returns {Tr2DisplayMode|null} The display mode, or null when the adapter or the mode is absent.
     */
    GetCurrentDisplayMode(adapterIndex = 0)
    {
        return this.adapters[adapterIndex] ? this.displayModes[0] ?? null : null;
    }

    /**
     * Returns the available browser display-mode count for a back-buffer format.
     *
     * @adapted counts only the current screen mode, as the browser lists no display modes
     * @param {number} adapterIndex The adapter index.
     * @param {*} backBufferFormat The back-buffer format, checked by SupportsBackBufferFormat.
     * @returns {number} 1 when the adapter has a display mode and supports the format, otherwise 0.
     */
    GetDisplayModeCount(adapterIndex, backBufferFormat)
    {
        return this.GetCurrentDisplayMode(adapterIndex) && this.SupportsBackBufferFormat(adapterIndex, backBufferFormat) ? 1 : 0;
    }

    /**
     * Returns one compatible display mode, or null when unavailable.
     *
     * @adapted only mode 0, the current screen mode, exists, as the browser lists no display modes
     * @param {number} adapterIndex The adapter index.
     * @param {*} backBufferFormat The back-buffer format, checked by SupportsBackBufferFormat.
     * @param {number} modeIndex The mode index; only 0 can match.
     * @returns {Tr2DisplayMode|null} The current display mode, or null.
     */
    GetDisplayMode(adapterIndex, backBufferFormat, modeIndex)
    {
        return modeIndex === 0 && this.SupportsBackBufferFormat(adapterIndex, backBufferFormat)
            ? this.GetCurrentDisplayMode(adapterIndex)
            : null;
    }

    /**
     * Reports whether an adapter supports a configured back-buffer format.
     *
     * @adapted asks the injected backBufferFormats policy, else accepts only the display mode's format, where Carbon
     *   asks the AL
     * @param {number} adapterIndex The adapter index.
     * @param {*} format The format to check against the `backBufferFormats` policy, or the display mode's format.
     * @returns {boolean} False when the adapter is absent; otherwise the policy's answer.
     */
    SupportsBackBufferFormat(adapterIndex, format)
    {
        if (!this.adapters[adapterIndex]) return false;
        return this._supportsFormat("backBufferFormats", format);
    }

    /**
     * Reports whether an adapter supports a configured render-target format.
     *
     * @adapted asks the injected renderTargetFormats policy, where Carbon asks the AL
     * @param {number} adapterIndex The adapter index.
     * @param {*} format The format to check against the `renderTargetFormats` policy.
     * @returns {boolean} False when the adapter is absent or no policy is configured; otherwise the policy's answer.
     */
    SupportsRenderTargetFormat(adapterIndex, format)
    {
        if (!this.adapters[adapterIndex]) return false;
        return this._supportsFormat("renderTargetFormats", format);
    }

    /**
     * Returns the adapter's maximum two-dimensional texture dimension.
     *
     * @adapted reads the WebGPU maxTextureDimension2D limit, where Carbon asks the AL for the maximum texture width
     * @param {number} adapterIndex The adapter index.
     * @returns {number} The adapter's `maxTextureDimension2D` limit, or 0 when the adapter is absent or the limit is
     *   not finite.
     */
    GetMaxTextureSize(adapterIndex)
    {
        const adapter = this.adapters[adapterIndex];
        if (adapter === undefined) return 0;

        const value = adapter.limits.maxTextureDimension2D;
        return Number.isFinite(value) ? Number(value) : 0;
    }

    /**
     * Detects and returns a refreshed browser adapter facade.
     *
     * @param {object} [options={}] Construction options, as Refresh lists them.
     * @returns {Promise<Tr2VideoAdapters>} A new, refreshed facade.
     */
    static async Detect(options = {})
    {
        return new Tr2VideoAdapters(options).Refresh();
    }

    /**
     * Returns the configured or browser-preferred canvas format.
     *
     * @param {GPU|null} gpu The WebGPU entry point, or null.
     * @returns {string|null} The `preferredCanvasFormat` option, else the GPU's preferred canvas format, or null
     *   without a GPU or when the GPU throws.
     */
    _preferredCanvasFormat(gpu)
    {
        if (this._options.preferredCanvasFormat) return this._options.preferredCanvasFormat;
        try
        {
            return gpu ? gpu.getPreferredCanvasFormat() : null;
        }
        catch
        {
            return null;
        }
    }

    /**
     * Reports whether a configured format collection accepts a format.
     *
     * A function policy must return literal true; a Set-like policy is asked `has`; an array policy `includes`.
     * Without a policy, only a back-buffer format equal to the display mode's format is accepted.
     *
     * @param {string} optionName `backBufferFormats` or `renderTargetFormats`.
     * @param {*} format The format to check.
     * @returns {boolean} Whether the format is accepted.
     */
    _supportsFormat(optionName, format)
    {
        const configured = this._options[optionName];
        if (typeof configured === "function") return configured(format) === true;
        if (configured && typeof configured.has === "function") return configured.has(format);
        if (Array.isArray(configured)) return configured.includes(format);

        const mode = this.displayModes[0];
        return optionName === "backBufferFormats" && mode !== undefined && mode.format !== null && format === mode.format;
    }
}



meta.decorateField(Tr2VideoAdapters, "DEFAULT_ADAPTER", type.uint32);
be.define({
  name: "Tr2VideoAdapters",
  // Tr2VideoAdapters.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "DEFAULT_ADAPTER", be.READ ],
    [ be.METHOD, "GetAdapterCount", be.WRAP ],
    [ be.METHOD, "GetAdapterInfo", be.WRAP ],
    [ be.METHOD, "GetCurrentDisplayMode", be.WRAP ],
    [ be.METHOD, "GetDisplayModeCount", be.WRAP ],
    [ be.METHOD, "GetDisplayMode", be.WRAP ],
    [ be.METHOD, "SupportsBackBufferFormat", be.WRAP ],
    [ be.METHOD, "SupportsRenderTargetFormat", be.WRAP ],
    [ be.METHOD, "GetMaxTextureSize", be.WRAP ],
    [ be.METHOD, "Refresh", be.WRAP, "RefreshData" ]
  ]
})(Tr2VideoAdapters);
