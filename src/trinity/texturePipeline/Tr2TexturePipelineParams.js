// Source: trinity/trinity/Resources/TexturePipeline/ITr2TexturePipelineStep.h
// Schema: format-carbon resources/Tr2TexturePipelineParams.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";

/**
 * Data record mirroring Carbon's texture-pipeline execution parameters, holding the maximum output width and height.
 *
 * @carbon
 */
export class Tr2TexturePipelineParams
{

  /**
   * maxWidth (uint32_t)
   *
   * @carbon
   */
  maxWidth = 0;

  /**
   * maxHeight (uint32_t)
   *
   * @carbon
   */
  maxHeight = 0;

}

meta.decorateField(Tr2TexturePipelineParams, "maxWidth", type.uint32);
meta.decorateField(Tr2TexturePipelineParams, "maxHeight", type.uint32);
meta.define("Tr2TexturePipelineParams")(Tr2TexturePipelineParams);
