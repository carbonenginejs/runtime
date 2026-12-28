// Source: trinity/trinity/Tr2HostBitmap.h
// Source: trinity/trinity/Tr2HostBitmap.cpp
// Source: trinity/trinity/Tr2HostBitmap_Blue.cpp
import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
// Maintained promotion: native ImageIO storage replaces the generated model snapshots.
// Saving (Save, PySaveAsync) and the explicit unimplemented Trinity methods remain unsupported.
import { meta, type } from "#schema";
import { blue } from "#blue";
import { PixelFormat, TextureType, GetBytesPerPixel } from "#consts/render-context";
import { Tr2DxtCompressionFormat } from "#consts/trinity";
import { BitmapDimensions, EMPTY, HostBitmap, ImageIO, LoadParameters } from "#imageio";
import "./imageioDefinitions.js";
import * as CcpLog from "#logging";
import { Tr2AsyncSave } from "../resources/Tr2AsyncSave.js";
import { ALResult } from "../../trinityal/ALResult.js";
import { compressBitmapAsync } from "./Tr2DxtCompressor.js";
import { CJS_COMPRESS_BC7 } from "#resource/codecs/bcn";
import { Tr2TextureSubresource, Failed } from "#trinityal";
import { Tr2RenderContext_GetMainThreadRenderContext } from "./context/Tr2RenderContext.js";
import { CjsImageFormat } from "#resource/format";

/**
 * Whether a pixel accessor may touch this bitmap: the guard Tr2HostBitmap::SetPixel, GetPixel,
 * CountPixelsOfValue and IsMonochrome open with (Tr2HostBitmap.cpp:576, 626, 654, 671).
 *
 * @param {Tr2HostBitmap} bitmap The bitmap.
 * @returns {boolean} Whether it is valid, uncompressed and four bytes per pixel.
 */
function isFourByteUncompressed(bitmap)
{
  return bitmap.IsValid() && GetBytesPerPixel(bitmap._format) === 4 && !bitmap.IsCompressed();
}

/**
 * `PyArg_ParseTuple( tuple, "iii" )` and `"ii"`: an array of exactly `count` 32-bit integers.
 *
 * Forced divergence: a failed parse leaves a Python exception pending in C++; JavaScript has no
 * pending-exception state, so the parse throws.
 *
 * @param {*} tuple The candidate tuple.
 * @param {number} count Required number of integers.
 * @returns {number[]} The integers.
 * @throws {TypeError} When it is not an array of `count` int32 values.
 */
function parseIntTuple(tuple, count)
{
  if (!Array.isArray(tuple) || tuple.length !== count || !tuple.every(value => Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff))
  {
    throw new TypeError(`Expected a tuple of ${count} integers`);
  }

  return tuple;
}

/**
 * Describes a CPU-resident bitmap's dimensions, format, mip count, image type, and diagnostic name.
 *
 * Carbon: Tr2HostBitmap (trinity/trinity/Tr2HostBitmap.h:20-85)
 *
 * Its first base is IRoot. ImageIO's HostBitmap (with its own base, BitmapDimensions) and Tr2AsyncSave are second
 * bases: their members are declared here and their methods forwarded. The attribute rows name members of the ImageIO
 * bases, whose types are on this class's copies.
 */
@be.define({
  name: "Tr2HostBitmap",
  // Tr2HostBitmap.h:21-22: the C++ base list, in Carbon's order.
  inherit: [ IRoot, HostBitmap, Tr2AsyncSave ],
  // Tr2HostBitmap_Blue.cpp:438-660, in Carbon's order; MAP_INTERFACE( IRoot ) and ( Tr2HostBitmap ) are the implicit entries.
  members: [
    [ be.METHOD, "IsValid", be.WRAP ],
    [ be.METHOD, "IsCompressed", be.WRAP ],
    [ be.METHOD, "Create", be.WRAP ],
    [ be.METHOD, "CreateCube", be.WRAP ],
    [ be.METHOD, "CreateVolume", be.WRAP ],
    [ be.METHOD, "CopyFromRenderTarget", be.WRAP, "_CopyFromRenderTargetPython" ],
    [ be.METHOD, "CopyFromRenderTargetRegion", be.WRAP ],
    [ be.METHOD, "CopyFaceFromRenderTarget", be.WRAP, "_CopyFaceFromRenderTargetPython" ],
    [ be.METHOD, "CopyFromTextureRes", be.WRAP, "_CopyFromTextureResPython" ],
    [ be.METHOD, "CreateFromHeightData", be.WRAP ],
    [ be.METHOD, "GetRawData", undefined, "_PyGetRawData" ],
    [ be.METHOD, "GetMipRawData", undefined, "_PyGetMipRawData" ],
    [ be.METHOD, "SetMipRawData" ],
    [ be.METHOD, "PopulateMargin", be.WRAP ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "height", be.READ ],
    [ be.ATTR, "mipCount", be.READ ],
    [ be.ATTR, "imageType", be.READ ],
    [ be.ATTR_CHOOSER, "format", be.READ, "trinity.ImageIO.PixelFormat" ],
    [ be.PROP_RO, "isValid" ],
    [ be.METHOD, "Save" ],
    [ be.METHOD, "SaveAsync" ],
    [ be.METHOD, "CountPixelsOfValue", be.WRAP ],
    [ be.METHOD, "IsMonochrome", be.WRAP ],
    [ be.METHOD, "CreateFromFile", be.AS_METHOD, "_PyCreateFromFile" ],
    [ be.METHOD, "Compress", be.WRAP ],
    [ be.METHOD, "Downsample2x2", be.WRAP ],
    [ be.METHOD, "Crop", be.WRAP ],
    [ be.METHOD, "ConvertToVolume", be.WRAP ],
    [ be.METHOD, "SetPixel", be.AS_METHOD, "_PySetPixel" ],
    [ be.METHOD, "GetPixel", be.AS_METHOD, "_PyGetPixel" ],
    [ be.METHOD, "IsSaving", be.WRAP ],
    [ be.METHOD, "IsSaveCompleted", be.WRAP ],
    [ be.METHOD, "IsSaveSucceeded", be.WRAP ],
    [ be.METHOD, "WaitForSave", be.WRAP ],
    [ be.METHOD, "ChangeFormat", be.WRAP, "ChangeFormatFromScript" ]
  ]
})
export class Tr2HostBitmap extends IRoot
{
  // Inherited from BitmapDimensions (imageio/include/BitmapDimensions.h:69-75), HostBitmap's base. Its constructor's
  // initializer list (h:85-94) gives these values. HostBitmap's methods read and write these fields by their `_` names;
  // the rows Tr2HostBitmap_Blue.cpp:550-555 maps (width, height, mipCount, imageType, format) sit on the getters below.

  /**
   * `m_width`: width of mip zero.
   * @type {number}
   * @carbon
   */
  _width = 0;

  /**
   * `m_height`: height of mip zero.
   * @type {number}
   * @carbon
   */
  _height = 0;

  /**
   * `m_volumeDepth`: 1 for anything that is not a volume texture.
   * @type {number}
   * @carbon
   */
  _depth = 0;

  /**
   * `m_mipCount`: the declared mip count; zero means a full chain.
   * @type {number}
   * @carbon
   */
  _mipCount = 0;

  /**
   * `m_arraySize`: slices; six for a cube.
   * @type {number}
   * @carbon
   */
  _arraySize = 1;

  /**
   * `m_type`: a `TextureType` value.
   * @type {number}
   * @carbon
   */
  _type = TextureType.TEX_TYPE_INVALID;

  /**
   * `m_format`: a `PixelFormat` value.
   * @type {number}
   * @carbon
   */
  _format = PixelFormat.PIXEL_FORMAT_UNKNOWN;

  // Inherited from HostBitmap (imageio/include/HostBitmap.h:66-68). Its constructor is empty (HostBitmap.cpp:47-49).
  // Tr2HostBitmap_Blue.cpp:548 maps name, whose row sits on the name accessor below.

  /**
   * `m_name`: never set by ImageIO; only swapped by the moves.
   * @type {string}
   * @carbon
   */
  _name = "";

  /**
   * `m_data`: the bytes; empty means invalid.
   * @type {Uint8Array}
   * @carbon
   */
  _data = EMPTY;

  // Inherited from Tr2AsyncSave (trinity/trinity/Resources/Tr2AsyncSave.h:33, 52-57). Its constructor's initializer
  // list (Tr2AsyncSave.cpp:9-12) gives these values.

  /**
   * `m_saveFilename`: the file the current save writes.
   * @type {string}
   * @carbon
   */
  _saveFilename = "";

  /**
   * `m_isSaving`: a save was started and has not finished.
   * @type {boolean}
   * @carbon
   */
  _isSaving = false;

  /**
   * `m_isSavePrepared`: the main-queue preparation finished and the write is queued.
   * @type {boolean}
   * @carbon
   */
  _isSavePrepared = false;

  /**
   * `m_saveSucceeded`: the last save, or cleanup, did not fail.
   * @type {boolean}
   * @carbon
   */
  _saveSucceeded = false;

  /**
   * `m_saveCbId`: the background-queue entry, while the write is scheduled.
   * @type {number}
   * @carbon
   */
  _saveCbId = 0;

  /**
   * `m_prepareSaveCbId`: the main-queue entry, while the preparation is scheduled.
   * @type {number}
   * @carbon
   */
  _prepareSaveCbId = 0;

  /**
   * Carbon: ~Tr2HostBitmap (trinity/trinity/Tr2HostBitmap.cpp:20-23): calls Destroy.
   * @implemented
   */
  _Destructor()
  {
    Tr2HostBitmap.prototype.Destroy.call(this);
  }

  /**
   * Cancels any save in flight, then releases the bitmap's bytes and invalidates its format.
   *
   * Carbon: Tr2HostBitmap::Destroy (trinity/trinity/Tr2HostBitmap.cpp:25-29; Tr2HostBitmap.h:30), overriding
   * `ImageIO::HostBitmap::Destroy`.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Destroy()
  {
    this._CleanupAsyncSave(false);
    HostBitmap.prototype.Destroy.call(this);
  }

  /**
   * Native bitmap format storage: the "format" row (Tr2HostBitmap_Blue.cpp:555).
   *
   * @returns {number} The `trinity.ImageIO.PixelFormat` value.
   */
  @type.int32
  @type.enum("trinity.ImageIO.PixelFormat")
  get format()
  {
    return this._format;
  }

  /**
   * Native mip-zero width: the "width" row (Tr2HostBitmap_Blue.cpp:550).
   *
   * @returns {number} The width of mip level zero in pixels.
   */
  @type.uint32
  get width()
  {
    return this._width;
  }

  /**
   * Native mip-zero height: the "height" row (Tr2HostBitmap_Blue.cpp:551).
   *
   * @returns {number} The height of mip level zero in pixels.
   */
  @type.uint32
  get height()
  {
    return this._height;
  }

  /**
   * Native declared mip count: the "mipCount" row (Tr2HostBitmap_Blue.cpp:552).
   *
   * @returns {number} The declared number of mip levels.
   */
  @type.uint32
  get mipCount()
  {
    return this._mipCount;
  }

  /**
   * Native texture dimensionality: the "imageType" row (Tr2HostBitmap_Blue.cpp:553).
   *
   * @returns {number} The `trinity.ImageIO.TextureType` value.
   */
  @type.int32
  @type.enum("trinity.ImageIO.TextureType")
  get imageType()
  {
    return this._type;
  }

