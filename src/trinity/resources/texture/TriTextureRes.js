import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { GradientPrefix, RasterizeGradient } from "../procedural/gradientTexture.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { blue as blueService } from "#blue/blue";
import { CjsGifFormat } from "../../../resource/formats/gif/CjsGifFormat.js";
import { CjsBmpFormat } from "../../../resource/formats/bmp/CjsBmpFormat.js";
import { CjsTgaFormat } from "../../../resource/formats/tga/CjsTgaFormat.js";
import { CjsJpegFormat } from "../../../resource/formats/jpeg/CjsJpegFormat.js";
import { CjsVtaFormat } from "../../../resource/formats/vta/CjsVtaFormat.js";
import { CjsPngFormat } from "../../../resource/formats/png/CjsPngFormat.js";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { ImageIO } from "../../../resource/imageio/ImageIO.js";
import { createDdsBitmap } from "../../../resource/formats/dds/ddsBitmap.js";
import { CjsDdsFormat } from "../../../resource/formats/dds/CjsDdsFormat.js";
import { CjsFormat } from "../../../resource/format/CjsFormat.js";
import { compressBitmapAsync, selectCompression } from "#resource/codecs/bcn";
import { DECODE_BITMAP_CALLBACK, IMAGE_DECODE_FORMATS } from "../../../resource/imageio/imageDecodeCallbacks.js";
import { BeCallbackMan, BlueCallbackMan } from "../../../blue/services/BlueCallbackMan.js";
import { asUint8Array } from "#utils/bytes";
import { getResourceExtension } from "#utils/path";
import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/TriTextureRes.h
// Source: trinity/trinity/Resources/TriTextureRes.cpp
// Source: trinity/trinity/Resources/TriTextureRes_Blue.cpp
import { meta, type, SettingCategory, SettingApplies } from "#schema";
import { HostBitmap, LoadParameters, Metadata } from "#imageio";
import { TriStorageFlags, Tr2ALMemoryType } from "#consts/graphics";
import { BlueAsyncRes, IBlueResource, ICacheable } from "#blue";
import { IsSolidColorTexturePath, RasterizeSolidColor } from "../procedural/solidColorTexture.js";
import { Tr2Event } from "#trinity/core/Tr2Event";
import { ITriTextureRes } from "./ITriTextureRes.js";
import { TriSettingsRegistrar } from "../../core/TriSettingsRegistrar.js";
import { ITr2TextureProvider } from "../../core/ITr2TextureProvider.js";
import {
  resourceBoundaryError,
  resourceFormatRequiredError,
  resourcePayloadError
} from "../resourceBoundary.js";

/** INVALID_LOD (TriTextureRes.cpp:76): no mip has been requested. */
const INVALID_LOD = 0xffffffff;

