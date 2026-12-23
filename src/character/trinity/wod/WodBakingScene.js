import { exposure as be } from "#be";
import { ITr2Scene } from "../../../trinity/core/ITr2Scene.js";
// Source: trinity/trinity/Wod/WodBakingScene.h
// Source: trinity/trinity/Wod/WodBakingScene.cpp
// Source: trinity/trinity/Wod/WodBakingScene_Blue.cpp
// CarbonEngineJS maintained source.
import { type } from "#schema";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";
import { blue } from "#blue";
import { VisualizeMethod } from "../../generated/interior/enums.js";


// VisualizerChooser (trinity/trinity/Wod/WodBakingScene_Blue.cpp:9) is file-local to Carbon's WodBakingScene and not registered there; its labels differ from the interior scene's. It is its own chooser over the one VisualizeMethod, as Carbon's VarChooser is per member.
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
export class WodBakingScene extends ITr2Scene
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

  /** Carbon's `VisualizeMethod` (Interior/Tr2InteriorVisualization.h:7), the values of `visualizeMethod`. */
  static VisualizeMethod = VisualizeMethod;

  /**
   * Carbon constructor (WodBakingScene.cpp:70-76); its batch accumulator is not acquired (see the class note).
   * @adapted Adds itself to Blue's scene list, which Carbon lacks: its reference count keeps a scene's content alive.
   */
  constructor()
  {
    super();
    blue.scenes.Add(this);
  }

  /**
   * Leaves Blue's scene list, which Carbon lacks.
   * @param {object} [options] What Destruct was given.
   */
  OnDestruct(options)
  {
    blue.scenes.Remove(this);
  }

  /**
   * Native render pass for baking the selected avatar.
   *
   * @notImplemented not yet ported: Carbon collects the skinned object's opaque batches and draws them through the render context's effect-state manager (WodBakingScene.cpp:83-125).
   * @carbon
   */
  Render()
  {
    throw new Error("WodBakingScene.Render is engine-owned and not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon RenderDebugInfo (WodBakingScene.cpp:127-129): draws nothing.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The active render context; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderContext)
  {
  }

  /**
   * Carbon Update (WodBakingScene.cpp:131-138): advances the avatar at the sim time, PrePhysicsUpdate then
   * PostPhysicsUpdate with no cloth scene.
   *
   * @implemented
   * @param {number} realTime Wall-clock Blue time in ticks; unused, as in Carbon.
   * @param {number} simTime Sim-clock Blue time in ticks.
   * @returns {void}
   * @carbon
   */
  Update(realTime, simTime)
  {
    if (this.Avatar)
    {
      this.Avatar.PrePhysicsUpdate(simTime);
      this.Avatar.PostPhysicsUpdate(simTime, null);
    }
  }

}
