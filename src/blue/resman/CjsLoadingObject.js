import { CjsSchema } from "#schema/CjsSchema";
import { blue } from "../blue.js";
import { BlueAsyncRes } from "./BlueAsyncRes.js";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { meta } from "#schema";

/**
 * Internal asynchronous object reader. JavaScript cannot block on Carbon's
 * LoadObject read, so resMan retains its builder and constructs per caller.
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
   * @cjs Forced divergence: see BlueAsyncRes.resourceHandlerMode.
   * @type {string}
   */
  static resourceHandlerMode = ResourceHandlerMode.OBJECT;

  /**
   * Read through the configured reader; resMan retains plain data/builders.
   *
   * @adapted
   */
  _DoLoad()
  {
    return blue.resMan._LoadObjectData(this);
  }

  /**
   * No device preparation is needed for a cached object builder.
   *
   * @adapted
   */
  _DoPrepare()
  {
    return true;
  }

  /**
   * Drop retained builder data at explicit JS cleanup.
   *
   * @adapted
   * @returns {void}
   */
  _OnShutdown()
  {
    blue.resMan.ReleaseResourcePayload(this);
  }
}

meta.define("CjsLoadingObject")(CjsLoadingObject);
meta.exposureChainTo(BlueAsyncRes)(CjsLoadingObject);