/** Stable DDS reader identity preserves ReadFormatOnce sharing. */
const DDS_BITMAP_DESCRIPTOR = { Format: CjsDdsFormat, defaults: { emit: "bitmap" } };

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
   * Formats for the declared extensions. Null means no format route is implemented;
   * it does not advertise a decoder. ImageIO still selects registered image handlers.
   */
  static extensionFormats = {
    dds: CjsDdsFormat, png: CjsPngFormat, sdd: null, tga: CjsTgaFormat,
    jpg: CjsJpegFormat, jpeg: CjsJpegFormat, bmp: CjsBmpFormat,
    ecs: null, ctr: null, vta: CjsVtaFormat, gif: CjsGifFormat
  };

  /**
   * Declared by Carbon, not routed here. The .ctr behavior is implemented by
   * LoadPipeline with a pipeline supplied by our dynamic constructors; the
   * shipped builds contain no .ctr files. Carbon loads that object itself
   * (trinity/trinity/Resources/TriTextureRes.cpp:238-260).
   */
  static unroutedExtensions = {
    sdd: "declared by Carbon, not routed here: no image handler",
    ecs: "declared by Carbon, not routed here: no image handler",
    ctr: "declared by Carbon, not routed here: dynamic constructors supply LoadPipeline's object"
  };

  /**
   * Our asynchronous ImageIO decode bridge uses Carbon's BeCallbackMan worker owner.
   *
   * @adapted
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
        { format: CjsFormat.getId(Format), input: asUint8Array(bytes), source: context.path }, BlueCallbackMan.BCBF_NONE, id);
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
   * @param {object} context Resource manager's load context.
   * @param {object} [compression] Optional backend compression policy.
   * @returns {Promise<HostBitmap>} Completed CPU bitmap.
   */
  static async readImageResource(bytes, context, compression = {})
  {
    // Snapshot before decoding: LOAD changes affect later loads, never this one.
    const texture = CjsGraph.cast(context.resource, TriTextureRes);
    const request = texture ? { enabled: TriTextureRes.compressUncompressedTextures,
      backend: compression.backend, features: Array.from(compression.features ?? []),
      role: compression.resolveRole ? compression.resolveRole(context.path) : null } : null;
    let bitmap;
    if (getResourceExtension(context.resource.GetPath()) === "dds")
    {
      const packet = await context.resMan.ReadFormatOnce(context.resource, DDS_BITMAP_DESCRIPTOR, bytes, {
        ...context, emit: "bitmap"
      });
      bitmap = createDdsBitmap(packet);
    }
    else if (TriTextureRes._isDecodedImage(ImageIO.getImageHandler(ImageIO.getExtension(context.path))))
    {
      const Format = ImageIO.getImageHandler(ImageIO.getExtension(context.path));
      try
      {
        bitmap = createDdsBitmap(await TriTextureRes._decodeImageBitmap(Format, bytes, context));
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
      const metadata = new Metadata();
      const path = context.path;
      const result = await ImageIO.readImageAsync(bytes, new LoadParameters(path), bitmap, metadata);

      if (!result.IsOk())
      {
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2ImageRes: error reading '%S' - %s", path, result.GetErrorMessage());
        const error = new Error(`${path || "image"}: ${result.GetErrorMessage()}`);
        error.code = "CJS_RESOURCE_IMAGE_READ_FAILED";
        throw error;
      }

      bitmap.metadata = metadata;
    }
    if (request) bitmap = await TriTextureRes._compressLoadedBitmap(bitmap, request, context.path, context.signal);
    return bitmap;
  }

  /**
   * Our worker-format membership check keeps non-worker ImageIO handlers local.
   *
   * @implemented
   */
  static _isDecodedImage(Format)
  {
    return Format !== null && IMAGE_DECODE_FORMATS.get(CjsFormat.getId(Format)) === Format;
  }

  /**
   * Optional load extension; complete output and diagnostics publish together.
   * A compression, or a failed one, is also logged on trinity's Main channel,
   * where texture loading logs (a skip is only recorded in the diagnostic).
   *
   * @adapted
   */
  static async _compressLoadedBitmap(bitmap, request, path, signal)
  {
    const packet = { description: {
      type: bitmap.GetType(), format: bitmap.GetFormat(), width: bitmap.GetWidth(),
      height: bitmap.GetHeight(), depth: bitmap.GetDepth(), mipCount: bitmap.GetMipCount(),
      arraySize: bitmap.GetArraySize()
    }, data: bitmap.GetRawData(), metadata: bitmap.metadata };
    const choice = selectCompression(packet, request);
    const diagnostic = { requested: request.enabled, backend: request.backend ?? null,
      activeFeatures: request.features, role: request.role, outcome: "skipped", reason: choice.reason,
      originalFormat: bitmap.GetFormat(), outputFormat: bitmap.GetFormat(),
      originalBytes: packet.data.length, outputBytes: packet.data.length, encodeTimeMs: 0 };
    if (choice.mode !== null)
    {
      try
      {
        const encoded = await compressBitmapAsync(packet, choice.mode, { signal });
        bitmap = createDdsBitmap(encoded);
        diagnostic.outcome = "compressed";
        diagnostic.outputFormat = bitmap.GetFormat(); diagnostic.outputBytes = encoded.data.length;
        diagnostic.encodeTimeMs = encoded.encodeTimeMs;
        CcpLog.CCP_LOG_CH(CcpLog.GetModuleChannel("trinity"), "Compressed '%S' on load: mode %d, format %d to %d, %d to %d bytes in %g ms",
          path, choice.mode, diagnostic.originalFormat, diagnostic.outputFormat, diagnostic.originalBytes, diagnostic.outputBytes, diagnostic.encodeTimeMs);
      }
      catch (error)
      {
        if (signal?.aborted) throw error;
        diagnostic.reason = `worker-failed: ${error.message}`;
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "On-load compression of '%S' failed: %s", path, error.message);
      }
    }
    bitmap.compression = diagnostic;
    return bitmap;
  }


  /**
   * Optional DDS worker encoding for subsequent immutable sampled texture loads: the
   * "compressUncompressedTextures" setting, registered after the class (a resource class carries no decorators).
   */
  static compressUncompressedTextures = false;

  /** Diagnostic for the currently published bitmap's optional load compression. */
  compression = null;

  format = null;
  type = null;
  averageColor = [0, 0, 0, 0];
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
   * m_onTextureChange (OnTextureChangeEvent, TriTextureRes.h:160)
   *
   * @carbon
   */
  _onTextureChange = new Tr2Event();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; TriTextureRes.h:27-34).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;


  /**
   * Carbon Initialize (TriTextureRes.cpp:223-236): procedural colors are built
   * directly; other paths use BlueAsyncRes. GPU creation is deferred in JS.
   *
   * @adapted
   * @param {string} path Resource path.
   * @param {string} [ext=""] Native factory suffix.
   * @returns {TriTextureRes} This resource.
   * @carbon
   */
  Initialize(path, ext = "")
  {
    if (IsSolidColorTexturePath(path) || path.startsWith(GradientPrefix))
    {
      this._path = path;
      this._ext = ext;
      this._RasterizeProceduralTexture(path.startsWith(GradientPrefix) ? RasterizeGradient : RasterizeSolidColor);
    }
    else if (this._pipeline)
    {
      this._path = path;
      this._ext = ext;
      this.LoadPipeline(this._pipeline, blueService.resMan, this._pipelineEx);
    }
    else super.Initialize(path, ext);
    return this;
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

  /**
   * m_texture: the live `Tr2TextureAL`, or null until an engine makes one.
   *
   * Carbon creates it in `DoPrepare` through the main-thread context and
   * stores it here (`TriTextureRes.cpp:690-704`). This layer cannot reach a
   * render context, so Trinity creates it at first bind and stores it here,
   * where every parameter sharing the resource finds the one texture.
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

  /**
   * The live texture, or null while there is none - Carbon returns nullptr
   * until the load finishes and the parameter substitutes the fallback
   * (`TriTextureRes.cpp:394-405`).
   *
   * @adapted obtaining the live texture renews the JS cache entry. Carbon's
   *   caller holds a reference-counted resource; our time-based cache needs this
   *   use signal, including when a runtime parameter skips repeated realization.
   * @returns {object|null} A `Tr2TextureAL`.
   * @carbon
   */
  GetTexture()
  {
    this.KeepAlive();

    // Carbon (cpp:396-401): a wrapped render target that became valid after it was wrapped supplies the texture now.
    if (this.wrappedRenderTarget && (!this.texture || !this.texture.IsValid()) && this.wrappedRenderTarget.GetRenderTarget()?.IsValid())
    {
      this.SetTexture(this.wrappedRenderTarget.GetRenderTarget());
    }

    return this.texture && this.texture.IsValid() ? this.texture : null;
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
   * Carbon's pipeline completion, adapted to await browser inputs. Preserve the
   * native quirk: a failed Execute still prepares a good, empty texture.
   *
   * @adapted
   * @param {Tr2TexturePipeline} pipeline Recipe supplied by a dynamic constructor.
   * @param {BlueResMan} resourceManager Global manager used by existing callers.
   * @param {string} [ex="raw"] Input image factory suffix.
   * @returns {Promise<boolean>} Whether execution produced a bitmap.
   */
  async LoadPipeline(pipeline, resourceManager, ex = "raw")
  {
    this._pipeline = pipeline;
    this._pipelineEx = ex;
    this._isLoading = true;
    this._isGood = this._isPrepared = false;
    const attempt = blueService.resMan._StartResourceLoad(this);

    try
    {
    const images = new Map();

    for (const path of pipeline.GetResourceDependencies()) {
      images.set(path, resourceManager.GetResource(path, { ex }));
    }

    // Carbon's m_pipelineFence: wait for every input, whatever became of it.
    await Promise.allSettled([ ...images.values() ].filter(Boolean).map(image => blueService.resMan.Ready(image)));

    // Carbon: it->second && it->second->IsGood() ? &it->second->GetBitmap() : nullptr
    const inputs = new Map();

    for (const [ path, image ] of images) {
      inputs.set(path, image?.IsGood() ? image.GetBitmap() : null);
    }

    const result = new HostBitmap();
    const executed = await pipeline.Execute(result, inputs);

    blueService.resMan._AssertResourceLoad(this, attempt);
    if (executed) this.CreateFromHostBitmap(result);

    this._isLoading = false;
    this._isGood = this._isPrepared = true;
    blueService.resMan._FinishResourceLoad(this);
    this._NotifyRebuildCachedData();
    return executed;
    }
    catch (error)
    {
      if (blueService.resMan._IsResourceLoadCurrent(this, attempt)) blueService.resMan._FailResourceLoad(this, error);
      return false;
    }
  }

  /**
   * Adopt ImageIO cutout metadata read by Carbon's DoPrepare.
   *
   * @implemented
   * @param {object|null} cutout Decoded ImageIO cutout metadata.
   */
  SetCutout(cutout)
  {
    this.cutoutX = cutout.x;
    this.cutoutY = cutout.y;
    this.cutoutWidth = cutout.width;
    this.cutoutHeight = cutout.height;
    return this;
  }

  /**
   * The decoded bitmap this resource was loaded from, or null.
   *
   * Carbon's `m_loadedBitmap` (`TriTextureRes.cpp:606`): the CPU-side image
   * the texture is made from, kept so the texture can be remade - for a device
   * reset, a LOD change or a save.
   *
   * Adapted: Carbon keeps m_loadedBitmap private and uploads it inside CreateFromHostBitmap;
   * the upload happens at bind time here, so the bitmap has to be readable.
   *
   * @returns {import("#imageio").HostBitmap|null} The bitmap.
   */
  GetBitmap()
  {
    return this.loadedBitmap;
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
   * Carbon CreateFromHostBitmap (TriTextureRes.cpp:960-978). Browser GPU creation
   * is deferred until bind; the resource owns the bitmap and native ready flags.
   *
   * @adapted
   * @param {HostBitmap|null} bitmap Decoded image.
   * @returns {boolean} Whether a valid bitmap was adopted.
   */
  CreateFromHostBitmap(bitmap)
  {
    this.ReleaseResources();
    this.loadedBitmap = bitmap;
    if (!bitmap || !bitmap.IsValid())
    {
      this.compression = null;
      this._memoryUse = 0;
      return false;
    }
    this._memoryUse = TriTextureRes.EstimateMemoryUse(bitmap);
    this.format = bitmap.GetFormat();
    this.width = bitmap.GetWidth();
    this.height = bitmap.GetHeight();
    this.depth = bitmap.GetDepth();
    this.arraySize = bitmap.GetArraySize();
    this.cpuMip = bitmap.GetTrueMipCount();
    this.compression = bitmap.compression ?? null;
    const average = bitmap.GetAverageColor();
    if (average) this.SetAverageColor(average.r, average.g, average.b, average.a);
    if (bitmap.metadata?.cutout) this.SetCutout(bitmap.metadata.cutout);
    this._isGood = this._isPrepared = true;
    this._isLoading = false;
    this._onTextureChange.Broadcast();
    return true;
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
    const value = await blueService.resMan.ReadResourceObjectPayload(this, this._dataStream.data);
    const bitmap = CjsGraph.cast(value, HostBitmap);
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
    return this.GetBitmap()?.mipCount || this.cpuMip || 0;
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
   * @adapted
   * @returns {boolean}
   * @carbon
   */
  HadLodRequests()
  {
    return this.hadLodRequests;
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
   * @notSupported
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
   * @notSupported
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
   * @notSupported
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
   * @adapted
   * @returns {boolean}
   */
  IsSaving()
  {
    return false;
  }

  /**
   * Return true if the asynchronous save operation has completed.
   *
   * @adapted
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
   * @notSupported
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
      // Carbon also clears m_isTextureResizable here (cpp:887, TriTextureRes.h:178: whether the texture follows the
      // global mip-skip setting). The member is not ported: its only reader, ComputeMipSkipCount (cpp:170-178), is not either.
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
   * @notImplemented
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
   * @notSupported
   * @throws {Error}
   */
  CreateAndCopyFromRenderTarget()
  {
    throw resourceBoundaryError("TriTextureRes", "CreateAndCopyFromRenderTarget", "Runtime-resource does not own render targets.");
  }

  /**
   * Create this texture from another texture resource.
   *
   * @notSupported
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
    return this.originalMemoryUsage || getPayloadMemoryUsage(this.GetBitmap());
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
    this.averageColor = [red, green, blue, alpha];
    return this;
  }

  /**
   * Update a texture subresource.
   *
   * @notSupported
   * @throws {Error}
   * @carbon
   */
  UpdateSubresource()
  {
    throw resourceBoundaryError("TriTextureRes", "UpdateSubresource", "Use engine-gpu to upload texture bytes.");
  }

  /**
   * Resource preparation does not decide device upload policy.
   *
   * @adapted
   * @returns {boolean}
   */
  PrepareResources()
  {
    return this.IsPrepared();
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
    this.ReleaseResources();
    this.loadedBitmap = null;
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
   *   The texture here is made at first bind, so the estimate comes from the
   *   bitmap it is made from, whose dimensions it copies.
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
   * Carbon DoPrepare, adapted to defer device creation until the first bind.
   *
   * @adapted
   * @carbon
   */
  _DoPrepare()
  {
    return this.CreateFromHostBitmap(this.loadedBitmap);
  }

  /**
   * m_pipeline: custom dynamic paths supply the recipe that Carbon reads from
   * .ctr. Keep that small recipe so native Reload can refill this same handle.
   *
   * @carbon
   */
  _pipeline = null;

  /** Native raw-image inputs, except the existing texture-array shared route. */
  _pipelineEx = "raw";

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
  // (h:34). Tr2BitmapDimensions is ported as BitmapDimensions (global/imageio), but this class does not implement it:
  // listing it would install that class's 15 methods (GetDepth, GetFormat, GetType and the rest) and make a cast to it
  // succeed. Tr2AsyncSave is dropped (resource/dropped), not ported.
  inherit: [ BlueAsyncRes, ITr2TextureProvider, ICacheable, ITriTextureRes, Tr2DeviceResource ],
})(TriTextureRes);
// Its interface map in Carbon's order (TriTextureRes_Blue.cpp:138-142; the class's own line is the define above).
// Carbon: TriTextureRes::ExposeToBlue (trinity/trinity/Resources/TriTextureRes_Blue.cpp:318).
// Carbon maps these in TriTextureRes_Blue.cpp:227-229 although BlueAsyncRes (BlueAsyncRes) declares them.

// A resource class carries no decorators, so its setting registers here.
new TriSettingsRegistrar(TriTextureRes, "compressUncompressedTextures", {
  name: "compressUncompressedTextures",
  category: SettingCategory.TEXTURES,
  applies: SettingApplies.LOAD
});
