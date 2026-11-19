import { meta } from "#schema";
// Source: trinity/trinity/IRenderCallback.h


/**
 * Carbon IRenderCallback (IRenderCallback.h:9-13): a geometry source that
 * Tr2Effect.Render asks to submit its draw once per pass.
 *
 * @carbon
 */
@meta.define("IRenderCallback")
export class IRenderCallback
{

  /**
   * Submits this object's geometry on the context, after the pass state and
   * material data are applied.
   *
   * @abstract
   * @param {object} _renderContext The `Tr2RenderContext` to draw on.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  SubmitGeometry(_renderContext)
  {
  }

}