  /**
   * Native diagnostic name storage: the "name" row (Tr2HostBitmap_Blue.cpp:548).
   *
   * @returns {string} The diagnostic name.
   */
  @type.string
  get name()
  {
    return this._name;
  }
  /**
   * Sets the native diagnostic name.
   *
   * @param {string} value The new diagnostic name.
   */
  set name(value)
  {
    this._name = value;
  }

  /**
   * The read-only Blue property `isValid` (Tr2HostBitmap_Blue.cpp:557), read through IsValid.
   *
   * @implemented
   * @returns {boolean} Whether the bitmap holds image data.
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /**
   * Copies the edge pixels of the inner block, (margin, margin) to (width - margin, height - margin), outward into
   * the border, for a clamping effect. The corners are not written.
   *
   * Carbon: Tr2HostBitmap::PopulateMargin (trinity/trinity/Tr2HostBitmap.cpp:387-443; Tr2HostBitmap.h:38). Exposed
   * as "PopulateMargin" (Tr2HostBitmap_Blue.cpp:541-546, MAP_METHOD_AND_WRAP). It hides
   * `ImageIO::HostBitmap::PopulateMargin`, which also requires a single 2D image.
   *
   * @implemented
   * @param {number} margin Margin width in pixels.
   * @returns {boolean} False for an invalid, compressed or mipped bitmap, or a margin of half the size or more.
   * @carbon
   */
  PopulateMargin(margin)
  {
    if (!this.IsValid() || this.IsCompressed() || this._mipCount !== 1 || 2 * margin >= this.GetWidth() || 2 * margin >= this.GetHeight())
    {
      return false;
    }

    const bytesPerPixel = GetBytesPerPixel(this.GetFormat());
    const bytesPerMargin = bytesPerPixel * margin;

    const width = this.GetWidth() - 2 * margin;
    const height = this.GetHeight() - 2 * margin;

    // top margin
    let src = this.GetRawData(margin, margin);
    for (let i = 0; i !== margin; ++i)
    {
      this.GetRawData(margin, i).set(src.subarray(0, bytesPerPixel * width));
    }

    // bottom margin
    src = this.GetRawData(margin, height + margin - 1);
    for (let i = 0; i !== margin; ++i)
    {
      this.GetRawData(margin, height + margin + i).set(src.subarray(0, bytesPerPixel * width));
    }

    for (let y = 0; y !== height; ++y)
    {
      // left margin
      src = this.GetRawData(margin, y + margin);
      let dst = this.GetRawData(0, y + margin);
      for (let i = 0; i !== margin; ++i)
      {
        for (let j = 0; j !== bytesPerPixel; ++j)
        {
          dst[i * bytesPerPixel + j] = src[j];
        }
      }

      // right margin
      src = src.subarray((width - 1) * bytesPerPixel);
      dst = dst.subarray(width * bytesPerPixel + bytesPerMargin);
      for (let i = 0; i !== margin; ++i)
      {
        for (let j = 0; j !== bytesPerPixel; ++j)
        {
          dst[i * bytesPerPixel + j] = src[j];
        }
      }
    }

    return true;
  }

  /**
   * Starts saving this bitmap on resMan's queues; `IsSaveCompleted`, `IsSaveSucceeded` and `WaitForSave` follow it.
   * Exposed as "SaveAsync" (Tr2HostBitmap_Blue.cpp:583-589).
   *
   * Carbon: Tr2HostBitmap::SaveAsync (trinity/trinity/Tr2HostBitmap.cpp:467-470; Tr2HostBitmap.h:40).
   *
   * @implemented
   * @param {string} path Destination path, as `Save` takes it.
   * @returns {boolean} False when a save is already in flight.
   * @carbon
   */
  SaveAsync(path)
  {
    return this._StartAsyncSave(path);
  }

  /**
   * Relabels the pixel format without converting the bytes, for script.
   *
   * Carbon: Tr2HostBitmap::ChangeFormatFromScript (trinity/trinity/Tr2HostBitmap.cpp:31-34;
   * Tr2HostBitmap.h:57). Exposed as "ChangeFormat" (Tr2HostBitmap_Blue.cpp:652-659,
   * MAP_METHOD_AND_WRAP). It reports `ImageIO::HostBitmap::ChangeFormat` as an `ALResult`.
   *
   * @implemented
   * @param {number} format A `PixelFormat` value of the same byte size.
   * @returns {number} `ALResult.S_OK` when the label changed, otherwise `ALResult.E_FAIL`.
   */
  ChangeFormatFromScript(format)
  {
    return this.ChangeFormat(format) ? ALResult.S_OK : ALResult.E_FAIL;
  }

  /**
   * Compress into the supplied texture through the shared DDS worker encoder.
   * Source: Tr2HostBitmap.cpp:512-557. Browser workers require an async result;
   * no source or output is changed before the complete encoding succeeds.
   * The DDS encoder preserves source mips, uses MIT libsquish in place of
   * Carbon's LGPL realtime encoders and owns the corrected BC2/BC5 mappings.
   *
   * @adapted a browser worker is asynchronous: returns a Promise; an options argument Carbon lacks carries the worker
   *   options and an abort signal: an abort rejects with the encoder's AbortError, or resolves false when it lands after
   *   the encode returns; an encoder error rejects; Ours: the shared DDS encoder (libsquish) keeps mips and emits BC2
   *   and BC5, and our BC7 mode (`CJS_COMPRESS_BC7`, past Carbon's `TR2DXT_COMPRESS_COUNT`) is accepted
   * @param {number} compressionFormat Carbon compression mode, or `CJS_COMPRESS_BC7`.
   * @param {number} qualityLevel Carbon squish quality (or -1 for range fit).
   * @param {object} output TriTextureRes receiving the completed bitmap.
   * @param {object} [options] DDS worker options and cancellation signal.
   * @returns {Promise<boolean>} Whether the bitmap was encoded and handed to `output`; Carbon ignores what
   *   `output.CreateFromHostBitmap` answers (cpp:555-557).
   */
  async Compress(compressionFormat, qualityLevel, output, options = {})
  {
    if (!output || !this.IsValid() || this.GetType() !== TextureType.TEX_TYPE_2D
      || (compressionFormat >= Tr2DxtCompressionFormat.TR2DXT_COMPRESS_COUNT && compressionFormat !== CJS_COMPRESS_BC7)) return false;

    const packet = await compressBitmapAsync({
      description: { type: this.GetType(), format: this.GetFormat(), width: this.GetWidth(),
        height: this.GetHeight(), depth: this.GetDepth(), mipCount: this.GetMipCount(), arraySize: this.GetArraySize() },
      data: this.GetRawData()
    }, compressionFormat, { ...options, quality: qualityLevel });
    if (options.signal && options.signal.aborted) return false;

    output.CreateFromHostBitmap(CjsImageFormat.createBitmap(packet));
    return true;
  }

  /**
   * Script form of `CreateFromFile`: answers a description of the image, or None.
   *
   * Carbon: Tr2HostBitmap::PyCreateFromFile (trinity/trinity/Tr2HostBitmap_Blue.cpp:157-197;
   * Tr2HostBitmap.h:78). Exposed as "CreateFromFile" (Tr2HostBitmap_Blue.cpp:603-607,
   * MAP_METHOD_AS_METHOD). Carbon ignores `CreateFromFile`'s result and tests `IsValid()`, so a
   * failed read answers None.
   *
   * Forced divergence: a Promise, as `CreateFromFile`. A Python `TypeError` is a thrown
   * `TypeError`; only a JavaScript string is a file path (no byte-string form exists).
   *
   * @adapted a browser file read is asynchronous: returns a Promise; JavaScript has no byte-string path form
   * @param {string} file Res path or file path of an image.
   * @returns {Promise<{Width: number, Height: number, Depth: number, MipLevels: number, Format: number, ResourceType: number, ImageFileFormat: number}|null>}
   *   The image description, or null when the bitmap is not valid.
   * @throws {TypeError} "Expected a filepath string" when `file` is not a string.
   */
  async _PyCreateFromFile(file)
  {
    if (typeof file !== "string") throw new TypeError("Expected a filepath string");

    await this.CreateFromFile(file);

    if (!this.IsValid()) return null;

    return {
      Width: this.GetWidth(),
      Height: this.GetHeight(),
      Depth: this.GetDepth(),
      MipLevels: this.GetMipCount(),
      Format: this.GetFormat(),
      ResourceType: 0,
      ImageFileFormat: 0
    };
  }

  /**
   * Fills this bitmap from an image file.
   *
   * Carbon: Tr2HostBitmap::CreateFromFile (trinity/trinity/Tr2HostBitmap.cpp:486-510;
   * Tr2HostBitmap.h:41). Carbon destroys the bitmap, opens the file with
   * `BePaths->GetFileContentsWithYield` and decodes it with `ImageIO::ReadImage`; each failure
   * is logged and answered with false.
   *
   * Forced divergences: the result is a Promise, because a JavaScript file read and the PNG and
   * VTA decoders are asynchronous where Carbon's yield and its decoders block. The file is read
   * with `blue.paths.GetStreamFromPath` (bytes form), because `BluePaths` does not provide
   * `GetFileContentsWithYield`; a file no file system has, a path with no protocol and a
   * protocol no file system serves are all Carbon's "Error opening file". The image is decoded by
   * `ImageIO.readImageAsync` with the handlers the host registered.
   *
   * @adapted a browser file read and its decoders are asynchronous: returns a Promise, reading through
   *   blue.paths.GetStreamFromPath and decoding with ImageIO.readImageAsync; a read that throws is logged and answered
   *   as Carbon's open failure
   * @param {string} file Res path or file path of an image the registered handlers read.
   * @returns {Promise<boolean>} Whether the image was read into this bitmap.
   * @carbon
   */
  async CreateFromFile(file)
  {
    this._CleanupAsyncSave(false);
    this.Destroy();

    if (!file) return false;

    let stream = null;
    try
    {
      stream = await blue.paths.GetStreamFromPath(file, { accept: [ "bytes" ] });
    }
    catch
    {
      stream = null;
    }

    if (stream === null)
    {
      CcpLog.CCP_LOGERR("Error opening file (%S)", file);
      return false;
    }

    const result = await ImageIO.readImageAsync(stream.data, new LoadParameters(file), this);

    if (!result.IsOk())
    {
      CcpLog.CCP_LOGERR("Error reading file (%S)", file);
      return false;
    }

    return true;
  }

