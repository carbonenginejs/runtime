import { Failed } from "../trinityal/ALResult.js";
import { CjsWebgpuDevice } from "../trinityal/webgpu/CjsWebgpuDevice.js";
import { CjsWebgpuRenderContextAL } from "../trinityal/webgpu/CjsWebgpuRenderContextAL.js";
import { CjsWebgpuRenderTarget } from "../trinityal/webgpu/core/CjsWebgpuRenderTarget.js";
import { Tr2VideoAdapter } from "./platform/Tr2VideoAdapter.js";
import { Backend } from "#exposure/meta";
import { Tr2PlatformInfo } from "./platform/Tr2PlatformInfo.js";
import { ResolveDeviceRequirements } from "./platform/deviceLimits.js";
import { snapshotWebIdl } from "./platform/browserHelpers.js";
import { CjsWebgpuFormat } from "#resource/formats/webgpu";
import { CompressedFormatsFromProofs } from "./platform/formatProofs.js";

/**
 * Probes WebGPU support, resolves unpublished device configuration from its evidence and realizes the selected device.
 * Modelled on: D3D11Info::InitializeD3D (d3dinfo/D3D11Info.cpp:130-217)
 * browser feature negotiation uses the existing WebGPU probe and device-limit resolver.
 */
export class CjsLibraryBackendWebgpu
{
    /**
     * Collects detached WebGPU evidence using the disposable probe.
     * @adapted Browser asynchronous probing returns evidence without retaining device handles.
     * @returns {Promise<object>} Adapter, enabled support and format proof snapshots.
     */
    static async probe()
    {
        const report = await Tr2PlatformInfo.Detect({ webgl: false, prove: true });
        const source = report.adapter;
        if (report.probeError) throw new Error(report.probeError);
        if (source === null)
        {
            const error = new Error(`${Backend.WEBGPU} unavailable`);
            error.code = "CJS_BACKEND_UNSUPPORTED";
            throw error;
        }
        return {
            capabilities: structuredClone(report.GetCapabilities()),
            adapter: {
                deviceIdentifier: source.deviceIdentifier, description: source.description,
                isFallbackAdapter: source.isFallbackAdapter, features: [...source.features], limits: { ...source.limits }
            },
            contextAttributes: null,
            limits: { ...source.limits },
            enabledFeatures: [...source.enabledFeatures],
            enabledExtensions: [],
            formatClaims: structuredClone(source.formatClaims),
            formatProofs: structuredClone(source.formatProofs)
        };
    }

    /**
     * Resolves requested device features and limits against enabled probe support.
     * @adapted WebGPU negotiation derives an unpublished descriptor without acquiring a device.
     * @param {object} evidence Detached WebGPU probe evidence.
     * @param {object} configuration Library configuration.
     * @returns {object} Device inputs and unsatisfied requirements.
     */
    static resolveConfiguration(evidence, configuration)
    {
        const options = configuration.backends ?? {};
        // Feature preferences may use only what the disposable device actually enabled.
        // A format's 2D proof is not a proof of float precision or 3D usage.
        const adapter = { features: evidence.enabledFeatures, limits: evidence.limits };
        const platform = new Tr2PlatformInfo({ adapter, backend: Backend.WEBGPU });
        const { webgpu = {} } = options;
        const explicit = webgpu.device ?? null;
        const demand = options.require ?? {};
        if (explicit !== null && Object.keys(explicit).some(key => !["label", "requiredFeatures", "requiredLimits"].includes(key)))
            throw new TypeError("Unsupported WebGPU device descriptor entry.");
        if (explicit !== null && ((explicit.requiredFeatures !== undefined
            && (!Array.isArray(explicit.requiredFeatures) || explicit.requiredFeatures.some(value => typeof value !== "string")))
            || (explicit.requiredLimits !== undefined && (explicit.requiredLimits === null
                || typeof explicit.requiredLimits !== "object" || Array.isArray(explicit.requiredLimits)))
            || (explicit.label !== undefined && typeof explicit.label !== "string")))
            throw new TypeError("Invalid WebGPU device descriptor.");
        const defaults = explicit === null ? platform.ResolveDeviceRequirements({}, Backend.WEBGPU, configuration.settings ?? {}) : null;
        const base = explicit === null ? defaults.descriptor : explicit;
        const features = [...new Set([...(base.requiredFeatures ?? []), ...(demand.features ?? [])])];
        const limits = { ...base.requiredLimits };
        // Preserve the existing browser renderer's content budget, bounded by the probe.
        if (explicit === null)
        {
            for (const [key, ceiling] of Object.entries({ maxSampledTexturesPerShaderStage: Infinity,
                maxStorageTexturesPerShaderStage: 16, maxTextureDimension2D: 16384 }))
                if (evidence.limits[key] !== undefined) limits[key] = Math.min(ceiling, evidence.limits[key]);
            // timestamp-query backs the GPU timers (CjsWebgpuGpuTimerAL), which refuse without it, as Metal's do.
            for (const feature of ["depth-clip-control", "float32-blendable", "timestamp-query"])
                if (evidence.enabledFeatures.includes(feature)) features.push(feature);
        }
        for (const [key, value] of Object.entries(demand.limits ?? {})) limits[key] = Math.max(limits[key] ?? 0, value);
        const resolved = ResolveDeviceRequirements({ features, limits, label: base.label }, adapter);
        return { configuration: { deviceDescriptor: resolved.descriptor,
            unsupportedPreferences: defaults === null ? null : defaults.unsupportedPreferences },
            unavailableFeatures: resolved.unavailableFeatures, unsatisfiedLimits: resolved.unsatisfiedLimits };
    }

