// Modelled on imageio's handler table:
// Source: imageio/include/Tr2ImageHandler.h (RegisterImageHandler, :81)
// Source: imageio/Tr2ImageHandler.cpp (GetImageHandlers and GetImageHandler, :20-24, :50-62)

/**
 * Chooses a audio reader from the formats the host registered: audio media's counterpart of ImageIO.
 *
 * Modelled on: RegisterImageHandler (imageio/include/Tr2ImageHandler.h:81)
 * Modelled on: GetImageHandler (imageio/Tr2ImageHandler.cpp:50-62)
 *
 * Ours: Carbon links its readers in. Here CjsLibrary registers them from its `audioHandlers` section, so the runtime
 * imports none of them and a host may leave one out. Without a wem reader, WEM media fails to decode, as PTADPCM media does without a
 * registered decoder.
 */
export class AudioIO
{
  /**
   * The registered audio formats, in registration order.
   *
   * @type {Function[]}
   */
  static _audioHandlers = [];

  /**
   * Registers a audio format; registering one twice keeps one entry, as ImageIO.registerImageHandler does.
   *
   * @param {Function} Format A CjsFormat subclass, whose statics are the reader's functions.
   * @returns {void}
   */
  static registerAudioHandler(Format)
  {
    if (!AudioIO._audioHandlers.includes(Format)) AudioIO._audioHandlers.push(Format);
  }

  /**
   * The first registered format whose checkExtension accepts the extension, or null, as imageio's
   * GetImageHandler finds its handler (Tr2ImageHandler.cpp:50-62).
   *
   * @param {string} extension Extension, without the dot.
   * @returns {Function|null} The registered format class, whose statics are the reader's functions.
   */
  static getAudioHandler(extension)
  {
    const handlers = AudioIO._audioHandlers;
    for (let i = 0; i < handlers.length; i++)
    {
      if (handlers[i].checkExtension(extension)) return handlers[i];
    }
    return null;
  }
}
