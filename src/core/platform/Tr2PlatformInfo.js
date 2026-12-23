import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { meta, type, SettingCategory, Backend, SettingBackend, SettingApplies } from "#schema";
import { CjsWebGLProbe } from "./CjsWebGLProbe.js";
import { ResolveDeviceRequirements } from "./deviceLimits.js";
import { ResolveEffectPath } from "#utils/effectPath";
import { Tr2VideoAdapter } from "./Tr2VideoAdapter.js";
import { Webgl2LightAveraging, WebgpuLightAveraging } from "#consts/render-context";

export const PlatformStaticCap = Object.freeze({
    NON_SYNCHRONIZED_LOCKS: 0,
    BUFFER_SHADER_RESOURCES: 1,
    UNORDERED_ACCESS: 2,
    COMPUTE: 3,
    TEXTURE_ARRAYS: 4,
    MSAA_SAMPLE: 5,
    TAA: 6
});

const CAPABILITY_NAMES = Object.freeze(Object.fromEntries(
    Object.entries(PlatformStaticCap).map(([ name, value ]) => [ value, name ])
));

// Source: carbonengine/trinity/Tr2PlatformInfo.h
// Source: carbonengine/trinity/Tr2PlatformInfo.cpp
// Source: carbonengine/trinity/trinityal/include/TrinityALForward.h
// CarbonEngine MIT adaptation; TrinityALForward.h:50-90 defines the platform
// macros adapted below.
//
// Carbon's version is ENTIRELY COMPILE-TIME: every accessor returns a
// preprocessor macro of whichever backend was linked, and there is no probing
// because there is nothing to probe. We select a backend at runtime, so the
// same questions become measurements - but the ANSWERS must keep Carbon's
// meaning, and one of them had drifted.
//
// GetPlatformName IS THE RESOURCE-PATH DISCRIMINATOR, NOT A DESCRIPTION.
// Tr2Effect.cpp:326 rewrites "/effect/" to "." TRINITY_PLATFORM_NAME "/", which
// is how "dx11" reaches `effect.dx11/`. Ours is what reaches `effect.webgpu/`
// and `effect.webgl/`. It previously returned "browser" / "browser-webgpu",
// which is a sentence about the host rather than the value the path needs; the
// descriptive facts live in the capability keys instead.
//
// This is also why Carbon's stub target reports "dx11" rather than "stub", with
// the source comment "In order to use the dx11 platform specific res files as
// our own". A stub engine of ours reports a real backend name for the same
// reason.
//
// THE NAME IS DERIVED BUT NOT FIXED, AND THAT DISTINCTION IS LOAD-BEARING.
// Carbon cannot separate the two - its name IS the linked backend - so Carbon
// alone would justify a hard mapping. ccpwgl's original lineage shows the
// separation: `Tw2Device.effectDir` is an ordinary mutable field, and its
// context setup REFINES the value from a runtime capability probe, switching to
// an `effect.gles2.mali<version>` directory when the renderer string matches a
// Mali part. Both are in ccpwgl's initial commit, so this is independent
// evidence rather than our own convention reflected back.
//
// (Its later `EffectProfiles` table and its `effect.dx11` / `effect.webgl2`
// entries are NOT prior art: `git log -S` puts them in commits that added our
// own Carbon container work to ccpwgl. Do not cite them as corroboration.)
//
// The backend supplies the default effect directory. Runtime configuration may
// override it, and the engine receives the resolved directory. A WebGL override
// can select another compiled-effect tree while keeping the selected backend.
//
// AND IT IS A DEFAULT FOR UNQUALIFIED PATHS ONLY. Carbon substitutes only into
// "/effect/" (Tr2Effect.cpp:320-333), so a path that already names a tree
// passes through untouched. One name is what an unqualified path becomes, not
// a partition of what may be loaded.
//
// HOW MANY TREES THAT ALLOWS IS THE BACKEND'S ANSWER, NOT THIS FIELD'S, AND THE
// TWO BACKENDS GENUINELY DIFFER. WebGL can mix: CCP's v8-format gles2 tree is
// GLSL a WebGL context compiles, so qualified paths into it load beside a
// Carbon-derived WebGL tree. WebGPU cannot: WGSL only, so a GLSL tree is
// unloadable there at any path.
//
// That asymmetry is why the override exists and is ALL it is for. We do not
// expect to ship against CCP's trees - they are a testing convenience, useful
// for comparing our output against theirs - so nothing here should grow a
// mechanism for mixing. One overridable default covers it.
//
// Anything deciding whether an already-qualified resource is loadable must ask
// the backend about the shading language rather than read this name.

