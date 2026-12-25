import { Tr2RenderContextALWebgl2 } from "../trinityal/webgl2/Tr2RenderContextALWebgl2.js";
import { CjsWebglFormat } from "#resource/formats/webgl";
import { Backend } from "#exposure/meta";
import { Tr2PlatformInfo } from "./platform/Tr2PlatformInfo.js";
import { Failed } from "../trinityal/ALResult.js";
import { CompressedFormatsFromProofs } from "./platform/formatProofs.js";

/**
 * The options dx11 effects are lowered to GLSL with: packed lights, within the
 * texture units the device reports for each stage. `LightProfileArray` stays
 * its own sampler array, the packager's default, and is dropped only where a
 * stage would not fit. `packedLightProfiles` stays off: it reads profiles from
 * a region of the packed light texture that the WebGL2 AL does not fill. Plain
 * data, so a translation in a worker takes them with its request.
 *
 * @param {{vertex: number, pixel: number}} textureUnitBudget The device's
 *   MAX_VERTEX_TEXTURE_IMAGE_UNITS and MAX_TEXTURE_IMAGE_UNITS.
 * @returns {object} The translator options.
 */
function Webgl2TranslatorOptions(textureUnitBudget)
{
  return { localLights: "packed-texture", textureUnitBudget,
    emitterOptions: { lightPackedTexture: { dataTexelBase: 2097152 }, packedLightProfiles: false, depthRange: "forward", clipYFlip: true } };
}


/**
 * Probes WebGL2 support, derives its per-stage texture-unit budget and realizes the selected context.
 * Modelled on: D3D11Info::InitializeD3D (d3dinfo/D3D11Info.cpp:130-217)
 * browser extension and format evidence comes from the existing disposable WebGL probe.
 */
export class CjsLibraryBackendWebgl
{
    /**
     * Collects detached WebGL2 evidence using the disposable probe.
     * @adapted Browser context attributes are inputs to the probe; no context handle is retained.
     * @param {object} options Probe inputs.
     * @param {string} options.alphaMode Canvas compositing mode.
     * @returns {Promise<object>} Context inputs, enabled support and format proof snapshots.
     */
    static async probe({ alphaMode })
    {
        const report = await Tr2PlatformInfo.Detect({ gpu: null, prove: true,
            contextAttributes: { alpha: alphaMode !== "opaque", antialias: false, depth: false, stencil: false } });
        const source = report.webgl;
        if (report.probeError) throw new Error(report.probeError);
        if (source === null || !source.available)
        {
            const error = new Error(`${Backend.WEBGL2} unavailable`);
            error.code = "CJS_BACKEND_UNSUPPORTED";
            throw error;
        }
        return {
            capabilities: structuredClone(report.GetCapabilities()),
            adapter: null,
            contextAttributes: { alpha: alphaMode !== "opaque", antialias: false, depth: false, stencil: false },
            limits: { ...source.limits },
            enabledFeatures: [],
            enabledExtensions: [...source.enabledExtensions],
            formatClaims: structuredClone(source.formatClaims),
            formatProofs: structuredClone(source.formatProofs)
        };
    }

    /**
     * Resolves the requested texture-unit budget independently for each shader stage.
     * @adapted WebGL2 limits bound the unpublished effect configuration.
     * @param {object} evidence Detached WebGL2 probe evidence.
     * @param {object} configuration Library configuration.
     * @returns {object} Per-stage budget and empty device-request requirements.
     */
    static resolveConfiguration(evidence, configuration)
    {
        const { webgl2 = {} } = configuration.backends ?? {};
        const requested = webgl2.textureUnits;
        const textureUnitBudget = {
            vertex: Math.min(requested ?? Infinity, evidence.limits.MAX_VERTEX_TEXTURE_IMAGE_UNITS),
            pixel: Math.min(requested ?? Infinity, evidence.limits.MAX_TEXTURE_IMAGE_UNITS)
        };
        return { configuration: { textureUnitBudget }, unavailableFeatures: [], unsatisfiedLimits: [] };
    }

    /**
     * Acquires the selected WebGL context, verifies its evidence and composes its AL on the library's backend.
     * The context is released by the backend's Shutdown, also when creation fails after it was acquired.
     * @adapted Browser context acquisition preserves probed attributes and releases failed contexts.
     * @param {import("./CjsLibraryBackend.js").CjsLibraryBackend} backend The library's backend, which receives the AL.
     * @param {object} options Selected acquisition inputs.
     * @param {object} options.canvas Destination canvas.
     * @param {object} options.entry Selected candidate evidence and texture budget.
     * @returns {object} Realization evidence: none beyond the probe's for WebGL2.
     */
    static create(backend, { canvas, entry })
    {
        if (!canvas) throw new TypeError("A graphics backend requires a canvas.");
        const gl = canvas.getContext("webgl2", entry.evidence.contextAttributes);
        if (!gl) throw new Error("The selected WebGL2 context is no longer available.");
        backend._release = () =>
        {
            const extension = gl.getExtension("WEBGL_lose_context");
            if (extension) extension.loseContext();
        };
        for (const extension of entry.evidence.enabledExtensions)
            if (!gl.getExtension(extension)) throw new Error(`WebGL2 lost probed extension ${extension}.`);
        for (const [key, value] of Object.entries(entry.evidence.limits))
            if (gl.getParameter(gl[key]) !== value) throw new Error(`WebGL2 limit ${key} no longer matches the probe.`);
        if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("Content HDR targets require EXT_color_buffer_float");
        backend.name = Backend.WEBGL2;
        backend.al = new Tr2RenderContextALWebgl2({ gl });
        backend.presentParameters = { mode: { width: canvas.width, height: canvas.height }, outputWindow: canvas };
        if (Failed(backend.al.CreateDevice(backend.presentParameters)))
            throw new Error(`${Backend.WEBGL2} device creation failed`);
        return {};
    }

    /**
     * The compressed formats texture loads may produce on this context: those its probe proved with the BC
     * extensions enabled, 3D included where the texture3D proof passed. Sizes must be multiples of 4:
     * WEBGL_compressed_texture_s3tc, EXT_texture_compression_rgtc and EXT_texture_compression_bptc reject a base
     * level whose width or height is not with INVALID_OPERATION (registry.khronos.org/webgl/extensions).
     * Ours: Carbon never asks, because dx11 always samples BC.
     * @param {object} evidence The selected candidate's probe evidence.
     * @param {Iterable<string>} _enabledFeatures Unused: WebGL has no device features.
     * @returns {{texture2D: string[], texture3D: string[], unaligned: boolean}} The allowed compressed formats.
     */
    static getCompressedFormats(evidence, _enabledFeatures)
    {
        return CompressedFormatsFromProofs(evidence.formatProofs, { texture3D: true, unaligned: false });
    }

    /**
     * The `effects` configuration WebGL2 draws: shipped dx11 containers lowered to GLSL as they load,
     * within the selected texture-unit budget, one permutation at a time.
     * @param {object} entry The selected candidate, with its texture-unit budget.
     * @returns {object} The configuration's `effects` section.
     */
    static getEffectConfiguration(entry)
    {
        return { source: "dx11", target: "webgl", translator: CjsWebglFormat,
            translatorOptions: Webgl2TranslatorOptions(entry.configuration.textureUnitBudget), permutations: "onDemand" };
    }
}
