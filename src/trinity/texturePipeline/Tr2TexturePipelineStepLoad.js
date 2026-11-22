import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/TexturePipeline/Tr2TexturePipelineStepLoad.h
// Schema: format-carbon resources/Tr2TexturePipelineStepLoad.json; maintained by the runtime resource layer.
import * as CcpLog from "../../global/logging/ccpLog.js";
import { type, meta } from "#schema";
import { ITr2TexturePipelineStep } from "./ITr2TexturePipelineStep.js";

// Source: trinity/trinity/Resources/TexturePipeline/ITr2TexturePipelineStep.h:26
const s_texturePipelineChannel = CcpLog.CCP_LOG_DEFINE_CHANNEL("TexturePipeline", "trinity");

/** Persisted pipeline-step record mirroring Carbon's load step, holding the source texture path the pipeline reads. */
export class Tr2TexturePipelineStepLoad extends ITr2TexturePipelineStep
{

  /** m_path (std::wstring) [READWRITE, PERSIST] */
  path = "";

  /**
   * Carbon GetResourceDependencies (cpp:9-12): this step needs its own path.
   *
   * @implemented
   * @param {Set<string>} [resources] Caller-owned; allocated when omitted.
   * @returns {Set<string>} The set.
   * @carbon
   */
  GetResourceDependencies(resources = new Set())
  {
    if (this.path) resources.add(String(this.path));
    return resources;
  }

  /**
   * Carbon Execute (cpp:14-30): copy the named input into the pipeline bitmap.
   *
   * @implemented
   * @param {import("#imageio").HostBitmap} bitmap The pipeline's bitmap.
   * @param {Map<string, import("#imageio").HostBitmap>} inputs Loaded inputs by path.
   * @returns {boolean} Whether the step succeeded.
   * @carbon
   */
  Execute(bitmap, inputs)
  {
    if (bitmap.IsValid())
    {
      CcpLog.CCP_LOGWARN_CH(s_texturePipelineChannel, "Tr2TexturePipelineStepLoad: output bitmap is not empty");
    }
    const input = inputs?.get(String(this.path)) ?? null;

    if (!input)
    {
      CcpLog.CCP_LOGERR_CH(s_texturePipelineChannel, "Tr2TexturePipelineStepLoad: failed to get input texture %S", this.path);
      return false;
    }

    if (!bitmap.CreateFromBitmapDimensions(input))
    {
      CcpLog.CCP_LOGERR_CH(s_texturePipelineChannel, "Tr2TexturePipelineStepLoad: failed to create output for input texture %S", this.path);
      return false;
    }

    bitmap.GetRawData().set(input.GetRawData());
    return true;
  }

}


meta.decorateField(Tr2TexturePipelineStepLoad, "path", type.wpath);
be.define({
  name: "Tr2TexturePipelineStepLoad",
  // Tr2TexturePipelineStepLoad.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ ITr2TexturePipelineStep ],
  interfaces: [ ITr2TexturePipelineStep ],
  members: [
    [ be.ATTR, "path", be.READWRITE | be.PERSIST ]
  ]
})(Tr2TexturePipelineStepLoad);