/**
 * Reports browser graphics capabilities in place of Carbon's compile-time platform selection.
 * Records detected backend support and resolves WebGPU device requirements against the adapter report.
 */
@be.define({
  name: "Tr2PlatformInfo",
  // Tr2PlatformInfo.h:5-6: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2PlatformInfo_Blue.cpp:44-51, in Carbon's order.
  members: [
    [ be.PROP_RO, "platformName" ],
    [ be.PROP_RO, "platformID" ],
    [ be.PROP_RO, "isLowPerformance" ],
    [ be.METHOD, "GetStaticCap", be.WRAP ]
  ]
})
export class Tr2PlatformInfo extends IRoot
{
    /**
     * Which backend this report describes (Tr2PlatformInfo.Backend).
     * @type {string}
     */
    backend = Tr2PlatformInfo.Backend.GPU_FREE;

    /**
     * The value `GetPlatformName` answers: the platform name for the described backend, or null for none.
     * Carbon has no member (the name is the macro TRINITY_PLATFORM_NAME), so this is ours.
     *
     * @implemented
     * @type {string|null}
     */
    _platformName = null;

    /**
     * The value `GetPlatformID` answers: Carbon's TRINITY_PLATFORM build constant; always 0 here (see the constructor).
     * Carbon has no member, so this is ours.
     *
     * @implemented
     * @type {number}
     */
    _platformID = 0;

    /**
     * The value `IsLowPerformance` answers: whether the described platform is low-end.
     * Carbon has no member (the answer is the macro TRINITY_PLATFORM_IS_LOW_PERFORMACE), so this is ours.
     *
     * @implemented
     * @type {boolean}
     */
    _isLowPerformance = false;

    /**
     * The probed WebGPU adapter snapshot, or null.
     * @type {Tr2VideoAdapter|null}
     */
    adapter = null;

    /**
     * The WebGL2 probe, or null when none ran.
     * @type {CjsWebGLProbe|null}
     */
    webgl = null;

    /**
     * Probe failure message, or null.
     * @type {string|null}
     */
    probeError = null;

    /**
     * Ours: whether the browser has WebCodecs' VideoFrame with copyTo, which
     * WebGL2's WEB_CODEC light averaging needs.
     * @type {boolean}
     */
    webCodecs = false;

    _staticCaps = new Map();

    /** @carbon */
    static StaticCap = PlatformStaticCap;

    /**
     * WebGPU-only requested per-buffer ceiling, read on the next device creation.
     * Silk's native R8 volumes need 364810240/370442240 bytes of aligned upload
     * storage. Carbon also stages whole volume mips (MetalWorkQueue.mm:1145-1161;
     * Tr2TextureALDx12.cpp:743-776). This is not a total GPU memory budget.
     */
    @meta.setting({
      name: "webgpuMaxBufferSize",
      category: SettingCategory.DEVICE,
      backend: SettingBackend.WEBGPU,
      applies: SettingApplies.CREATE
    })
    static webgpuMaxBufferSize = 512 * 1024 * 1024;

    /** WebGPU-only preference for native BC DDS sampling; next WebGPU device. */
    @meta.setting({
      name: "webgpuTextureCompressionBC",
      category: SettingCategory.DEVICE,
      backend: SettingBackend.WEBGPU,
      applies: SettingApplies.CREATE
    })
    static webgpuTextureCompressionBC = true;