  /**
   * Script `SetPixel`: `(x, y, value)` or one sequence of such tuples.
   *
   * Carbon: Tr2HostBitmap::PySetPixel (trinity/trinity/Tr2HostBitmap.cpp:710-736; Tr2HostBitmap.h:61).
   * Exposed as "SetPixel" (Tr2HostBitmap_Blue.cpp:636-639, MAP_METHOD_AS_METHOD), "[DEPRECATED]". Carbon
   * tells the forms apart by the argument-tuple size: one argument is a sequence, anything else is
   * the three of a single pixel.
   *
   * quirk: with three arguments the result of `SetPixelPy` is ignored, so an out-of-range pixel is
   * silently skipped. With a sequence, a failing tuple makes Carbon return NULL without a Python
   * exception set (cpp:731), which Python reports as a SystemError; here it throws an `Error`.
   *
   * @adapted JavaScript has no Python argument tuple or NULL return: rest arguments, a tuple that is not written
   *   throws, and only an Array is taken as the sequence where Carbon takes any Python sequence
   * @param {...*} args `x, y, value`, or one sequence of `[x, y, value]` tuples.
   * @returns {null} None.
   * @throws {TypeError} "Expected sequence of tuples" when the single argument is not a sequence.
   * @throws {Error} When a tuple in the sequence is not written (NULL without an exception in C++).
   */
  _PySetPixel(...args)
  {
    if (args.length !== 1)
    {
      this._SetPixelPy(args);
      return null;
    }

    const list = args[0];

    if (!Array.isArray(list)) throw new TypeError("Expected sequence of tuples");

    for (let i = 0; i < list.length; i++)
    {
      const tuple = list[i];
      if (!this._SetPixelPy(tuple)) throw new Error("Tr2HostBitmap.PySetPixel: pixel not written (Carbon returns NULL without setting an exception).");
    }

    return null;
  }

  /**
   * Writes four bytes at a pixel of mip 0.
   *
   * Carbon: Tr2HostBitmap::SetPixel (trinity/trinity/Tr2HostBitmap.cpp:652-667; Tr2HostBitmap.h:49).
   * Only a valid, uncompressed, four-byte-per-pixel bitmap takes it. "Ugly methods to support old
   * code" (Tr2HostBitmap.h:48).
   *
   * bug: the bounds test is `x > m_width` and `y > m_height` (cpp:658-659), not `>=`, so
   * `x == width` writes the first pixel of the next row and `y == height` writes past the end of
   * the buffer. Reproduced. Forced divergence: C++ memcpy's the overrun into the heap; a
   * typed array drops the bytes that fall outside it, so that write has no effect.
   *
   * Forced divergence: Carbon takes `const void* data` and copies 4 bytes from it; here `data` is
   * the 32-bit value whose bytes are copied in little-endian order, which is what memcpy of an `int`
   * stores on x86, the layout the Python wrapper passes (cpp:690-696).
   *
   * @adapted JavaScript has no void pointer: data is the 32-bit value, stored little-endian; a typed array drops the overrun write
   * @param {number} x Column.
   * @param {number} y Row.
   * @param {number} data The 4-byte pixel value.
   * @returns {boolean} Whether the pixel was written.
   * @carbon
   */
  SetPixel(x, y, data)
  {
    if (!isFourByteUncompressed(this)) return false;

    if (x < 0 || x > this._width || y < 0 || y > this._height) return false;

    const offset = y * this._width * 4 + x * 4;
    const bytes = this._data;
    bytes[offset] = data & 0xff;
    bytes[offset + 1] = (data >>> 8) & 0xff;
    bytes[offset + 2] = (data >>> 16) & 0xff;
    bytes[offset + 3] = (data >>> 24) & 0xff;

    return true;
  }

  /**
   * Reads four bytes at a pixel of mip 0.
   *
   * Carbon: Tr2HostBitmap::GetPixel (trinity/trinity/Tr2HostBitmap.cpp:669-685; Tr2HostBitmap.h:50).
   * It hides `ImageIO::HostBitmap::GetPixel` (float4 out), which stays `GetPixel` here, so the
   * overload is named by its appended parameter, `data`.
   *
   * bug: the same `>` bounds test as `SetPixel` (cpp:675-676); `x == width` reads the next row's first
   * pixel and `y == height` reads past the buffer (here, 0).
   *
   * @adapted Carbon writes the 4 bytes through `void* data` and returns bool; this returns the bytes
   *   as a little-endian unsigned 32-bit value, or null where Carbon returns false.
   * @param {number} x Column.
   * @param {number} y Row.
   * @returns {number|null} The pixel value, or null.
   * @carbon
   */
  GetPixel__Data(x, y)
  {
    if (!isFourByteUncompressed(this)) return null;

    if (x < 0 || x > this._width || y < 0 || y > this._height) return null;

    const offset = y * this._width * 4 + x * 4;
    const bytes = this._data;

    return ((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16) | ((bytes[offset + 3] ?? 0) << 24)) >>> 0;
  }

  /**
   * Writes one pixel from a script tuple `(x, y, value)`.
   *
   * Carbon: Tr2HostBitmap::SetPixelPy (trinity/trinity/Tr2HostBitmap.cpp:687-697; Tr2HostBitmap.h:59).
   * The tuple is parsed with "iii": three signed 32-bit integers.
   *
   * @adapted JavaScript has no Python tuple parser: a bad tuple throws TypeError where Carbon returns false with an exception pending
   * @param {number[]} tuple `[x, y, value]`.
   * @returns {boolean} Whether the pixel was written.
   * @throws {TypeError} When the tuple is not three int32 values (a pending Python exception in C++).
   * @carbon
   */
  _SetPixelPy(tuple)
  {
    const [ x, y, value ] = parseIntTuple(tuple, 3);

    return this.SetPixel(x, y, value);
  }

  /**
   * Reads one pixel from a script tuple `(x, y)`; None when it cannot be read.
   *
   * Carbon: Tr2HostBitmap::GetPixelPy (trinity/trinity/Tr2HostBitmap.cpp:699-708; Tr2HostBitmap.h:60).
   * The value is a signed Python int (`int val`), so a pixel with the top bit set is negative.
   *
   * @adapted JavaScript has no Python tuple parser: a bad tuple throws TypeError where Carbon returns None with an exception pending
   * @param {number[]} tuple `[x, y]`.
   * @returns {number|null} The pixel as a signed 32-bit integer, or null (None).
   * @throws {TypeError} When the tuple is not two int32 values (a pending Python exception in C++).
   * @carbon
   */
  _GetPixelPy(tuple)
  {
    const [ x, y ] = parseIntTuple(tuple, 2);
    const value = this.GetPixel__Data(x, y);

    return value === null ? null : value | 0;
  }

  /**
   * Script `GetPixel`: `(x, y)` or one sequence of such tuples.
   *
   * Carbon: Tr2HostBitmap::PyGetPixel (trinity/trinity/Tr2HostBitmap.cpp:738-771; Tr2HostBitmap.h:62).
   * Exposed as "GetPixel" (Tr2HostBitmap_Blue.cpp:641-644, MAP_METHOD_AS_METHOD), "[DEPRECATED]".
   * One argument is a sequence of tuples and answers a list of values; any other count is the two of
   * a single pixel.
   *
   * @adapted JavaScript has no Python argument tuple: rest arguments, the result is an Array where Carbon builds a
   *   tuple, and only an Array is taken as the sequence where Carbon takes any Python sequence
   * @param {...*} args `x, y`, or one sequence of `[x, y]` tuples.
   * @returns {number|null|Array<number|null>} The value (null for None), or the list of values.
   * @throws {TypeError} "Expected sequence of tuples" when the single argument is not a sequence.
   */
  _PyGetPixel(...args)
  {
    if (args.length !== 1) return this._GetPixelPy(args);

    const list = args[0];

    if (!Array.isArray(list)) throw new TypeError("Expected sequence of tuples");

    return list.map(tuple => this._GetPixelPy(tuple));
  }

  /**
   * Legacy script helper that fills a four-byte 2D bitmap with a background value and then sets
   * listed pixels.
   *
   * Carbon: Tr2HostBitmap::PySetPixels (trinity/trinity/Tr2HostBitmap.cpp:773-821; Tr2HostBitmap.h:63).
   * It is not in the exposure table (Tr2HostBitmap_Blue.cpp). A bitmap that is invalid, not four bytes
   * per pixel, not 2D or not single-mip answers None untouched.
   *
   * bug: the parse is "i|OO", so the pixel sequence is optional, yet `PySequence_Fast_GET_SIZE` is
   * read from the null result when it is omitted (cpp:803). Reproduced as a thrown `TypeError`, the
   * nearest to a crash that JavaScript has.
   *
   * @adapted JavaScript has no Python argument parser or null object read: an omitted pixel sequence throws TypeError
   * @param {number} background The 32-bit value written to every pixel first.
   * @param {Array<number[]>} pixels `[x, y, value]` tuples; pixels outside the bitmap are skipped, and a value is
   *   written modulo 2^32, as Carbon's unchecked "I" format takes it.
   * @param {*} [_discard] Parsed by Carbon and never read.
   * @returns {null} None.
   * @throws {TypeError} When `pixels` is omitted, or an entry is not an int32 x and y and an integer value.
   * @carbon
   */
  _PySetPixels(background, pixels, _discard)
  {
    if (!this.IsValid() || GetBytesPerPixel(this._format) !== 4 || this._type !== TextureType.TEX_TYPE_2D || this.GetTrueMipCount() !== 1) return null;

    parseIntTuple([ background ], 1);

    // Carbon's PySequence_Fast test, before the fill (cpp:789-793).
    if (pixels !== undefined && !Array.isArray(pixels)) throw new TypeError("Expected sequence of tuples");

    for (let y = 0; y !== this._height; ++y)
    {
      for (let x = 0; x !== this._width; ++x)
      {
        this.SetPixel(x, y, background);
      }
    }

    // An omitted sequence throws its TypeError here, where Carbon reads the null result (cpp:803).
    for (let i = 0; i < pixels.length; i++)
    {
      const tuple = pixels[i];
      // "iiI:SetPixel" (cpp:809): x and y are int, range-checked; the value is unsigned and unchecked.
      if (!Array.isArray(tuple) || tuple.length !== 3 || !Number.isInteger(tuple[2]))
      {
        throw new TypeError("Expected a tuple of integers (x, y, unsigned value)");
      }

      const parsed = parseIntTuple([ tuple[0], tuple[1] ], 2), x = parsed[0], y = parsed[1];
      const value = tuple[2];

      if (x >= 0 && x < this._width && y >= 0 && y < this._height) this.SetPixel(x, y, value);
    }

    return null;
  }

  /**
   * Counts the pixels whose selected channels all equal a value.
   *
   * Carbon: Tr2HostBitmap::CountPixelsOfValue (trinity/trinity/Tr2HostBitmap.cpp:574-622;
   * Tr2HostBitmap.h:45). Exposed as "CountPixelsOfValue" (Tr2HostBitmap_Blue.cpp:591-596).
   * Channels are the characters of `channels` among 'r', 'g', 'b' and 'a', read from the raw 32-bit
   * value as 0xAARRGGBB; an empty selection counts every pixel.
   *
   * @implemented
   * @param {string} channels Any of the characters r, g, b, a.
   * @param {number} value The value each selected channel must equal.
   * @returns {number} The number of matching pixels; 0 for a bitmap that is not valid, uncompressed and four bytes per pixel.
   */
  CountPixelsOfValue(channels, value)
  {
    if (!isFourByteUncompressed(this)) return 0;

    const masks = [ [ "a", 0xff000000, 24 ], [ "r", 0x00ff0000, 16 ], [ "g", 0x0000ff00, 8 ], [ "b", 0x000000ff, 0 ] ]
      .filter(([ channel ]) => channels.includes(channel));
    let count = 0;

    for (let x = 0; x < this._width; x++)
    {
      for (let y = 0; y < this._height; y++)
      {
        const pixel = this.GetPixel__Data(x, y);

        if (pixel === null) continue;

        if (masks.every(([ , mask, shift ]) => ((pixel & mask) >>> shift) === value)) count++;
      }
    }

    return count;
  }

