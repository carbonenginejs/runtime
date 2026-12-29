import { BeClasses } from "#exposure/registry";
import { color } from "#math/color";
import { GradientPrefix, RasterizeGradient } from "../procedural/gradientTexture.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { RealizeTexture } from "../../core/Tr2ImageIOHelpers.js";
import { TriDevice } from "../../core/device/TriDevice.js";
import { g_currentFrameCounter } from "../../core/device/currentFrameCounter.js";
import { mipLevelSkipCount } from "../../core/device/mipLevelSkipCount.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { blue as blueService } from "#blue/blue";
import { CjsGifFormat } from "#resource/formats/gif";
import { CjsBmpFormat } from "#resource/formats/bmp";
import { CjsTgaFormat } from "#resource/formats/tga";
import { CjsJpegFormat } from "#resource/formats/jpeg";
import { CjsVtaFormat } from "#resource/formats/vta";
import { CjsPngFormat } from "#resource/formats/png";
import * as CcpLog from "#logging";
import { CjsImageFormat } from "#resource/format";
import { CjsDdsFormat } from "#resource/formats/dds";
import { CJS_COMPRESS_BC7, compressionPixelFormat, isCompressionSourceSupported } from "#resource/codecs/bcn";
import { PixelFormat as P, TextureType as T, IsCompressedFormat, BufferUsageFlags, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { ALResult, Failed, Tr2TextureAL } from "#trinityal";
import { PixelFormatFromCanonical } from "../../../trinityal/consts/formats.js";
import { compressBitmapAsync } from "../../core/Tr2DxtCompressor.js";
import { DECODE_BITMAP_CALLBACK, IMAGE_DECODE_FORMATS } from "#resource/imageio/decode-callbacks";
import { BeCallbackMan, BlueCallbackMan } from "../../../blue/services/BlueCallbackMan.js";
import { asUint8Array } from "#resource/format/bytes";
import { getResourceExtension } from "#utils/path";
import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/TriTextureRes.h
// Source: trinity/trinity/Resources/TriTextureRes.cpp
// Source: trinity/trinity/Resources/TriTextureRes_Blue.cpp
import { meta, type, SettingCategory, SettingApplies } from "#schema";
import { BitmapDimensions, HostBitmap, ImageIO, LoadParameters, Metadata } from "#imageio";
import "../../core/imageioDefinitions.js";
import { TriStorageFlags, Tr2ALMemoryType } from "#consts/graphics";
import { BlueAsyncRes, IBlueResource, ICacheable } from "#blue";
import { IsSolidColorTexturePath, RasterizeSolidColor } from "../procedural/solidColorTexture.js";
import { Tr2Event } from "#trinity/core/Tr2Event";
import { ITriTextureRes } from "./ITriTextureRes.js";
import { Tr2TexturePipeline } from "../../texturePipeline/Tr2TexturePipeline.js";
import { ITr2TextureProvider } from "../../core/ITr2TextureProvider.js";
import { CpuDataMode } from "../cpuDataMode.js";
import {
  resourceBoundaryError,
  resourceFormatRequiredError,
  resourcePayloadError
} from "../resourceBoundary.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

// TriTextureRes.cpp:24: the memory textures hold, the sum of their `_memoryUse`.
const textureResBytes = new CcpStaticStatisticsEntry("Trinity/textureResBytes", false, CcpStatisticsType_t.CST_MEMORY, "Size of memory occupied by textures.");

/** INVALID_LOD (TriTextureRes.cpp:76): no mip has been requested. */
const INVALID_LOD = 0xffffffff;

/** Stable DDS reader identity preserves ReadFormatOnce sharing. */
const DDS_BITMAP_DESCRIPTOR = { Format: CjsDdsFormat, defaults: { emit: "bitmap" } };

/** Texture LOAD evidence belongs here, not on the resource manager or worker. */
const loadCompressionPolicies = new WeakMap();

/** Encoded candidates retain their decoded source only until texture publication or shutdown. */
const pendingLoadCompression = new WeakMap();

/** Snapshots the configured LOAD preference, explicit role and the formats this manager's device allows. */
function snapshotLoadCompression(resMan, role)
{
  return { enabled: TriTextureRes.compressUncompressedTextures, role, policy: loadCompressionPolicies.get(resMan) ?? null };
}

/**
 * Resource record that owns Carbon-style texture identity and validated
 * HostBitmap data with mirrored dimension/format
 * metadata, while engine packages decide what those facts become on a device.
 *
 * Device realization currently creates the backend texture; this resource
 * RETAINS the one Trinity makes for it, as Carbon's does
 * (`m_texture`), so every parameter sharing the resource binds one texture.
 *
 * No own teardown hook: Carbon's destructor (Resources/TriTextureRes.cpp:155-160) only unregisters from
 * Tr2TextureLodManager, and the constructor's RegisterTexture (cpp:152) is unported, so nothing is registered.
 */
export class TriTextureRes extends BlueAsyncRes
{
  /** Carbon: BLUE_REGISTER_RESOURCE_EXTENSION (trinity/trinity/Resources/TriTextureRes.cpp:46-55). */
  static extensions = ["dds", "png", "sdd", "tga", "jpg", "jpeg", "bmp", "ecs", "ctr", "vta"];

  /** Our GIF route extends Carbon's image list for the browser ImageIO decoder. */
  static additionalExtensions = ["gif"];

  /**
   * Formats for the declared extensions. Null means no image format reads the extension;
   * it does not advertise a decoder. ImageIO still selects registered image handlers.
   * A .ctr is an object file, a Tr2TexturePipeline, which Initialize loads with LoadObject.
   */
  static extensionFormats = {
    dds: CjsDdsFormat, png: CjsPngFormat, sdd: null, tga: CjsTgaFormat,
    jpg: CjsJpegFormat, jpeg: CjsJpegFormat, bmp: CjsBmpFormat,
    ecs: null, ctr: null, vta: CjsVtaFormat, gif: CjsGifFormat
  };

  /** Declared by Carbon, not routed here. */
  static unroutedExtensions = {
    sdd: "declared by Carbon, not routed here: no image handler",
    ecs: "declared by Carbon, not routed here: no image handler"
  };

  /**
   * Whether a path names a texture pipeline file.
   *
   * Carbon: IsCtrPath (trinity/trinity/Resources/TriTextureRes.cpp:58-62).
   *
   * @implemented
   * @param {string} name Resource path.
   * @returns {boolean} True for a path longer than its ".ctr" ending.
   */
  static _isCtrPath(name)
  {
    return name.length > 4 && name.endsWith(".ctr");
  }

  /**
   * Installs the compressed formats the selected device allows, for this manager's subsequent texture loads.
   * Preferences remain LOAD settings; changing device evidence does not reboot the cache.
   *
   * @adapted Internal browser startup delivery for optional encoding; no native device query is needed.
   * @internal
   * @param {object} resMan Resource manager whose texture loads use these formats.
   * @param {{texture2D: string[], texture3D: string[], unaligned: boolean}} policy The allowed compressed formats,
   *   by canonical name, for 2D and 3D textures, and whether sizes that are not multiples of 4 may be compressed.
   * @returns {Function} Release this installation when its backend is released.
   */
  static configureLoadCompression(resMan, policy)
  {
    const previous = loadCompressionPolicies.get(resMan);
    if (previous) previous.active = false;
    const record = { ...structuredClone(policy), active: true };
    loadCompressionPolicies.set(resMan, record);
    return () => {
      record.active = false;
      if (loadCompressionPolicies.get(resMan) === record) loadCompressionPolicies.delete(resMan);
    };
  }

  /**
   * Our asynchronous ImageIO decode bridge uses Carbon's BeCallbackMan worker owner.
   *
   * @adapted Ours: BeCallbackMan decodes on a worker when "image.decodeBitmap" is registered, else on the main thread.
   * @param {Function} Format The image format class that decodes the bytes.
   * @param {Uint8Array|ArrayBuffer} bytes Image bytes.
   * @param {object} context Resource manager's load context; its path names the source and its signal cancels the
   *   worker job.
   * @returns {Promise<object>} The decoded bitmap packet, from the worker callback when one is registered, else from
   *   the format directly.
   */
  static async _decodeImageBitmap(Format, bytes, context)
  {
    if (!BeCallbackMan.HasCallbackModule(DECODE_BITMAP_CALLBACK)) return Format.readBitmapAsync(bytes, { source: context.path });
    const id = { value: 0 };
    const cancel = () => BeCallbackMan.Cancel(id.value);
    const signal = context.signal;
    if (signal) signal.addEventListener("abort", cancel, { once: true });
    try
    {
      return await BeCallbackMan.Add__Name(DECODE_BITMAP_CALLBACK,
        { format: Format.getID(), input: asUint8Array(bytes), source: context.path }, BlueCallbackMan.BCBF_NONE, id);
    }
    finally
    {
      if (signal) signal.removeEventListener("abort", cancel);
    }
  }

  /**
   * Carbon: Tr2ImageRes::DoLoad (trinity/trinity/Resources/Tr2ImageRes.cpp:39-52).
   *
   * @adapted PNG/VTA and worker decoding may await; finish the bitmap in LOADING
   *   before synchronous publication. Shared by textures, raw images and light profiles.
   * @param {Uint8Array|ArrayBuffer} bytes Image bytes.
   * @param {object} context The load's request (its cancel signal, and textureRole, an explicit caller semantic, never
   *   inferred), with the resource, its path and resMan.
   * @param {Metadata|null} [metadata=null] ImageIO's metadata out, as Carbon's ReadImage takes one (cpp:612); null
   *   reads none.
   * @param {?LoadParameters} [loadParameters=null] The load's parameters (TriTextureRes.cpp:611); null is the path's
   *   own, which keep every mip, as Tr2ImageRes::DoLoad's (Tr2ImageRes.cpp:40).
   * @returns {Promise<HostBitmap>} Completed CPU bitmap.
   */
  static async readImageResource(bytes, context, metadata = null, loadParameters = null)
  {
    // Snapshot before decoding: LOAD changes affect later loads, never this one.
    const texture = BeClasses.DynamicCast(context.resource, TriTextureRes);
    const request = texture ? snapshotLoadCompression(context.resMan, context.textureRole ?? null) : null;
    let bitmap;
    if (getResourceExtension(context.resource.GetPath()) === "dds")
    {
      const packet = await context.resMan.ReadFormatOnce(context.resource, DDS_BITMAP_DESCRIPTOR, bytes, {
        ...context, emit: "bitmap"
      });
      bitmap = CjsImageFormat.createBitmap(packet, loadParameters);
      if (metadata !== null) CjsImageFormat.readMetadata(packet, metadata);
    }
    else if (TriTextureRes._isDecodedImage(ImageIO.getImageHandler(ImageIO.getExtension(context.path))))
    {
      const Format = ImageIO.getImageHandler(ImageIO.getExtension(context.path));
      try
      {
        const packet = await TriTextureRes._decodeImageBitmap(Format, bytes, context);
        bitmap = CjsImageFormat.createBitmap(packet);
        if (metadata !== null) CjsImageFormat.readMetadata(packet, metadata);
      }
      catch (error)
      {
        if (error.name === "AbortError") throw error;
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2ImageRes: error reading '%S' - %s", context.path, error.message);
        const failure = new Error(`${context.path || "image"}: ${error.message}`, { cause: error });
        failure.code = "CJS_RESOURCE_IMAGE_READ_FAILED";
        throw failure;
      }
    }
    else
    {
      bitmap = new HostBitmap();
      const path = context.path;
      const result = await ImageIO.readImageAsync(bytes, loadParameters ?? new LoadParameters(path), bitmap, metadata);

      if (!result.IsOk())
      {
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2ImageRes: error reading '%S' - %s", path, result.GetErrorMessage());
        const error = new Error(`${path || "image"}: ${result.GetErrorMessage()}`);
        error.code = "CJS_RESOURCE_IMAGE_READ_FAILED";
        throw error;
      }
    }
    if (request) bitmap = await TriTextureRes._compressLoadedBitmap(bitmap, request, context.path, context.signal);
    return bitmap;
  }

  /**
   * Ours: readImageResource for a loading resource, its context the load's request with the resource, its path and
   * resMan; each image resource's DoLoad reads through it.
   *
   * @param {BlueAsyncRes} resource The loading resource.
   * @param {Uint8Array|ArrayBuffer} bytes Image bytes.
   * @param {Metadata|null} [metadata=null] ImageIO's metadata out; null reads none.
   * @param {?LoadParameters} [loadParameters=null] The load's parameters; null keeps every mip.
   * @returns {Promise<HostBitmap>} Completed CPU bitmap.
   */
  static readImageFor(resource, bytes, metadata = null, loadParameters = null)
  {
    const resMan = blueService.resMan;
    return TriTextureRes.readImageResource(bytes, { ...resMan._GetResourceRequest(resource), path: resource.GetPath(), resource, resMan },
      metadata, loadParameters);
  }

  /**
   * Our worker-format membership check keeps non-worker ImageIO handlers local.
   *
   * @implemented
   * @param {?Function} Format The image format class, or null.
   * @returns {boolean} True when the format is the one registered for worker decoding under its ID.
   */
  static _isDecodedImage(Format)
  {
    return Format !== null && IMAGE_DECODE_FORMATS.get(Format.getID()) === Format;
  }

  /**
   * A compression request for a texture made outside a load, as a load snapshots its own: the configured preference
   * (`compressUncompressedTextures`), the texture's role and the formats the manager's device allows
   * (`configureLoadCompression`). `chooseLoadCompression` picks the mode from it.
   *
   * Ours: on-load compression is our extension, and a composed character output asks it too
   * (`CjsAvatarDollPublisher.Compress`).
   * @param {object} resMan Resource manager whose device's formats apply.
   * @param {?string} role The texture's role.
   * @returns {{enabled: boolean, role: ?string, policy: ?object}} The request.
   */
  static getLoadCompressionRequest(resMan, role)
  {
    return snapshotLoadCompression(resMan, role);
  }

  /**
   * Chooses the encoder for an uncompressed texture load: the texture's role and storage pick the mode, and its
   * output format must be one the library allowed (`configureLoadCompression`). Roles come from the caller's
   * asset semantics, never the channel count. A density role means a verified opacity or extinction mask;
   * scalars used as lookup coordinates are lookup or data. A single-channel role takes BC4 from R8, or from a
   * four-channel source whose red channel holds it (a composed mask), as BC4 keeps red alone. BC4 eligibility permits
   * lossy mask encoding; it does not establish visual quality. Opaque colour and three- and four-channel packs take BC7 where it is allowed;
   * colour with alpha keeps BC3, as bc7enc's alpha modes score below it (provisional, until an all-modes BC7
   * encoder). Ours: on-load compression is our extension; Carbon compresses only on request.
   * @internal
   * @param {{description: object, data: Uint8Array}} packet Uncompressed bitmap packet.
   * @param {{enabled: boolean, role: ?string, policy: ?object}} request The load's request.
   * @returns {{mode: ?number, reason: string}} The Carbon compression mode, or null with the reason.
   */
  static chooseLoadCompression(packet, request)
  {
    const { format, type, width, height } = packet.description;
    const skip = reason => ({ mode: null, reason });
    if (!request.enabled) return skip("disabled");
    const allowed = request.policy;
    if (allowed === null) return skip("no-compressed-formats-configured");
    if (IsCompressedFormat(format)) return skip("already-compressed");
    if (!isCompressionSourceSupported(format)) return skip("source-is-not-supported-8-bit-UNORM");
    const role = request.role;
    if (["lookup", "ramp", "ui", "flow", "data"].includes(role)) return skip(`excluded-role:${role}`);
    let modes;
    if (role === "pack")
    {
      if (format === P.PIXEL_FORMAT_R8_UNORM) modes = [ 8 ];
      else if (format === P.PIXEL_FORMAT_R8G8_UNORM) modes = [ 9 ];
      else if ([P.PIXEL_FORMAT_R8G8B8A8_UNORM, P.PIXEL_FORMAT_B8G8R8A8_UNORM, P.PIXEL_FORMAT_B8G8R8X8_UNORM].includes(format)) modes = [ CJS_COMPRESS_BC7 ];
      else return skip("pack-output-is-not-R8-RG8-or-RGBA8");
    }
    else if (["roughness", "material", "paint", "emissive", "mask", "density"].includes(role))
    {
      if (![P.PIXEL_FORMAT_R8_UNORM, P.PIXEL_FORMAT_R8G8B8A8_UNORM, P.PIXEL_FORMAT_B8G8R8A8_UNORM, P.PIXEL_FORMAT_B8G8R8X8_UNORM].includes(format))
        return skip("mask-is-not-R8-or-RGBA8");
      modes = [ 8 ];
    }
    else if (role === "normal")
    {
      if (![P.PIXEL_FORMAT_R8G8_UNORM, P.PIXEL_FORMAT_R8G8B8A8_UNORM,
        P.PIXEL_FORMAT_B8G8R8A8_UNORM, P.PIXEL_FORMAT_B8G8R8X8_UNORM].includes(format))
        return skip("normal-requires-linear-red-and-green-channels");
      modes = [ 9 ];
    }
    else if (role === "colour")
    {
      if ([P.PIXEL_FORMAT_B8G8R8X8_UNORM, P.PIXEL_FORMAT_B8G8R8X8_UNORM_SRGB].includes(format)) modes = [ CJS_COMPRESS_BC7, 5 ];
      else if ([P.PIXEL_FORMAT_R8G8B8A8_UNORM, P.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB,
        P.PIXEL_FORMAT_B8G8R8A8_UNORM, P.PIXEL_FORMAT_B8G8R8A8_UNORM_SRGB].includes(format))
      {
        modes = [ CJS_COMPRESS_BC7, 5 ];
        for (let i = 3; i < packet.data.length; i += 4) if (packet.data[i] !== 255) { modes = [ 7 ]; break; }
      }
      else return skip("colour-channel-semantics-unsupported");
    }
    else return skip("unknown-texture-role");
    if (type === T.TEX_TYPE_1D) return skip("compressed-1D-textures-unsupported");
    if ((width % 4 || height % 4) && !allowed.unaligned) return skip("unaligned-sizes-not-allowed");
    const srgb = [P.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB, P.PIXEL_FORMAT_B8G8R8A8_UNORM_SRGB,
      P.PIXEL_FORMAT_B8G8R8X8_UNORM_SRGB].includes(format);
    const formats = type === T.TEX_TYPE_3D ? allowed.texture3D : allowed.texture2D;
    let canonical;
    for (let i = 0; i < modes.length; i++)
    {
      const mode = modes[i];
      const output = compressionPixelFormat(mode, srgb);
      canonical = Object.keys(PixelFormatFromCanonical).find(name => PixelFormatFromCanonical[name] === output);
      if (formats.includes(canonical)) return { mode, reason: "allowed" };
    }
    return skip(`${canonical}:not-allowed`);
  }

  /**
   * Optional load extension; complete output and diagnostics publish together.
   * A compression, or a failed one, is also logged on trinity's Main channel,
   * where texture loading logs (a skip is only recorded in the diagnostic).
   *
   * @adapted Optional browser encoding finishes through the existing callback owner before publication.
   * @param {HostBitmap} bitmap The decoded bitmap.
   * @param {object} request The load-compression snapshot taken before decoding.
   * @param {string} path The resource path, for the log.
   * @param {?AbortSignal} signal Cancels the encoding job.
   * @returns {Promise<HostBitmap>} The compressed bitmap, or the decoded one when compression was skipped or failed;
   *   either carries its diagnostic in `compression`.
   */
  static async _compressLoadedBitmap(bitmap, request, path, signal)
  {
    const packet = { description: {
      type: bitmap.GetType(), format: bitmap.GetFormat(), width: bitmap.GetWidth(),
      height: bitmap.GetHeight(), depth: bitmap.GetDepth(), mipCount: bitmap.GetMipCount(),
      arraySize: bitmap.GetArraySize()
    }, data: bitmap.GetRawData() };
    const choice = request.policy && !request.policy.active
      ? { mode: null, reason: "selected-backend-changed-during-load" }
      : TriTextureRes.chooseLoadCompression(packet, request);
    const allowed = request.policy === null ? null : { texture2D: [...request.policy.texture2D],
      texture3D: [...request.policy.texture3D], unaligned: request.policy.unaligned };
    const diagnostic = { requested: request.enabled, allowed, role: request.role, outcome: "skipped", reason: choice.reason,
      originalFormat: bitmap.GetFormat(), outputFormat: bitmap.GetFormat(),
      originalBytes: packet.data.length, outputBytes: packet.data.length, encodeTimeMs: 0 };
    if (choice.mode !== null)
    {
      try
      {
        const encoded = await compressBitmapAsync(packet, choice.mode, { signal });
        // A borrowed manager can outlive this backend; keep its decoded bitmap if the job outlives the evidence.
        if (!request.policy.active) diagnostic.reason = "selected-backend-changed-during-load";
        else
        {
          const original = bitmap;
          bitmap = CjsImageFormat.createBitmap(encoded);
          pendingLoadCompression.set(bitmap, { original, policy: request.policy });
          diagnostic.outcome = "compressed";
          diagnostic.outputFormat = bitmap.GetFormat(); diagnostic.outputBytes = encoded.data.length;
          diagnostic.encodeTimeMs = encoded.encodeTimeMs;
          CcpLog.CCP_LOG_CH(CcpLog.GetModuleChannel("trinity"), "Compressed '%S' on load: mode %d, format %d to %d, %d to %d bytes in %g ms",
            path, choice.mode, diagnostic.originalFormat, diagnostic.outputFormat, diagnostic.originalBytes, diagnostic.outputBytes, diagnostic.encodeTimeMs);
        }
      }
      catch (error)
      {
        if (signal && signal.aborted) throw error;
        diagnostic.reason = `worker-failed: ${error.message}`;
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "On-load compression of '%S' failed: %s", path, error.message);
      }
    }
    bitmap.compression = diagnostic;
    return bitmap;
  }


  /**
   * Ours: optional DDS worker encoding for subsequent immutable sampled texture loads: the
   * "compressUncompressedTextures" setting, which Carbon does not have.
   */
  @meta.setting({
    name: "compressUncompressedTextures",
    category: SettingCategory.TEXTURES,
    applies: SettingApplies.LOAD
  })
  static compressUncompressedTextures = true;

  /**
   * Ours: whether a texture keeps its loaded bitmap once its GPU texture exists: the "textureCpuDataMode" setting,
   * which Carbon does not have (it keeps m_loadedBitmap, TriTextureRes.cpp:606). Under ON_REQUEST, RealizeTexture's
   * texture lets go of it and GetBitmap loads it again; ALWAYS keeps it. Read at each realization and request.
   */
  @meta.setting({
    name: "textureCpuDataMode",
    category: SettingCategory.TEXTURES,
    applies: SettingApplies.ALWAYS,
    enum: CpuDataMode
  })
  static textureCpuDataMode = CpuDataMode.ON_REQUEST;

  /** Diagnostic for the currently published bitmap's optional load compression. */
  compression = null;

  /** m_format, from the Tr2BitmapDimensions base: PIXEL_FORMAT_UNKNOWN until loaded (BitmapDimensions.h:85-92). */
  format = P.PIXEL_FORMAT_UNKNOWN;

  /** m_type, from the Tr2BitmapDimensions base: TEX_TYPE_INVALID until loaded (BitmapDimensions.h:85-92). */
  type = T.TEX_TYPE_INVALID;

  averageColor = color.create();
  depth = 0;
  cutoutHeight = 1;
  height = 0;
  lodEnabled = false;
  hadLodRequests = false;
  cpuMip = 0;
  gpuMip = 0;
  wrappedRenderTarget = null;
  originalResolution = 0;
  /**
   * m_requestedMip (TriTextureRes.h:184), INVALID_LOD until a request (cpp:145).
   *
   * @carbon
   */
  requestedMip = INVALID_LOD;
  originalMemoryUsage = 0;
  name = "";
  arraySize = 0;
  cutoutWidth = 1;
  width = 0;
  cutoutX = 0;
  cutoutY = 0;

  /**
   * m_metadata (TriTextureRes.h:172): what ImageIO read beside the bitmap, filled at load (cpp:612); CleanupLoadData
   * copies its cutout.
   *
   * @carbon
   */
  _metadata = new Metadata();

  /**
   * m_isTextureResizable (TriTextureRes.h:178, true at cpp:141): whether a load follows the device's mip-level skip;
   * Initialize asks Tr2Renderer.IsTextureToResize (cpp:264).
   *
   * @carbon
   */
  _isTextureResizable = true;

  /**
   * m_isTextureLoadDisabled (TriTextureRes.h:177, false at cpp:132): Tr2Renderer's texture switch as Initialize found it
   * (cpp:266); DoLoad then fails (cpp:580-583).
   *
   * @carbon
   */
  _isTextureLoadDisabled = false;

  /**
   * m_mipLevelMaxCount (TriTextureRes.h:176, the largest uint32 at cpp:140, 255 once Initialize loads a file, cpp:262): the
   * most mips a load keeps.
   *
   * @carbon
   */
  _mipLevelMaxCount = 0xffffffff;

  /**
   * m_onTextureChange (OnTextureChangeEvent, TriTextureRes.h:160)
   *
   * @carbon
   */
  _onTextureChange = new Tr2Event();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; TriTextureRes.h:27-34).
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
   * Carbon Initialize (TriTextureRes.cpp:214-294): procedural colors are built
   * directly, a .ctr path loads its texture pipeline, and other paths use
   * BlueAsyncRes. GPU creation is deferred in JS.
   *
   * @adapted returns this resource; a .ctr path's LoadObject is awaited in _InitializeCtr, and a resource whose pipeline a dynamic constructor supplied runs that pipeline again. The .vta low-detail path swap (cpp:268-291) is not ported.
   * @param {string} path Resource path.
   * @param {string} [ext=""] Native factory suffix.
   * @returns {TriTextureRes} This resource.
   * @carbon
   */
  Initialize(path, ext = "")
  {
    if (IsSolidColorTexturePath(path) || path.startsWith(GradientPrefix))
    {
      this.path = path;
      this.ext = ext;
      this._RasterizeProceduralTexture(path.startsWith(GradientPrefix) ? RasterizeGradient : RasterizeSolidColor);
    }
    else if (TriTextureRes._isCtrPath(path))
    {
      this.path = path;
      this.ext = ext;
      this._InitializeCtr(path, ext);
    }
    else if (this._pipeline)
    {
      this.path = path;
      this.ext = ext;
      this.LoadPipeline(this._pipeline, blueService.resMan, this._pipelineEx);
    }
    else
    {
      this._InitializeFile(path, ext);
    }
    return this;
  }

  /**
   * Initialize for a .ctr path: the file is a Tr2TexturePipeline, loaded as an object, and LoadPipeline makes the
   * texture from it. A file that gives no pipeline is loaded as an image file instead, which fails: no image handler
   * reads a .ctr.
   *
   * Carbon: TriTextureRes::Initialize (trinity/trinity/Resources/TriTextureRes.cpp:238-260).
   *
   * @adapted LoadObject is awaited, so this branch of Initialize is its own method. The load attempt starts before the wait, and LoadPipeline goes on with it; the image file load after a failed LoadObject starts its own, which ends this one as cancelled.
   * @param {string} path Resource path.
   * @param {string} ext Native factory suffix.
   * @returns {Promise<void>} Settles once the pipeline has run, or the image file load has started.
   */
  async _InitializeCtr(path, ext)
  {
    const resMan = blueService.resMan;
    // cpp:220.
    this._pipeline = null;
    this._isLoading = true;
    this._isGood = this._isPrepared = false;
    const attempt = resMan._StartResourceLoad(this);
    const pipeline = BeClasses.DynamicCast(await resMan.LoadObject(path), Tr2TexturePipeline);
    if (!resMan._IsResourceLoadCurrent(this, attempt)) return;
    if (pipeline) await this.LoadPipeline(pipeline, resMan, "raw", attempt);
    else this._InitializeFile(path, ext);
  }

  /**
   * Initialize for an image file: the load's limits from Tr2Renderer, through TriDevice as for CreateFromHostBitmap,
   * then BlueAsyncRes's load.
   *
   * Carbon: TriTextureRes::Initialize (trinity/trinity/Resources/TriTextureRes.cpp:262-293).
   *
   * @adapted its own method, as a .ctr path reaches it after an awaited LoadObject. The .vta low-detail path swap (cpp:268-291) is not ported.
   * @param {string} path Resource path.
   * @param {string} ext Native factory suffix.
   * @returns {void}
   */
  _InitializeFile(path, ext)
  {
    this._mipLevelMaxCount = 255;
    this._isTextureResizable = TriDevice.Tr2Renderer.isTextureToResize(path);
    this._isTextureLoadDisabled = TriDevice.Tr2Renderer.isTextureLoadDisabled();
    super.Initialize(path, ext);
  }

  /**
   * `ComputeMipSkipCount` (TriTextureRes.cpp:170-178): the device's mip-level skip for a resizable texture, else 0.
   *
   * @adapted reads mipLevelSkipCount.js, where TriDevice keeps the value, instead of asking gTriDev: an import of the Trinity root here closes a cycle; before any device it is 0, as Carbon's answer without one.
   * @returns {number} High-detail mip levels a load skips.
   * @carbon
   */
  ComputeMipSkipCount()
  {
    return this._isTextureResizable ? mipLevelSkipCount : 0;
  }

  /**
   * Carbon procedural rasterization, with deferred browser GPU allocation.
   *
   * @implemented
   * @param {(path: string) => HostBitmap|null} rasterize Existing procedural path decoder.
   * @returns {void}
   */
  _RasterizeProceduralTexture(rasterize)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriTextureRes::RasterizeProceduralTexture");
    try
    {
      blueService.resMan._StartResourceLoad(this);
      const bitmap = rasterize(this.GetPath());
      if (!bitmap)
      {
        const error = new Error("Failed to parse " + this.GetPath() + " texture path");
        error.code = "CJS_TEXTURE_PROCEDURAL_PATH_INVALID";
        blueService.resMan._FailResourceLoad(this, error);
        return;
      }
      this.CreateFromHostBitmap(bitmap);
      blueService.resMan._FinishResourceLoad(this);
      this._NotifyRebuildCachedData();
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * m_texture: the live `Tr2TextureAL`, or null until an engine makes one.
   *
   * Carbon creates it in `DoPrepare` through the main-thread context and
   * stores it here (`TriTextureRes.cpp:690-704`), and so does ours
   * (CreateFromHostBitmap), or the first bind when the device could not make it
   * then; every parameter sharing the resource finds the one texture.
   *
   * @carbon
   */
  texture = null;

  /** Shared playlist owner; only a full resource purge stops playback. */
  videoController = null;

  /**
   * m_ownTexture: the value produced by deferred realization; SetTexture only borrows.
   *
   * @carbon
   */
  _ownTexture = null;

  /**
   * m_loadedBitmap: the decoded image the texture is made from, or null.
   *
   * @carbon
   */
  loadedBitmap = null;

  /**
   * m_memoryUse: the estimated memory use `GetMemoryUsage` reports.
   *
   * @carbon
   */
  _memoryUse = 0;

  /** Ours: the loaded bitmap was let go once the GPU texture was first used (textureCpuDataMode ON_REQUEST). */
  _bitmapDropped = false;

  /** Ours: a CPU reader asked for the bitmap since this texture last shut down, so the next realization keeps it. */
  _cpuDataRequested = false;

  /** Ours: the device frame (`GetCurrentFrameCounter`) GetTexture last renewed the cache entry in, or -1. */
  _keepAliveFrame = -1;

  /**
   * The live texture, or null while there is none - Carbon returns nullptr
   * until the load finishes and the parameter substitutes the fallback
   * (`TriTextureRes.cpp:394-405`).
   *
   * @adapted obtaining the live texture renews the JS cache entry, at most once a frame, as Tr2Effect.IsGood renews.
   *   Carbon's caller holds a reference-counted resource; our time-based cache needs this use signal, including when
   *   a runtime parameter skips repeated realization. Frames are the device's ticks, so before the first every call
   *   renews. The first use of the texture lets the bitmap go (textureCpuDataMode).
   * @returns {object|null} A `Tr2TextureAL`.
   * @carbon
   */
  GetTexture()
  {
    const frame = g_currentFrameCounter;
    if (frame === -1 || this._keepAliveFrame !== frame)
    {
      this.KeepAlive();
      this._keepAliveFrame = frame;
    }

    // Carbon (cpp:396-401): a wrapped render target that became valid after it was wrapped supplies the texture now.
    if (this.wrappedRenderTarget && (!this.texture || !this.texture.IsValid()) && this.wrappedRenderTarget.IsValid())
    {
      this.SetTexture(this.wrappedRenderTarget.GetRenderTarget());
    }

    const texture = this.texture && this.texture.IsValid() ? this.texture : null;
    // Ours: the GPU copy is in use, so the CPU copy may go; a CPU reader asks GetBitmap and never comes here.
    if (texture !== null && this.loadedBitmap !== null) this._DropLoadedBitmap();
    return texture;
  }

  /**
   * Renews this resource and the render target it wraps. This is the per-frame path:
   * Tr2Effect.IsGood renews each resource parameter, which renews its resource here.
   *
   * @adapted A wrapper in use keeps its target's device residency; Carbon holds the target by reference and never expires it.
   */
  KeepAlive()
  {
    super.KeepAlive();
    if (this.wrappedRenderTarget) this.wrappedRenderTarget.KeepAlive();
  }

  /**
   * Borrows a texture (`TriTextureRes.cpp:1159-1195`); its owner retains its lifetime.
   *
   * Fires m_onTextureChange every time, as Carbon does (`:1175`, `:1194`).
   *
   * @adapted The borrowed payload carries dimensions and memory accounting here.
   *   Prepared/good state follows Carbon even for textures not loaded by resMan.
   * @param {object|null} texture A `Tr2TextureAL`, or null to drop it.
   * @returns {TriTextureRes} This resource.
   * @carbon
   */
  SetTexture(texture)
  {
    const valid = !!texture && texture.IsValid();
    this.texture = valid ? texture : null;
    this._SetPrepared(valid);
    this._SetGood(valid);
    this._onTextureChange.Broadcast();
    return this;
  }

  /**
   * Carbon OnTextureChange (`TriTextureRes.cpp:412-415`): the event fired when
   * the texture changes. Listeners register an owner and an unbound method;
   * the event holds owners weakly.
   *
   * @implemented
   * @returns {Tr2Event} m_onTextureChange.
   * @carbon
   */
  OnTextureChange()
  {
    return this._onTextureChange;
  }


  /**
   * Carbon's pipeline load (TriTextureRes.cpp:240-257): asks for each input image and waits for them all, as
   * m_pipelineFence does; ResourcePrepFinished then makes the texture.
   *
   * @adapted Browser inputs and optional, explicitly tagged pack encoding await before guarded publication.
   * @param {Tr2TexturePipeline} pipeline Recipe a .ctr file holds, or one supplied by a dynamic constructor.
   * @param {BlueResMan} resourceManager Global manager used by existing callers.
   * @param {string} [ex="raw"] Input image factory suffix.
   * @param {object} [attempt] The load attempt to go on with, as a .ctr path's has started; a new one otherwise.
   * @returns {Promise<boolean>} Whether execution produced a bitmap.
   */
  async LoadPipeline(pipeline, resourceManager, ex = "raw", attempt = blueService.resMan._StartResourceLoad(this))
  {
    this._pipeline = pipeline;
    this._pipelineEx = ex;
    const compression = this._pipelineTextureRole === null ? null
      : snapshotLoadCompression(resourceManager, this._pipelineTextureRole);
    this._isLoading = true;
    this._isGood = this._isPrepared = false;

    try
    {
    const images = new Map();

    const dependencies = pipeline.GetResourceDependencies();
    for (let i = 0; i < dependencies.length; i++) {
      const path = dependencies[i];
      images.set(path, resourceManager.GetResource(path, { ex }));
    }

    // Carbon's m_pipelineFence: wait for every input, whatever became of it.
    await Promise.allSettled([ ...images.values() ].filter(Boolean).map(image => blueService.resMan.Ready(image)));

    return await this._ResourcePrepFinished(images, attempt, compression);
    }
    catch (error)
    {
      if (blueService.resMan._IsResourceLoadCurrent(this, attempt)) blueService.resMan._FailResourceLoad(this, error);
      return false;
    }
  }

  /**
   * Carbon ResourcePrepFinished (TriTextureRes.cpp:296-339): the pipeline's inputs are in, so it runs, and the texture
   * is made from its result.
   *
   * Quirk (TriTextureRes.cpp:312-337; Carbon known defect CE-498): a pipeline whose Execute fails still leaves the
   * texture prepared and good, with no contents.
   *
   * @adapted the fence callback is LoadPipeline's continuation after its inputs, and awaits: Execute and the optional
   *   load compression may. The texture comes through CreateFromHostBitmap, which keeps the bitmap for the first bind
   *   while the device cannot create resources, where Carbon's leaves the texture not good (cpp:320-322, :328-331)
   * @param {Map<string, object|null>} images Each input path's image resource.
   * @param {object} attempt The load attempt resMan started.
   * @param {object|null} compression The load compression snapshot, or null.
   * @returns {Promise<boolean>} Whether execution produced a bitmap.
   * @carbon
   */
  async _ResourcePrepFinished(images, attempt, compression)
  {
    // Carbon: it->second && it->second->IsGood() ? &it->second->GetBitmap() : nullptr
    const inputs = new Map();

    for (const [ path, image ] of images) {
      inputs.set(path, image && image.IsGood() ? image.GetBitmap() : null);
    }

    let result = new HostBitmap();
    const executed = await this._pipeline.Execute(result, inputs);

    blueService.resMan._AssertResourceLoad(this, attempt);
    if (executed && compression)
    {
      result = await TriTextureRes._compressLoadedBitmap(result, compression, this.GetPath());
      blueService.resMan._AssertResourceLoad(this, attempt);
    }
    if (executed) this.CreateFromHostBitmap(result);

    this._isLoading = false;
    this._isGood = this._isPrepared = true;
    blueService.resMan._FinishResourceLoad(this);
    this._NotifyRebuildCachedData();
    return executed;
  }

  /**
   * The decoded bitmap this resource was loaded from, or null: the CPU readers' door.
   *
   * Carbon's `m_loadedBitmap` (`TriTextureRes.cpp:606`): the CPU-side image
   * the texture is made from, kept so the texture can be remade - for a device
   * reset, a LOD change or a save.
   *
   * @adapted our CPU readers ask for the bitmap Carbon keeps private (m_loadedBitmap).
   *   A bitmap textureCpuDataMode let go of is loaded again: this
   *   returns null and starts the load Carbon's OnPrepareResources makes (cpp:452-463), so the texture is not good
   *   until it is prepared. A reader waits on IsGood and asks again; the bitmap then stays until the texture shuts
   *   down.
   * @returns {import("#imageio").HostBitmap|null} The bitmap.
   */
  GetBitmap()
  {
    if (this._bitmapDropped)
    {
      this._bitmapDropped = false;
      this._cpuDataRequested = true;
      // A load already running (a device change prepares it again) brings the bitmap back.
      if (!this._isLoading) this.Initialize(this.path, this.ext);
    }
    return this.loadedBitmap;
  }

  /**
   * Ours: lets go of the loaded bitmap at the first GetTexture that finds the GPU texture made from it, under
   * textureCpuDataMode ON_REQUEST, unless a CPU reader asked for it. A texture without a path keeps it: nothing could
   * load it again.
   *
   * @returns {void}
   */
  _DropLoadedBitmap()
  {
    if (TriTextureRes.textureCpuDataMode !== CpuDataMode.ON_REQUEST || this._cpuDataRequested || this.path === "") return;
    this.loadedBitmap = null;
    this._bitmapDropped = true;
  }

  /**
   * `ITriTextureRes::IsValid`, which Carbon's TriTextureRes answers with
   * `IsGood()` (`TriTextureRes.h:65-68`).
   *
   * @implemented
   * @returns {boolean} Whether the resource loaded.
   * @carbon
   */
  IsValid()
  {
    return this.IsGood();
  }

  /**
   * `ITriTextureRes::GetWidth`. Carbon's resource IS its Tr2BitmapDimensions
   * (`TriTextureRes.h:46-49`); ours keeps them on the loaded bitmap.
   *
   * @adapted
   * @returns {number} Width of mip zero, or 0 before load.
   * @carbon
   */
  GetWidth()
  {
    return this.loadedBitmap ? this.loadedBitmap.GetWidth() : this.width;
  }

  /**
   * `ITriTextureRes::GetHeight` (`TriTextureRes.h:50-53`).
   *
   * @adapted
   * @returns {number} Height of mip zero, or 0 before load.
   * @carbon
   */
  GetHeight()
  {
    return this.loadedBitmap ? this.loadedBitmap.GetHeight() : this.height;
  }

  /**
   * `ITriTextureRes::GetMipLevelCount` (`TriTextureRes.h:54-57`).
   *
   * @adapted
   * @returns {number} Mip count, or 0 before load.
   * @carbon
   */
  GetMipLevelCount()
  {
    return this.loadedBitmap ? this.loadedBitmap.GetMipCount() : this.cpuMip;
  }

  /**
   * `ITriTextureRes::SetName` (`TriTextureRes.h:141-144`): a name for debugging and memory overviews.
   *
   * @implemented
   * @param {string} name The name.
   * @returns {void}
   * @carbon
   */
  SetName(name)
  {
    this.name = name;
  }

  /**
   * `ITriTextureRes::GetName` (`TriTextureRes.h:145-148`).
   *
   * @implemented
   * @returns {string} The name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon CreateFromHostBitmap (TriTextureRes.cpp:960-978): adopts the bitmap and creates the texture from it
   * through the main-thread context, as Carbon does, so a load creates it in resMan's prepare, under its time slice
   * (DoPrepare, cpp:662-710). While the device cannot create resources the bitmap is still adopted and the first bind
   * makes the texture (Tr2ImageIOHelpers.RealizeTexture).
   *
   * @adapted the device comes up asynchronously in a page, so a load can finish before it: the bitmap is kept and the first bind makes the texture, where Carbon's CreateFromHostBitmap returns false
   * @adapted Carbon's clears m_isTextureResizable (cpp:976); this does not, because a load also adopts its bitmap here, where Carbon's DoPrepare creates the texture itself (cpp:691) and leaves it set
   * @param {HostBitmap|null} bitmap Decoded image.
   * @returns {boolean} Whether a valid bitmap was adopted.
   */
  CreateFromHostBitmap(bitmap)
  {
    this.ReleaseResources();
    const pending = pendingLoadCompression.get(bitmap);
    if (pending)
    {
      pendingLoadCompression.delete(bitmap);
      if (!pending.policy.active)
      {
        const diagnostic = { ...bitmap.compression, outcome: "skipped",
          reason: "selected-backend-changed-during-load", outputFormat: pending.original.GetFormat(),
          outputBytes: pending.original.GetRawData().length, encodeTimeMs: 0 };
        bitmap = pending.original;
        bitmap.compression = diagnostic;
      }
    }
    this.loadedBitmap = bitmap;
    this._bitmapDropped = false;

    // TriTextureRes.cpp:1161-1165, :1180-1190: the statistic follows the estimate.
    textureResBytes.Add(-this._memoryUse);
    this._memoryUse = 0;
    if (!bitmap || !bitmap.IsValid())
    {
      this.compression = null;
      return false;
    }
    this._memoryUse = TriTextureRes.EstimateMemoryUse(bitmap);
    textureResBytes.Add(this._memoryUse);
    this.type = bitmap.GetType();
    this.format = bitmap.GetFormat();
    this.width = bitmap.GetWidth();
    this.height = bitmap.GetHeight();
    this.depth = bitmap.GetDepth();
    this.arraySize = bitmap.GetArraySize();
    this.cpuMip = bitmap.GetTrueMipCount();
    this.compression = bitmap.compression ?? null;
    const average = bitmap.GetAverageColor();
    if (average) this.SetAverageColor(average.r, average.g, average.b, average.a);
    this._isGood = this._isPrepared = true;
    this._isLoading = false;

    // cpp:962, :966, :972-976: the texture, through the main-thread context, while resources may be created; SetTexture
    // tells the listeners. TriDevice hands both over, as for Tr2DeviceResource.PrepareResources: importing them
    // would close a cycle back to this module.
    const context = TriDevice.Tr2RenderContext_GetMainThreadRenderContext();
    if (TriDevice.Tr2Renderer.IsResourceCreationAllowed() && RealizeTexture(this, context)) return true;
    this._onTextureChange.Broadcast();
    return true;
  }


  /**
   * Carbon Create (TriTextureRes.cpp:1070-1130): a new texture of the given size with undefined contents, its usage
   * saying how it is written; the texture is good at once.
   *
   * Bug (TriTextureRes.cpp:1116-1125, :1142-1151; Carbon known defect CE-499): the memory statistic is set to the new
   * size without the old one taken off, so a Create over a texture that had counted its memory overcounts
   * textureResBytes. Reproduced.
   *
   * @adapted the dimensions are copied into the fields this class keeps; it keeps no mip count (GetMipCount reads the
   *   loaded bitmap)
   * @param {number} width Width of mip zero.
   * @param {number} height Height of mip zero.
   * @param {number} mipCount Mip count.
   * @param {number} format A `PixelFormat`.
   * @param {number} usage `BufferUsageFlags` bits.
   * @param {object} renderContext The context to create against.
   * @returns {boolean} Whether the texture was created.
   * @carbon
   */
  Create(width, height, mipCount, format, usage, renderContext)
  {
    this._DestroyOwnTexture();

    let gpuUsage = Tr2GpuUsage.SHADER_RESOURCE;
    let cpuUsage = Tr2CpuUsage.NONE;
    if ((usage & BufferUsageFlags.USAGE_IMMUTABLE) !== 0)
    {
      cpuUsage = cpuUsage | Tr2CpuUsage.READ;
    }
    else if ((usage & BufferUsageFlags.USAGE_LOCK_FREQUENTLY) !== 0)
    {
      cpuUsage = cpuUsage | Tr2CpuUsage.WRITE_OFTEN;
    }
    else
    {
      cpuUsage = cpuUsage | Tr2CpuUsage.WRITE;
    }
    if ((usage & BufferUsageFlags.USAGE_CPU_READ) !== 0)
    {
      cpuUsage = cpuUsage | Tr2CpuUsage.READ;
    }
    if ((usage & BufferUsageFlags.USAGE_UNORDERED_ACCESS) !== 0)
    {
      gpuUsage = gpuUsage | Tr2GpuUsage.UNORDERED_ACCESS;
    }
    if ((usage & BufferUsageFlags.USAGE_SHADER_RESOURCE) !== 0)
    {
      gpuUsage = gpuUsage | Tr2GpuUsage.SHARED;
    }

    this._ownTexture = new Tr2TextureAL();
    const description = BitmapDimensions.create__WidthHeightMipCountFormat(width, height, mipCount, format);
    if (Failed(this._ownTexture.Create__GpuUsageCpuUsage(description, gpuUsage, cpuUsage, renderContext)))
    {
      return false;
    }

    const desc = this._ownTexture.GetDesc();
    this.type = desc.GetType();
    this.format = desc.GetFormat();
    this.width = desc.GetWidth();
    this.height = desc.GetHeight();
    this.depth = desc.GetDepth();
    this.arraySize = desc.GetArraySize();

    // CE-499: the old size is not taken off first.
    this._memoryUse = 0;
    const trueMipCount = desc.GetTrueMipCount();
    for (let i = 0; i < trueMipCount; ++i)
    {
      this._memoryUse += desc.GetMipSize(i);
    }
    this._memoryUse *= Math.max(1, desc.GetArraySize());
    this.originalMemoryUsage = this._memoryUse;

    textureResBytes.Add(this._memoryUse);
    this.SetTexture(this._ownTexture);
    this._isPrepared = true;
    this._isGood = true;
    return true;
  }


  /**
   * Carbon OpenShared (TriTextureRes.cpp:1132-1158): the texture another process shares through `handle`, which the
   * backend's OpenShared opens (a page has none, so it refuses).
   *
   * Bug (TriTextureRes.cpp:1116-1125, :1142-1151; Carbon known defect CE-499): as Create, the memory statistic is set
   * without the old size taken off. Reproduced.
   *
   * @adapted the dimensions are copied into the fields this class keeps; it keeps no mip count
   * @param {number} handle The shared texture handle.
   * @returns {number} An `ALResult`: the backend's failure, or `S_OK`.
   * @carbon
   */
  OpenShared(handle)
  {
    this._DestroyOwnTexture();

    const renderContext = TriDevice.Tr2RenderContext_GetMainThreadRenderContext();

    this._ownTexture = new Tr2TextureAL();
    const result = this._ownTexture.OpenShared(handle, Tr2GpuUsage.SHADER_RESOURCE, renderContext);
    if (Failed(result))
    {
      return result;
    }

    const desc = this._ownTexture.GetDesc();
    this.type = desc.GetType();
    this.format = desc.GetFormat();
    this.width = desc.GetWidth();
    this.height = desc.GetHeight();
    this.depth = desc.GetDepth();
    this.arraySize = desc.GetArraySize();

    // CE-499: the old size is not taken off first.
    this._memoryUse = 0;
    const trueMipCount = desc.GetTrueMipCount();
    for (let i = 0; i < trueMipCount; ++i)
    {
      this._memoryUse += desc.GetMipSize(i);
    }
    this._memoryUse *= Math.max(1, desc.GetArraySize());
    this.originalMemoryUsage = this._memoryUse;

    textureResBytes.Add(this._memoryUse);
    this.SetTexture(this._ownTexture);
    this._isPrepared = true;
    this._isGood = true;
    return ALResult.S_OK;
  }


  /**
   * Carbon DoLoad (TriTextureRes.cpp:583-641). Browser image decoding may await
   * a worker; the manager rejects cancelled attempts before adoption.
   *
   * @adapted
   * @returns {Promise<number>} Native LoadingResult.
   * @carbon
   */
  async _DoLoad()
  {
    if (this._isTextureLoadDisabled) return BlueAsyncRes.LoadingResult.LR_FAILED;
    const attempt = blueService.resMan._GetResourceLoad(this);
    // cpp:610-611: Carbon also adds m_requestedLoadMip, the texture LOD manager's request, which is not ported.
    const parameters = new LoadParameters(this.path, this.ComputeMipSkipCount(), this._mipLevelMaxCount);
    const value = await TriTextureRes.readImageFor(this, this._dataStream.data, this._metadata, parameters);
    blueService.resMan._AssertResourceLoad(this, attempt);
    const bitmap = BeClasses.DynamicCast(value, HostBitmap);
    if (!bitmap) throw resourcePayloadError("TriTextureRes", "Expected an ImageIO::HostBitmap.", "bitmap");
    this.loadedBitmap = bitmap;
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Return the number of mip levels known to this texture resource.
   *
   * @adapted
   * @returns {number}
   */
  GetMipCount()
  {
    const bitmap = this.loadedBitmap;
    return (bitmap ? bitmap.mipCount : 0) || this.cpuMip || 0;
  }

  /**
   * The image's average colour, cached when the bitmap loads or pushed by a
   * video source (`TriTextureRes.h:61-64`, `m_averageColor`). Banners, planes,
   * screens and textured lights take their light colour from it.
   *
   * @implemented
   * @returns {number[]} `[r, g, b, a]`, zero until something sets it.
   * @carbon
   */
  GetAverageColor()
  {
    return this.averageColor;
  }

  /**
   * Return the multisample type for this texture.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetMsaaType()
  {
    // Carbon: m_texture ? m_texture->GetMsaaDesc().samples : 1 (cpp:1214-1216).
    const texture = this.GetTexture();
    return texture ? texture.GetMsaaDesc().samples : 1;
  }

  /**
   * Return the multisample quality for this texture.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetMsaaQuality()
  {
    // Carbon: m_texture ? m_texture->GetMsaaDesc().quality : 0 (cpp:1219-1222).
    const texture = this.GetTexture();
    return texture ? texture.GetMsaaDesc().quality : 0;
  }

  /**
   * Return true if this texture has received LOD requests.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   */
  HadLodRequests()
  {
    return this.hadLodRequests;
  }

  /**
   * Carbon TriTextureRes::UpdateLodRequest (cpp:723-773): refreshes this texture's LOD request for the manager's tick,
   * which Tr2TextureLodManager.OnTick calls for each registered texture.
   *
   * @notImplemented the texture LOD streaming it feeds is not ported; nothing registers a texture with the manager.
   * @param {Tr2TextureLodUpdateRequest} _request The request to refresh.
   * @param {Tr2TextureLodManager} _manager The manager ticking it.
   * @returns {void}
   * @carbon
   */
  UpdateLodRequest(_request, _manager)
  {
    throw new Error("TriTextureRes.UpdateLodRequest is not ported.");
  }

  /**
   * Carbon TriTextureRes::ProcessLodRequest (cpp:775-812): applies a LOD request the manager has scheduled.
   *
   * @notImplemented the texture LOD streaming it feeds is not ported; nothing registers a texture with the manager.
   * @param {Tr2TextureLodUpdateRequest} _request The request to apply.
   * @param {Tr2TextureLodManager} _manager The manager that scheduled it.
   * @returns {void}
   * @carbon
   */
  ProcessLodRequest(_request, _manager)
  {
    throw new Error("TriTextureRes.ProcessLodRequest is not ported.");
  }

  /**
   * Carbon RequestResolution (TriTextureRes.cpp:712-721): keeps the finest
   * (smallest) mip requested since the last LOD update. A texture with no
   * original resolution takes no request.
   *
   * @param {number} requestedLod Requested mip level.
   * @returns {void}
   * @carbon
   */
  RequestResolution(requestedLod)
  {
    if (this.requestedMip === requestedLod || this.originalResolution === 0) return;
    this.hadLodRequests = true;
    // AtomicMinUpdate (cpp:119-125); JS has one thread, so a plain min.
    this.requestedMip = Math.min(this.requestedMip, requestedLod);
  }

  /**
   * Carbon GetOriginalResolution (TriTextureRes.cpp:814-817).
   *
   * @implemented
   * @returns {number} The original resolution.
   * @carbon
   */
  GetOriginalResolution()
  {
    return this.originalResolution;
  }

  /**
   * Carbon GetType (TriTextureRes.h:69-72): its Tr2BitmapDimensions base's type, which this class keeps as `type`.
   *
   * @implemented
   * @returns {number} A `TextureType`.
   * @carbon
   */
  GetType()
  {
    return this.type;
  }

  /**
   * Carbon GetOriginalResolutionAsFloat (TriTextureRes.cpp:819-822).
   *
   * @returns {number} The original resolution.
   * @carbon
   */
  GetOriginalResolutionAsFloat()
  {
    return this.originalResolution;
  }

  /**
   * Return the shader-resource-view heap index when a backend owns one.
   *
   * @notImplemented Not ported yet: Carbon returns the texture's GetSrvIndexInHeap, else 0xffffffff (cpp:1254-1264).
   * @returns {number}
   * @carbon
   */
  GetSrvIndexInHeap()
  {
    throw resourceBoundaryError("TriTextureRes", "GetSrvIndexInHeap", "Runtime-resource does not own descriptor heaps.");
  }

  /**
   * Save this texture asynchronously.
   *
   * @notImplemented Tr2HostBitmap.CopyFromTextureRes, the GPU readback a save copies from, is not implemented.
   * @param {string} path
   * @returns {boolean}
   */
  SaveAsync(path = "")
  {
    throw resourceBoundaryError(
      "TriTextureRes",
      "SaveAsync",
      `Use a format writer and caller-owned destination to save texture payloads${path ? ` (${path})` : ""}.`
    );
  }

  /**
   * Save this texture synchronously.
   *
   * @notImplemented Tr2HostBitmap.CopyFromTextureRes, the GPU readback a save copies from, is not implemented.
   * @param {string} path
   * @returns {boolean}
   */
  Save(path = "")
  {
    throw resourceBoundaryError(
      "TriTextureRes",
      "Save",
      `Use a format writer and caller-owned destination to save texture payloads${path ? ` (${path})` : ""}.`
    );
  }

  /**
   * Return true if an asynchronous save is active.
   *
   * @notImplemented SaveAsync is not implemented, so no save is ever in progress: false, Carbon's answer then.
   * @returns {boolean}
   */
  IsSaving()
  {
    return false;
  }

  /**
   * Return true if the asynchronous save operation has completed.
   *
   * @notImplemented SaveAsync is not implemented, so no save is ever running: true, Carbon's answer then.
   * @returns {boolean}
   */
  IsSaveCompleted()
  {
    return true;
  }

  /**
   * Return true if the asynchronous save operation succeeded.
   *
   * @adapted
   * @returns {boolean}
   */
  IsSaveSucceeded()
  {
    return false;
  }

  /**
   * Wait for an asynchronous save operation.
   *
   * @adapted
   * @returns {boolean}
   */
  WaitForSave()
  {
    return this.IsSaveCompleted();
  }

  /**
   * Device texture allocation belongs to engine-gpu.
   *
   * @notImplemented Not ported yet: Carbon creates a zero-filled own texture with Tr2TextureAL.Create (cpp:981-1029).
   * @throws {Error}
   */
  CreateEmptyTexture()
  {
    throw resourceBoundaryError("TriTextureRes", "CreateEmptyTexture", "Use engine-gpu to allocate device textures.");
  }

  /**
   * Makes this resource a live view on a render target. The caller keeps the render
   * target alive; `OnTextureChange` fires whenever the render target's texture changes.
   *
   * Carbon: TriTextureRes::SetTextureFromRT (trinity/trinity/Resources/TriTextureRes.cpp:871-892;
   * TriTextureRes.h:79). Exposed as "SetFromRenderTarget"
   * (TriTextureRes_Blue.cpp:253-258, MAP_METHOD_AND_WRAP).
   *
   * @adapted Carbon holds the render target in a counted pointer and registers
   *   `OnWrappedRenderTargetChanged` on its event; the event holds the owner
   *   weakly here, and the resource holds the render target in
   *   `wrappedRenderTarget`. The own texture is dropped through
   *   `_DestroyOwnTexture`, which does not yet notify the texture LOD manager
   *   (`lodEnabled` is never set here, so the case cannot arise).
   * @param {Tr2RenderTarget|null} renderTarget The render target to view, or null to unwrap.
   * @returns {boolean} Always true, as Carbon returns.
   */
  SetTextureFromRT(renderTarget)
  {
    this._DestroyOwnTexture();

    if (this.wrappedRenderTarget)
    {
      this.wrappedRenderTarget.OnTextureChange().UnregisterListener(this, TriTextureRes.prototype._OnWrappedRenderTargetChanged);
    }
    this.wrappedRenderTarget = renderTarget ?? null;

    if (this.wrappedRenderTarget)
    {
      this.wrappedRenderTarget.OnTextureChange().RegisterListener(this, TriTextureRes.prototype._OnWrappedRenderTargetChanged);
    }

    if (renderTarget && renderTarget.IsValid())
    {
      this._isTextureResizable = false;
      this.SetTexture(renderTarget.GetRenderTarget());
    }

    return true;
  }

  /**
   * Drops the texture this resource made for itself, and the texture it shows.
   *
   * Carbon: TriTextureRes::DestroyOwnTexture (trinity/trinity/Resources/TriTextureRes.cpp:1224-1242;
   * TriTextureRes.h:212).
   *
   * Not implemented: with `lodEnabled` Carbon first tells the texture LOD manager
   * (`GpuTextureDestroyed`, `CpuTextureDestroyed`, cpp:1226-1239), which are not
   * ported, so that case throws. Adapted: an explicit Destroy replaces the
   * owned value's C++ destructor.
   *
   * @notImplemented Tr2TextureLodManager is not ported, so the lodEnabled branch (cpp:1226-1239) throws.
   * @adapted JavaScript has no destructors: Destroy() frees the own texture that Carbon's reassignment drops.
   * @carbon
   */
  _DestroyOwnTexture()
  {
    if (this.lodEnabled)
    {
      throw new Error("TriTextureRes.DestroyOwnTexture: Tr2TextureLodManager GpuTextureDestroyed and CpuTextureDestroyed are not ported.");
    }

    if (this._ownTexture) this._ownTexture.Destroy();
    this._ownTexture = null;
    this.SetTexture(null);
  }

  /**
   * OnWrappedRenderTargetChanged (cpp:1266-1269): the wrapped render target's texture changed, so this one's did.
   *
   * @implemented
   * @carbon
   */
  _OnWrappedRenderTargetChanged()
  {
    this._onTextureChange.Broadcast();
  }

  /**
   * Create a texture copy from a render target.
   *
   * @notImplemented Not ported yet: Carbon copies the render target's contents into a new own texture (cpp:894-958).
   * @throws {Error}
   */
  CreateAndCopyFromRenderTarget()
  {
    throw resourceBoundaryError("TriTextureRes", "CreateAndCopyFromRenderTarget", "Runtime-resource does not own render targets.");
  }

  /**
   * Create this texture from another texture resource.
   *
   * @notImplemented Not ported yet: Carbon copies the other texture into a new own texture (cpp:1031-1068).
   * @throws {Error}
   */
  CreateFromTexture()
  {
    throw resourceBoundaryError("TriTextureRes", "CreateFromTexture", "Use engine-gpu to copy device textures.");
  }

  /**
   * Carbon HasALObject (TriTextureRes.cpp:1209-1212): a debugging query for an
   * AL object reference, which Carbon's texture always answers false.
   *
   * @implemented
   * @param {number} _type Tr2RenderContextEnum::ObjectType.
   * @param {number} _object AL object ID.
   * @returns {boolean} False.
   */
  HasALObject(_type, _object)
  {
    return false;
  }

  /**
   * Carbon GetPipeline (TriTextureRes.cpp:341-344): returns m_pipeline.
   *
   * @adapted _pipeline is kept after Execute so Initialize can rerun it; Carbon clears m_pipeline then (cpp:304).
   * @returns {Tr2TexturePipeline|null} The pipeline recipe, or null.
   */
  GetPipeline()
  {
    return this._pipeline;
  }

  /**
   * Return memory size for the original non-LODed texture.
   *
   * @adapted
   * @returns {number}
   */
  GetOriginalMemoryUsage()
  {
    return this.originalMemoryUsage || getPayloadMemoryUsage(this.loadedBitmap);
  }

  /**
   * Store the average color reported by decoded texture data: Carbon's
   * `SetAverageColor` (`TriTextureRes.cpp:862-865`), also the hook a video
   * source pushes each frame's average through (`VideoPlayer.cpp:179`).
   *
   * @adapted
   * @param {number} red
   * @param {number} green
   * @param {number} blue
   * @param {number} alpha
   * @returns {TriTextureRes}
   * @carbon
   */
  SetAverageColor(red = 0, green = 0, blue = 0, alpha = 0)
  {
    color.set(this.averageColor, red, green, blue, alpha);
    return this;
  }

  /**
   * Update a texture subresource.
   *
   * @notImplemented Not ported yet: Carbon writes the rectangle through the texture's UpdateSubresource, else E_FAIL.
   * @throws {Error}
   * @carbon
   */
  UpdateSubresource()
  {
    throw resourceBoundaryError("TriTextureRes", "UpdateSubresource", "Use engine-gpu to upload texture bytes.");
  }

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

  /**
   * Release the texture for Carbon's requested storage classes, keeping its bitmap.
   *
   * Source: trinity/trinity/Resources/TriTextureRes.cpp:356-392.
   *
   * @adapted explicit Destroy replaces the owned AL value's C++ destructor;
   *   load cancellation remains manager-owned and UNLOADED combines good/prepared.
   *   Asynchronous saves are not implemented here.
   * @param {number} [storage=TriStorageFlags.TRISTORAGE_ALL] Carbon's TriStorage mask.
   * @returns {TriTextureRes} This resource.
   * @carbon
   */
  ReleaseResources(storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    const owned = this._ownTexture;
    if (owned && owned.IsValid() && (owned.GetMemoryClass() & storage) !== 0) owned.Destroy();
    const texture = this.texture;
    if (!texture) return this;

    const memoryClass = texture.GetMemoryClass();
    const release = Boolean(storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY)
      || Boolean((storage & TriStorageFlags.TRISTORAGE_VIDEOMEMORY) && memoryClass === Tr2ALMemoryType.AL_MEMORY_VIDEO);

    if (release)
    {
      if (owned) owned.Destroy();
      this._ownTexture = null;
      this.texture = null;
      if (this.wrappedRenderTarget)
      {
        // Carbon (cpp:383-386) stops listening before it lets go of the render target.
        this.wrappedRenderTarget.OnTextureChange().UnregisterListener(this, TriTextureRes.prototype._OnWrappedRenderTargetChanged);
      }
      this.wrappedRenderTarget = null;
      // TriTextureRes.cpp:374-376.
      textureResBytes.Add(-this._memoryUse);
      this._memoryUse = 0;
      this.originalMemoryUsage = 0;
      this._isGood = this._isPrepared = false;
      this._onTextureChange.Broadcast();
    }
    return this;
  }

  /**
   * Full JS teardown releases the video owner and decoded bitmap as well as device allocations.
   *
   * @adapted explicit JS teardown replaces native destruction.
   * @returns {void}
   * @carbon
   */
  _OnShutdown()
  {
    if (this.videoController) this.videoController.Destruct();
    this.videoController = null;
    pendingLoadCompression.delete(this.loadedBitmap);
    this.ReleaseResources();
    this.loadedBitmap = null;
    this._bitmapDropped = this._cpuDataRequested = false;
    textureResBytes.Add(-this._memoryUse);
    this._memoryUse = 0;
  }

  /**
   * Carbon `IsMemoryUsageKnown` (TriTextureRes.cpp:431-434): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon `GetMemoryUsage` (TriTextureRes.cpp:436-439): `m_memoryUse`.
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._memoryUse;
  }

  /**
   * Carbon's memory estimate for the resource cache (TriTextureRes.cpp:1182-1189):
   * every mip's size, times the array size.
   *
   * @adapted Carbon takes it from the texture when `SetTexture` installs one.
   *   Ours is set as the bitmap is adopted, which may be before a texture exists,
   *   so the estimate comes from the bitmap the texture is made from.
   * @param {import("#imageio").HostBitmap} bitmap The adopted bitmap.
   * @returns {number} Bytes.
   */
  static EstimateMemoryUse(bitmap)
  {
    let bytes = 0;
    const mipCount = bitmap.GetTrueMipCount();
    for (let i = 0; i < mipCount; ++i) bytes += bitmap.GetMipSize(i);
    return bytes * Math.max(1, bitmap.GetArraySize());
  }


  /**
   * Carbon DoPrepare (TriTextureRes.cpp:662-710): the loaded bitmap's texture, through CreateFromHostBitmap, in
   * resMan's prepare under its time slice.
   *
   * @adapted Tr2TextureLodManager has no port, so it is not told; while the device is not up yet (it comes up asynchronously in a page) the bitmap is kept for the first bind
   * @returns {boolean} Whether CreateFromHostBitmap adopted the loaded bitmap.
   * @carbon
   */
  _DoPrepare()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriTextureRes::DoPrepare");
    try
    {
      return this.CreateFromHostBitmap(this.loadedBitmap);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon CleanupLoadData (TriTextureRes.cpp:441-450): once a load has a bitmap, the cutout ImageIO read with it.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _CleanupLoadData()
  {
    if (this.loadedBitmap)
    {
      this.cutoutX = this._metadata.cutout.x;
      this.cutoutY = this._metadata.cutout.y;
      this.cutoutWidth = this._metadata.cutout.width;
      this.cutoutHeight = this._metadata.cutout.height;
    }
  }

  /**
   * m_pipeline: the recipe read from a .ctr file, or supplied by a custom dynamic
   * path. A dynamic path's is kept so native Reload can refill this same handle;
   * a .ctr path's is read again.
   *
   * @carbon
   */
  _pipeline = null;

  /** Native raw-image inputs, except the existing texture-array shared route. */
  _pipelineEx = "raw";

  /** Explicit dynamic-constructor semantic, retained with the recipe across same-handle reload. */
  _pipelineTextureRole = null;


  /**
   * Identifies this resource and its path for device diagnostics.
   *
   * Carbon: TriTextureRes::GetDescription (trinity/trinity/Resources/TriTextureRes.cpp:418-423).
   *
   * @adapted Returns the description instead of writing an output string.
   * @returns {string} The resource kind and quoted path.
   * @carbon
   */
  GetDescription()
  {
    return `TriTextureRes: '${this.path}'`;
  }

  /**
   * Makes a released resource ready again when it is neither ready nor loading.
   *
   * Carbon: TriTextureRes::OnPrepareResources (trinity/trinity/Resources/TriTextureRes.cpp:452-463).
   *
   * @adapted The protected native callback uses the existing device-base _OnPrepareResources spelling.
   * @adapted A resource that kept its image makes the texture from it again (CreateFromHostBitmap); Carbon loads the file again.
   * @returns {boolean} True, including when loading has just been requested.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this.IsGood() || this.IsLoading()) return true;
    if (this.loadedBitmap !== null) return this.CreateFromHostBitmap(this.loadedBitmap);
    this.Initialize(this.path, this.ext);
    return true;
  }
}

function getPayloadMemoryUsage(payload)
{
  if (!payload || typeof payload !== "object") return 0;
  if (Number.isSafeInteger(payload.originalMemoryUsage) && payload.originalMemoryUsage >= 0)
  {
    return payload.originalMemoryUsage;
  }
  return ArrayBuffer.isView(payload.data) || payload.data instanceof ArrayBuffer
    ? payload.data.byteLength
    : 0;
}

// Declared as data rather than with decorators, so the resource tree loads from
// source without a transform. Field order is key order, and GetValues() exports
// in that order.

meta.decorateField(TriTextureRes, "format", type.int32, type.enum("trinity.ImageIO.PixelFormat"));
meta.decorateField(TriTextureRes, "type", type.int32, type.enum("trinity.ImageIO.TextureType"));
meta.decorateField(TriTextureRes, "averageColor", type.color);
meta.decorateField(TriTextureRes, "depth", type.uint32);
meta.decorateField(TriTextureRes, "cutoutHeight", type.float32);
meta.decorateField(TriTextureRes, "height", type.uint32);
meta.decorateField(TriTextureRes, "lodEnabled", type.boolean);
meta.decorateField(TriTextureRes, "hadLodRequests", type.boolean);
meta.decorateField(TriTextureRes, "cpuMip", type.uint32);
meta.decorateField(TriTextureRes, "gpuMip", type.uint32);
meta.decorateField(TriTextureRes, "wrappedRenderTarget", type.object.ref("Tr2RenderTarget"));
meta.decorateField(TriTextureRes, "originalResolution", type.uint32);
meta.decorateField(TriTextureRes, "originalMemoryUsage", type.uint64);
meta.decorateField(TriTextureRes, "name", type.string);
meta.decorateField(TriTextureRes, "arraySize", type.uint32);
meta.decorateField(TriTextureRes, "cutoutWidth", type.float32);
meta.decorateField(TriTextureRes, "width", type.uint32);
meta.decorateField(TriTextureRes, "cutoutX", type.float32);
meta.decorateField(TriTextureRes, "cutoutY", type.float32);
meta.decorateField(TriTextureRes, "loadedBitmap", type.object.embed("HostBitmap"));
meta.decorateField(TriTextureRes, "hadLodRequests", meta.ui({
  group: "LOD"
}));
meta.decorateField(TriTextureRes, "originalResolution", meta.ui({
  group: "LOD"
}));
meta.decorateField(TriTextureRes, "gpuMip", meta.ui({
  group: "LOD"
}));
meta.decorateField(TriTextureRes, "cpuMip", meta.ui({
  group: "LOD"
}));
meta.decorateField(TriTextureRes, "lodEnabled", meta.ui({
  group: "LOD"
}));

be.define({
  name: "TriTextureRes",
  chainTo: BlueAsyncRes,
  interfaces: [ ITriTextureRes, ITr2TextureProvider, IBlueResource, ICacheable ],
  members: [
    [ be.ATTR_CHOOSER, "format", be.READ | be.ENUM, "trinity.ImageIO.PixelFormat" ],
    [ be.ATTR_CHOOSER, "type", be.READ | be.PERSIST, "trinity.ImageIO.TextureType" ],
    [ be.ATTR, "averageColor", be.READ ],
    [ be.ATTR, "depth", be.READ ],
    [ be.ATTR, "cutoutHeight", be.READWRITE ],
    [ be.ATTR, "height", be.READ ],
    [ be.ATTR, "lodEnabled", be.READ ],
    [ be.PROP_RO, "hadLodRequests" ],
    [ be.ATTR, "cpuMip", be.READ ],
    [ be.ATTR, "gpuMip", be.READ ],
    [ be.ATTR, "wrappedRenderTarget", be.READ ],
    [ be.ATTR, "originalResolution", be.READ ],
    [ be.ATTR, "name", be.READ | be.WRITE ],
    [ be.ATTR, "arraySize", be.READ ],
    [ be.ATTR, "cutoutWidth", be.READWRITE ],
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "cutoutX", be.READWRITE ],
    [ be.ATTR, "cutoutY", be.READWRITE ],
    [ be.METHOD, "SaveAsync" ],
    [ be.METHOD, "Save" ],
    [ be.METHOD, "IsSaving", be.WRAP ],
    [ be.METHOD, "IsSaveCompleted", be.WRAP ],
    [ be.METHOD, "IsSaveSucceeded", be.WRAP ],
    [ be.METHOD, "WaitForSave", be.WRAP ],
    [ be.METHOD, "CreateEmptyTexture", be.WRAP ],
    [ be.METHOD, "SetFromRenderTarget", be.WRAP, "SetTextureFromRT" ],
    [ be.METHOD, "CreateAndCopyFromRenderTarget", be.WRAP ],
    [ be.METHOD, "CreateFromHostBitmap", be.WRAP ],
    [ be.ICACHEABLE_METHODS ],
    [ be.METHOD, "CreateFromTexture", be.WRAP ],
    [ be.METHOD, "HasALObject", be.WRAP ],
    [ be.METHOD, "GetPipeline", be.WRAP ],
    [ be.METHOD, "GetOriginalMemoryUsage", be.WRAP ],
    [ be.METHOD, "PrepareResources", be.WRAP ],
    [ be.METHOD, "IsPrepared", be.WRAP ],
    [ be.METHOD, "IsLoading", be.WRAP ],
    [ be.METHOD, "IsGood", be.WRAP ]
  ],
  // TriTextureRes.h:27-34: the C++ base list, in Carbon's order, less Tr2BitmapDimensions (h:33) and Tr2AsyncSave
  // (h:34). Tr2BitmapDimensions is ported as BitmapDimensions (resource/imageio), but this class does not implement it:
  // listing it would install that class's 15 methods (GetDepth, GetFormat, GetType and the rest) and make a cast to it
  // succeed. Tr2AsyncSave is ported (trinity/resources) but not yet flattened in as this class's second base.
  inherit: [ BlueAsyncRes, ITr2TextureProvider, ICacheable, ITriTextureRes, Tr2DeviceResource ],
})(TriTextureRes);
// Its interface map in Carbon's order (TriTextureRes_Blue.cpp:138-142; the class's own line is the define above).
// Carbon: TriTextureRes::ExposeToBlue (trinity/trinity/Resources/TriTextureRes_Blue.cpp:318).
// Carbon maps these in TriTextureRes_Blue.cpp:227-229 although BlueAsyncRes (BlueAsyncRes) declares them.