    /**
     * WebGPU-only native BC3 volume preference; next WebGPU device. Consumers
     * include EveSun's 3D DDS maps and EveChildCloud's aquapuff0.dds. Their
     * CjsWebgpuTextureAL.Create path retains BC3 bytes and requires both BC
     * features. R8 VTA volumes do not use either compression feature.
     */
    @meta.setting({
      name: "webgpuTextureCompressionBCSliced3D",
      category: SettingCategory.DEVICE,
      backend: SettingBackend.WEBGPU,
      applies: SettingApplies.CREATE
    })
    static webgpuTextureCompressionBCSliced3D = true;

    /** WebGPU-only preference for read-write float storage textures, which reflection fog reads back; next WebGPU device. */
    @meta.setting({
      name: "webgpuTextureFormatsTier2",
      category: SettingCategory.DEVICE,
      backend: SettingBackend.WEBGPU,
      applies: SettingApplies.CREATE
    })
    static webgpuTextureFormatsTier2 = true;

    /** WebGPU-only preference for partial edge BC blocks on the next WebGPU device. */
    @meta.setting({
      name: "webgpuTextureCompressionUnaligned",
      category: SettingCategory.DEVICE,
      backend: SettingBackend.WEBGPU,
      applies: SettingApplies.CREATE
    })
    static webgpuTextureCompressionUnaligned = true;

    /**
     * WebGPU-only preference for the next device. ShadowDepth samples Carbon's
     * D32_FLOAT atlas through an R32_FLOAT view with LINEAR minification
     * (Tr2ShadowMap.cpp:228-248,278-291; Tr2SamplerStateALDx11.cpp:35-39).
     * The backend's r32float depth copy requires this optional capability.
     */
    @meta.setting({
      name: "webgpuFloat32Filterable",
      category: SettingCategory.DEVICE,
      backend: SettingBackend.WEBGPU,
      applies: SettingApplies.CREATE
    })
    static webgpuFloat32Filterable = true;

    /**
     * Ours: how the WebGL2 backend takes a playing video's average colour, for
     * the lights banners and planes derive from it (Carbon averages each
     * decoded frame, VpxDecoder.cpp:255-272). APPROXIMATION reads back a small
     * mip of the video texture; WEB_CODEC averages the frame's planes through
     * WebCodecs, falling back to APPROXIMATION where WebCodecs is missing; OFF
     * takes none. APPROXIMATION is the default: its 0.6-level difference is
     * invisible in a light, and WebCodecs costs main-thread spikes.
     */
    @meta.setting({
      name: "webgl2LightAveraging",
      category: SettingCategory.VIDEO,
      backend: SettingBackend.WEBGL2,
      enum: Webgl2LightAveraging
    })
    static webgl2LightAveraging = Webgl2LightAveraging.APPROXIMATION;

    /**
     * Ours: how the WebGPU backend takes a playing video's average colour.
     * COMPUTE is an exact compute reduction of the video texture; OFF takes none.
     */
    @meta.setting({
      name: "webgpuLightAveraging",
      category: SettingCategory.VIDEO,
      backend: SettingBackend.WEBGPU,
      enum: WebgpuLightAveraging
    })
    static webgpuLightAveraging = WebgpuLightAveraging.COMPUTE;

    /**
     * Each backend's video average colour mode in effect: the settings, with
     * WebGL2's WEB_CODEC falling back to APPROXIMATION where WebCodecs is
     * missing. A texture's backend reads its own.
     *
     * @param {boolean} webCodecs Whether WebCodecs is available (detectWebCodecs).
     * @returns {{ webgl2: number, webgpu: number }} A Webgl2LightAveraging and a WebgpuLightAveraging value.
     */
    static resolveLightAveraging(webCodecs)
    {
        const webgl2 = Tr2PlatformInfo.webgl2LightAveraging;
        return { // alloc: one small record per average-colour sample.
            webgl2: webgl2 === Webgl2LightAveraging.WEB_CODEC && !webCodecs ? Webgl2LightAveraging.APPROXIMATION : webgl2,
            webgpu: Tr2PlatformInfo.webgpuLightAveraging
        };
    }

    /**
     * Whether a realm has WebCodecs' VideoFrame with copyTo.
     *
     * @param {object} [host] The realm, the global one by default.
     * @returns {boolean} Whether it does.
     */
    static detectWebCodecs(host = globalThis)
    {
        const VideoFrameClass = host.VideoFrame;
        return typeof VideoFrameClass === "function" && typeof VideoFrameClass.prototype.copyTo === "function";
    }

