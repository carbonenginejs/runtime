// Ours: how a playing video's average colour is taken for the lights banners
// and planes derive from it. Carbon averages each decoded frame on the CPU
// (videoplayer/VpxDecoder.cpp:255-272); the browser decodes, so each backend
// takes the average its own way. One enum per backend, so each setting offers
// only its own options. OFF is 0 in both; no other value is shared.
import { blueEnums } from "../../enums/CjsBlueEnumRegistry.js";

/**
 * The WebGL2 backend's video average colour (Tr2PlatformInfo.webgl2LightAveraging).
 */
export const Webgl2LightAveraging = {
  /** No average is taken; the colour stays as it was. */
  OFF: 0,

  /** A small mip of the video texture, read back asynchronously: about 0.6 levels from the exact mean. */
  APPROXIMATION: 1,

  /** The frame's planes through WebCodecs: about 0.2 levels, but with main-thread spikes. Falls back to APPROXIMATION where WebCodecs is missing. */
  WEB_CODEC: 2
};

/**
 * The WebGPU backend's video average colour (Tr2PlatformInfo.webgpuLightAveraging).
 */
export const WebgpuLightAveraging = {
  /** No average is taken; the colour stays as it was. */
  OFF: 0,

  /** An exact compute reduction of the video texture. */
  COMPUTE: 3
};

// Ours, with no Carbon exposure: registered under their own names so a setting can name them (meta.setting `enum`).
blueEnums.Create("Webgl2LightAveraging", Webgl2LightAveraging, {
  members: [
    { name: "OFF", value: Webgl2LightAveraging.OFF, description: "No average is taken; the colour stays as it was." },
    { name: "APPROXIMATION", value: Webgl2LightAveraging.APPROXIMATION, description: "A small mip of the video texture, read back asynchronously: about 0.6 levels from the exact mean." },
    { name: "WEB_CODEC", value: Webgl2LightAveraging.WEB_CODEC, description: "The frame's planes through WebCodecs: about 0.2 levels, but with main-thread spikes. Falls back to APPROXIMATION where WebCodecs is missing." }
  ]
});
blueEnums.Create("WebgpuLightAveraging", WebgpuLightAveraging, {
  members: [
    { name: "OFF", value: WebgpuLightAveraging.OFF, description: "No average is taken; the colour stays as it was." },
    { name: "COMPUTE", value: WebgpuLightAveraging.COMPUTE, description: "An exact compute reduction of the video texture." }
  ]
});
