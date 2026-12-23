import { ProveWebGPUFormats } from "./webgpuFormatProofs.js";
import { TEXTURE_FORMATS } from "../../trinityal/webgpu/core/textureLayout.js";
import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { optionalString, snapshotFeatures, snapshotWebIdl } from "./browserHelpers.js";
import { Tr2VideoDriver } from "./Tr2VideoDriver.js";

/**
 * Privacy-respecting browser snapshot of Carbon's Tr2VideoAdapter
 * (Tr2VideoAdapters.h), a read-only report the adapter query fills.
 *
 * Records the browser-visible adapter info, sorted feature names, numeric
 * limits, fallback status and a Tr2VideoDriver. Native identifiers, versions,
 * dates and switchable-GPU flags stay null when the browser withholds them;
 * nothing is inferred from the user agent or adapter name. `architecture`,
 * `isFallbackAdapter`, `features` and `limits` are WebGPU facts Carbon's
 * adapter info does not have.
 */
export class Tr2VideoAdapter extends IRoot
{
    /** Video adapter index. */
    index = 0;

    /**
     * m_info.revision (Tr2AdapterStructures.h:47), or null: no row maps it; the "revision" row reads subSystemID.
     * @carbon
     */
    _revision = null;

    /** Adapter device name, or null. */
    deviceName = null;

    /** Human-readable adapter name, or null. */
    description = null;

    /** Adapter device ID, or null. */
    deviceID = null;

    /** Adapter sub-system ID, or null. */
    subSystemID = null;

    /** Adapter vendor ID, or null. */
    vendorID = null;

    /** Video driver name, or null. */
    driver = null;

    /** Video driver version, or null. */
    driverVersion = null;

    /** WebGPU adapter architecture, or null. */
    architecture = null;

    /** Stable browser-visible adapter identifier, or null. */
    deviceIdentifier = null;

    /** Whether WebGPU reported a fallback (software) adapter. */
    isFallbackAdapter = false;

    /** Sorted WebGPU feature names. */
    features = [];

    /** WebGPU numeric limits. */
    limits = {};

    /** Advertised format/usage support from the AL table, not hardware proof. */
    formatClaims = {};

    /** Independent outcomes per tested usage; separate from advertised claims. */
    formatProofs = {};

    /** Batched readback count; zero when proofs were not requested. */
    proofReadbacks = 0;

    /** Features actually enabled on the disposable probe device. */
    enabledFeatures = [];

    /** Limits actually granted to the disposable probe device. */
    deviceLimits = {};

    /** The adapter's driver report. */
    driverInfo = new Tr2VideoDriver();

    /**
     * Carbon's GetDeviceIdentifierString: the stable adapter identifier, or an
     * empty string when the browser exposes none.
     *
     * @adapted returns the stored browser identifier, where Carbon formats the adapter's device GUID
     * @returns {string} The identifier.
     * @carbon
     */
    GetDeviceIdentifierString()
    {
        return this.deviceIdentifier ?? "";
    }

    /**
     * Carbon's GetDriverInfo: a new driver report holding a copy of this
     * adapter's driver info.
     *
     * @adapted copies the driver report taken from the GPUAdapter info, where Carbon queries
     *   Tr2DriverUtilities::GetDriverVersion for the device ID
     * @returns {Tr2VideoDriver} The copy.
     */
    GetDriverInfo()
    {
        return Object.assign(new Tr2VideoDriver(), this.driverInfo);
    }

    /**
     * Creates an adapter report from a GPUAdapter, as Carbon's adapter query
     * fills its report from the device.
     *
     * @adapted Browser adapter metadata and AL format claims replace the native adapter query.
     * @param {object} adapter A GPUAdapter-like object.
     * @param {object} [overrides] Fields that replace what the adapter reports, such as `index`.
     * @returns {Promise<Tr2VideoAdapter>} The report.
     */
    static async FromGPUAdapter(adapter, overrides = {})
    {
        if (!adapter || typeof adapter !== "object") throw new TypeError("Tr2VideoAdapter requires a GPUAdapter-like object.");

        let rawInfo = adapter.info ?? null;
        if (!rawInfo && typeof adapter.requestAdapterInfo === "function") rawInfo = await adapter.requestAdapterInfo();
        const info = snapshotWebIdl(rawInfo);
        const vendor = optionalString(info.vendor);
        const architecture = optionalString(info.architecture);
        const device = optionalString(info.device);

        const result = new Tr2VideoAdapter();
        result.index = Number.isSafeInteger(overrides.index) ? overrides.index : 0;
        result._revision = overrides.revision ?? null;
        result.deviceName = optionalString(overrides.deviceName ?? device ?? architecture);
        result.description = optionalString(overrides.description ?? info.description);
        result.deviceID = optionalString(overrides.deviceID ?? device);
        result.subSystemID = optionalString(overrides.subSystemID);
        result.vendorID = optionalString(overrides.vendorID ?? vendor);
        result.driver = optionalString(overrides.driver ?? info.driver);
        result.driverVersion = overrides.driverVersion ?? info.driverVersion ?? null;
        result.architecture = optionalString(overrides.architecture ?? architecture);
        result.deviceIdentifier = optionalString(overrides.deviceIdentifier
            ?? ([ vendor, architecture, device ].filter(Boolean).join(":") || null));
        result.isFallbackAdapter = overrides.isFallbackAdapter ?? info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false;
        result.features = Array.from(snapshotFeatures(adapter.features), String).sort();
        result.limits = { ...snapshotWebIdl(adapter.limits) };
        result.formatClaims = Tr2VideoAdapter._readFormatClaims(result.features);
        result.driverInfo = Tr2VideoDriver.FromGPUAdapterInfo(info);
        return result;
    }

