import { CjsFormat } from "../../format/CjsFormat.js";
import { CjsJsonFormat } from "../json/CjsJsonFormat.js";

/**
 * Reads a garment's cloth document: `carbonenginejs.cloth` JSON, version 1, the grid, links, pins, capsules and helper
 * weights `CjsCharacterClothBuilder` writes. Tr2ClothingRes reads its file with it. A format of ours: Carbon's cloth
 * files were APEX assets.
 *
 * It is routed by the resource, not by extension: a document is a `.json` file requested with `cloth`, as Carbon's
 * actor requested its asset (`jsoncloth`).
 */
export class CjsClothFormat extends CjsFormat
{
  /** The document's type name. */
  static documentType = "carbonenginejs.cloth";

  /** The document's version. */
  static documentVersion = 1;

  /**
   * Reads bytes using this instance's defaults and per-call overrides.
   *
   * @param {ArrayBuffer|ArrayBufferView|string} input The file's bytes or text.
   * @param {object} [options={}] Read options, over the instance options.
   * @returns {object|null} The document, or null for another type or version.
   */
  Read(input, options = {})
  {
    return this.constructor.read(input, { ...this.options, ...options });
  }

  /**
   * Reads a cloth document.
   *
   * @param {ArrayBuffer|ArrayBufferView|string} input The file's bytes or text.
   * @param {object} [options={}] Read options, passed to the JSON reader.
   * @returns {object|null} The document, or null when it is not a `carbonenginejs.cloth` document of version 1.
   * @throws {TypeError} When the input is not valid UTF-8 or JSON.
   */
  static read(input, options = {})
  {
    const document = CjsJsonFormat.read(input, options);
    if (document === null || document.type !== CjsClothFormat.documentType || document.version !== CjsClothFormat.documentVersion)
    {
      return null;
    }
    return document;
  }

  static
  {
    CjsFormat.register(this, "CjsClothFormat");
  }

  static extensions = [];

  static outputs = CjsFormat.defineOutputs({
    payload: { default: true, decoded: true }
  });
}