  /**
   * Whether red, green and blue are equal in every pixel.
   *
   * Carbon: Tr2HostBitmap::IsMonochrome (trinity/trinity/Tr2HostBitmap.cpp:624-650; Tr2HostBitmap.h:46).
   * Exposed as "IsMonochrome" (Tr2HostBitmap_Blue.cpp:598-601). Alpha is ignored.
   *
   * @implemented
   * @returns {boolean} False for a bitmap that is not valid, uncompressed and four bytes per pixel.
   */
  IsMonochrome()
  {
    if (!isFourByteUncompressed(this)) return false;

    for (let x = 0; x < this._width; x++)
    {
      for (let y = 0; y < this._height; y++)
      {
        const pixel = this.GetPixel__Data(x, y);

        if (pixel === null) continue;

        const red = (pixel & 0x00ff0000) >>> 16;

        if (((pixel & 0x0000ff00) >>> 8) !== red || (pixel & 0x000000ff) !== red) return false;
      }
    }

    return true;
  }

  /**
   * Carbon method CreateFromHeightData (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns false unless the bitmap is valid, uncompressed and 1 or 4 bytes per pixel;
   *   else resamples the height data to the bitmap size with cubic interpolation, source rows clamped to width - 1 and
   *   columns wrapped, writes each value as an 8-bit value (in all four bytes of a 4-byte pixel) and returns true
   */
  CreateFromHeightData(...args)
  {
    throw new Error("Tr2HostBitmap.CreateFromHeightData is not implemented in CarbonEngineJS.");
  }

  /**
   * Script `GetRawData`: the bytes with their width, height and pitch, or false.
   *
   * Carbon: Tr2HostBitmap::PyGetRawData (trinity/trinity/Tr2HostBitmap_Blue.cpp:70-92;
   * Tr2HostBitmap.h:73). Exposed as "GetRawData" (Tr2HostBitmap_Blue.cpp:517-521, MAP_METHOD).
   *
   * Forced divergence: the Python memoryview becomes a writable `Uint8Array` view of the bytes, and
   * the C++ static (self, args) is an instance method.
   *
   * bug: the view is `GetHeight() * GetPitch()` bytes (Tr2HostBitmap_Blue.cpp:76), but a compressed format's pitch is
   * the bytes of one row of 4x4 blocks, so Carbon's view is four times the data. Reproduced as the
   * request; a `Uint8Array` view clamps to the buffer.
   *
   * @adapted JavaScript has no memoryview or static self: an instance method answering a Uint8Array view, which clamps to the buffer
   * @returns {boolean|Array} `false` when the bitmap is not valid, otherwise `[view, width, height, pitch]`.
   */
  _PyGetRawData()
  {
    if (!this.IsValid()) return false;

    return [ this._data.subarray(0, this.GetHeight() * this.GetPitch()), this.GetWidth(), this.GetHeight(), this.GetPitch() ];
  }

  /**
   * Script `GetMipRawData`: one mip's bytes with its width, height and pitch, or false.
   *
   * Carbon: Tr2HostBitmap::PyGetMipRawData (trinity/trinity/Tr2HostBitmap_Blue.cpp:95-123;
   * Tr2HostBitmap.h:74). Exposed as "GetMipRawData" (Tr2HostBitmap_Blue.cpp:523-529, MAP_METHOD).
   * A level that is not an int, as PyArg_ParseTuple's "i" reads it, answers false; the int is then read as an
   * unsigned level, so a negative one lies past the chain.
   *
   * bug: a level past the chain gives `GetMipRawData` a null pointer, which Carbon wraps in a
   * memoryview unchecked (Tr2HostBitmap_Blue.cpp:104). Forced divergence: here it throws a `RangeError`.
   *
   * @adapted JavaScript has no null pointer to wrap in a memoryview: a level outside the chain throws RangeError; an
   *   instance method where Carbon's is a static taking self
   * @param {number} mipLevel The mip level.
   * @returns {boolean|Array} `false`, or `[view, width, height, pitch]` of that level.
   * @throws {RangeError} When the level is outside the mip chain.
   */
  _PyGetMipRawData(mipLevel)
  {
    if (!this.IsValid()) return false;

    // PyArg_ParseTuple( args, "i", &mipLevel ) into an unsigned int (Tr2HostBitmap_Blue.cpp:101-103).
    if (!Number.isInteger(mipLevel) || (mipLevel | 0) !== mipLevel) return false;
    const level = mipLevel >>> 0;

    const bytes = this.GetMipRawData(level);

    if (bytes === null) throw new RangeError(`Tr2HostBitmap.PyGetMipRawData: mip level ${level} is outside the chain.`);

    return [ bytes.subarray(0, this.GetMipHeight(level) * this.GetMipPitch(level)), this.GetMipWidth(level), this.GetMipHeight(level), this.GetMipPitch(level) ];
  }

  /**
   * Script `SetMipRawData`: copies bytes into one mip.
   *
   * Carbon: Tr2HostBitmap::PySetMipRawData (trinity/trinity/Tr2HostBitmap_Blue.cpp:125-155;
   * Tr2HostBitmap.h:75). Exposed as "SetMipRawData" (Tr2HostBitmap_Blue.cpp:531-539, MAP_METHOD); no C++ method has
   * that name, so the glue body takes it.
   *
   * @adapted Python's ValueErrors are thrown as Errors with the same messages.
   * @param {number} mipLevel The mip level.
   * @param {Uint8Array} buffer A writable buffer of at least the mip's size.
   * @returns {null} None.
   * @throws {Error} "invalid bitmap", "mip level out of range" or "buffer too small".
   */
  SetMipRawData(mipLevel, buffer)
  {
    if (!this.IsValid()) throw new Error("invalid bitmap");

    if (mipLevel >= this.GetTrueMipCount()) throw new Error("mip level out of range");

    const size = this.GetMipSize(mipLevel);

    if (buffer.length < size) throw new Error("buffer too small");

    this.GetMipRawData(mipLevel).set(buffer.subarray(0, size));

    return null;
  }

  /**
   * Declared and never defined.
   *
   * Carbon: Tr2HostBitmap::PyApplyConvFilter (trinity/trinity/Tr2HostBitmap.h:71). The header
   * declares it; no translation unit in the Carbon checkout defines it and no exposure row names it.
   *
   * @notUsed
   * @throws {Error} Always.
   * @carbon
   */
  @meta.notUsed
  _PyApplyConvFilter()
  {
    throw new Error("Tr2HostBitmap.PyApplyConvFilter is declared in Carbon (Tr2HostBitmap.h:71) and never defined.");
  }

  /**
   * Saves this bitmap to a file in the format its extension names. Exposed as "Save" (Tr2HostBitmap_Blue.cpp:575-581),
   * whose script wrapper returns this result as a bool (`PythonSave`, :207-253).
   *
   * Carbon: Tr2HostBitmap::Save (trinity/trinity/Tr2HostBitmap.cpp:445-465; Tr2HostBitmap.h:39).
   *
   * @adapted the image is encoded first and the whole file handed to Blue's outputs (`blue.outputs.Write`), which in a
   *   browser is asynchronous; Carbon opens a Blue stream at the disk path and encodes into it. A path no output takes
   *   is Carbon's stream that would not open.
   * @param {string} path Destination path; its extension names the format, its protocol the output.
   * @returns {Promise<boolean>} Whether the file was written.
   * @carbon
   */
  async Save(path)
  {
    if (!this.IsValid())
    {
      CcpLog.CCP_LOGWARN("Tr2HostBitmap::Save not a valid bitmap");
      return false;
    }

    const { result, bytes } = ImageIO.saveImage(path, this);
    if (!result.IsOk()) return false;

    try
    {
      await blue.outputs.Write(path, bytes);
    }
    catch (error)
    {
      if (error.code !== "CJS_BLUE_NO_OUTPUT") throw error;
      CcpLog.CCP_LOGWARN("Tr2HostBitmap::Save failed to open Blue stream (%S)", path);
      return false;
    }
    return true;
  }

  /**
   * Tr2AsyncSave hook: nothing to prepare.
   *
   * Carbon: Tr2HostBitmap::DoPrepareAsyncSave (trinity/trinity/Tr2HostBitmap.cpp:472-475;
   * Tr2HostBitmap.h:82).
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  _DoPrepareAsyncSave()
  {
    return true;
  }

  /**
   * Tr2AsyncSave hook: saves the file on the worker.
   *
   * Carbon: Tr2HostBitmap::DoExecuteAsyncSave (trinity/trinity/Tr2HostBitmap.cpp:477-480;
   * Tr2HostBitmap.h:83).
   *
   * @adapted `Save` settles asynchronously (see there), so this hands its promise to `Tr2AsyncSave._DoSave`.
   * @returns {Promise<boolean>} Whether the file was written.
   * @carbon
   */
  _DoExecuteAsyncSave()
  {
    return this.Save(this._saveFilename);
  }

  /**
   * Tr2AsyncSave hook: nothing to clean up.
   *
   * Carbon: Tr2HostBitmap::DoCleanupAsyncSave (trinity/trinity/Tr2HostBitmap.cpp:482-484;
   * Tr2HostBitmap.h:84). The body is empty in Carbon.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _DoCleanupAsyncSave()
  {
  }

  /**
   * Script `CopyFromRenderTarget`.
   *
   * Carbon: Tr2HostBitmap::CopyFromRenderTargetPython (trinity/trinity/Tr2HostBitmap.cpp:46-54;
   * Tr2HostBitmap.h:53). Exposed as "CopyFromRenderTarget" (Tr2HostBitmap_Blue.cpp:477-481,
   * MAP_METHOD_AND_WRAP): false without a render target, else `CopyFromRenderTarget` on the
   * main-thread render context.
   *
   * @adapted awaited, as `CopyFromRenderTarget` is.
   * @param {Tr2RenderTarget|null} rt The render target to copy.
   * @returns {Promise<boolean>} Whether the copy succeeded.
   */
  async _CopyFromRenderTargetPython(rt)
  {
    if (!rt) return false;

    // A released target has no surface until the device tick prepares it; there is nothing to copy.
    const surface = rt.GetRenderTarget();
    if (!surface) return false;
    return this.CopyFromRenderTarget(surface, Tr2RenderContext_GetMainThreadRenderContext());
  }

  /**
   * Copies a texture or render target into this 2D bitmap: every mip both
   * have, at the same size and format (B8G8R8X8 into B8G8R8A8 with alpha
   * set opaque).
   *
   * Carbon: Tr2HostBitmap::CopyFromRenderTarget (trinity/trinity/Tr2HostBitmap.cpp:36-39;
   * Tr2HostBitmap.h:30), through `SharedCopyFaceFromRenderTarget`. False for a bitmap that is not 2D.
   *
   * @adapted awaited. Carbon locks the texture and reads it synchronously; the
   *   browser can only read a GPU texture back asynchronously.
   * @param {Tr2TextureAL} rtAL The texture to copy, readable by the CPU.
   * @param {Tr2RenderContext} renderContext The render context the readback is issued on.
   * @returns {Promise<boolean>} Whether the copy succeeded.
   * @carbon
   */
  async CopyFromRenderTarget(rtAL, renderContext)
  {
    return this._type === TextureType.TEX_TYPE_2D ? this._SharedCopyFaceFromRenderTarget(0, rtAL, null, 0, 0, renderContext) : false;
  }

