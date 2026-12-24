
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2RenderNodeEffect.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { RenderingMode } from "#consts/graphics";
import { Tr2GpuUsage } from "#consts/render-context";
import { GetGlobalGpuResourcePool } from "../../core/Tr2GpuResourcePool/index.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { vec2 } from "#math/vec2";
import { ITr2RenderNode } from "./ITr2RenderNode.js";
import { BlueList } from "#blue";
import "#consts/graphics/trinityEnums";

/** A render-graph node that binds named sources onto an effect and produces its output. */
@be.define({
  name: "Tr2RenderNodeEffect",
  // Tr2RenderNodeEffect.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ ITr2RenderNode ],
  // Tr2RenderNodeEffect_Blue.cpp:30-58, in Carbon's order.
  interfaces: [ ITr2RenderNode ],
  members: [
    [ be.ATTR, "effect", be.READWRITE ],
    [ be.ATTR, "viewport", be.READWRITE ],
    [ be.ATTR_CHOOSER, "renderingMode", be.READWRITE | be.ENUM, "trinity.Tr2EffectStateManager.RenderingMode" ],
    [ be.METHOD, "AddSource", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.ATTR, "inputNodes", be.READ | be.PERSIST ]
  ]
})
export class Tr2RenderNodeEffect extends ITr2RenderNode
{

  /**
   * m_sources (std::vector<Source>, Tr2RenderNodeEffect.h:41): Carbon's grouped source/parameter bindings, one
   * Tr2RenderNodeEffect::Source record (h:25-40) per source.
   *
   * @carbon
   */
  @type.array({ kind: "rawStruct", className: "Tr2RenderNodeEffect::Source" })
  sources = [];

  /**
   * m_renderingMode (Tr2EffectStateManager::RenderingMode - enum RenderingMode) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2RenderNodeEffect_Blue.cpp:43); chooser TriRMChooser (trinity/trinity/Tr2RenderNodeEffect_Blue.cpp:9).
   */
  @type.int32
  @type.enum("trinity.Tr2EffectStateManager.RenderingMode")
  renderingMode = 8;

  /** m_effect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_viewport (TriViewportPtr) [READWRITE] */
  @type.object.ref("TriViewport")
  viewport = null;

  /** m_inputNodes (PITr2RenderNodeVector) [READ, PERSIST] */
  @type.list("ITr2RenderNode")
  inputNodes = new BlueList();

  /**
   * Carbon Tr2RenderNodeEffect::Validate (cpp:15-46).
   *
   * @adapted Tr2BitmapDimensions spans are represented by JavaScript arrays of value
   *   records.
   * @param {object[]} destinationDimensions The dimensions of each destination texture.
   * @param {string[]} outputs The names of the outputs asked for; this node has none, so any name fails.
   * @param {number} realTime Real time in Blue ticks, passed to the sources.
   * @param {number} simTime Simulation time in Blue ticks, passed to the sources.
   * @returns {boolean} False when there is no destination, an output is asked for, the effect is missing or not good,
   *   the viewport is empty or a source fails to validate; otherwise true.
   * @carbon
   */
  Validate(destinationDimensions, outputs, realTime, simTime)
  {
    if (!destinationDimensions.length || outputs.length)
    {
      return false;
    }
    // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
    if (!this.effect || !this.effect.IsGood())
    {
      return false;
    }
    if (this.viewport && (this.viewport.width <= 0 || this.viewport.height <= 0))
    {
      return false;
    }

    const sources = this.sources;
    for (let i = 0; i < sources.length; i++)
    {
      const source = sources[i];
      let dimensions = destinationDimensions[0];
      if (this.viewport)
      {
        dimensions = {
          ...dimensions,
          width: Math.max(0, this.viewport.width),
          height: Math.max(0, this.viewport.height),
          depth: 1
        };
      }
      if (!source.node.Validate([dimensions], source.outputNames, realTime, simTime))
      {
        return false;
      }
    }
    return true;
  }