    /**
     * Records WebGPU claims only for formats the texture AL supports.
     * @adapted WebGPU feature negotiation replaces D3D11 CheckFormatSupport.
     * @param {string[]} features The adapter's sorted feature names.
     * @returns {object} Claims by format name, each with `sample`, `filter`, `render` and `texture3D` flags.
     */
    static _readFormatClaims(features)
    {
        const claims = {};
        for (const [ name, layout ] of TEXTURE_FORMATS)
        {
            const sample = !layout.feature || features.includes(layout.feature);
            const compressed = layout.blockWidth > 1;
            claims[name] = {
                sample,
                filter: sample && (!name.endsWith("32float") || features.includes("float32-filterable")),
                render: !compressed,
                texture3D: sample && (!compressed || features.includes("texture-compression-bc-sliced-3d"))
            };
        }
        return claims;
    }

    /**
     * Creates and releases the device used only for discovery; retains no GPU handles.
     * prove:true also exercises 2D usages; tolerances are per-format/usage RGBA8
     * byte differences after the documented observation transform.
     * @adapted D3D11Info creates short-lived devices; WebGPU needs explicit feature requests.
     * @param {object} adapter A GPUAdapter-like object.
     * @param {object} [options] Discovery options.
     * @param {boolean} [options.prove=false] Whether to run the 2D format/usage proofs.
     * @param {object} [options.tolerances] Per-format/usage RGBA8 byte tolerances for the proofs.
     * @returns {Promise<Tr2VideoAdapter>} The report, with enabled features, device limits and any proofs.
     */
    static async detect(adapter, options = {})
    {
        const result = await Tr2VideoAdapter.FromGPUAdapter(adapter);
        const requested = new Set();
        for (const layout of TEXTURE_FORMATS.values())
        {
            if (layout.feature && result.features.includes(layout.feature)) requested.add(layout.feature);
        }
        // timestamp-query is enabled here so the library can request it: the GPU timers refuse without it.
        for (const name of [ "float32-filterable", "texture-compression-bc-sliced-3d", "float32-blendable",
            "depth-clip-control", "texture-formats-tier2", "texture-compression-unaligned", "timestamp-query" ])
        {
            if (result.features.includes(name)) requested.add(name);
        }
        const device = await adapter.requestDevice({ requiredFeatures: Array.from(requested).sort() });
        try
        {
            result.enabledFeatures = Array.from(snapshotFeatures(device.features), String).sort();
            result.deviceLimits = { ...snapshotWebIdl(device.limits) };
            if (options.prove === true)
            {
                const proof = await ProveWebGPUFormats(device, result.formatClaims, options);
                result.formatProofs = proof.formatProofs;
                result.proofReadbacks = proof.readbacks;
            }
            return result;
        }
        finally
        {
            device.destroy();
        }
    }

}



meta.decorateField(Tr2VideoAdapter, "index", type.uint32);
meta.decorateField(Tr2VideoAdapter, "driver", type.string);
meta.decorateField(Tr2VideoAdapter, "description", type.wstring);
meta.decorateField(Tr2VideoAdapter, "deviceName", type.string);
meta.decorateField(Tr2VideoAdapter, "driverVersion", type.int64);
meta.decorateField(Tr2VideoAdapter, "vendorID", type.uint32);
meta.decorateField(Tr2VideoAdapter, "deviceID", type.uint32);
meta.decorateField(Tr2VideoAdapter, "subSystemID", type.uint32);
meta.decorateField(Tr2VideoAdapter, "deviceIdentifier", type.string);
be.define({
  name: "Tr2VideoAdapter",
  // Tr2VideoAdapters.h:60-61: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "index", be.READ ],
    [ be.ATTR, "driver", be.READ ],
    [ be.ATTR, "description", be.READ ],
    [ be.ATTR, "deviceName", be.READ ],
    [ be.ATTR, "driverVersion", be.READ ],
    [ be.ATTR, "vendorID", be.READ ],
    [ be.ATTR, "deviceID", be.READ ],
    [ be.ATTR, "subSystemID", be.READ ],
    // CE-247 bug: Carbon maps "revision" onto m_info.subSystemID, not m_info.revision (Tr2VideoAdapters_Blue.cpp:25-26). Reproduced.
    [ be.ATTR, "revision", be.READ, "subSystemID" ],
    [ be.PROP_RO, "deviceIdentifier" ],
    [ be.METHOD, "GetDriverInfo", be.WRAP ]
  ]
})(Tr2VideoAdapter);
