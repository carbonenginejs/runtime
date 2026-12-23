
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2RenderNodeEffect.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { RenderingMode } from "#consts/graphics";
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

    for (const source of this.sources)
    {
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
   * Bug (Tr2RenderNodeEffect.cpp:117-143; Carbon known defect CE-420) nothing assigns a parameter's outputIndex, so
   * it keeps its default 0 and Execute (cpp:84) binds a source's first named output to every parameter that names
   * an output of that source.
   *
   * @adapted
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
    for (const parameter of entry.params)
    {
      if (parameter.outputName && !entry.outputNames.includes(parameter.outputName))
      {
        entry.outputNames.push(parameter.outputName);
        entry.outputs.push({ name: parameter.outputName, texture: null });
      }
    }

    this.inputNodes.push(source);
    return true;
  }

  static RenderingMode = RenderingMode;

  /**
   * Carbon: Tr2RenderNodeEffect::Execute (trinity/trinity/Tr2RenderNodeEffect.h:20), `void Execute( const Span<const Tr2TextureAL>& destinations, const Span<TempOutput>& outputs, Be::Time realTime, Be::Time simTime, const Tr2ProfileTimer& rootTimer, Tr2RenderContext& renderContext ) override`.
   *
   * @notImplemented not yet ported: for each source takes a temporary texture in the first destination's format, sized
   *   by the viewport or else by that destination, executes the source node into it and sets each of the source's
   *   effect parameters to it or to the source's named output; binds the destinations as render targets with no depth
   *   buffer, sets the full-screen viewport or the node's own, applies the rendering mode's standard states and draws
   *   the effect; then clears those parameters and the sources' output textures
   * @param {Tr2TextureAL[]} destinations Destination textures.
   * @param {object[]} outputs Temporary outputs (TempOutput).
   * @param {number} realTime Real time (Be::Time).
   * @param {number} simTime Simulation time (Be::Time).
   * @param {import("../../core/Tr2ProfileTimer.js").Tr2ProfileTimer} rootTimer The root profile timer, handed to the sources.
   * @param {Tr2RenderContext} renderContext Render context.
   * @throws {Error} Always.
   * @carbon
   */
  Execute(destinations, outputs, realTime, simTime, rootTimer, renderContext)
  {
    throw new Error("Tr2RenderNodeEffect.Execute is not implemented in CarbonEngineJS.");
  }
}
