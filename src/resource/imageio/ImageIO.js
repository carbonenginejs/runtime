// Source: imageio/include/Tr2ImageHandler.h
// Source: imageio/Tr2ImageHandler.cpp
// A namespace of free functions becomes a class of statics, camelCase.
import { ImageIOResult } from "./ImageIOResult.js";

const Code = ImageIOResult.Code;

/**
 * Provides Carbon's image I/O entry points, dispatching by file extension to a registered format.
 *
 * Adapted: Carbon registers every handler it compiled (RegisterImageIOHandlers,
 * Tr2ImageHandler.cpp:26-42). Ours registers only what the orchestrator hands
 * it through `registerImageHandler`, so a page imports only the codecs it uses.
 * The handler table is independent of Blue and ResMan, so a standalone decoder can register
 * its formats directly.
 */
export class ImageIO
{
  /**
   * Ours: where imageio reports what Carbon's HostBitmap logs with `CCP_LOGWARN` and `CCP_LOGERR` (e.g.
   * HostBitmap.cpp:77), so the library imports no logging. A host gives a `{ warn, error }` logger taking Carbon's
   * format string and its arguments; the console by default, which is where Trinity used without CjsLibrary logs.
   * CjsLibrary gives CcpLog's Trinity channel.
   *
   * @type {{ warn: Function, error: Function }}
   */
  static logger = console;

  /**
   * Registered image formats, in registration order: Carbon's handler vector
   * (GetImageHandlers, Tr2ImageHandler.cpp:20-24).
   *
   * @type {Function[]}
   */
  static _imageHandlers = [];

  /**
   * Registers an image format (Tr2ImageHandler.cpp:75-78).
   *
   * @adapted Carbon appends the handler's function table; ours appends the format
   *   class, whose statics are that table. Registering a format twice keeps one
   *   entry, as each Carbon handler's own `s_registered` guard does
   *   (e.g. Tr2PngHandler.cpp:435-444).
   * @param {Function} Format A CjsImageFormat subclass.
   * @returns {void}
   */
  static registerImageHandler(Format)
  {
    if (typeof Format !== "function" || typeof Format.checkExtension !== "function")
    {
      throw new TypeError("ImageIO.registerImageHandler requires an image format class.");
    }
    if (!ImageIO._imageHandlers.includes(Format)) ImageIO._imageHandlers.push(Format);
  }

  /**
   * The text after the last '.', or "" (Tr2ImageHandler.cpp:45-49).
   *
   * @implemented
   * @param {string} filename File name.
   * @returns {string} Extension.
   */
  static getExtension(filename)
  {
    const dot = filename.lastIndexOf(".");

    return dot >= 0 ? filename.slice(dot + 1) : "";
  }

  /**
   * The first registered format whose checkExtension accepts the extension, or
   * null (Tr2ImageHandler.cpp:50-62).
   *
   * @adapted Returns the format class, whose statics are Carbon's function table, and does not register handlers first.
   * @param {string} extension Extension, without the dot.
   * @returns {Function|null} The registered format class, whose statics are the handler.
   */
  static getImageHandler(extension)
  {
    for (const Format of ImageIO._imageHandlers)
    {
      if (Format.checkExtension(extension)) return Format;
    }
    return null;
  }

  /**
   * Carbon's UNRECOGNIZED_IMAGE_TYPE for a lookup that found nothing, saying why:
   * no handler is registered for the extension. Carbon compiles every handler
   * in, so for it the only cause is an unknown type; ours registers explicitly,
   * and an unregistered codec must not read as a damaged file.
   *
   * @param {string} filename The file name looked up.
   * @returns {ImageIOResult} The failure.
   */
  static _noHandler(filename)
  {
    return new ImageIOResult(Code.UNRECOGNIZED_IMAGE_TYPE,
      `no image handler is registered for ".${ImageIO.getExtension(filename)}" (${filename})`);
  }

  /**
   * Read an image into a bitmap, picking the handler by the filename in the
   * load parameters (Tr2ImageHandler.cpp:95-106).
   *
   * @adapted bytes replace the native stream.
   * @param {Uint8Array|ArrayBuffer} bytes File bytes.
   * @param {import("#imageio").LoadParameters} loadParameters Load parameters.
   * @param {import("#imageio").HostBitmap} bitmap Destination bitmap.
   * @param {import("#imageio").Metadata|null} [metadata] Optional metadata out.
   * @returns {ImageIOResult} The result.
   */
  static readImage(bytes, loadParameters, bitmap, metadata = null)
  {
    const handler = ImageIO.getImageHandler(ImageIO.getExtension(loadParameters.filename));

    if (!handler) return ImageIO._noHandler(loadParameters.filename);

    return handler.readImage(bytes, loadParameters, bitmap, metadata);
  }

  /**
   * `readImage` that also serves formats whose decoder is asynchronous (PNG and VTA).
   *
   * @adapted browser decoders can be asynchronous (CjsImageFormat.readImageAsync).
   * @param {Uint8Array|ArrayBuffer} bytes File bytes.
   * @param {import("#imageio").LoadParameters} loadParameters Load parameters.
   * @param {import("#imageio").HostBitmap} bitmap Destination bitmap.
   * @param {import("#imageio").Metadata|null} [metadata] Optional metadata out.
   * @returns {Promise<ImageIOResult>} The result.
   */
  static async readImageAsync(bytes, loadParameters, bitmap, metadata = null)
  {
    const handler = ImageIO.getImageHandler(ImageIO.getExtension(loadParameters.filename));

    if (!handler) return ImageIO._noHandler(loadParameters.filename);

    return handler.readImageAsync(bytes, loadParameters, bitmap, metadata);
  }

  /**
   * Whether an image of these dimensions can be saved under a filename
   * (Tr2ImageHandler.cpp:114-126).
   *
   * @adapted A format with no save check answers METHOD_NOT_SUPPORTED through CjsImageFormat's default (cpp:121-124).
   * @param {string} filename Destination file name.
   * @param {import("#imageio").BitmapDimensions} dimensions Image description.
   * @returns {ImageIOResult} OK if supported.
   */
  static isSaveSupported(filename, dimensions)
  {
    const handler = ImageIO.getImageHandler(ImageIO.getExtension(filename));

    if (!handler) return ImageIO._noHandler(filename);

    return handler.isSaveSupported(dimensions);
  }

  /**
   * Save a bitmap in the format a filename names (Tr2ImageHandler.cpp:140-151).
   *
   * @adapted Carbon writes to a stream; this returns `{result, bytes}`.
   * @param {string} filename Destination file name.
   * @param {import("#imageio").HostBitmap} bitmap Bitmap to save.
   * @param {import("#imageio").Metadata|null} [metadata] Optional metadata.
   * @returns {{result: ImageIOResult, bytes: Uint8Array|null}} The outcome.
   */
  static saveImage(filename, bitmap, metadata = null)
  {
    const handler = ImageIO.getImageHandler(ImageIO.getExtension(filename));

    if (!handler) return { result: ImageIO._noHandler(filename), bytes: null };

    return handler.save(bitmap, metadata);
  }

}
