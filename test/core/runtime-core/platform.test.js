import assert from "node:assert/strict";
import test from "node:test";
import {
    PlatformStaticCap,
    Tr2DisplayMode,
    Tr2PlatformInfo,
    Tr2VideoAdapter,
    Tr2VideoAdapters,
    Tr2VideoDriver
} from "../../../npm/dist/core/index.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../../support/classRows.js";
import { MarkerTag } from "../../support/markerTags.js";
const { propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

function fakeAdapter()
{
    return {
        info: {
            vendor: "test-vendor",
            architecture: "test-architecture",
            device: "test-device",
            description: "Privacy-filtered test adapter",
            isFallbackAdapter: false
        },
        features: new Set([ "timestamp-query", "texture-compression-bc" ]),
        limits: {
            maxStorageBuffersPerShaderStage: 8,
            maxStorageTexturesPerShaderStage: 4,
            maxUniformBuffersPerShaderStage: 12,
            maxComputeWorkgroupSizeX: 256,
            maxTextureArrayLayers: 256,
            maxTextureDimension2D: 8192
        }
    };
}

test("Tr2PlatformInfo reports observed browser WebGPU capabilities", async () =>
{
    const platform = await Tr2PlatformInfo.Detect({ adapter: fakeAdapter(), taa: true });

    assert.equal(platform.platformName, "webgpu", "the platform name is the effect.<name> path segment, as Carbon's dx11 is");
    assert.equal(platform.GetStaticCap(PlatformStaticCap.NON_SYNCHRONIZED_LOCKS), false);
    assert.equal(platform.GetStaticCap(PlatformStaticCap.BUFFER_SHADER_RESOURCES), true);
    assert.equal(platform.GetStaticCap("UNORDERED_ACCESS"), true);
    assert.equal(platform.GetStaticCap(PlatformStaticCap.COMPUTE), true);
    assert.equal(platform.GetStaticCap(PlatformStaticCap.TEXTURE_ARRAYS), true);
    assert.equal(platform.GetStaticCap(PlatformStaticCap.MSAA_SAMPLE), true);
    assert.equal(platform.GetStaticCap(PlatformStaticCap.TAA), true);
});

test("Tr2PlatformInfo leaves unavailable browser capabilities false", async () =>
{
    const platform = await Tr2PlatformInfo.Detect({ gpu: null });
    assert.equal(platform.platformName, null, "no backend, no platform name");
    assert.equal(platform.GetCapabilities().webgpu, false);
    assert.equal(platform.GetStaticCap(PlatformStaticCap.COMPUTE), false);
});

test("Tr2VideoAdapter and Tr2VideoDriver preserve only browser-visible information", async () =>
{
    const adapter = await Tr2VideoAdapter.FromGPUAdapter(fakeAdapter());
    const driver = adapter.GetDriverInfo();

    assert.equal(adapter.vendorID, "test-vendor");
    assert.equal(adapter.deviceID, "test-device");
    assert.equal(adapter.GetDeviceIdentifierString(), "test-vendor:test-architecture:test-device");
    assert.deepEqual(adapter.features, [ "texture-compression-bc", "timestamp-query" ]);
    assert.equal(adapter.limits.maxTextureDimension2D, 8192);
    assert.ok(driver instanceof Tr2VideoDriver);
    assert.equal(driver.driverVendor, "test-vendor");
    assert.equal(driver.driverVersion, null);
    assert.equal(driver.driverDate, null);
});

test("Tr2DisplayMode snapshots the current Screen without inventing mode data", () =>
{
    const mode = Tr2DisplayMode.FromScreen({
        width: 1920,
        height: 1080,
        availWidth: 1900,
        availHeight: 1040,
        colorDepth: 24,
        pixelDepth: 24,
        isExtended: true,
        orientation: { type: "landscape-primary", angle: 0 }
    }, { devicePixelRatio: 2 });

    assert.equal(mode.width, 1920);
    assert.equal(mode.availHeight, 1040);
    assert.equal(mode.pixelRatio, 2);
    assert.equal(mode.refreshRateNumerator, 0);
    assert.equal(mode.format, null);
});

test("Tr2VideoAdapters exposes the single adapter selected by the browser", async () =>
{
    const adapter = fakeAdapter();
    const gpu = {
        requestAdapter: async () => adapter,
        getPreferredCanvasFormat: () => "bgra8unorm"
    };
    const manager = await Tr2VideoAdapters.Detect({
        gpu,
        screen: { width: 1280, height: 720, availWidth: 1280, availHeight: 700 },
        window: { devicePixelRatio: 1.5 },
        renderTargetFormats: new Set([ "rgba16float" ])
    });

    assert.equal(manager.GetAdapterCount(), 1);
    assert.equal(manager.GetAdapterInfo(0).description, "Privacy-filtered test adapter");
    assert.equal(manager.GetCurrentDisplayMode(0).format, "bgra8unorm");
    assert.equal(manager.GetDisplayModeCount(0, "bgra8unorm"), 1);
    assert.equal(manager.GetDisplayModeCount(0, "rgba8unorm"), 0);
    assert.equal(manager.SupportsRenderTargetFormat(0, "rgba16float"), true);
    assert.equal(manager.GetMaxTextureSize(0), 8192);
});

test("Tr2PlatformInfo's properties are accessors over Carbon's getters (Tr2PlatformInfo_Blue.cpp:47-49)", async () =>
{
    const platform = await Tr2PlatformInfo.Detect({ adapter: fakeAdapter() });

    assert.equal(platform.GetPlatformName(), "webgpu");
    assert.equal(platform.GetPlatformID(), 0);
    assert.equal(platform.IsLowPerformance(), false);
    assert.equal(platform.platformName, platform.GetPlatformName());
    assert.equal(platform.platformID, platform.GetPlatformID());
    assert.equal(platform.isLowPerformance, platform.IsLowPerformance());

    const configured = new Tr2PlatformInfo({ platformName: "gles2.mali400", platformID: 7, isLowPerformance: true });
    assert.equal(configured.GetPlatformName(), "gles2.mali400");
    assert.equal(configured.GetPlatformID(), 7);
    assert.equal(configured.IsLowPerformance(), true);
    assert.equal(configured.platformName, "gles2.mali400", "the accessor reads through the getter");
    assert.throws(() => { configured.platformName = "x"; }, TypeError, "MAP_PROPERTY_READONLY has no setter");

    for (const [ name, row ] of [ [ "platformName", "MAP_PROPERTY_READONLY" ], [ "platformID", "MAP_PROPERTY_READONLY" ], [ "isLowPerformance", "MAP_PROPERTY_READONLY" ] ])
    {
        const property = propertyRows(Tr2PlatformInfo).find(entry => entry.name === name);
        assert.equal(property.role === "property" && property.getProperty !== null && property.setProperty === null, row === "MAP_PROPERTY_READONLY", name);
    }
    for (const method of [ "GetPlatformName", "GetPlatformID", "IsLowPerformance" ])
    {
        assert.equal(MarkerTag("Tr2PlatformInfo", method), "adapted", method);
    }
});

test("WebCodecs detection and the light-averaging modes it resolves", async t =>
{
    const { Webgl2LightAveraging: GL, WebgpuLightAveraging: GPU } = await import("../../../npm/dist/global/consts/graphics/index.js");
    const previous = Tr2PlatformInfo.webgl2LightAveraging;
    t.after(() => { Tr2PlatformInfo.webgl2LightAveraging = previous; });
    const withCodecs = { VideoFrame: class { copyTo() {} } };
    assert.equal(Tr2PlatformInfo.detectWebCodecs({}), false);
    assert.equal(Tr2PlatformInfo.detectWebCodecs({ VideoFrame: class {} }), false, "copyTo is required");
    assert.equal(Tr2PlatformInfo.detectWebCodecs(withCodecs), true);
    assert.equal(Tr2PlatformInfo.webgl2LightAveraging, GL.APPROXIMATION, "WebGL2 default");
    assert.equal(Tr2PlatformInfo.webgpuLightAveraging, GPU.COMPUTE, "WebGPU default");
    assert.deepEqual(Tr2PlatformInfo.resolveLightAveraging(true), { webgl2: GL.APPROXIMATION, webgpu: GPU.COMPUTE });
    Tr2PlatformInfo.webgl2LightAveraging = GL.WEB_CODEC;
    assert.equal(Tr2PlatformInfo.resolveLightAveraging(true).webgl2, GL.WEB_CODEC);
    assert.equal(Tr2PlatformInfo.resolveLightAveraging(false).webgl2, GL.APPROXIMATION, "no WebCodecs: the approximation");
    Tr2PlatformInfo.webgl2LightAveraging = GL.OFF;
    assert.equal(Tr2PlatformInfo.resolveLightAveraging(true).webgl2, GL.OFF);
    assert.equal(GL.OFF, GPU.OFF);
    assert.equal(new Set([ ...Object.values(GL), ...Object.values(GPU) ]).size, 4, "only OFF is shared");
    const platform = await Tr2PlatformInfo.Detect({ adapter: null, webgl: false, host: withCodecs });
    assert.equal(platform.GetCapabilities().webCodecs, true);
});