    // Carbon selects a backend by which shared library the launcher loads, so
    // its static caps always describe exactly one backend. Ours are probed at
    // runtime, and the caps must still describe ONE - a report claiming WebGPU's
    // compute capability on a machine that will run the WebGL engine is worse
    // than no report. This names which backend the caps below are about; a
    // library still chooses its own engine and may choose the lesser one.

    /** Which backend a capability report describes. */
    static Backend = Backend;

    /**
     * The platform name each backend reports by default, which is the path
     * segment a compiled effect is resolved through: `effect/` becomes
     * `effect.webgpu/` or `effect.webgl/`, exactly as Carbon's `dx11` becomes
     * `effect.dx11/`. The orchestrator may name another tree: one that loads
     * shipped `dx11` containers and translates them (CjsLibrary `effects`)
     * reports `dx11`, as Carbon's stub target does "in order to use the dx11
     * platform specific res files as our own" (TrinityALForward.h:68).
     */
    static PlatformName = Object.freeze({
        stub: null,
        webgpu: "webgpu",
        webgl2: "webgl"
    });

    /**
     * Creates a browser platform capability report.
     *
     * @param {object} [values={}] Already-detected values; each absent one takes its default.
     * @param {string} [values.backend] The Backend the report describes; defaults to GPU_FREE.
     * @param {string|null} [values.platformName] Effect-path platform name; defaults to the backend's PlatformName.
     * @param {number} [values.platformID=0] Platform id.
     * @param {boolean} [values.isLowPerformance=false] Whether the platform is low-end.
     * @param {Tr2VideoAdapter|null} [values.adapter=null] The probed WebGPU adapter report.
     * @param {CjsWebGLProbe|null} [values.webgl=null] The WebGL2 probe.
     * @param {string|null} [values.probeError=null] Probe failure message.
     * @param {boolean} [values.webCodecs=false] Whether WebCodecs is available.
     * @param {Object<string, boolean>} [values.staticCaps={}] Static capabilities by PlatformStaticCap name; only a
     *   literal true counts.
     */
    constructor(values = {})
    {
        super();
        this.backend = values.backend ?? Tr2PlatformInfo.Backend.GPU_FREE;
        this._platformName = values.platformName ?? Tr2PlatformInfo.PlatformName[this.backend] ?? null;
        // Carbon's TRINITY_PLATFORM is a per-backend build constant (dx11 = 2,
        // stub = 5, dx12 = 6, metal = 10) naming targets that do not exist
        // here, so a browser value in that numbering would be a fabrication.
        // It stays zero, as it has been, and nothing reads it.
        this._platformID = values.platformID ?? 0;
        this._isLowPerformance = values.isLowPerformance ?? false;
        this.adapter = values.adapter ?? null;
        this.webgl = values.webgl ?? null;
        this.probeError = values.probeError ?? null;
        this.webCodecs = values.webCodecs ?? false;
        const { staticCaps = {} } = values;
        for (const name of Object.keys(PlatformStaticCap)) this._staticCaps.set(name, staticCaps[name] === true);
    }

    /**
     * The AL platform name abbreviation: the path segment a compiled effect is resolved through.
     *
     * Carbon: Tr2PlatformInfo::GetPlatformName (trinity/trinity/Tr2PlatformInfo.cpp:7-10;
     * Tr2PlatformInfo.h:24).
     *
     * @adapted Carbon returns the compile-time macro TRINITY_PLATFORM_NAME of the linked backend; this
     *   returns the name of the backend that was probed, or null when there is none (see the head of this file).
     * @returns {string|null} The platform name.
     * @carbon
     */
    GetPlatformName()
    {
        return this._platformName;
    }

    /**
     * The AL platform id.
     *
     * Carbon: Tr2PlatformInfo::GetPlatformID (trinity/trinity/Tr2PlatformInfo.cpp:12-15;
     * Tr2PlatformInfo.h:25).
     *
     * @adapted Carbon returns the build constant TRINITY_PLATFORM (dx11 = 2, stub = 5, dx12 = 6, metal = 10),
     *   which names targets that do not exist here; a browser value in that numbering would be invented, so
     *   this answers 0 unless the host supplies one.
     * @returns {number} The platform id.
     * @carbon
     */
    GetPlatformID()
    {
        return this._platformID;
    }

