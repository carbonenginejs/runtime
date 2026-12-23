import { blue } from "../blue.js";
import { BlueAsyncRes } from "./BlueAsyncRes.js";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { meta } from "#schema";

/**
 * Internal asynchronous object reader. JavaScript cannot block on Carbon's
 * LoadObject read, so this reads the file while callers wait, and once it is
 * read LoadObject caches the builder in its place and constructs per caller.
 * LoadObject exposes the graph, never this handler's native notify surface.
 * It lives in resMan's loadObjectCache, never in MotherLode: GetResource
 * serves Res classes only.
 */
export class CjsLoadingObject extends BlueAsyncRes
{
  /**
   * Carries the object read rather than being the result; object routes
   * construct independently for each LoadObject caller.
   *
   * Forced divergence: see BlueAsyncRes.resourceHandlerMode.
   *
   * @type {string}
   */
  static resourceHandlerMode = ResourceHandlerMode.OBJECT;

  /**
   * Ours, overriding Carbon's `DoLoad`: read through the configured reader; resMan retains plain data/builders.
   *
   * @implemented
   * @returns {Promise<number>} A `BlueAsyncRes.LoadingResult`, from resMan's `_LoadObjectData`.
   */
  _DoLoad()
  {
    return blue.resMan._LoadObjectData(this);
  }

  /**
   * Ours, overriding Carbon's `DoPrepare`: no device preparation is needed for a cached object builder.
   *
   * @implemented
   * @returns {boolean} True.
   */
  _DoPrepare()
  {
    return true;
  }

  /**
   * Ours, overriding Carbon's `OnShutdown`: drop retained builder data at explicit JS cleanup.
   *
   * @implemented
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
