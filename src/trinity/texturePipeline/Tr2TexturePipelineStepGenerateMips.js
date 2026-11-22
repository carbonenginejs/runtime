// Source: trinity/trinity/Resources/TexturePipeline/Tr2TexturePipelineStepGenerateMips.h
// Marker step: Carbon registers the class with zero attributes; the mip
// generation itself happens where the pipeline is executed.
import * as CcpLog from "../../global/logging/ccpLog.js";
import { ITr2TexturePipelineStep } from "./ITr2TexturePipelineStep.js";
import { exposure as be } from "#be";

// Source: trinity/trinity/Resources/TexturePipeline/ITr2TexturePipelineStep.h:26
const s_texturePipelineChannel = CcpLog.CCP_LOG_DEFINE_CHANNEL("TexturePipeline", "trinity");

/** Attribute-free persisted Blue marker step mirroring Carbon's mip-generation step; the mip generation itself happens where the pipeline executes. */
export class Tr2TexturePipelineStepGenerateMips extends ITr2TexturePipelineStep
{

  /**
   * Carbon's ITr2TexturePipelineStep default (ITr2TexturePipelineStep.h:21):
   * this step names no resources.
   *
   * @implemented
   * @param {Set<string>} [resources] Caller-owned; allocated when omitted.
   * @returns {Set<string>} The set, unchanged.
   */
  GetResourceDependencies(resources = new Set())
  {
    return resources;
  }

  /**
   * Carbon Execute (cpp:9-15): generate the bitmap's full mip chain.
   *
   * @implemented
   * @param {import("#imageio").HostBitmap} bitmap The pipeline's bitmap.
   * @returns {boolean} Whether the step succeeded.
   * @carbon
   */
  Execute(bitmap)
  {
    if (!bitmap.IsValid())
    {
      CcpLog.CCP_LOGERR_CH(s_texturePipelineChannel, "Tr2TexturePipelineStepGenerateMips: invalid input bitmap");
      return false;
    }

    return bitmap.GenerateMipMaps();
  }

}


be.define({
  name: "Tr2TexturePipelineStepGenerateMips",
  // Tr2TexturePipelineStepGenerateMips.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ ITr2TexturePipelineStep ],
  interfaces: [ ITr2TexturePipelineStep ]
})(Tr2TexturePipelineStepGenerateMips);
