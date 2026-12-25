import { SelectBackend } from "./platform/backendSelection.js";
import { Backend } from "#exposure/meta";
import { TriTextureRes } from "../trinity/resources/texture/TriTextureRes.js";
import { CjsLibraryBackendWebgpu } from "./CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackendWebgl } from "./CjsLibraryBackendWebgl.js";
import { CjsLibraryBackendStub } from "./CjsLibraryBackendStub.js";

/** The class that probes, realizes and configures each backend, by its Backend constant. */
const OWNERS = {
    [Backend.WEBGPU]: CjsLibraryBackendWebgpu,
    [Backend.WEBGL2]: CjsLibraryBackendWebgl,
    [Backend.GPU_FREE]: CjsLibraryBackendStub
};

/**
 * The library's backend: it probes the candidates, picks one, realizes it and produces its abstraction layer,
 * and configures what depends on it (the effect policy and the texture-load policy). Its job ends there:
 * rendering, sizing and device loss are the device's (`TriDevice`), and the AL hides the backends' differences.
 * Modelled on: D3D11Info::InitializeD3D (d3dinfo/D3D11Info.cpp:130-217)
 * and the client's platform choice; browser candidate ranking is our extension.
 */
export class CjsLibraryBackend
{
    /** The selected Backend constant (GPU_FREE for the stub); null before acquisition. */
    name = null;

    /** The abstraction layer the library hands to the main render context; null before acquisition. */
    al = null;

    /** The present parameters the layer's device was created with, which the library hands to the TriDevice; null before acquisition. */
    presentParameters = null;

    /** The selection report, shared with its caller for realization updates. */
    _decision = null;

    /** Disposable-probe evidence; SelectBackend applies the cache preference. */
    _probeCache = new Map();

    /** The one acquisition; a second call joins it. */
    _acquisition = null;

    /** Releases what the backend class acquired besides the AL (the WebGPU device, the WebGL context); null when nothing. */
    _release = null;

    /** Releases the texture-load policy installed for this backend; null until configured. */
    _releaseLoadCompression = null;

    /**
     * Selects from supplied candidates and returns configuration to its caller.
     * @adapted Browser selection retains evidence without owning configuration or a live device.
     * @param {object} [options] Existing selector configuration, canvas, alphaMode and probe inputs.
     * @returns {Promise<{report: object, configuration: object}>} The retained report and unretained configuration.
     */
    async Select(options = {})
    {
        const result = await SelectBackend({ ...options, cache: this._probeCache });
        this._decision = result.report;
        return result;
    }

    /**
     * Selects and realizes one backend, once: a second call joins the first. Resolves to the library
     * configuration with the selected backend's effect policy in its `effects` section.
     * @adapted Browser backend acquisition replaces the native client's device creation.
     * @param {object} options Acquisition inputs.
     * @param {object} options.configuration The library configuration; its `backends` section steers selection.
     * @param {object|null} [options.canvas=null] The page canvas; none selects GPU-free.
     * @param {string} [options.alphaMode="opaque"] Canvas compositing.
     * @param {string[]} [options.preference] Legacy candidate order, mapped to `backends.given` and `request`.
     * @returns {Promise<object>} The configuration, with the realized backend's effects.
     */
    Acquire(options)
    {
        this._acquisition ??= this._Acquire(options);
        return this._acquisition;
    }

    /**
     * Acquire's body.
     * @adapted Browser backend acquisition replaces the native client's device creation.
     * @param {object} options See Acquire.
     * @returns {Promise<object>} The configuration, with the realized backend's effects.
     */
    async _Acquire({ configuration, canvas = null, alphaMode = "opaque", preference })
    {
        // Compatibility input for existing callers; configuration is canonical and cannot silently
        // conflict with a second requested order.
        if (preference !== undefined && Object.keys(configuration.backends).length)
            throw new TypeError("Use backends configuration instead of combining it with preference.");
        if (preference !== undefined) configuration = { ...configuration, backends: { given: preference, request: preference[0] ?? null } };
        const prepared = await this.Select({ configuration, canvas, alphaMode });
        const { report } = prepared;
        const entry = report.candidates.find(candidate => candidate.name === report.effective);
        const Owner = OWNERS[report.effective];
        try
        {
            report.realized = { backend: report.effective, ...await Owner.create(this, { canvas, entry, alphaMode }) };
            const defaults = Owner.getEffectConfiguration(entry);
            const effects = { ...defaults, ...prepared.configuration.effects };
            if (report.effective !== Backend.GPU_FREE && effects.target !== defaults.target)
                throw new Error("Effect target does not match the selected backend.");
            prepared.configuration.effects = effects;
            report.committed = true;
            return prepared.configuration;
        }
        catch (error)
        {
            this.Shutdown();
            throw error;
        }
    }

    /**
     * Returns detached selection and realization evidence.
     * @adapted Browser callers inspect the decision without acquiring its mutable report.
     * @returns {object|null} A report copy, or null before successful selection.
     */
    GetDecision()
    {
        return this._decision === null ? null : structuredClone(this._decision);
    }

    /**
     * Gives the texture loads of a resource manager the compressed formats the selected backend allows, before
     * anything loads; each backend class derives them from its device (`getCompressedFormats`).
     * @adapted Browser texture-load evidence is scoped to the acquired device.
     * @param {object} resMan The resource manager whose texture loads follow the policy.
     * @returns {void}
     */
    ConfigureTextureLoads(resMan)
    {
        const decision = this._decision;
        const evidence = decision.candidates.find(entry => entry.name === decision.effective).evidence;
        this._releaseLoadCompression = TriTextureRes.configureLoadCompression(resMan,
            OWNERS[decision.effective].getCompressedFormats(evidence, decision.realized.enabledFeatures ?? []));
    }

    /**
     * Discards probe evidence and marks the retained decision inactive.
     * @adapted Browser shutdown invalidates session evidence while retaining diagnostics.
     * @returns {void}
     */
    Invalidate()
    {
        this._probeCache.clear();
        if (this._decision !== null) this._decision.committed = false;
    }

    /**
     * Releases the backend: the texture-load policy, the abstraction layer and what was acquired for it.
     * Runs after Trinity's shutdown.
     * @adapted Browser device and context release replace the native client's device teardown.
     * @returns {void}
     */
    Shutdown()
    {
        this.Invalidate();
        this._acquisition = null;
        if (this._releaseLoadCompression !== null)
        {
            this._releaseLoadCompression();
            this._releaseLoadCompression = null;
        }
        if (this.al !== null)
        {
            this.al.Destroy();
            this.al = null;
        }
        this.presentParameters = null;
        if (this._release !== null)
        {
            this._release();
            this._release = null;
        }
        this.name = null;
    }
}
