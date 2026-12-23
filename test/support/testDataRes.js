// TEST FIXTURE, not a runtime API.
//
// A Res class whose value is whatever its extension's reader returns. It reads
// that value as production Res classes read theirs (TriTextureRes,
// Tr2LightProfileRes): its own reader, called from `_DoLoad` with the load's
// attempt checked before the value is adopted. Tests that need a resource to
// load, queue, cancel or purge register their extension with it:
//
//   RegisterDataLoader(resMan, "bin", bytes => ...);
//   RegisterDataFormat(resMan, "bin", { Format: SomeFormat, defaults: { emit: "raw" } });
//
// GetResource serves Res classes only; plain decoded data has no resource.
import { BlueAsyncRes, BlueResMan, blue } from "../../npm/dist/blue/index.js";
import { getResourceExtension, normalizeResourceExtension } from "../../npm/dist/blue/services/path.js";

/** A test resource holding its reader's decoded value. */
export class TestDataRes extends BlueAsyncRes
{
  /** The readers by input extension (with its request suffix), as RegisterDataLoader sets them. */
  static loaders = new Map();

  /** The decoded value, or null before the load and after shutdown. */
  value = null;

  /** Reads through the extension's reader, adopting its value while the attempt is current. */
  async _DoLoad()
  {
    const resMan = blue.resMan;
    const request = resMan._GetResourceRequest(this);
    const loader = TestDataRes.loaders.get(normalizeResourceExtension((request.ext || getResourceExtension(this.GetPath())) + this.GetExt()));
    const attempt = resMan._GetResourceLoad(this);
    const value = await loader(this._dataStream.data, BlueResMan._createPrepareContext(resMan, this, this._dataStream.data, request, "read"));
    resMan._AssertResourceLoad(this, attempt);
    this.value = value;
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /** Nothing to prepare. */
  _DoPrepare()
  {
    return true;
  }

  /** Drops the value. */
  _OnShutdown()
  {
    this.value = null;
  }
}

/**
 * Sets the reader for an extension and routes the extension to `TestDataRes`,
 * so `GetResource` serves the reader's value as a resource.
 *
 * @param {object} resMan A BlueResMan.
 * @param {string} extension Input extension.
 * @param {Function} loader Reader, `(bytes, context) => value`.
 * @returns {object} The manager.
 */
export function RegisterDataLoader(resMan, extension, loader)
{
  TestDataRes.loaders.set(normalizeResourceExtension(extension), loader);
  return resMan.RegisterExtension(extension, TestDataRes);
}

/**
 * Routes an extension to `TestDataRes` with a format descriptor as its reader. The read goes through
 * `ReadFormatOnce`, as a production resource's does, so the worker path and the shared parse per source apply.
 *
 * @param {object} resMan A BlueResMan.
 * @param {string} extension Input extension.
 * @param {object} descriptor A format instance, or `{ Format, defaults }`.
 * @returns {object} The manager.
 */
export function RegisterDataFormat(resMan, extension, descriptor)
{
  return RegisterDataLoader(resMan, extension, (bytes, context) =>
    context.resMan.ReadFormatOnce(context.resource, descriptor, bytes, context.resMan._GetResourceRequest(context.resource)));
}