    /**
     * Whether the AL platform is low-end.
     *
     * Carbon: Tr2PlatformInfo::IsLowPerformance (trinity/trinity/Tr2PlatformInfo.cpp:40-43;
     * Tr2PlatformInfo.h:28).
     *
     * @adapted Carbon returns the macro TRINITY_PLATFORM_IS_LOW_PERFORMACE of the linked backend; this
     *   returns what the probe measured (a WebGPU fallback adapter), false for WebGL.
     * @returns {boolean} Whether the platform is low-end.
     * @carbon
     */
    IsLowPerformance()
    {
        return this._isLowPerformance;
    }

    /**
     * platformName (MAP_PROPERTY_READONLY): Carbon's property over GetPlatformName, which the macro calls.
     * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2PlatformInfo_Blue.cpp:47).
     *
     * @implemented
     * @type {string|null}
     * @returns {string|null} The result of GetPlatformName.
     */
    @type.string
    get platformName()
    {
        return this.GetPlatformName();
    }

    /**
     * platformID (MAP_PROPERTY_READONLY): Carbon's property over GetPlatformID, which the macro calls.
     * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2PlatformInfo_Blue.cpp:48).
     *
     * @implemented
     * @type {number}
     * @returns {number} The result of GetPlatformID.
     */
    @type.uint32
    get platformID()
    {
        return this.GetPlatformID();
    }

    /**
     * isLowPerformance (MAP_PROPERTY_READONLY): Carbon's property over IsLowPerformance, which the macro calls.
     * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2PlatformInfo_Blue.cpp:49).
     *
     * @implemented
     * @type {boolean}
     * @returns {boolean} The result of IsLowPerformance.
     */
    @type.boolean
    get isLowPerformance()
    {
        return this.IsLowPerformance();
    }

    /**
     * Reports one named or numeric static platform capability.
     *
     * @adapted reads the probed caps, TAA included, and also takes a cap name, where Carbon returns the linked
     *   backend's TRINITY_PLATFORM_SUPPORTS_* macros and false for TAA and NON_SYNCHRONIZED_LOCKS
     * @param {string|number} capability A PlatformStaticCap name, or its numeric value.
     * @returns {boolean} Whether the capability is present; false for an unknown capability.
     */
    GetStaticCap(capability)
    {
        const name = typeof capability === "string"
            ? capability
            : CAPABILITY_NAMES[capability];
        return name ? this._staticCaps.get(name) === true : false;
    }

    // The WebGL keys are SEPARATE keys, not a reinterpretation of the WebGPU
    // ones. `webgpu === false` states only that WebGPU is absent; it is not
    // evidence that WebGL2 is present, and a behavior selecting a WebGL engine
    // needs the positive fact.

    /**
     * Returns an immutable capability record suitable for CjsLibrary.
     *
     * @returns {object} A new record: the backend, whether WebGPU is present, the WebGL probe's keys (or `webgl2:
     *   false`), each static capability, the adapter's WebGPU features and limits, `lowPerformance` and `webCodecs`.
     */
    GetCapabilities()
    {
        const adapter = this.adapter;
        return {
            backend: this.backend,
            webgpu: adapter !== null,
            ...(this.webgl === null ? { webgl2: false } : this.webgl.GetCapabilities()),
            nonSynchronizedLocks: this.GetStaticCap(PlatformStaticCap.NON_SYNCHRONIZED_LOCKS),
            bufferShaderResources: this.GetStaticCap(PlatformStaticCap.BUFFER_SHADER_RESOURCES),
            unorderedAccess: this.GetStaticCap(PlatformStaticCap.UNORDERED_ACCESS),
            compute: this.GetStaticCap(PlatformStaticCap.COMPUTE),
            textureArrays: this.GetStaticCap(PlatformStaticCap.TEXTURE_ARRAYS),
            msaaSample: this.GetStaticCap(PlatformStaticCap.MSAA_SAMPLE),
            taa: this.GetStaticCap(PlatformStaticCap.TAA),
            webgpuFeatures: adapter === null ? [] : adapter.features,
            webgpuLimits: adapter === null ? {} : adapter.limits,
            lowPerformance: this.IsLowPerformance(),
            webCodecs: this.webCodecs
        };
    }