  /**
   * Carbon method AddSource (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS), Tr2RenderNodeEffect.cpp:117-143.
   *
   * Fix (Tr2RenderNodeEffect.cpp:117-143; Carbon known defect CE-420): Carbon never assigns a parameter's
   * outputIndex, so it keeps its default 0 and Execute (cpp:84) binds a source's first named output to every
   * parameter that names an output of that source; ours gives each parameter its output's place.
   *
   * @adapted fixes CE-420: each parameter's outputIndex is its output's place; answers false for no source and coerces
   *   the names, where Carbon's is void and takes C strings
   * @param {string} name The name of the effect parameter the source feeds.
   * @param {ITr2RenderNode} source The node that supplies the input.
   * @param {string} [outputName] The source's output to read; empty reads the texture the source renders into.
   * @returns {boolean} False when no source is given, otherwise true.
   */
  AddSource(name, source, outputName = "")
  {
    if (!source) return false;
    let entry = this.sources.find(item => item.node === source);
    if (!entry)
    {
      entry = { node: source, params: [], outputNames: [], outputs: [] };
      this.sources.push(entry);
    }
    const normalizedOutput = String(outputName ?? "");
    entry.params.push({ paramName: String(name), outputName: normalizedOutput, outputIndex: 0 });

    entry.outputNames.length = 0;
    entry.outputs.length = 0;
    const params = entry.params;
    for (let i = 0; i < params.length; i++)
    {
      const parameter = params[i];
      if (parameter.outputName)
      {
        // Fix (Tr2RenderNodeEffect.cpp:130-140; Carbon known defect CE-420): Carbon never sets outputIndex.
        let outputIndex = entry.outputNames.indexOf(parameter.outputName);
        if (outputIndex === -1)
        {
          outputIndex = entry.outputNames.length;
          entry.outputNames.push(parameter.outputName);
          entry.outputs.push({ name: parameter.outputName, texture: null });
        }
        parameter.outputIndex = outputIndex;
      }
    }

    this.inputNodes.push(source);
    return true;
  }

  static RenderingMode = RenderingMode;

  /**
   * Renders each source into a temporary texture and binds it, or the source's named outputs, to the effect, then
   * draws the effect into the destinations and unbinds the sources (`Tr2RenderNodeEffect.cpp:51-115`).
   *
   * @adapted JavaScript has no destructors: the temporary textures go back to the pool at the end, where Carbon's
   *   handles return themselves; null stands for the empty Tr2TextureAL.
   * @param {Tr2TextureAL[]} destinations Destination textures.
   * @param {object[]} _outputs Temporary outputs (TempOutput); unused.
   * @param {number} realTime Real time (Be::Time).
   * @param {number} simTime Simulation time (Be::Time).
   * @param {import("../../core/Tr2ProfileTimer.js").Tr2ProfileTimer} rootTimer The root profile timer, handed to the sources.
   * @param {Tr2RenderContext} renderContext Render context.
   * @returns {void}
   * @carbon
   */
  Execute(destinations, _outputs, realTime, simTime, rootTimer, renderContext)
  {
    const tempTextures = [];
    const sources = this.sources;
    for (let i = 0; i < sources.length; i++)
    {
      const source = sources[i];
      const name = "Tr2RenderNodeUnaryEffect_Source_" + tempTextures.length;

      let width = destinations[0].GetWidth();
      let height = destinations[0].GetHeight();
      if (this.viewport)
      {
        width = Math.max(0, this.viewport.width);
        height = Math.max(0, this.viewport.height);
      }

      const sourceTarget = GetGlobalGpuResourcePool().GetTempTexture__WidthHeight(
        name,
        width,
        height,
        destinations[0].GetFormat(),
        Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET);

      source.node.Execute([ sourceTarget.Get() ], source.outputs, realTime, simTime, rootTimer, renderContext);

      const params = source.params;
      for (let j = 0; j < params.length; j++)
      {
        const param = params[j];
        if (!param.outputName)
        {
          this.effect.SetParameter__TextureAL(param.paramName, sourceTarget.Get());
        }
        else
        {
          this.effect.SetParameter__TextureAL(param.paramName, source.outputs[param.outputIndex].texture);
        }
      }
      tempTextures.push(sourceTarget);
    }
    const esm = renderContext.GetEffectStateManager();
    for (let i = 0; i < destinations.length; ++i)
    {
      esm.SetRenderTarget(i, destinations[i]);
    }
    esm.SetDepthStencilBuffer(null);
    esm.SetFullScreenViewport();
    if (this.viewport)
    {
      esm.SetViewport(this.viewport);
    }
    esm.ApplyStandardStates(this.renderingMode);
    Tr2Renderer.DrawTexture__EffectTexCoords(renderContext, this.effect, Tr2RenderNodeEffect.scratch.vec2_0, Tr2RenderNodeEffect.scratch.vec2_1);
    for (let i = 0; i < sources.length; i++)
    {
      const source = sources[i];
      const params = source.params;
      for (let j = 0; j < params.length; j++)
      {
        const param = params[j];
        this.effect.SetParameter__TextureAL(param.paramName, null);
      }
    }
    for (let i = 0; i < sources.length; i++)
    {
      const source = sources[i];
      const outputs = source.outputs;
      for (let j = 0; j < outputs.length; j++)
      {
        const output = outputs[j];
        output.texture = null;
      }
    }
    for (let i = 0; i < tempTextures.length; i++)
    {
      const texture = tempTextures[i];
      GetGlobalGpuResourcePool().Free(texture);
    }
  }

  /** Execute's texture coordinates, Carbon's { 0, 0 } and { 1, 1 } (cpp:100). */
  static scratch = { vec2_0: vec2.fromValues(0, 0), vec2_1: vec2.fromValues(1, 1) };
}
