import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2RenderContext.h
// Hand-maintained from Carbon source; the back buffer is backend-private state.

/** Tr2PrimaryRenderContext (trinityCore) - generated from schema shapeHash 92b87061.... */
@be.define({
  name: "Tr2PrimaryRenderContext",
  // Tr2RenderContext.h:126-127: the C++ base list, in Carbon's order, less Tr2RenderContextBase (h:127), not ported,
  // and Tr2PrimaryRenderContextAL (h:127), ported per backend and held as a field, since one JS class cannot inherit
  // every backend.
  inherit: [],
  members: [
    [ be.METHOD, "GetDefaultBackBuffer", be.WRAP ],
    [ be.METHOD, "GetBackBufferFormat", be.WRAP ]
  ]
})
export class Tr2PrimaryRenderContext extends IRoot
{

  /**
   * Carbon method GetDefaultBackBuffer -> GetBackBuffer (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  GetDefaultBackBuffer(...args)
  {
    throw new Error("Tr2PrimaryRenderContext.GetDefaultBackBuffer is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method GetBackBufferFormat (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  GetBackBufferFormat(...args)
  {
    throw new Error("Tr2PrimaryRenderContext.GetBackBufferFormat is not implemented in CarbonEngineJS.");
  }

}
