// Source: trinity/trinity/RenderJob/TriStepRenderLineGraph.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { BlueScriptCallback, BlueList } from "#blue";
import { Tr2LineGraph } from "../../core/line/Tr2LineGraph.js";

/** A render step that draws a set of line graphs with a shared scale and legend. */
@be.define({
  name: "TriStepRenderLineGraph",
  // TriStepRenderLineGraph.h:13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "lineGraphs", be.READ ],
    [ be.ATTR, "autoScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "showLegend", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxLegend", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "legendScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaleChangeCallback", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 4 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderLineGraph extends TriRenderStep
{

  /** m_lineGraphs (PTr2LineGraphVector) [READ] */
  @type.list("Tr2LineGraph")
  lineGraphs = new BlueList();

  /** m_scale (float) [READWRITE, PERSIST] */
  @type.float32
  scale = 1;

  /** m_legendScale (float) [READWRITE, PERSIST] */
  @type.float32
  legendScale = 1;

  /** m_autoScale (bool) [READWRITE, PERSIST] */
  @type.boolean
  autoScale = true;

  /** m_showLegend (bool) [READWRITE, PERSIST] */
  @type.boolean
  showLegend = true;

  /** m_maxLegend (float) [READWRITE, PERSIST] */
  @type.float32
  maxLegend = 1000000000000;

  /**
   * Carbon's m_scaleChangeCallback storage: a BlueScriptCallback, or null.
   *
   * @carbon
   */
  _scaleChangeCallback = null;

  /**
   * m_scaleChangeCallback (BlueScriptCallback) [READWRITE]: the stored script callback, or null.
   *
   * @returns {BlueScriptCallback|null} The callback, or null.
   */
  @type.scriptCallback
  get scaleChangeCallback()
  {
    return this._scaleChangeCallback;
  }

  /**
   * Stores a function (wrapped) or a BlueScriptCallback (BlueScriptCallback.from).
   *
   * @param {Function|BlueScriptCallback|null} value The callback called when Execute changes the scale.
   */
  set scaleChangeCallback(value)
  {
    this._scaleChangeCallback = BlueScriptCallback.from(value);
  }

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {Tr2LineGraph[]} [graphs] The line graphs added to the step.
   * @param {number} [legendScale] The legend scale; omitted keeps the current one.
   * @param {number} [scale] The graph scale; omitted keeps the current one.
   * @param {boolean} [autoScale] Whether Execute derives the scale from the graphs; omitted keeps the current setting.
   */
  __init__(graphs = [], legendScale = undefined, scale = undefined, autoScale = undefined)
  {
    this.lineGraphs.push(...graphs);
    if (legendScale !== undefined) this.legendScale = Number(legendScale);
    if (scale !== undefined) this.scale = Number(scale);
    if (autoScale !== undefined) this.autoScale = !!autoScale;
  }

  /**
   * Updates the graphs' scale, as Carbon does, then refuses: drawing them is
   * not ported (it needs Tr2Renderer::PrintfImmediate and fonts). Carbon
   * TriStepRenderLineGraph.cpp:98-106 calls a present Blue callback directly.
   * Adapted: A supplied JavaScript function is also accepted as a callback.
   *
   * @notImplemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    if (this.autoScale)
    {
      let maxValue = 0;
      for (const graph of this.lineGraphs)
      {
        const value = graph.GetMaxValue();
        if (value > maxValue) maxValue = value;
      }
      if (!maxValue) maxValue = 1;
      maxValue *= 1.1;
      if (maxValue > 1)
      {
        maxValue = Math.ceil(maxValue / 10) * 10;
      }
      else
      {
        maxValue = 1 / maxValue / 10;
        if (maxValue > 1) maxValue = Math.floor(maxValue);
        maxValue = 1 / (maxValue * 10);
      }
      if (maxValue * this.legendScale > this.maxLegend) maxValue = this.maxLegend / this.legendScale;
      const nextScale = 1 / maxValue;
      if (nextScale !== this.scale)
      {
        this.scale = nextScale;
        if (this.scaleChangeCallback) this.scaleChangeCallback.CallVoid();
      }
    }
    throw new Error("TriStepRenderLineGraph.Execute is not ported yet; drawing the graphs needs Tr2Renderer::PrintfImmediate and fonts.");
  }

}
