import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/TexturePipeline/Tr2TexturePipelineStepCompress.h
// Schema: format-carbon resources/Tr2TexturePipelineStepCompress.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";
import { compressBitmapAsync } from "../core/Tr2DxtCompressor.js";
import { CjsImageFormat } from "#resource/format";
import { PixelFormat as P } from "#consts/render-context";
import { Tr2DxtCompressionFormat as F } from "#consts/trinity";
import { ITr2TexturePipelineStep } from "./ITr2TexturePipelineStep.js";

const MODES = new Map([
  [P.PIXEL_FORMAT_BC1_UNORM, F.TR2DXT_COMPRESS_SQUISH_DXT1],
  [P.PIXEL_FORMAT_BC1_UNORM_SRGB, F.TR2DXT_COMPRESS_SQUISH_DXT1],
  [P.PIXEL_FORMAT_BC2_UNORM, F.TR2DXT_COMPRESS_SQUISH_DXT3],
  [P.PIXEL_FORMAT_BC2_UNORM_SRGB, F.TR2DXT_COMPRESS_SQUISH_DXT3],
  [P.PIXEL_FORMAT_BC3_UNORM, F.TR2DXT_COMPRESS_SQUISH_DXT5],
  [P.PIXEL_FORMAT_BC3_UNORM_SRGB, F.TR2DXT_COMPRESS_SQUISH_DXT5],
  [P.PIXEL_FORMAT_BC4_UNORM, F.TR2DXT_COMPRESS_SQUISH_KBC4],
  [P.PIXEL_FORMAT_BC5_UNORM, F.TR2DXT_COMPRESS_SQUISH_KBC5]
]);

/** Persisted pipeline-step record mirroring Carbon's compress step, naming the target pixel format and per-channel error weights. */
export class Tr2TexturePipelineStepCompress extends ITr2TexturePipelineStep
{

  /**
   * m_format (Tr2RenderContextEnum::PixelFormat - enum PixelFormat) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Resources/TexturePipeline/Tr2TexturePipelineStepCompress_Blue.cpp:15); chooser Tr2RenderContextEnum_PixelFormat_Chooser (trinity/trinity/Tr2RenderContext_Blue.cpp:141).
   */
  format = 71;

  /** m_bWeight (float) [READWRITE, PERSIST] */
  b = 1;

  /** m_gWeight (float) [READWRITE, PERSIST] */
  g = 1;

  /** m_rWeight (float) [READWRITE, PERSIST] */
  r = 1;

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
   * Carbon Execute (cpp:15-21) checks validity and returns true, compressing
   * nothing, so a pipeline asking for compression silently gets uncompressed
   * output (Carbon imageio issue 20).
   *
   * Encodes through the shared DDS worker, then publishes
   * the complete bitmap. Browser workers require an asynchronous result.
   * Carbon's unused channel-weight fields remain persisted; squish uses its
   * uniform metric and default range-fit quality.
   *
   * @adapted Ours: compresses through the DDS worker, asynchronously, where Carbon returns true without compressing;
   *   takes an options parameter Carbon lacks; returns true without compressing when the bitmap already has the format,
   *   and false for a format with no worker mode, a worker failure or an aborted signal; a bitmap with no metadata is
   *   given an empty one.
   * @param {import("#imageio").HostBitmap} bitmap The pipeline's bitmap.
   * @param {Map} inputs Pipeline inputs (unused by this step).
   * @param {object} params Pipeline dimensions (unused by this step).
   * @param {object} [options] Worker construction and cancellation options.
   * @returns {Promise<boolean>} Whether the step succeeded.
   * @carbon
   */
  async Execute(bitmap, inputs, params, options = {})
  {
    if (!bitmap.IsValid()) return false;

    if (bitmap.GetFormat() === this.format) return true;
    const mode = MODES.get(this.format);
    if (mode === undefined) return false;
    try
    {
      const encoded = await compressBitmapAsync({ description: {
        type: bitmap.GetType(), format: bitmap.GetFormat(), width: bitmap.GetWidth(),
        height: bitmap.GetHeight(), depth: bitmap.GetDepth(), mipCount: bitmap.GetMipCount(),
        arraySize: bitmap.GetArraySize()
      }, data: bitmap.GetRawData(), metadata: bitmap.metadata || { cutout: {}, metadata: [] } }, mode,
      { ...options, srgb: [P.PIXEL_FORMAT_BC1_UNORM_SRGB, P.PIXEL_FORMAT_BC2_UNORM_SRGB, P.PIXEL_FORMAT_BC3_UNORM_SRGB].includes(this.format) });
      if (options.signal && options.signal.aborted) return false;
      bitmap.Swap(CjsImageFormat.createBitmap(encoded));
      return true;
    }
    catch
    {
      return false;
    }
  }

}


meta.decorateField(Tr2TexturePipelineStepCompress, "format", type.int32, type.enum("trinity.ImageIO.PixelFormat"));
meta.decorateField(Tr2TexturePipelineStepCompress, "b", type.float32);
meta.decorateField(Tr2TexturePipelineStepCompress, "g", type.float32);
meta.decorateField(Tr2TexturePipelineStepCompress, "r", type.float32);
be.define({
  name: "Tr2TexturePipelineStepCompress",
  // Tr2TexturePipelineStepCompress.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ ITr2TexturePipelineStep ],
  interfaces: [ ITr2TexturePipelineStep ],
  members: [
    [ be.ATTR_CHOOSER, "format", be.READWRITE | be.PERSIST | be.ENUM, "trinity.ImageIO.PixelFormat" ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "g", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "r", be.READWRITE | be.PERSIST ]
  ]
})(Tr2TexturePipelineStepCompress);
