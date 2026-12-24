import { BeClasses } from "#exposure/registry";
import { blue as blueService } from "#blue/blue";
// Source: trinity/trinity/Resources/Tr2ImageRes.h
// Source: trinity/trinity/Resources/Tr2ImageRes.cpp
// Source: trinity/trinity/Resources/Tr2ImageRes_Blue.cpp
import { exposure as be } from "#be";
import * as CcpLog from "#logging";
import { meta, type } from "#schema";
import { BlueAsyncRes, IBlueResource, ICacheable } from "#blue";
import { HostBitmap } from "#imageio";
import { PixelFormat } from "#consts/render-context";
import { resourcePayloadError, validateResourcePayload } from "../resourceBoundary.js";
import { TriTextureRes } from "./TriTextureRes.js";

/**
 * Tr2ImageRes resource record.
 *
 * Carbon treats this as image payload data. Engine-gpu decides whether it ever
 * becomes device texture state.
 */
export class Tr2ImageRes extends BlueAsyncRes
{
  /** Carbon: BLUE_REGISTER_RESOURCE_EXTENSION (trinity/trinity/Resources/Tr2ImageRes_Blue.cpp:15-18). */
  static extensions = ["pngraw", "ddsraw", "sddraw", "tgaraw"];

  /** Our additional raw image routes reuse the existing browser ImageIO formats. */
  static additionalExtensions = ["jpgraw", "jpegraw", "vtaraw", "gifraw"];

  /** Declared by Carbon, not routed here: no SDD image handler is implemented. */
  static unroutedExtensions = { sddraw: "declared by Carbon, not routed here: no image handler" };



  /**
   * m_bitmap: the decoded image (Tr2ImageRes.h:38).
   *
   * @carbon
   */
  bitmap = new HostBitmap();

  /** Mirrors the bitmap's width, so the schema and tools can read it. */
  width = 0;

  /** Mirrors the bitmap's height. */
  height = 0;


