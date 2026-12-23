import * as CcpLog from "#logging";
import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2StreamingBitmapSaver.h
//   trinity/trinity/Tr2StreamingBitmapSaver.cpp
//   imageio/Tr2TgaHandler.cpp (SaveHeader, the 18-byte TGA header)
//
// TWO DONOR DEFECTS AT StartSaving, recorded rather than silently corrected:
// the format pre-check reads the STALE member (`IsSaveSupported( m_format )`
// at cpp:56 while `m_format = pixelFormat` only lands at cpp:94), and
// IsSaveSupported itself is a tautology (`format == X8 || format != A8 ||
// format != R8`, Tr2TgaHandler.cpp) that can never reject. Net Carbon
// behaviour: the pre-check never fails and the REAL format gate is
// SaveHeader's switch, whose default returns SAVE_NOT_SUPPORTED. This port
// keeps that net behaviour: no pre-check, the header switch rejects.
import { type } from "#schema";
import { GetBytesPerPixel, PixelFormat } from "#consts/render-context";
import { ALResult } from "../../trinityal/ALResult.js";
import "#consts/renderContext/formats";

/** TGA image types (Tr2TgaHandler.cpp): raw RGB and raw greyscale. */
const IMAGE_TYPE_RAW_RGB = 2;
const IMAGE_TYPE_RAW_GREYSCALE = 3;

/** Models Carbon's incremental bitmap saver through its dimensions, pixel format, current offset, and batch-copy entry points. */
@be.define({
  name: "Tr2StreamingBitmapSaver",
  // Tr2StreamingBitmapSaver.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2StreamingBitmapSaver_Blue.cpp:12-43, in Carbon's order.
  members: [
    [ be.METHOD, "StartBatch", be.WRAP ],
    [ be.METHOD, "CopyFromRenderTargetRegion", be.WRAP ],
    [ be.METHOD, "FlushBatch", be.WRAP ],
    [ be.METHOD, "EndSaving", be.WRAP ],
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "height", be.READ ],
    [ be.ATTR, "format", be.READ ],
    [ be.ATTR, "currentOffset", be.READ ],
    [ be.PROP_RO, "hasStartedBatch" ]
  ]
})
export class Tr2StreamingBitmapSaver extends IRoot
{

  /** m_currentOffset (uint32_t) [READ] - rows are written bottom-up, so it
   *  starts at the height. */
  @type.uint32
  currentOffset = 0;

  /** m_height (uint32_t) [READ] */
  @type.uint32
  height = 0;

  /** m_format (Tr2RenderContextEnum::PixelFormat - enum PixelFormat) [READ] */
  @type.int32
  @type.enum("trinity.ImageIO.PixelFormat")
  format = 0;

  /** m_width (uint32_t) [READ] */
  @type.uint32
  width = 0;

  /**
   * m_output - Carbon's Blue IResFile stream; here any { Write(Uint8Array) } sink.
   *
   * @carbon
   */
  _output = null;

  /**
   * m_bytesPerPixel, derived from the format at StartSaving.
   *
   * @carbon
   */
  _bytesPerPixel = 0;

  /**
   * m_rowsPerBatch - non-zero only between StartBatch and FlushBatch.
   *
   * @carbon
   */
  _rowsPerBatch = 0;