    /**
     * Resolves a content demand into a GPUDeviceDescriptor for the probed
     * adapter, plus the demands dropped so `requestDevice` would not reject.
     *
     * This is the library's decision, and an engine receives the result through
     * its injectable `deviceDescriptor` option rather than deciding for itself.
     * WebGPU requires explicit feature/limit negotiation, which Carbon has no
     * equivalent for. WebGPU settings are optional preferences;
     * demand remains the caller's required content capabilities. Unmet content
     * requirements are returned separately so selection can refuse that content.
     * Requested settings are a snapshot; active values must come from GPUDevice.
     * CREATE settings never mutate an already-created device. An unpublished
     * settings patch can be resolved without changing the registered owners.
     * @adapted Browser device negotiation uses explicit pending settings before publication.
     * @param {{limits?: Object<string, number>, features?: Iterable<string>, label?: string}} [demand={}] The content's
     *   required limits and features, and an optional device label.
     * @param {string} [backend=this.backend] The candidate Backend; anything but WEBGPU gets an empty descriptor.
     * @param {object} [settings={}] Pending WebGPU settings (`webgpuMaxBufferSize` and the `webgpu*` feature switches);
     *   an absent one takes the registered value.
     * @returns {object} `descriptor`, `unsatisfiedLimits` and `unavailableFeatures`; for WebGPU also
     *   `requestedSettings` and `unsupportedPreferences`.
     */
    ResolveDeviceRequirements(demand = {}, backend = this.backend, settings = {})
    {
        // Selection can prefer WebGL on a machine whose detected default is
        // WebGPU. Use the candidate's backend, never the effect-path override.
        if (backend !== Tr2PlatformInfo.Backend.WEBGPU)
        {
            return { descriptor: {}, unsatisfiedLimits: [], unavailableFeatures: [] };
        }
        const requestedSettings = {
            webgpuMaxBufferSize: settings.webgpuMaxBufferSize ?? Tr2PlatformInfo.webgpuMaxBufferSize,
            webgpuTextureCompressionBC: settings.webgpuTextureCompressionBC ?? Tr2PlatformInfo.webgpuTextureCompressionBC,
            webgpuTextureCompressionBCSliced3D: settings.webgpuTextureCompressionBCSliced3D ?? Tr2PlatformInfo.webgpuTextureCompressionBCSliced3D,
            webgpuTextureCompressionUnaligned: settings.webgpuTextureCompressionUnaligned ?? Tr2PlatformInfo.webgpuTextureCompressionUnaligned,
            webgpuFloat32Filterable: settings.webgpuFloat32Filterable ?? Tr2PlatformInfo.webgpuFloat32Filterable,
            webgpuTextureFormatsTier2: settings.webgpuTextureFormatsTier2 ?? Tr2PlatformInfo.webgpuTextureFormatsTier2
        };
        const features = [];
        if (requestedSettings.webgpuFloat32Filterable) features.push("float32-filterable");
        if (requestedSettings.webgpuTextureFormatsTier2) features.push("texture-formats-tier2");
        if (requestedSettings.webgpuTextureCompressionUnaligned) features.push("texture-compression-unaligned");
        if (requestedSettings.webgpuTextureCompressionBC)
        {
            features.push("texture-compression-bc");
            if (requestedSettings.webgpuTextureCompressionBCSliced3D) features.push("texture-compression-bc-sliced-3d");
        }
        const preferences = ResolveDeviceRequirements({
            limits: { maxBufferSize: requestedSettings.webgpuMaxBufferSize }, features
        }, this.adapter);
        const required = ResolveDeviceRequirements(demand, this.adapter);
        const limits = { ...preferences.descriptor.requiredLimits };
        for (const [name, value] of Object.entries(required.descriptor.requiredLimits ?? {}))
        {
            limits[name] = Math.max(limits[name] ?? 0, value);
        }
        const resolved = ResolveDeviceRequirements({
            limits,
            features: new Set([ ...(preferences.descriptor.requiredFeatures ?? []), ...(required.descriptor.requiredFeatures ?? []) ]),
            label: demand.label
        }, this.adapter);
        return {
            ...required,
            descriptor: resolved.descriptor,
            requestedSettings,
            unsupportedPreferences: {
                limits: preferences.unsatisfiedLimits,
                features: preferences.unavailableFeatures,
                ...(!requestedSettings.webgpuTextureCompressionBC && requestedSettings.webgpuTextureCompressionBCSliced3D
                    ? { dependencies: [ { feature: "texture-compression-bc-sliced-3d", requires: "webgpuTextureCompressionBC" } ] } : {})
            }
        };
    }