  /**
   * Carbon DoLoad (Tr2ImageRes.cpp:39-52). Browser decoding may run in a worker;
   * the manager checks cancellation before the decoded bitmap is adopted. As
   * Carbon's, it reads no metadata.
   *
   * @adapted the browser decode answers a promise.
   * @returns {Promise<number>} Native LoadingResult.
   * @carbon
   */
  async _DoLoad()
  {
    const attempt = blueService.resMan._GetResourceLoad(this);
    const value = await TriTextureRes.readImageFor(this, this._dataStream.data);
    blueService.resMan._AssertResourceLoad(this, attempt);
    const bitmap = BeClasses.DynamicCast(value, HostBitmap);
    if (!bitmap) throw resourcePayloadError("Tr2ImageRes", "Expected an ImageIO::HostBitmap.", "bitmap");
    this.bitmap.Destroy();
    this.bitmap = bitmap;
    this.width = bitmap.GetWidth();
    this.height = bitmap.GetHeight();
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Return image width in pixels: the bitmap's (Tr2ImageRes.cpp:55-58).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetWidth()
  {
    return this.bitmap.GetWidth();
  }

  /**
   * Return image height in pixels: the bitmap's (Tr2ImageRes.cpp:60-63).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetHeight()
  {
    return this.bitmap.GetHeight();
  }

  /**
   * Carbon GetPixelColor (Tr2ImageRes.cpp:92-136): the pixel as a colour, BGRA or BGRX only. Transparent black for an
   * invalid bitmap, another format or a pixel outside the image; with no raw data, transparent black for BGRA and
   * opaque black for BGRX. A BGRX pixel reports alpha 1.
   *
   * @adapted no raw pixel pointer or Color: the four bytes are read from the raw data by index, and {r, g, b, a} in
   *   0..1 is returned for Carbon's Color, computed as its Color( uint32_t ) does
   * @param {number} x Pixel column.
   * @param {number} y Pixel row.
   * @returns {{r: number, g: number, b: number, a: number}} The colour.
   */
  GetPixelColor(x, y)
  {
    if (!this.bitmap.IsValid())
    {
      return { r: 0, g: 0, b: 0, a: 0 };
    }

    const format = this.bitmap.GetFormat();
    if (format !== PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM && format !== PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Tr2ImageRes::GetPixelColor currently only supports PIXEL_FORMAT_B8G8R8A8_UNORM or PIXEL_FORMAT_B8G8R8X8_UNORM");
      return { r: 0, g: 0, b: 0, a: 0 };
    }

    const p = this.bitmap.GetRawData();
    if (!p)
    {
      return format === PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM ? { r: 0, g: 0, b: 0, a: 0 } : { r: 0, g: 0, b: 0, a: 1 };
    }

    if (x < 0 || y < 0 || x >= this.bitmap.GetWidth() || y >= this.bitmap.GetHeight())
    {
      return { r: 0, g: 0, b: 0, a: 0 };
    }

    const bytesPerPixel = 4;
    const offset = y * this.bitmap.GetWidth() * bytesPerPixel + x * bytesPerPixel;

    // Color( *reinterpret_cast<const uint32_t*>( p ) ) (Color_inline.h:15-22): the little-endian word's bytes are
    // B, G, R, A, each scaled by the float 1.0f / 255.0f.
    const f = Math.fround(1 / 255);
    const color = {
      r: Math.fround(f * p[offset + 2]),
      g: Math.fround(f * p[offset + 1]),
      b: Math.fround(f * p[offset]),
      a: Math.fround(f * p[offset + 3])
    };
    if (format === PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM)
    {
      color.a = 1;
    }
    return color;
  }

  /**
   * Carbon IsPixelOpaque (Tr2ImageRes.cpp:65-90): BGRA only, checked before
   * anything else; false without data or outside the image; "opaque" means an
   * alpha byte above 0x7f.
   *
   * @implemented
   * @param {number} x Pixel column.
   * @param {number} y Pixel row.
   * @returns {boolean} Whether the pixel is opaque.
   */
  IsPixelOpaque(x, y)
  {
    if (this.bitmap.GetFormat() !== PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Tr2ImageRes::IsPixelOpaque currently only supports PIXEL_FORMAT_B8G8R8A8_UNORM");
      return false;
    }

    const p = this.bitmap.GetRawData();
    if (!p)
    {
      return false;
    }

    if (x < 0 || y < 0 || x >= this.bitmap.GetWidth() || y >= this.bitmap.GetHeight())
    {
      return false;
    }

    const bytesPerPixel = 4;
    return p[y * this.bitmap.GetWidth() * bytesPerPixel + x * bytesPerPixel + 3] > 0x7f;
  }

  /**
   * Carbon GetBitmap (Tr2ImageRes.cpp:110-113): the bitmap DoLoad decoded.
   *
   * @implemented
   * @returns {HostBitmap} The bitmap, valid once the image has loaded.
   * @carbon
   */
  GetBitmap()
  {
    return this.bitmap;
  }

  /**
   * Carbon: Tr2ImageRes::DoPrepare (Tr2ImageRes.cpp:50-53): nothing to prepare. The
   * decoded bitmap is the whole resource and no device object is made from it.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  _DoPrepare()
  {
    return true;
  }

  /**
   * Carbon IsMemoryUsageKnown (cpp:14): usage is only trustworthy once the
   * async load has settled.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon GetMemoryUsage (Tr2ImageRes.cpp:19): bitmap size or unloaded placeholder.
   *
   * @implemented
   * @returns {number} The bitmap's raw data size in bytes, or 1024 while it is not valid.
   */
  GetMemoryUsage()
  {
    return this.bitmap.IsValid() ? this.bitmap.GetRawDataSize() : 1024;
  }


  /**
   * Explicit JS cleanup of the bitmap owned by Carbon's resource destructor.
   *
   * @adapted explicit JS teardown replaces native destruction.
   * @returns {void}
   */
  _OnShutdown()
  {
    this.bitmap.Destroy();
    this.width = this.height = 0;
  }
}

// Declared as data rather than with decorators, so the resource tree loads from
// source without a transform. Field order is key order, and GetValues() exports
// in that order.

meta.decorateField(Tr2ImageRes, "width", type.int32);
meta.decorateField(Tr2ImageRes, "height", type.int32);
be.define({
  name: "Tr2ImageRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.PROP_RO, "width" ],
    [ be.PROP_RO, "height" ],
    [ be.METHOD, "GetPixelColor", be.WRAP ],
    [ be.METHOD, "IsPixelOpaque", be.WRAP ],
    [ be.ICACHEABLE_METHODS ]
  ],
  // Tr2ImageRes.h:16-18: the C++ base list, in Carbon's order.
  inherit: [ BlueAsyncRes, ICacheable ],
})(Tr2ImageRes);
// Tr2ImageRes_Blue.cpp:25-26, in Carbon's order.
// Carbon: Tr2ImageRes::ExposeToBlue (trinity/trinity/Resources/Tr2ImageRes_Blue.cpp:52).


