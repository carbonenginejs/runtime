// Modelled on imageio's handler table:
// Source: imageio/include/Tr2ImageHandler.h (RegisterImageHandler, :81)
// Source: imageio/Tr2ImageHandler.cpp (GetImageHandlers and GetImageHandler, :20-24, :50-62)

/**
 * Chooses a font reader from the formats the host registered: the face reader Carbon's font manager has from FreeType.
 *
 * Modelled on: RegisterImageHandler (imageio/include/Tr2ImageHandler.h:81)
 * Modelled on: GetImageHandler (imageio/Tr2ImageHandler.cpp:50-62)
 *
 * Ours: Carbon links its readers in. Here CjsLibrary registers them from its `fontHandlers` section, so the runtime
 * imports none of them and a host may leave one out. Without a font reader, which Carbon always has, a face is registered with the browser only:
 * its text draws, without FreeType's metrics, kerning and hinting.
 */
export class FontIO
{
  /**
   * The registered font formats, in registration order.
   *
   * @type {Function[]}
   */
  static _fontHandlers = [];

  /**
   * Registers a font format; registering one twice keeps one entry, as ImageIO.registerImageHandler does.
   *
   * @param {Function} Format A CjsFormat subclass, whose statics are the reader's functions.
   * @returns {void}
   */
  static registerFontHandler(Format)
  {
    if (!FontIO._fontHandlers.includes(Format)) FontIO._fontHandlers.push(Format);
  }

  /**
   * The first registered format whose `is` accepts the file, or null: a font file is known by its bytes, as
   * FreeType opens any face it can read.
   *
   * @param {string} filename File name, which a format may use or ignore.
   * @param {ArrayBuffer|ArrayBufferView} input The file's bytes.
   * @returns {Function|null} The registered format class, whose statics are the reader's functions.
   */
  static getFontHandler(filename, input)
  {
    const handlers = FontIO._fontHandlers;
    for (let i = 0; i < handlers.length; i++)
    {
      if (handlers[i].is(filename, input)) return handlers[i];
    }
    return null;
  }
}