    /**
     * WebGPU must negotiate capabilities; this descriptor-only helper refuses unmet content requirements.
     *
     * Throws Error naming each unmet limit and feature.
     *
     * @param {object} [demand={}] The content demand, as ResolveDeviceRequirements takes it.
     * @returns {GPUDeviceDescriptor} The resolved descriptor.
     */
    GetDeviceDescriptor(demand = {})
    {
        const result = this.ResolveDeviceRequirements(demand);
        if (result.unsatisfiedLimits.length || result.unavailableFeatures.length)
        {
            throw new Error(`Required WebGPU content capabilities unavailable: ${result.unsatisfiedLimits.map(entry => entry.name).concat(result.unavailableFeatures).join(", ")}`);
        }
        return result.descriptor;
    }

    /**
     * Resolves an authored effect path against this report's platform name.
     * The engine is handed a resolved path and never computes one.
     *
     * @param {string} path Authored or compiled effect path.
     * @param {object} [options={}] Resolution options.
     * @param {string} [options.shaderModel] Shader quality tier; the resolver's default when absent.
     * @returns {string} The compiled path.
     */
    ResolveEffectPath(path, options = {})
    {
        return ResolveEffectPath(path, { shaderModel: options.shaderModel, platformName: this.GetPlatformName() });
    }

