import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
import { ITr2Scene } from "../../../trinity/core/ITr2Scene.js";
// Source: trinity/trinity/Wod/WodBakingScene.h
// Source: trinity/trinity/Wod/WodBakingScene.cpp
// Source: trinity/trinity/Wod/WodBakingScene_Blue.cpp
// CarbonEngineJS maintained source.
import { type } from "#schema";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";

/** Visualizer methods of m_visualizeMethod: Carbon's VisualizeMethod (Tr2InteriorVisualization.h:9), shared with the interior scene. */
const VisualizeMethod = Object.freeze({
    VM_NONE: 0,
    VM_WHITE: 1,
    VM_OBJECT_NORMAL: 2,
    VM_TANGENT: 3,
    VM_BITANGENT: 4,
    VM_TEXCOORD0: 5,
    VM_TEXCOORD1: 6,
    VM_TEXELDENSITY0: 7,
    VM_NORMALMAP: 8,
    VM_DIFFUSEMAP: 9,
    VM_SPECULARMAP: 10,
    VM_OVERDRAW: 11,
    VM_EN_ONLY: 12,
    VM_DEPTH: 13,
    VM_ALL_LIGHTING: 14,
    VM_LIGHT_PRE_PASS_NORMALS: 15,
    VM_LIGHT_PRE_PASS_DEPTH: 16,
    VM_LIGHT_PRE_PASS_WORLD_POSITION: 17,
    VM_LIGHT_PRE_PASS_LIGHTING: 18,
    VM_LIGHT_PRE_PASS_LIGHT_OVERDRAW: 19,
    VM_LIGHT_PRE_PASS_DIFFUSE_LIGHTING: 20,
    VM_LIGHT_PRE_PASS_SPECULAR_LIGHTING: 21,
    VM_OCCLUSION: 22,
    VM_COUNT: 23,
  });

// VisualizerChooser (trinity/trinity/Wod/WodBakingScene_Blue.cpp:9) is file-local to Carbon's WodBakingScene and not registered there; its labels differ from the interior scene's.
blueEnums.Create("trinity.WodBakingScene.VisualizerChooser", VisualizeMethod, {
  chooser: [
    { name: "None", value: VisualizeMethod.VM_NONE, description: "No visualizer - use normal rendering" },
    { name: "White", value: VisualizeMethod.VM_WHITE, description: "Pixel shader returns white (useful to verify that something is output)" },
    { name: "Object normal", value: VisualizeMethod.VM_OBJECT_NORMAL, description: "Normal from vertices" },
    { name: "Tangent", value: VisualizeMethod.VM_TANGENT, description: "Tangent from vertices" },
    { name: "Bitangent", value: VisualizeMethod.VM_BITANGENT, description: "Bitangent from vertices" },
    { name: "TexCoord0", value: VisualizeMethod.VM_TEXCOORD0, description: "Texture coordinate 0" },
    { name: "TexCoord1", value: VisualizeMethod.VM_TEXCOORD1, description: "Texture coordinate 0" },
    { name: "TexelDensity0", value: VisualizeMethod.VM_TEXELDENSITY0, description: "Density of texels mapped through texture coordinate 0" },
    { name: "Normal map", value: VisualizeMethod.VM_NORMALMAP, description: "Tangent space normal from map" },
    { name: "Diffuse map", value: VisualizeMethod.VM_DIFFUSEMAP, description: "Diffuse map" },
    { name: "Specular map", value: VisualizeMethod.VM_SPECULARMAP, description: "Specular map" },
    { name: "Overdraw", value: VisualizeMethod.VM_OVERDRAW, description: "See the overdraw of the scene" },
    { name: "Enlighten only", value: VisualizeMethod.VM_EN_ONLY, description: "Enlighten only)" },
    { name: "Depth", value: VisualizeMethod.VM_DEPTH, description: "See the depth buffer of the scene" }
  ]
});

/**
 * Baking-scene record pairing a skinned avatar with a diagnostic visualization
 * mode. Native Carbon uses this scene to render the avatar through managed
 * skinned-object batches; the JS rendering implementation remains deferred.
 *
 * @adapted No _Destructor is needed yet: JS acquires neither the native opaque batch accumulator (WodBakingScene.cpp:70-81) nor the by-value VS/PS buffers (WodBakingScene.h:33). Implement their release when the deferred render path acquires them.
 */
@be.define({
  name: "WodBakingScene",
  // WodBakingScene.h:13: the C++ base list, in Carbon's order.
  inherit: [ ITr2Scene ],
  // WodBakingScene_Blue.cpp:61-67, in Carbon's order.
  interfaces: [ ITr2Scene ],
  members: [
    [ be.ATTR_CHOOSER, "visualizeMethod", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.WodBakingScene.VisualizerChooser" ],
    [ be.ATTR, "Avatar", be.READWRITE ]
  ]
})
export class WodBakingScene extends IRoot
{

  /**
   * m_visualizeMethod (VisualizeMethod - enum VisualizeMethod) [READWRITE, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Wod/WodBakingScene_Blue.cpp:65); chooser VisualizerChooser (trinity/trinity/Wod/WodBakingScene_Blue.cpp:9).
   */
  @type.int32
  @type.enum("trinity.WodBakingScene.VisualizerChooser")
  visualizeMethod = 0;

  /** m_skinnedObject (Tr2SkinnedObjectPtr) [READWRITE] */
  @type.object.ref("Tr2SkinnedObject")
  Avatar = null;

  static VisualizeMethod = VisualizeMethod;

  /**
   * Engine-owned native render pass for baking the selected avatar.
   *
   * Adapted: Requires a Tr2RenderContext, effect-state manager, constant buffers, and GPU
   * batch rendering owned by an engine adapter.
   *
   * @notImplemented
   * @carbon
   */

  Render()
  {
    throw new Error("WodBakingScene.Render is engine-owned and not implemented in CarbonEngineJS.");
  }

  /**
   * Engine-owned diagnostic visualization hook.
   *
   * Adapted: Carbon leaves this hook empty; the JavaScript hook throws its explicit
   * unimplemented error instead.
   *
   * @notImplemented
   * @carbon
   */

  RenderDebugInfo()
  {
    throw new Error("WodBakingScene.RenderDebugInfo is engine-owned and not implemented in CarbonEngineJS.");
  }

  /**
   * Native update hook that advances the owned skinned object before baking.
   *
   * Adapted: The native method calls PrePhysicsUpdate and PostPhysicsUpdate on the skinned
   * object; frame ownership stays with the outer runtime adapter.
   *
   * @notImplemented
   * @carbon
   */

  Update()
  {
    throw new Error("WodBakingScene.Update is engine-owned and not implemented in CarbonEngineJS.");
  }

}
