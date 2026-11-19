import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2RenderContext.h
// Hand-maintained from Carbon source; the back buffer is backend-private state.

/** Tr2PrimaryRenderContext (trinityCore) - generated from schema shapeHash 92b87061.... */
@be.define({
  name: "Tr2PrimaryRenderContext",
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