    /**
     * Reports both backends without committing either. A null canvas is GPU-free.
     * Uses disposable canvases and a disposable WebGPU adapter/device. Injected
     * adapters are consumed by this probe; a renderer must request a fresh one.
     * Plain Node has no browser GPU to probe; explicit injected hosts allow tests.
     * prove:true runs isolated 2D usage proofs before releasing each probe device;
     * tolerances specify RGBA8 byte differences by format and usage.
     * @adapted D3D11Info's short-lived device query becomes browser backend discovery.
     * @param {object} [options={}] Probe options; also passed to Tr2VideoAdapter.detect and CjsWebGLProbe.Detect.
     * @param {HTMLCanvasElement|OffscreenCanvas|null} [options.canvas] Null returns a GPU-free report without probing.
     * @param {Navigator} [options.navigator] Navigator whose `gpu` is used; defaults to `globalThis.navigator`.
     * @param {GPU|null} [options.gpu] WebGPU entry point; when the key is present it replaces the navigator's.
     * @param {GPUAdapter|null} [options.adapter] Adapter to probe; when the key is present no adapter is requested.
     * @param {GPURequestAdapterOptions} [options.adapterOptions] Options for `requestAdapter`.
     * @param {CjsWebGLProbe|boolean} [options.webgl] `false` skips the WebGL probe; a probe is used as given.
     * @param {string} [options.platformName] Platform name that replaces the backend's default.
     * @param {boolean} [options.taa] Whether the application runs TAA; only literal true sets the TAA cap.
     * @param {object} [options.host] Realm checked for WebCodecs; the global one by default.
     * @param {boolean} [options.prove] Whether to run the format/usage proofs.
     * @param {object} [options.tolerances] Per-format/usage RGBA8 byte tolerances for the proofs.
     * @returns {Promise<Tr2PlatformInfo>} The report.
     */
    static async Detect(options = {})
    {
        if (options.canvas === null) return new Tr2PlatformInfo();
        const navigatorObject = options.navigator ?? globalThis.navigator ?? null;
        const gpu = Object.prototype.hasOwnProperty.call(options, "gpu") ? options.gpu
            : navigatorObject === null ? null : navigatorObject.gpu;
        let adapter = null;
        let probeError = null;
        try
        {
            let gpuAdapter = null;
            if (Object.prototype.hasOwnProperty.call(options, "adapter")) gpuAdapter = options.adapter;
            else if (gpu) gpuAdapter = await gpu.requestAdapter(options.adapterOptions);
            if (gpuAdapter) adapter = await Tr2VideoAdapter.detect(gpuAdapter, options);
        }
        catch (error)
        {
            probeError = error instanceof Error ? error.message : String(error);
        }
        const limits = adapter === null ? {} : adapter.limits;
        const hasWebGPU = adapter !== null;

        // Probed even when WebGPU answered, because "which backends exist" and
        // "which backend was selected" are different questions and a caller may
        // legitimately compose the WebGL library on a WebGPU-capable machine.
        // Skipped only when the caller says so, since acquiring a context is
        // not free.
        const webgl = options.webgl === false
            ? new CjsWebGLProbe({ available: false })
            : (options.webgl ?? CjsWebGLProbe.Detect(options));

        const backend = hasWebGPU
            ? Tr2PlatformInfo.Backend.WEBGPU
            : (webgl.available ? Tr2PlatformInfo.Backend.WEBGL2 : Tr2PlatformInfo.Backend.GPU_FREE);

        // A WebGL2 machine gets WebGL2's answers, which are not WebGPU's with
        // the flags cleared: texture arrays and multisampling are genuinely
        // present, while compute, storage buffers and image load/store are
        // genuinely absent from the API.
        if (backend === Tr2PlatformInfo.Backend.WEBGL2)
        {
            return new Tr2PlatformInfo({
                // Configuration wins over derivation; see the note above.
                platformName: options.platformName,
                isLowPerformance: false,
                adapter,
                webgl,
                backend,
                probeError: probeError ?? webgl.probeError,
                webCodecs: Tr2PlatformInfo.detectWebCodecs(options.host),
                staticCaps: { ...webgl.GetStaticCaps(), TAA: options.taa === true }
            });
        }

        const storageBuffers = Number(limits.maxStorageBuffersPerShaderStage) > 0;
        const storageTextures = Number(limits.maxStorageTexturesPerShaderStage) > 0;
        const staticCaps = {
            // Browser WebGPU exposes only synchronized async mapping.
            NON_SYNCHRONIZED_LOCKS: false,
            BUFFER_SHADER_RESOURCES: hasWebGPU && (
                storageBuffers || Number(limits.maxUniformBuffersPerShaderStage) > 0
            ),
            UNORDERED_ACCESS: hasWebGPU && (storageBuffers || storageTextures),
            COMPUTE: hasWebGPU && Number(limits.maxComputeWorkgroupSizeX) > 0,
            TEXTURE_ARRAYS: hasWebGPU && Number(limits.maxTextureArrayLayers) > 1,
            // Multisampled textures and texture_multisampled_2d are core WebGPU.
            MSAA_SAMPLE: hasWebGPU,
            // DELIBERATE DEVIATION. Carbon declares TAA and NON_SYNCHRONIZED_LOCKS
            // in its StaticCap enum but handles neither in the switch, so both
            // fall to `default: return false` and TRINITY_SUPPORTS_TAA is never
            // read - its HANDLE_APPLICATION_CAP macro is defined and never used
            // (Tr2PlatformInfo.cpp:22-37). TAA is genuinely an application
            // choice, so ours honours the caller's answer rather than porting
            // dead code. NON_SYNCHRONIZED_LOCKS stays false, which agrees with
            // both Carbon's behavior and the browser's.
            TAA: options.taa === true
        };

        return new Tr2PlatformInfo({
            platformName: options.platformName,
            isLowPerformance: adapter !== null && adapter.isFallbackAdapter,
            adapter,
            webgl,
            backend,
            probeError: probeError ?? webgl.probeError,
            webCodecs: Tr2PlatformInfo.detectWebCodecs(options.host),
            staticCaps
        });
    }
}

