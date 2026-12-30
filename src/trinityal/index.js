// Carbon's abstraction layer, laid out as Carbon lays it out.
//
// Carbon's tree has `trinity/` and `trinityal/` as SIBLINGS - namespace
// `TrinityALImpl`, target `TrinityAL_stub` - with the interface at the root and
// one directory per backend (`stub/`, `dx11/`, `dx12/`, `metal/`). This mirrors
// that: shared types here, `stub/` for the headless backend Carbon ships, and
// `webgpu/` for ours.
//
// IT USED TO BE SPLIT ACROSS TWO TREES, NEITHER NAMED AFTER IT: the resource
// family under `trinity/core/al`, the render-context stub under
// `trinity/core/context`, and the WebGPU backend under `engine/`. That last
// name is why "the engine does device work" was read as a PACKAGE rather than
// as this layer - which produced the render-intent queue, four executor
// classes, and around sixty "device work this package does not do" comments,
// all since removed. The directory is named after the thing now.
export * from "./ALResult.js";
// Tr2BitmapDimensions is Carbon's AL alias of ImageIO::BitmapDimensions
// (Tr2RenderContextEnum.h:435); the class lives in @carbonenginejs/resources/imageio.
export { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
export * from "./BcDecompress.js";
export * from "./Tr2BufferAL/index.js";
export * from "./Tr2ConstantBufferAL/index.js";
export * from "./Tr2SamplerStateAL/index.js";
export * from "./Tr2FenceAL/index.js";
export * from "./Tr2VertexLayoutAL/index.js";
export * from "./Tr2ShaderAL/index.js";
export * from "./Tr2ShaderProgramAL/index.js";
export * from "./Tr2SwapChainAL/index.js";
export * from "./Tr2GpuTimerAL/index.js";
export * from "./upscaling/upscalingAL.js";
export { Tr2UpscalingContextAL } from "./upscaling/Tr2UpscalingContextAL.js";
export { Tr2UpscalingTechniqueAL } from "./upscaling/Tr2UpscalingTechniqueAL.js";
export { CjsRenderScaleUpscalingContext } from "./upscaling/CjsRenderScaleUpscalingContext.js";
export { CjsRenderScaleUpscalingTechnique } from "./upscaling/CjsRenderScaleUpscalingTechnique.js";
export * from "./Tr2OcclusionQueryAL/index.js";
export * from "./Tr2PipelineStatsQueryAL/index.js";
export * from "./Tr2TextureAL/index.js";
export * from "./Tr2ReadbackAL/index.js";
export * from "./Tr2DeviceResourceAL/index.js";
export * from "./Tr2DrawUPHelper.js";
export * from "./Tr2GpuRegion.js";
export * from "./Tr2MemoryCounterAL.js";
export * from "./Tr2LockGuard.js";
export * from "./Tr2HalHelperStructures/index.js";
export * from "./Tr2RenderPassAL/index.js";
export * from "./Tr2RegisterMapAL/index.js";
export * from "./ITr2RenderContextEvents.js";
export * from "./Tr2RenderContextAL.js";
export * from "./renderContextAL.js";
export * from "./vertexLayoutMatch.js";
export * from "./stub/index.js";

export * from "./Tr2DisplayModeInfo.js";
export * from "./Tr2PresentParametersAL.js";