  /**
   * Carbon StartSaving (Tr2StreamingBitmapSaver.cpp:45-100): end any
   * in-flight save, validate the dimensions, open the output and write the
   * 18-byte TGA header (Tr2TgaHandler.cpp SaveHeader - the header's switch
   * is the real format gate: B8G8R8X8 24bpp RGB, B8G8R8A8 32bpp RGB,
   * R8 8bpp greyscale, anything else refused), then latch the image state
   * with the row cursor at the bottom.
   *
   * Carbon opens a Blue ResFile from a path; this runtime has no file
   * layer, so the output is a caller-supplied sink whose Write(bytes)
   * returns the count written - a string path with no sink behind it fails
   * exactly as Carbon's failed stream open does.
   *
   * @adapted Carbon opens a Blue ResFile stream from a path; the runtime has no file layer,
   *   so the caller supplies the write sink.
   * @param {{Write(bytes: Uint8Array): number}} output The write sink.
   * @param {number} width
   * @param {number} height
   * @param {number} pixelFormat A PixelFormat value.
   * @returns {number} An ALResult value.
   * @carbon
   */
  StartSaving(output, width, height, pixelFormat)
  {
    if (this.IsSaving())
    {
      const ended = this.EndSaving();
      if (ended !== ALResult.S_OK) return ended;
    }

    if (!width || !height)
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2StreamingBitmapSaver::StartSaving invalid image dimensions (%u x %u)", width, height);
      return ALResult.E_INVALIDARG;
    }
    // Host feature check: the write sink is supplied by the caller in place of Carbon's ResFile.
    if (!output || !output.Write)
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2StreamingBitmapSaver::StartSaving failed to open Blue stream");
      return ALResult.E_FAIL;
    }

    // The TGA header (Tr2TgaHandler.cpp SaveHeader): idLength, colorMapType,
    // imageType, colorMap start/length/bpp, origin, size, bpp, descriptor.
    let imageType;
    let bpp;
    switch (pixelFormat)
    {
      case PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM: imageType = IMAGE_TYPE_RAW_RGB; bpp = 24; break;
      case PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM: imageType = IMAGE_TYPE_RAW_RGB; bpp = 32; break;
      case PixelFormat.PIXEL_FORMAT_R8_UNORM: imageType = IMAGE_TYPE_RAW_GREYSCALE; bpp = 8; break;
      default:
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2StreamingBitmapSaver::StartSaving failed to write TGA header");
        return ALResult.E_FAIL;
    }

    const header = new Uint8Array(18);
    const view = new DataView(header.buffer);
    view.setUint8(2, imageType);
    view.setUint16(12, width & 0xFFFF, true);
    view.setUint16(14, height & 0xFFFF, true);
    view.setUint8(16, bpp);

    if (output.Write(header) !== header.length)
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Tr2StreamingBitmapSaver::StartSaving failed to write TGA header");
      return ALResult.E_FAIL;
    }

    this._output = output;
    this.width = width;
    this.height = height;
    this.format = pixelFormat;
    this._bytesPerPixel = GetBytesPerPixel(pixelFormat);
    this.currentOffset = this.height;

    return ALResult.S_OK;
  }

  /**
   * Carbon IsSaving (cpp:282-284): whether an output stream is open.
   *
   * @returns {boolean} True while an output stream is open.
   * @implemented
   * @carbon
   */
  IsSaving()
  {
    return this._output !== null;
  }

  /**
   * Carbon: ~Tr2StreamingBitmapSaver (trinity/trinity/Tr2StreamingBitmapSaver.cpp:26-32): ends a save still in progress.
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    if (this.IsSaving())
    {
      this.EndSaving();
    }
  }

  /**
   * Carbon HasStartedBatch (cpp:294-296): whether a batch is in flight.
   *
   * @returns {boolean} True when the rows-per-batch count is not zero.
   * @implemented
   * @carbon
   */
  HasStartedBatch()
  {
    return this._rowsPerBatch !== 0;
  }

  /**
   * hasStartedBatch (MAP_PROPERTY_READONLY): Carbon's property over HasStartedBatch, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2StreamingBitmapSaver_Blue.cpp:43).
   *
   * @returns {boolean} What `HasStartedBatch` returns.
   * @implemented
   */
  @type.boolean
  get hasStartedBatch()
  {
    return this.HasStartedBatch();
  }

  /**
   * Carbon method CopyFromRenderTargetRegion (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns E_INVALIDARG without a valid render target, an output stream, a started
   *   batch or a matching format; clips the rectangle to the render target and the batch window and returns S_OK when
   *   it is empty; else maps the render target for reading, copies its rows into m_data and returns S_OK, or the map's
   *   failure
   */
  CopyFromRenderTargetRegion(...args)
  {
    throw new Error("Tr2StreamingBitmapSaver.CopyFromRenderTargetRegion is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon EndSaving closes and pads the stream; unported with the batch pair.
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns E_INVALIDARG when not saving, else unlocks the output stream and clears m_data
   */
  EndSaving(...args)
  {
    throw new Error("Tr2StreamingBitmapSaver.EndSaving is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method FlushBatch (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns E_INVALIDARG without a started batch, E_FAIL when ImageIO::Tga::SaveRows
   *   cannot write the batch rows, else zeroes m_rowsPerBatch and returns S_OK
   */
  FlushBatch(...args)
  {
    throw new Error("Tr2StreamingBitmapSaver.FlushBatch is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method StartBatch (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns E_INVALIDARG when not saving; flushes a started batch; returns E_INVALIDARG
   *   when rowsPerBatch is 0 or more than m_currentOffset; else moves the window up by rowsPerBatch, sizes m_data for
   *   the batch and returns S_OK
   */
  StartBatch(...args)
  {
    throw new Error("Tr2StreamingBitmapSaver.StartBatch is not implemented in CarbonEngineJS.");
  }

  static PixelFormat = PixelFormat;

}