  /**
   * Copies a rectangle of a texture or render target into this 2D bitmap,
   * clipped to both. The offset places the source's origin, so the
   * rectangle's top-left pixel lands at (offsetX + left, offsetY + top)
   * (Tr2HostBitmap.cpp:97-98).
   *
   * Carbon: the source-rectangle Tr2HostBitmap::CopyFromRenderTarget overload
   * (trinity/trinity/Tr2HostBitmap.cpp:41-44; Tr2HostBitmap.h:31).
   *
   * @adapted awaited, as `CopyFromRenderTarget` is.
   * @param {Tr2TextureAL} rtAL The texture to copy, readable by the CPU.
   * @param {ArrayLike<number>} srcRect Source left, top, right and bottom, in pixels.
   * @param {number} offsetX Destination column of the source's column 0.
   * @param {number} offsetY Destination row of the source's row 0.
   * @param {Tr2RenderContext} renderContext The render context the readback is issued on.
   * @returns {Promise<boolean>} Whether the copy succeeded.
   * @carbon
   */
  async CopyFromRenderTarget__SrcRect(rtAL, srcRect, offsetX, offsetY, renderContext)
  {
    return this._type === TextureType.TEX_TYPE_2D ? this._SharedCopyFaceFromRenderTarget(0, rtAL, srcRect, offsetX, offsetY, renderContext) : false;
  }

  /**
   * Script `CopyFromRenderTargetRegion`.
   *
   * Carbon: Tr2HostBitmap::CopyFromRenderTargetRegionPython (trinity/trinity/Tr2HostBitmap.cpp:178-187;
   * Tr2HostBitmap.h:54). Exposed as "CopyFromRenderTargetRegion" (Tr2HostBitmap_Blue.cpp:483-493,
   * MAP_METHOD_AND_WRAP); no other C++ method has that name, so the glue takes it. Not implemented: it calls the
   * source-rectangle `CopyFromRenderTarget`.
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @notImplemented it calls the source-rectangle CopyFromRenderTarget, which is not ported.
   * @throws {Error} Always.
   */
  CopyFromRenderTargetRegion(...args)
  {
    throw new Error("Tr2HostBitmap.CopyFromRenderTargetRegion is not implemented in CarbonEngineJS.");
  }

  /**
   * Script `CopyFaceFromRenderTarget`.
   *
   * Carbon: Tr2HostBitmap::CopyFaceFromRenderTargetPython (trinity/trinity/Tr2HostBitmap.cpp:168-176;
   * Tr2HostBitmap.h:68). Exposed as "CopyFaceFromRenderTarget" (Tr2HostBitmap_Blue.cpp:495-500,
   * MAP_METHOD_AND_WRAP). Not implemented: it calls `CopyFaceFromRenderTarget`.
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @notImplemented not yet ported: returns false without a render target, else calls CopyFaceFromRenderTarget for the face
   * @throws {Error} Always.
   */
  _CopyFaceFromRenderTargetPython(...args)
  {
    throw new Error("Tr2HostBitmap.CopyFaceFromRenderTargetPython is not implemented in CarbonEngineJS.");
  }

  /**
   * Copies a render target into one face of this cube bitmap. The face is the destination; the source is read at
   * slice 0 (Tr2HostBitmap.cpp:117), so each face can be drawn into a flat target and copied, and a cube source gives
   * its first face.
   *
   * Carbon: Tr2HostBitmap::CopyFaceFromRenderTarget (trinity/trinity/Tr2HostBitmap.cpp:56-59;
   * Tr2HostBitmap.h:32), through `SharedCopyFaceFromRenderTarget`. False for a bitmap that is not a cube.
   *
   * @adapted awaited, as `CopyFromRenderTarget` is.
   * @param {number} face The face of this bitmap to fill (`CubemapFace`).
   * @param {Tr2TextureAL} rtAL The texture to copy, readable by the CPU.
   * @param {Tr2RenderContext} renderContext The render context the readback is issued on.
   * @returns {Promise<boolean>} Whether the copy succeeded.
   * @carbon
   */
  async CopyFaceFromRenderTarget(face, rtAL, renderContext)
  {
    return this._type === TextureType.TEX_TYPE_CUBE ? this._SharedCopyFaceFromRenderTarget(face, rtAL, null, 0, 0, renderContext) : false;
  }

