import { blue } from "../blue.js";
import { BlueAsyncRes } from "./BlueAsyncRes.js";
import { BlueResMan } from "./BlueResMan.js";
import { meta } from "#schema";
import { getResourceExtension, normalizeResourceExtension } from "#utils/path";

/**
 * Internal asynchronous object reader. JavaScript cannot block on Carbon's
 * LoadObject read, so this reads the file while callers wait, and once it is
 * read LoadObject caches the builder in its place and constructs per caller.
 * LoadObject exposes the graph, never this handler's native notify surface.
 * It lives in resMan's loadObjectCache, never in MotherLode: GetResource
 * serves Res classes only.
 *
 * It holds the object readers, one per input extension, in one table for the process, as Carbon's registration
 * tables are (BlueResMan.cpp:45-67). Carbon's LoadObject reads every object file through GetReaderForStream
 * (BlueResMan.cpp:777, :798-835); we read more kinds of file than Carbon, and know each by its extension, so
 * `.black`, `.red`, `.yaml` and `.ctr` are routed to resMan's GetReaderForStream and a host adds its own. A `.ctr`
 * is a Tr2TexturePipeline object file (TriTextureRes.cpp:238-240): its extension names what it holds, not how it is
 * encoded.
 */
export class CjsLoadingObject extends BlueAsyncRes
{
  /**
   * Ours: the object readers by input extension. Each takes the file's bytes and a read context (the load's request,
   * with the resource, its path and resMan) and returns plain values or, for a builder, an IBlueObjectBuilder.
   *
   * @type {Map<string, Function>}
   */
  static objectLoaders = new Map();

  /**
   * Ours: the readers registered as builders. Their result is an IBlueObjectBuilder, which resMan keeps as the
   * payload, never handing it to a caller.
   *
   * @type {WeakSet<Function>}
   */
  static _objectBuilders = new WeakSet();

  /**
   * Registers the configured byte readers.
   * @adapted The host supplies readers by extension before object loading begins.
   * @param {Object<string, Function|null>} [loaders={}] Readers by extension.
   */
  static registerObjectLoaders(loaders = {})
  {
    for (const [ extension, loader ] of Object.entries(loaders))
    {
      if (loader !== null) CjsLoadingObject.registerObjectLoader(extension, loader);
    }
  }

  /**
   * Registers the configured object builders.
   * @adapted The host supplies builder factories for the formats it enables.
   * @param {Object<string, Function|null>} [builders={}] Builder factories by extension.
   */
  static registerObjectBuilders(builders = {})
  {
    for (const [ extension, builder ] of Object.entries(builders))
    {
      if (builder !== null) CjsLoadingObject.registerObjectBuilder(extension, builder);
    }
  }

  /**
   * Ours: registers the byte-to-values reader for one input extension.
   *
   * @param {string} ext Input extension with or without a leading dot.
   * @param {Function} loader Reader receiving the file's bytes and the read context.
   * @returns {void}
   * @throws {TypeError} If the extension or loader is invalid.
   */
  static registerObjectLoader(ext, loader)
  {
    const key = normalizeResourceExtension(ext);
    if (!key) throw new TypeError("CjsLoadingObject.registerObjectLoader requires an extension.");
    if (typeof loader !== "function") throw new TypeError("CjsLoadingObject.registerObjectLoader requires a loader function.");
    CjsLoadingObject.objectLoaders.set(key, loader);
  }

  /**
   * Ours: registers how an extension's files become objects the way Carbon's LoadObject does (BlueResMan.cpp:654,
   * cache :723-774): `createBuilder(bytes, context)` returns an IBlueObjectBuilder, anything whose
   * `CreateObjectWithYield(objectMarker, callingProxy)` returns the build as a generator, which resMan keeps; every LoadObject builds a new object from it, so the parse is
   * shared and no two callers share an object.
   *
   * @param {string} ext Input extension with or without a leading dot.
   * @param {Function} createBuilder Reader receiving the file's bytes and the read context.
   * @returns {void}
   * @throws {TypeError} If the extension or factory is invalid.
   */
  static registerObjectBuilder(ext, createBuilder)
  {
    CjsLoadingObject.registerObjectLoader(ext, createBuilder);
    CjsLoadingObject._objectBuilders.add(createBuilder);
  }

  /**
   * Ours: the reader registered for an input extension.
   *
   * @param {string} ext Input extension with or without a leading dot.
   * @returns {Function|null} The reader, or null.
   */
  static getObjectLoader(ext)
  {
    return CjsLoadingObject.objectLoaders.get(normalizeResourceExtension(ext)) ?? null;
  }

  /**
   * Ours: whether a reader was registered as a builder.
   *
   * @param {Function|null} loader A reader, or null.
   * @returns {boolean} Whether it builds objects.
   */
  static isObjectBuilder(loader)
  {
    return loader !== null && CjsLoadingObject._objectBuilders.has(loader);
  }

  /**
   * Ours: the reader `.black`, `.red`, `.yaml` and `.ctr` files are built from, resMan's GetReaderForStream
   * (BlueResMan.cpp:798-835), which picks the reader by the bytes' Black header.
   *
   * @param {Uint8Array|ArrayBuffer} bytes The file's bytes.
   * @param {object} context The read context.
   * @returns {object} The reader, an IBlueObjectBuilder.
   */
  static readerForStream(bytes, context)
  {
    return context.resMan.GetReaderForStream(context.path, bytes);
  }

  /**
   * Ours, overriding Carbon's `DoLoad`: reads the file with the reader registered for its extension (plus suffix) and
   * hands resMan the result, a builder or plain values, to keep.
   *
   * @returns {Promise<number>} A `BlueAsyncRes.LoadingResult`.
   * @throws {Error} When no reader is registered for the extension.
   */
  async _DoLoad()
  {
    const resMan = blue.resMan;
    const attempt = resMan._GetResourceLoad(this);
    const request = resMan._GetResourceRequest(this);
    const ext = normalizeResourceExtension((request.ext || getResourceExtension(this.GetPath())) + this.GetExt());
    const loader = CjsLoadingObject.getObjectLoader(ext);
    if (loader === null) throw new Error(`CjsLoadingObject: no object reader for .${ext}`);

    const bytes = this._dataStream.data;
    const values = await loader(bytes, BlueResMan._createPrepareContext(resMan, this, bytes, request, "read"));
    resMan._AssertResourceLoad(this, attempt);
    resMan._RecordObjectBuilder(this, values, CjsLoadingObject.isObjectBuilder(loader));
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Ours, overriding Carbon's `DoPrepare`: no device preparation is needed for a cached object builder.
   *
   * @returns {boolean} True.
   */
  _DoPrepare()
  {
    return true;
  }

  /**
   * Ours, overriding Carbon's `OnShutdown`: drop retained builder data at explicit JS cleanup.
   *
   * @returns {void}
   */
  _OnShutdown()
  {
    blue.resMan.ReleaseResourcePayload(this);
  }
}

meta.define({
  name: "CjsLoadingObject",
  chainTo: BlueAsyncRes
})(CjsLoadingObject);

for (const ext of [ "black", "red", "yaml", "ctr" ]) CjsLoadingObject.registerObjectBuilder(ext, CjsLoadingObject.readerForStream);