    /**
     * Acquires the selected fresh adapter, realizes its already-resolved device request and composes the AL on
     * the library's backend. The device and the canvas configuration are released by the backend's Shutdown,
     * also when creation fails after the device was acquired.
     * @adapted Browser adapters are reacquired after disposable probing and checked against its evidence.
     * @param {import("./CjsLibraryBackend.js").CjsLibraryBackend} backend The library's backend, which receives the AL.
     * @param {object} options Selected acquisition inputs.
     * @param {object} options.canvas Destination canvas.
     * @param {object} options.entry Selected candidate evidence and device descriptor.
     * @param {string} options.alphaMode Canvas compositing mode.
     * @returns {Promise<object>} Realization evidence: the device's enabled features and limits.
     */
    static async create(backend, { canvas, entry, alphaMode })
    {
        if (!canvas) throw new TypeError("A graphics backend requires a canvas.");
        const adapter = await globalThis.navigator.gpu.requestAdapter();
        if (!adapter) throw new Error("The selected WebGPU adapter is no longer available.");
        const actual = await Tr2VideoAdapter.FromGPUAdapter(adapter);
        const expected = entry.evidence.adapter;
        // Browsers can hide identity. Compare every exposed field and capability;
        // equality cannot establish a unique physical GPU where identity is withheld.
        if (actual.deviceIdentifier !== expected.deviceIdentifier || actual.description !== expected.description
            || actual.isFallbackAdapter !== expected.isFallbackAdapter
            || actual.features.length !== expected.features.length
            || actual.features.some((feature, index) => feature !== expected.features[index])
            || Object.keys(actual.limits).length !== Object.keys(expected.limits).length
            || Object.entries(expected.limits).some(([key, value]) => actual.limits[key] !== value))
            throw new Error("The fresh WebGPU adapter does not match the probe evidence.");
        const device = await adapter.requestDevice(entry.configuration.deviceDescriptor);
        backend._release = () => device.destroy();

        // The GPU provider and the descriptor stay on the boundary: after a loss its Recreate asks the provider for a
        // fresh adapter and a device with the same features and limits, as Carbon's ChangeDevice creates its new
        // device with the present parameters it kept (TriDevice.cpp:341-406).
        const webgpu = new CjsWebgpuDevice({ gpu: globalThis.navigator.gpu, adapter, device,
            deviceDescriptor: entry.configuration.deviceDescriptor, shaderStage: globalThis.GPUShaderStage });
        backend._release = () => webgpu.Destruct();
        const context = canvas.getContext("webgpu");
        if (!context) throw new Error("The canvas has no WebGPU context.");
        // @adapted A WebGPU swap-chain texture can be copied from only when created with COPY_SRC, while a D3D11 back
        // buffer always can: Carbon's ApplyDistortion copies the destination it draws into, which may be the back
        // buffer (EveSpaceSceneRenderDriver.cpp:64-65).
        const renderTarget = new CjsWebgpuRenderTarget(webgpu, {
            canvas, context, format: globalThis.navigator.gpu.getPreferredCanvasFormat(),
            depthFormat: "depth24plus", sampleCount: 1, alphaMode, extraUsage: globalThis.GPUTextureUsage.COPY_SRC
        });
        backend._release = () =>
        {
            renderTarget.Destruct();
            webgpu.Destruct();
        };
        backend.presentParameters = { mode: { width: canvas.width, height: canvas.height }, outputWindow: canvas };
        renderTarget.Configure(backend.presentParameters.mode);
        backend.name = Backend.WEBGPU;
        backend.al = new CjsWebgpuRenderContextAL({ webgpu, renderTarget });
        if (Failed(backend.al.CreateDevice())) throw new Error("WebGPU device creation failed");
        return { enabledFeatures: [...device.features].sort(), limits: snapshotWebIdl(device.limits) };
    }

    /**
     * The compressed formats texture loads may produce on this device: none without `texture-compression-bc`;
     * 3D textures only with `texture-compression-bc-sliced-3d`; sizes that are not multiples of 4 only with
     * `texture-compression-unaligned` (https://gpuweb.github.io/gpuweb/#dom-gpufeaturename-texture-compression-unaligned).
     * Ours: Carbon never asks, because dx11 always samples BC.
     * @param {object} evidence The selected candidate's probe evidence.
     * @param {Iterable<string>} enabledFeatures The device's enabled features.
     * @returns {{texture2D: string[], texture3D: string[], unaligned: boolean}} The allowed compressed formats.
     */
    static getCompressedFormats(evidence, enabledFeatures)
    {
        const features = new Set(enabledFeatures);
        if (!features.has("texture-compression-bc")) return { texture2D: [], texture3D: [], unaligned: false };
        return CompressedFormatsFromProofs(evidence.formatProofs, {
            texture3D: features.has("texture-compression-bc-sliced-3d"),
            unaligned: features.has("texture-compression-unaligned")
        });
    }

    /**
     * The `effects` configuration WebGPU draws: shipped dx11 containers translated to WGSL as they load.
     * @param {object} _entry The selected candidate.
     * @returns {object} The configuration's `effects` section.
     */
    static getEffectConfiguration(_entry)
    {
        return { source: "dx11", target: "webgpu", translator: CjsWebgpuFormat };
    }
}