  /**
   * Shared body of the render-target copies (Tr2HostBitmap.cpp:61-166): checks
   * the texture matches (size only without a source rectangle), clips the
   * rectangle and offset to both, then copies each mip both have, halving the
   * rectangle per level. B8G8R8X8 sources write alpha 255. A rectangle that
   * clips away entirely succeeds without copying.
   *
   * @adapted each mip is read through a `Tr2ReadbackAL` (`CreateReadback`,
   *   then an awaited `Map`), where Carbon locks the texture with
   *   `MapForReading` and reads it synchronously; the browser offers GPU
   *   readback only asynchronously. The readback's row pitch is padded to
   *   WebGPU's 256-byte alignment, which the copy honours as Carbon honours the
   *   locked pitch.
   * @param {number} face The face of this bitmap to fill, or 0 for a 2D bitmap.
   * @param {Tr2TextureAL} rtAL The texture to copy, readable by the CPU.
   * @param {ArrayLike<number>|null} srcRect Source left, top, right and bottom, or null for the whole texture.
   * @param {number} offsetX Destination column of the source's left edge.
   * @param {number} offsetY Destination row of the source's top edge.
   * @param {Tr2RenderContext} renderContext The render context the readbacks are issued on.
   * @returns {Promise<boolean>} Whether the copy succeeded.
   * @carbon
   */
  async _SharedCopyFaceFromRenderTarget(face, rtAL, srcRect, offsetX, offsetY, renderContext)
  {
    const { match, alphaConvert } = this._CheckForMatch(rtAL.GetDesc(), srcRect === null, "CopyFromRenderTarget");
    if (!match) return false;
    if (!rtAL.IsValid() || this.IsCompressed())
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "CopyFromRenderTarget: invalid source");
      return false;
    }

    let left = 0, top = 0, right = rtAL.GetWidth(), bottom = rtAL.GetHeight();
    if (srcRect)
    {
      left = Math.max(left, srcRect[0]);
      top = Math.max(top, srcRect[1]);
      right = Math.min(right, srcRect[2]);
      bottom = Math.min(bottom, srcRect[3]);
    }
    if (offsetX < 0)
    {
      left = Math.max(left, -offsetX);
      right = Math.min(right, rtAL.GetWidth() + offsetX);
    }
    if (offsetY < 0)
    {
      top = Math.max(top, -offsetY);
      bottom = Math.min(bottom, rtAL.GetHeight() + offsetY);
    }
    offsetX += left;
    offsetY += top;
    if (left >= right || top >= bottom || this._width < offsetX || this._height < offsetY) return true;

    let width = Math.min(right - left, this._width - offsetX);
    let height = Math.min(bottom - top, this._height - offsetY);
    const bytesPerPixel = GetBytesPerPixel(this._format);
    const mipCount = Math.min(this.GetTrueMipCount(), rtAL.GetTrueMipCount());
    for (let mipLevel = 0; mipLevel !== mipCount; ++mipLevel)
    {
      const readback = rtAL.CreateReadback(Tr2TextureSubresource.create__MipLevel(mipLevel), renderContext);
      const mapped = await readback.Map(renderContext);
      if (Failed(mapped.result) || !mapped.data)
      {
        readback.Destruct();
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "SharedCopyFaceFromRenderTarget: failed to lock renderTarget level %d", mipLevel);
        return false;
      }

      const dstPitch = this.GetMipPitch(mipLevel);
      const srcPitch = mapped.pitch;
      const dst = this.GetMipRawData(mipLevel, face);
      let d = bytesPerPixel * offsetX + dstPitch * offsetY;
      let s = bytesPerPixel * left + srcPitch * top;
      for (let row = 0; row !== height; ++row, s += srcPitch, d += dstPitch)
      {
        if (alphaConvert)
        {
          for (let i = 0; i !== width; ++i)
          {
            dst[d + i * 4] = mapped.data[s + i * 4];
            dst[d + i * 4 + 1] = mapped.data[s + i * 4 + 1];
            dst[d + i * 4 + 2] = mapped.data[s + i * 4 + 2];
            dst[d + i * 4 + 3] = 0xff;
          }
        }
        else dst.set(mapped.data.subarray(s, s + width * bytesPerPixel), d);
      }
      readback.Destruct();

      width = Math.max(width >>> 1, 1);
      height = Math.max(height >>> 1, 1);
      offsetX >>>= 1;
      offsetY >>>= 1;
      left >>>= 1;
      top >>>= 1;
    }
    return true;
  }

  /**
   * Copies a 2D or cube texture into this bitmap: every face, over the mips both have. False for an invalid texture,
   * one that is neither 2D nor cube, or one whose type, size or format does not match (CheckForMatch); a B8G8R8X8
   * source writes alpha 255. A face or mip that cannot be mapped answers false.
   *
   * Carbon: Tr2HostBitmap::CopyFromTexture (trinity/trinity/Tr2HostBitmap.cpp:189-266; Tr2HostBitmap.h:33).
   *
   * @adapted browser readback is asynchronous: returns a Promise, and each face and mip is read through an awaited
   *   `MapForReading`, whose row pitch (padded on WebGPU) the copy honours as Carbon honours the locked pitch.
   * @param {Tr2TextureAL} texture The texture to copy, readable by the CPU.
   * @param {Tr2RenderContext} renderContext The render context the readbacks are issued on.
   * @returns {Promise<boolean>} Whether the copy succeeded.
   * @carbon
   */
  async CopyFromTexture(texture, renderContext)
  {
    if (!texture.IsValid()) return false;

    if (texture.GetType() !== TextureType.TEX_TYPE_2D && texture.GetType() !== TextureType.TEX_TYPE_CUBE)
    {
      CcpLog.CCP_LOGERR("Tr2HostBitmap::CopyFromTextureRes, only 2D and CUBE textures supported");
      return false;
    }

    if (this.GetType() !== texture.GetType()) return false;
    const { match, alphaConvert } = this._CheckForMatch(texture.GetDesc(), true, "CopyFromTextureRes");
    if (!match) return false;

    const mipCount = Math.min(this.GetTrueMipCount(), texture.GetTrueMipCount());
    const faceCount = this.GetArraySize();
    for (let face = 0; face !== faceCount; ++face)
    {
      for (let mipLevel = 0; mipLevel !== mipCount; ++mipLevel)
      {
        const mapped = await texture.MapForReading(Tr2TextureSubresource.create__FaceMipLevel(face, mipLevel), renderContext);
        if (Failed(mapped.result) || !mapped.data)
        {
          CcpLog.CCP_LOGERR("Tr2HostBitmap::CopyFromTextureRes, error locking surface");
          return false;
        }

        const src = mapped.data, srcPitch = mapped.pitch;
        const dst = this.GetMipRawData(mipLevel, face);
        const dstPitch = this.GetMipPitch(mipLevel);
        if (alphaConvert)
        {
          const width = this.GetMipWidth(mipLevel), height = this.GetMipHeight(mipLevel);
          for (let j = 0, s = 0, d = 0; j !== height; ++j, s += srcPitch, d += dstPitch)
          {
            for (let i = 0; i !== width; ++i)
            {
              dst[d + i * 4] = src[s + i * 4];
              dst[d + i * 4 + 1] = src[s + i * 4 + 1];
              dst[d + i * 4 + 2] = src[s + i * 4 + 2];
              dst[d + i * 4 + 3] = 0xff;
            }
          }
        }
        else
        {
          const height = this.IsCompressed() ? this.GetMipHeight(mipLevel) / 4 : this.GetMipHeight(mipLevel);
          for (let j = 0, s = 0, d = 0; j !== height; ++j, s += srcPitch, d += dstPitch) dst.set(src.subarray(s, s + dstPitch), d);
        }

        texture.UnmapForReading(renderContext);
      }
    }
    return true;
  }

  /**
   * Script `CopyFromTextureRes`.
   *
   * Carbon: Tr2HostBitmap::CopyFromTextureResPython (trinity/trinity/Tr2HostBitmap.cpp:372-380;
   * Tr2HostBitmap.h:69). Exposed as "CopyFromTextureRes" (Tr2HostBitmap_Blue.cpp:502-506,
   * MAP_METHOD_AND_WRAP). Not implemented: it calls `CopyFromTextureRes`.
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @notImplemented not yet ported: returns false without a texture resource, else calls CopyFromTextureRes
   * @throws {Error} Always.
   */
  _CopyFromTextureResPython(...args)
  {
    throw new Error("Tr2HostBitmap.CopyFromTextureResPython is not implemented in CarbonEngineJS.");
  }

  /**
   * Copies a `TriTextureRes` into this bitmap.
   *
   * Carbon: Tr2HostBitmap::CopyFromTextureRes (trinity/trinity/Tr2HostBitmap.cpp:268-370;
   * Tr2HostBitmap.h:34). Not implemented: it reads the texture back to the CPU.
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @notImplemented not yet ported: returns false for a resource with no texture, one that is not 2D or cube, an
   *   invalid texture or a type or format mismatch (CheckForMatch); then maps each face and mip of the wrapped render
   *   target, else the texture, copies its rows, writing 0xFF alpha when CheckForMatch asks for the alpha conversion,
   *   and returns false when a map fails
   * @throws {Error} Always.
   * @carbon
   */
  CopyFromTextureRes(...args)
  {
    throw new Error("Tr2HostBitmap.CopyFromTextureRes is not implemented in CarbonEngineJS.");
  }

  // Inherited from BitmapDimensions (imageio/include/BitmapDimensions.h:43-66), unchanged.

  /**
   * Width of mip zero.
   *
   * Carbon: ImageIO::BitmapDimensions::GetWidth (imageio/include/BitmapDimensions.h:43, 146-149).
   *
   * @implemented
   * @returns {number} Width in pixels.
   * @carbon
   * @delegates BitmapDimensions#GetWidth
   */
  GetWidth()
  {
    return BitmapDimensions.prototype.GetWidth.call(this);
  }

  /**
   * Height of mip zero.
   *
   * Carbon: ImageIO::BitmapDimensions::GetHeight (imageio/include/BitmapDimensions.h:44, 151-154).
   *
   * @implemented
   * @returns {number} Height in pixels.
   * @carbon
   * @delegates BitmapDimensions#GetHeight
   */
  GetHeight()
  {
    return BitmapDimensions.prototype.GetHeight.call(this);
  }

  /**
   * Volume depth.
   *
   * Carbon: ImageIO::BitmapDimensions::GetDepth (imageio/include/BitmapDimensions.h:45, 156-159).
   *
   * @implemented
   * @returns {number} Depth in slices.
   * @carbon
   * @delegates BitmapDimensions#GetDepth
   */
  GetDepth()
  {
    return BitmapDimensions.prototype.GetDepth.call(this);
  }

  /**
   * The pixel format.
   *
   * Carbon: ImageIO::BitmapDimensions::GetFormat (imageio/include/BitmapDimensions.h:46, 161-164).
   *
   * @implemented
   * @returns {number} A `PixelFormat` value.
   * @carbon
   * @delegates BitmapDimensions#GetFormat
   */
  GetFormat()
  {
    return BitmapDimensions.prototype.GetFormat.call(this);
  }

  /**
   * The declared mip count, which may be zero.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipCount (imageio/include/BitmapDimensions.h:47, 166-169).
   *
   * @implemented
   * @returns {number} Mip levels as declared.
   * @carbon
   * @delegates BitmapDimensions#GetMipCount
   */
  GetMipCount()
  {
    return BitmapDimensions.prototype.GetMipCount.call(this);
  }

  /**
   * The mip count in effect: a declared zero counts the levels the size allows.
   *
   * Carbon: ImageIO::BitmapDimensions::GetTrueMipCount (imageio/include/BitmapDimensions.h:48, 171-185).
   *
   * @implemented
   * @returns {number} Mip levels.
   * @carbon
   * @delegates BitmapDimensions#GetTrueMipCount
   */
  GetTrueMipCount()
  {
    return BitmapDimensions.prototype.GetTrueMipCount.call(this);
  }

  /**
   * Whether the format stores blocks rather than pixels. Exposed as "IsCompressed" (Tr2HostBitmap_Blue.cpp:448-451).
   *
   * Carbon: ImageIO::BitmapDimensions::IsCompressed (imageio/include/BitmapDimensions.h:49, 187-190).
   *
   * @implemented
   * @returns {boolean} True for the BC family.
   * @carbon
   * @delegates BitmapDimensions#IsCompressed
   */
  IsCompressed()
  {
    return BitmapDimensions.prototype.IsCompressed.call(this);
  }

  /**
   * Whether the texture has anything but exactly one level.
   *
   * Carbon: ImageIO::BitmapDimensions::HasMipmap (imageio/include/BitmapDimensions.h:50, 192-195).
   *
   * @implemented
   * @returns {boolean} True when the texture is mipped.
   * @carbon
   * @delegates BitmapDimensions#HasMipmap
   */
  HasMipmap()
  {
    return BitmapDimensions.prototype.HasMipmap.call(this);
  }

  /**
   * Width of one mip; a compressed mip rounds up to a whole block.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipWidth (imageio/include/BitmapDimensions.h:52, 197-210).
   *
   * @implemented
   * @param {number} level Mip level.
   * @returns {number} Width, or zero past the end of the chain.
   * @carbon
   * @delegates BitmapDimensions#GetMipWidth
   */
  GetMipWidth(level)
  {
    return BitmapDimensions.prototype.GetMipWidth.call(this, level);
  }

  /**
   * Height of one mip; a compressed mip rounds up to a whole block.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipHeight (imageio/include/BitmapDimensions.h:53, 212-225).
   *
   * @implemented
   * @param {number} level Mip level.
   * @returns {number} Height, or zero past the end of the chain.
   * @carbon
   * @delegates BitmapDimensions#GetMipHeight
   */
  GetMipHeight(level)
  {
    return BitmapDimensions.prototype.GetMipHeight.call(this, level);
  }

  /**
   * Depth of one mip; only a volume texture has more than one.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipDepth (imageio/include/BitmapDimensions.h:54, 227-240).
   *
   * @implemented
   * @param {number} level Mip level.
   * @returns {number} Depth, or zero past the end of the chain.
   * @carbon
   * @delegates BitmapDimensions#GetMipDepth
   */
  GetMipDepth(level)
  {
    return BitmapDimensions.prototype.GetMipDepth.call(this, level);
  }

  /**
   * Bytes in one row of a mip; for a compressed format, one row of blocks.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipPitch (imageio/include/BitmapDimensions.h:55, 242-255).
   *
   * @implemented
   * @param {number} level Mip level.
   * @returns {number} Pitch in bytes.
   * @carbon
   * @delegates BitmapDimensions#GetMipPitch
   */
  GetMipPitch(level)
  {
    return BitmapDimensions.prototype.GetMipPitch.call(this, level);
  }

  /**
   * Bytes in one mip.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipSize (imageio/include/BitmapDimensions.h:56, 257-265).
   *
   * @implemented
   * @param {number} level Mip level.
   * @returns {number} Size in bytes.
   * @carbon
   * @delegates BitmapDimensions#GetMipSize
   */
  GetMipSize(level)
  {
    return BitmapDimensions.prototype.GetMipSize.call(this, level);
  }

  /**
   * Slices in the array.
   *
   * Carbon: ImageIO::BitmapDimensions::GetArraySize (imageio/include/BitmapDimensions.h:58, 267-270).
   *
   * @implemented
   * @returns {number} Array size.
   * @carbon
   * @delegates BitmapDimensions#GetArraySize
   */
  GetArraySize()
  {
    return BitmapDimensions.prototype.GetArraySize.call(this);
  }

  /**
   * Rows to copy for a mip: block rows when compressed, pixel rows otherwise.
   *
   * Carbon: ImageIO::BitmapDimensions::GetMipNumRows (imageio/include/BitmapDimensions.h:62, 272-275).
   *
   * @implemented
   * @param {number} level Mip level.
   * @returns {number} Row count.
   * @carbon
   * @delegates BitmapDimensions#GetMipNumRows
   */
  GetMipNumRows(level)
  {
    return BitmapDimensions.prototype.GetMipNumRows.call(this, level);
  }

  /**
   * The texture type.
   *
   * Carbon: ImageIO::BitmapDimensions::GetType (imageio/include/BitmapDimensions.h:64, 277-280).
   *
   * @implemented
   * @returns {number} A `TextureType` value.
   * @carbon
   * @delegates BitmapDimensions#GetType
   */
  GetType()
  {
    return BitmapDimensions.prototype.GetType.call(this);
  }

  /**
   * Whether two descriptions name the same texture layout.
   *
   * Carbon: ImageIO::BitmapDimensions::operator== (imageio/include/BitmapDimensions.h:66, 282-291).
   *
   * @implemented
   * @renamed operator== JavaScript has no operator overloading.
   * @param {BitmapDimensions} other The description to compare with.
   * @returns {boolean} True when every field matches.
   * @carbon
   * @delegates BitmapDimensions#Equals
   */
  Equals(other)
  {
    return BitmapDimensions.prototype.Equals.call(this, other);
  }

  // Inherited from HostBitmap (imageio/include/HostBitmap.h:21-70), unchanged; Destroy, PopulateMargin and GetPixel's
  // name are this class's own (Tr2HostBitmap.h:30, 38, 50).

  /**
   * Exchanges dimensions, name and data with another bitmap.
   *
   * Carbon: ImageIO::HostBitmap::operator=( HostBitmap&& ) (imageio/include/HostBitmap.h:21; HostBitmap.cpp:63-69).
   *
   * @adapted JavaScript has no moves, so the move assignment is a named swap.
   * @renamed operator= the move assignment, under a name JavaScript can call.
   * @param {HostBitmap} other The bitmap to exchange with.
   * @returns {Tr2HostBitmap} This bitmap.
   * @carbon
   * @delegates HostBitmap#Swap
   */
  Swap(other)
  {
    return HostBitmap.prototype.Swap.call(this, other);
  }

  /**
   * Whether the bitmap holds data. Exposed as "IsValid" (Tr2HostBitmap_Blue.cpp:443-446).
   *
   * Carbon: ImageIO::HostBitmap::IsValid (imageio/include/HostBitmap.h:23; HostBitmap.cpp:230-233).
   *
   * @implemented
   * @returns {boolean} Whether it is valid.
   * @carbon
   * @delegates HostBitmap#IsValid
   */
  IsValid()
  {
    return HostBitmap.prototype.IsValid.call(this);
  }

  /**
   * A 2D bitmap with one array element. Exposed as "Create" (Tr2HostBitmap_Blue.cpp:453-459).
   *
   * Carbon: ImageIO::HostBitmap::Create (imageio/include/HostBitmap.h:26; HostBitmap.cpp:71-110).
   *
   * @adapted catchable JavaScript allocation RangeErrors replace Carbon's null-allocation check.
   * @param {number} width Width of mip 0.
   * @param {number} height Height of mip 0.
   * @param {number} mipCount Mip count; 0 means the full chain.
   * @param {number} format A `PixelFormat` value.
   * @returns {boolean} Whether it was created.
   * @carbon
   * @delegates HostBitmap#Create
   */
  Create(width, height, mipCount, format)
  {
    return HostBitmap.prototype.Create.call(this, width, height, mipCount, format);
  }

  /**
   * A 2D array bitmap.
   *
   * Carbon: ImageIO::HostBitmap::Create2DArray (imageio/include/HostBitmap.h:27; HostBitmap.cpp:112-151).
   *
   * @adapted catchable JavaScript allocation RangeErrors replace Carbon's null-allocation check.
   * @param {number} width Width of mip 0.
   * @param {number} height Height of mip 0.
   * @param {number} mipCount Mip count; 0 means the full chain.
   * @param {number} arraySize Array elements.
   * @param {number} format A `PixelFormat` value.
   * @returns {boolean} Whether it was created.
   * @carbon
   * @delegates HostBitmap#Create2DArray
   */
  Create2DArray(width, height, mipCount, arraySize, format)
  {
    return HostBitmap.prototype.Create2DArray.call(this, width, height, mipCount, arraySize, format);
  }

  /**
   * A cube bitmap: six square faces. Exposed as "CreateCube" (Tr2HostBitmap_Blue.cpp:461-466).
   *
   * Carbon: ImageIO::HostBitmap::CreateCube (imageio/include/HostBitmap.h:28; HostBitmap.cpp:153-182).
   *
   * @implemented
   * @param {number} width Face width and height.
   * @param {number} mipCount Mip count; 0 means the full chain.
   * @param {number} format A `PixelFormat` value.
   * @returns {boolean} Whether it was created.
   * @carbon
   * @delegates HostBitmap#CreateCube
   */
  CreateCube(width, mipCount, format)
  {
    return HostBitmap.prototype.CreateCube.call(this, width, mipCount, format);
  }

  /**
   * A volume bitmap. Exposed as "CreateVolume" (Tr2HostBitmap_Blue.cpp:468-475).
   *
   * Carbon: ImageIO::HostBitmap::CreateVolume (imageio/include/HostBitmap.h:29; HostBitmap.cpp:184-213).
   *
   * @adapted height and depth are validated too, where Carbon checks the width only (Carbon known defect CE-35).
   * @param {number} width Width of mip 0.
   * @param {number} height Height of mip 0.
   * @param {number} depth Depth of mip 0.
   * @param {number} mipCount Mip count; 0 means the full chain.
   * @param {number} format A `PixelFormat` value.
   * @returns {boolean} Whether it was created.
   * @carbon
   * @delegates HostBitmap#CreateVolume
   */
  CreateVolume(width, height, depth, mipCount, format)
  {
    return HostBitmap.prototype.CreateVolume.call(this, width, height, depth, mipCount, format);
  }

  /**
   * Takes a description and allocates its bytes.
   *
   * Carbon: ImageIO::HostBitmap::CreateFromBitmapDimensions (imageio/include/HostBitmap.h:30; HostBitmap.cpp:215-228).
   *
   * @implemented
   * @param {BitmapDimensions} dimensions Description to copy.
   * @returns {boolean} Whether it was created.
   * @carbon
   * @delegates HostBitmap#CreateFromBitmapDimensions
   */
  CreateFromBitmapDimensions(dimensions)
  {
    return HostBitmap.prototype.CreateFromBitmapDimensions.call(this, dimensions);
  }

  /**
   * HostBitmap's (ours): takes a description and the bytes already decoded for it, keeping the bytes as the
   * bitmap's storage.
   *
   * @param {BitmapDimensions} dimensions Description to copy.
   * @param {Uint8Array} data Bytes for the whole description; the bitmap keeps this array.
   * @returns {boolean} Whether it was created.
   * @delegates HostBitmap#CreateFromBitmapData
   */
  CreateFromBitmapData(dimensions, data)
  {
    return HostBitmap.prototype.CreateFromBitmapData.call(this, dimensions, data);
  }

  /**
   * The pitch of mip 0 in bytes; for a compressed format, the bytes in one row of blocks.
   *
   * Carbon: ImageIO::HostBitmap::GetPitch (imageio/include/HostBitmap.h:32; HostBitmap.cpp:477-489).
   *
   * @implemented
   * @returns {number} Pitch.
   * @carbon
   * @delegates HostBitmap#GetPitch
   */
  GetPitch()
  {
    return HostBitmap.prototype.GetPitch.call(this);
  }

  /**
   * The bytes, or a view from one pixel of mip 0 onward.
   *
   * Carbon: ImageIO::HostBitmap::GetRawData (imageio/include/HostBitmap.h:34-37; HostBitmap.cpp:491-522).
   *
   * @adapted Carbon's two overloads are one method told apart by argument count, and a pointer is a view.
   * @param {number} [x] Column.
   * @param {number} [y] Row.
   * @returns {Uint8Array|null} The bytes, a view into them, or null.
   * @carbon
   * @delegates HostBitmap#GetRawData
   */
  GetRawData(x, y)
  {
    return HostBitmap.prototype.GetRawData.call(this, x, y);
  }

  /**
   * The byte size of the data.
   *
   * Carbon: ImageIO::HostBitmap::GetRawDataSize (imageio/include/HostBitmap.h:38; HostBitmap.cpp:524-527).
   *
   * @implemented
   * @returns {number} Byte size.
   * @carbon
   * @delegates HostBitmap#GetRawDataSize
   */
  GetRawDataSize()
  {
    return HostBitmap.prototype.GetRawDataSize.call(this);
  }

  /**
   * The byte size of one array element.
   *
   * Carbon: ImageIO::HostBitmap::GetArrayElementSize (imageio/include/HostBitmap.h:39; HostBitmap.cpp:529-532).
   *
   * @implemented
   * @returns {number} Byte size.
   * @carbon
   * @delegates HostBitmap#GetArrayElementSize
   */
  GetArrayElementSize()
  {
    return HostBitmap.prototype.GetArrayElementSize.call(this);
  }

  /**
   * The bytes of one mip of one array element.
   *
   * Carbon: ImageIO::HostBitmap::GetMipRawData (imageio/include/HostBitmap.h:41-42; HostBitmap.cpp:437-470).
   *
   * @adapted the pointer Carbon returns is a view from that mip to the end of the buffer, or null.
   * @param {number} level Mip level.
   * @param {number} [arrayIndex=0] Array element.
   * @returns {Uint8Array|null} View of the mip's bytes onward.
   * @carbon
   * @delegates HostBitmap#GetMipRawData
   */
  GetMipRawData(level, arrayIndex = 0)
  {
    return HostBitmap.prototype.GetMipRawData.call(this, level, arrayIndex);
  }

  /**
   * Copies one byte channel from another bitmap of the same shape.
   *
   * Carbon: ImageIO::HostBitmap::CopyChannel (imageio/include/HostBitmap.h:46; HostBitmap.cpp:597-643).
   *
   * @implemented
   * @param {HostBitmap} source Source bitmap.
   * @param {number} srcChannel Source byte index within a pixel.
   * @param {number} dstChannel Destination byte index within a pixel.
   * @returns {boolean} Whether the channel was copied.
   * @carbon
   * @delegates HostBitmap#CopyChannel
   */
  CopyChannel(source, srcChannel, dstChannel)
  {
    return HostBitmap.prototype.CopyChannel.call(this, source, srcChannel, dstChannel);
  }

  /**
   * Halves the bitmap in place with a 2x2 box filter. Exposed as "Downsample2x2" (Tr2HostBitmap_Blue.cpp:617-620).
   *
   * Carbon: ImageIO::HostBitmap::Downsample2x2 (imageio/include/HostBitmap.h:48; HostBitmap.cpp:645-743).
   *
   * @adapted the level count is the true mip count (Carbon known defect CE-35).
   * @returns {boolean} Whether it was downsampled.
   * @carbon
   * @delegates HostBitmap#Downsample2x2
   */
  Downsample2x2()
  {
    return HostBitmap.prototype.Downsample2x2.call(this);
  }

  /**
   * Crops a single-mip 2D bitmap in place; `right` and `bottom` are exclusive. Exposed as "Crop"
   * (Tr2HostBitmap_Blue.cpp:622-629).
   *
   * Carbon: ImageIO::HostBitmap::Crop (imageio/include/HostBitmap.h:49; HostBitmap.cpp:745-781).
   *
   * @adapted an empty rectangle returns false and leaves the bitmap, where Carbon destroys it and returns true (Carbon known defect CE-35).
   * @param {number} left Left column.
   * @param {number} top Top row.
   * @param {number} right Right column, exclusive.
   * @param {number} bottom Bottom row, exclusive.
   * @returns {boolean} Whether it was cropped.
   * @carbon
   * @delegates HostBitmap#Crop
   */
  Crop(left, top, right, bottom)
  {
    return HostBitmap.prototype.Crop.call(this, left, top, right, bottom);
  }

  /**
   * Rotates one face clockwise by a multiple of 90 degrees.
   *
   * Carbon: ImageIO::HostBitmap::RotateFaceClockwise (imageio/include/HostBitmap.h:51; HostBitmap.cpp:787-868).
   *
   * @adapted it requires exactly one mip level, where Carbon lets a full-chain bitmap through (Carbon known defect CE-35).
   * @param {number} face Array element.
   * @param {number} times Quarter turns.
   * @returns {boolean} Whether it was rotated.
   * @carbon
   * @delegates HostBitmap#RotateFaceClockwise
   */
  RotateFaceClockwise(face, times)
  {
    return HostBitmap.prototype.RotateFaceClockwise.call(this, face, times);
  }

  /**
   * Converts a 3:4 cross map into a cube.
   *
   * Carbon: ImageIO::HostBitmap::ConvertCrossmapToCubemap (imageio/include/HostBitmap.h:52; HostBitmap.cpp:874-953).
   *
   * @implemented
   * @returns {boolean} Whether it was converted.
   * @carbon
   * @delegates HostBitmap#ConvertCrossmapToCubemap
   */
  ConvertCrossmapToCubemap()
  {
    return HostBitmap.prototype.ConvertCrossmapToCubemap.call(this);
  }

  /**
   * Converts a horizontal strip of square slices into a cubic volume. Exposed as "ConvertToVolume"
   * (Tr2HostBitmap_Blue.cpp:631-634).
   *
   * Carbon: ImageIO::HostBitmap::ConvertToVolume (imageio/include/HostBitmap.h:53; HostBitmap.cpp:960-1023).
   *
   * @adapted a block-compressed bitmap is refused, where Carbon's row pitch corrupts the volume (Carbon known defect CE-35).
   * @returns {boolean} Whether it was converted.
   * @carbon
   * @delegates HostBitmap#ConvertToVolume
   */
  ConvertToVolume()
  {
    return HostBitmap.prototype.ConvertToVolume.call(this);
  }

  /**
   * Relabels the format without touching the bytes.
   *
   * Carbon: ImageIO::HostBitmap::ChangeFormat (imageio/include/HostBitmap.h:55; HostBitmap.cpp:242-255).
   *
   * @implemented
   * @param {number} format A `PixelFormat` value of the same byte size.
   * @returns {boolean} Whether the label changed.
   * @carbon
   * @delegates HostBitmap#ChangeFormat
   */
  ChangeFormat(format)
  {
    return HostBitmap.prototype.ChangeFormat.call(this, format);
  }

  /**
   * Generates the mip chain from mip 0 with a 2x2 box filter.
   *
   * Carbon: ImageIO::HostBitmap::GenerateMipMaps (imageio/include/HostBitmap.h:57; HostBitmap.cpp:1036-1130).
   *
   * @adapted it checks validity and keeps the mip count when it refuses, where Carbon leaves it at 0 (Carbon known defect CE-35).
   * @param {number} [levels=0] Total levels to keep; 0 means the full chain.
   * @returns {boolean} Whether the mips were generated.
   * @carbon
   * @delegates HostBitmap#GenerateMipMaps
   */
  GenerateMipMaps(levels = 0)
  {
    return HostBitmap.prototype.GenerateMipMaps.call(this, levels);
  }

  /**
   * Keeps mip 0 of every array element and drops the rest.
   *
   * Carbon: ImageIO::HostBitmap::DropMipMaps (imageio/include/HostBitmap.h:58; HostBitmap.cpp:1176-1198).
   *
   * @implemented
   * @returns {boolean} False only for an invalid bitmap.
   * @carbon
   * @delegates HostBitmap#DropMipMaps
   */
  DropMipMaps()
  {
    return HostBitmap.prototype.DropMipMaps.call(this);
  }

  /**
   * Converts the bytes to another format, for the transitions Carbon supports.
   *
   * Carbon: ImageIO::HostBitmap::ConvertFormat (imageio/include/HostBitmap.h:59; HostBitmap.cpp:270-403).
   *
   * @adapted R8 output reads the red byte where Carbon keeps byte 0 (Carbon known defect CE-35).
   * @param {number} format A `PixelFormat` value.
   * @returns {boolean} Whether the conversion was done.
   * @carbon
   * @delegates HostBitmap#ConvertFormat
   */
  ConvertFormat(format)
  {
    return HostBitmap.prototype.ConvertFormat.call(this, format);
  }

  /**
   * The average colour of a single 2D image, sampled on a grid over its smallest mip.
   *
   * Carbon: ImageIO::HostBitmap::GetAverageColor (imageio/include/HostBitmap.h:60; HostBitmap.cpp:1200-1301).
   *
   * @adapted the four out-parameters are a returned `{r, g, b, a}`, or null where Carbon returns false.
   * @returns {{r: number, g: number, b: number, a: number}|null} The colour.
   * @carbon
   * @delegates HostBitmap#GetAverageColor
   */
  GetAverageColor()
  {
    return HostBitmap.prototype.GetAverageColor.call(this);
  }

  /**
   * One pixel of mip 0 of a 2D image, as 0..1 floats. In Carbon, Tr2HostBitmap's own `GetPixel`
   * (`GetPixel__Data` here) hides this overload.
   *
   * Carbon: ImageIO::HostBitmap::GetPixel (imageio/include/HostBitmap.h:61; HostBitmap.cpp:1303-1357).
   *
   * @adapted the four out-parameters are a returned `{r, g, b, a}`, or null where Carbon returns false.
   * @param {number} x Column.
   * @param {number} y Row.
   * @returns {{r: number, g: number, b: number, a: number}|null} The colour.
   * @carbon
   * @delegates HostBitmap#GetPixel
   */
  GetPixel(x, y)
  {
    return HostBitmap.prototype.GetPixel.call(this, x, y);
  }

  /**
   * Whether another description can take this bitmap's data. Protected in Carbon.
   *
   * Carbon: ImageIO::HostBitmap::CheckForMatch (imageio/include/HostBitmap.h:64; HostBitmap.cpp:405-435).
   *
   * @adapted Carbon returns bool and writes `alphaConvert` through a reference; this returns both.
   * @param {BitmapDimensions} bd Description to compare with.
   * @param {boolean} checkDimensions Whether width and height must match.
   * @param {string} log Prefix included in diagnostic messages.
   * @returns {{match: boolean, alphaConvert: boolean}} The answer.
   * @carbon
   * @delegates HostBitmap#_CheckForMatch
   */
  _CheckForMatch(bd, checkDimensions, log)
  {
    return HostBitmap.prototype._CheckForMatch.call(this, bd, checkDimensions, log);
  }

  /**
   * One mip from the one above it, a 2x2 box per byte. Private in Carbon.
   *
   * Carbon: ImageIO::HostBitmap::GenerateMipLevel (imageio/include/HostBitmap.h:70; HostBitmap.cpp:1132-1167).
   *
   * @implemented
   * @param {Uint8Array} source The source mip.
   * @param {number} width Source width.
   * @param {number} height Source height.
   * @param {Uint8Array} destination The destination mip.
   * @returns {boolean} Always true.
   * @carbon
   * @delegates HostBitmap#_GenerateMipLevel
   */
  _GenerateMipLevel(source, width, height, destination)
  {
    return HostBitmap.prototype._GenerateMipLevel.call(this, source, width, height, destination);
  }

  /**
   * Resizes the data, keeping its prefix; HostBitmap's own helper for `m_data.resize`.
   *
   * Modelled on: CcpMallocBuffer::resize (core/include/CcpMemory.h:176-193)
   *
   * @adapted a JavaScript allocation failure throws, where a null CCP_REALLOC clears the buffer.
   * @param {number} size New byte size.
   * @returns {void}
   * @delegates HostBitmap#_Resize
   */
  _Resize(size)
  {
    return HostBitmap.prototype._Resize.call(this, size);
  }

  // Inherited from Tr2AsyncSave (trinity/trinity/Resources/Tr2AsyncSave.h:12-50), unchanged; the three Do* hooks are
  // this class's own (Tr2HostBitmap.h:82-84).

  /**
   * Whether a save is prepared or queued. Exposed as "IsSaving" (Tr2HostBitmap_Blue.cpp:647).
   *
   * Carbon: Tr2AsyncSave::IsSaving (trinity/trinity/Resources/Tr2AsyncSave.h:12-15).
   *
   * @implemented
   * @returns {boolean} True while a save is in flight.
   * @carbon
   * @delegates Tr2AsyncSave#IsSaving
   */
  IsSaving()
  {
    return Tr2AsyncSave.prototype.IsSaving.call(this);
  }

  /**
   * Whether no save is running. Exposed as "IsSaveCompleted" (Tr2HostBitmap_Blue.cpp:648).
   *
   * Carbon: Tr2AsyncSave::IsSaveCompleted (trinity/trinity/Resources/Tr2AsyncSave.h:16-19).
   *
   * @implemented
   * @returns {boolean} True once the last save finished, or when none was started.
   * @carbon
   * @delegates Tr2AsyncSave#IsSaveCompleted
   */
  IsSaveCompleted()
  {
    return Tr2AsyncSave.prototype.IsSaveCompleted.call(this);
  }

  /**
   * Whether the last save succeeded. Exposed as "IsSaveSucceeded" (Tr2HostBitmap_Blue.cpp:649).
   *
   * Carbon: Tr2AsyncSave::IsSaveSucceeded (trinity/trinity/Resources/Tr2AsyncSave.h:20-23).
   *
   * @implemented
   * @returns {boolean} True when it did not fail.
   * @carbon
   * @delegates Tr2AsyncSave#IsSaveSucceeded
   */
  IsSaveSucceeded()
  {
    return Tr2AsyncSave.prototype.IsSaveSucceeded.call(this);
  }

  /**
   * Waits until the save completes. Exposed as "WaitForSave" (Tr2HostBitmap_Blue.cpp:650).
   *
   * Carbon: Tr2AsyncSave::WaitForSave (trinity/trinity/Resources/Tr2AsyncSave.h:24; Tr2AsyncSave.cpp:19-27).
   *
   * @adapted a JavaScript thread cannot block: the wait is a Promise that yields to the event loop where Carbon calls PyOS->Yield.
   * @returns {Promise<void>} Settles once IsSaveCompleted is true.
   * @carbon
   * @delegates Tr2AsyncSave#WaitForSave
   */
  WaitForSave()
  {
    return Tr2AsyncSave.prototype.WaitForSave.call(this);
  }

  /**
   * Starts a save: records the file and queues the preparation on resMan's main queue. Protected in Carbon.
   *
   * Carbon: Tr2AsyncSave::StartAsyncSave (trinity/trinity/Resources/Tr2AsyncSave.h:29; Tr2AsyncSave.cpp:29-46).
   *
   * @implemented
   * @param {string} filename The file to write.
   * @returns {boolean} False when a save is already in flight.
   * @carbon
   * @delegates Tr2AsyncSave#_StartAsyncSave
   */
  _StartAsyncSave(filename)
  {
    return Tr2AsyncSave.prototype._StartAsyncSave.call(this, filename);
  }

  /**
   * Cancels or cleans up a save and records its outcome. Protected in Carbon.
   *
   * Carbon: Tr2AsyncSave::CleanupAsyncSave (trinity/trinity/Resources/Tr2AsyncSave.h:31; Tr2AsyncSave.cpp:85-117).
   *
   * @implemented
   * @param {boolean} failed Whether the save failed.
   * @param {boolean} [fromDestructor=false] Called from the destructor: the cleanup hook is not run.
   * @returns {void}
   * @carbon
   * @delegates Tr2AsyncSave#_CleanupAsyncSave
   */
  _CleanupAsyncSave(failed, fromDestructor = false)
  {
    return Tr2AsyncSave.prototype._CleanupAsyncSave.call(this, failed, fromDestructor);
  }

  /**
   * Prepares the save on the main queue, then queues the write. Private in Carbon.
   *
   * Carbon: Tr2AsyncSave::PrepareSave (trinity/trinity/Resources/Tr2AsyncSave.h:46; Tr2AsyncSave.cpp:54-70).
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates Tr2AsyncSave#_PrepareSave
   */
  _PrepareSave()
  {
    return Tr2AsyncSave.prototype._PrepareSave.call(this);
  }

  /**
   * Writes the file on the background queue and cleans up with its outcome. Private in Carbon.
   *
   * Carbon: Tr2AsyncSave::DoSave (trinity/trinity/Resources/Tr2AsyncSave.h:50; Tr2AsyncSave.cpp:78-83).
   *
   * @adapted awaits the write, as `Tr2AsyncSave._DoSave` does.
   * @returns {Promise<void>} Settles once the save is cleaned up.
   * @carbon
   * @delegates Tr2AsyncSave#_DoSave
   */
  _DoSave()
  {
    return Tr2AsyncSave.prototype._DoSave.call(this);
  }

  static PixelFormat = PixelFormat;

  static TextureType = TextureType;
}
