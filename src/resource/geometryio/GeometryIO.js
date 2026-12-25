// Modelled on imageio's handler table:
// Source: imageio/include/Tr2ImageHandler.h (RegisterImageHandler, :81)
// Source: imageio/Tr2ImageHandler.cpp (GetImageHandlers and GetImageHandler, :20-24, :50-62)

/**
 * Chooses a geometry reader from the formats the host registered: geometry's counterpart of ImageIO.
 *
 * Modelled on: RegisterImageHandler (imageio/include/Tr2ImageHandler.h:81)
 * Modelled on: GetImageHandler (imageio/Tr2ImageHandler.cpp:50-62)
 *
 * Ours: Carbon links its readers in. Here CjsLibrary registers them from its `geometryHandlers` section, so the runtime
 * imports none of them and a host may leave one out. Without a gr2 reader the library registers no gr2, gr2raw or gsfraw route, as a build without `WITH_GRANNY`
 * has none (TriGeometryRes_Blue.cpp:18-20, TriGrannyRes.cpp:121-123).
 */
export class GeometryIO
{
  /**
   * The registered geometry formats, in registration order.
   *
   * @type {Function[]}
   */
  static _geometryHandlers = [];

  /**
   * Registers a geometry format; registering one twice keeps one entry, as ImageIO.registerImageHandler does.
   *
   * @param {Function} Format A CjsFormat subclass, whose statics are the reader's functions.
   * @returns {void}
   */
  static registerGeometryHandler(Format)
  {
    if (!GeometryIO._geometryHandlers.includes(Format)) GeometryIO._geometryHandlers.push(Format);
  }

  /**
   * The first registered format whose checkExtension accepts the extension, or null, as imageio's
   * GetImageHandler finds its handler (Tr2ImageHandler.cpp:50-62).
   *
   * @param {string} extension Extension, without the dot.
   * @returns {Function|null} The registered format class, whose statics are the reader's functions.
   */
  static getGeometryHandler(extension)
  {
    const handlers = GeometryIO._geometryHandlers;
    for (let i = 0; i < handlers.length; i++)
    {
      if (handlers[i].checkExtension(extension)) return handlers[i];
    }
    return null;
  }
}
