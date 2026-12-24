// Source: trinity/trinity/RenderJob/TriStepRenderLineGraph.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { BlueScriptCallback, BlueList } from "#blue";
import { Tr2LineGraph } from "../../core/line/Tr2LineGraph.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TriDebugFontStyle } from "../../core/TriDebugTextRenderer.js";
import { color } from "#math/color";
import { vec4 } from "#math/vec4";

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
    [ be.ATTR, "scaleChangeCallback", be.READWRITE ]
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
   * Updates the graphs' scale under autoScale, renders each graph at it, and under showLegend prints each graph's name
   * in its colour down the left edge and five scale labels up the right edge (TriStepRenderLineGraph.cpp:50-148).
   * The scale-change callback is called directly, as Carbon calls its Blue callback (cpp:98-106).
   *
   * @adapted the scale update runs in double arithmetic, where Carbon's is float.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context to draw through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const lineGraphs = this.lineGraphs;
    if (this.autoScale)
    {
      let maxValue = 0;
      for (let i = 0; i < lineGraphs.length; i++)
      {
        const graph = lineGraphs[i];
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

    let y = 0;
    for (let i = 0; i < lineGraphs.length; i++)
    {
      const graph = lineGraphs[i];
      graph.Render(this.scale, renderContext);

      y += 10;
    }

    if (this.showLegend)
    {
      let x = 2;
      y = 0;
      for (let i = 0; i < lineGraphs.length; i++)
      {
        const graph = lineGraphs[i];
        const graphColor = color.toARGB(graph.GetColor(TriStepRenderLineGraph.scratch.vec4_0));
        Tr2Renderer.printfImmediate__XY(renderContext, x, y, (graphColor | 0xff000000) >>> 0, TriDebugFontStyle.TRI_DFS_LEFT, graph.GetName());

        y += 10;
      }

      const viewport = renderContext.GetViewport();

      const kNumLabels = 5;
      x = ((viewport.width >>> 0) - 20) | 0;
      const step = Math.trunc((((viewport.height >>> 0) - 10) >>> 0) / (kNumLabels - 1)) | 0;
      y = ((viewport.height >>> 0) - 10) | 0;
      let label = 0;
      const labelStep = 1 / (kNumLabels - 1);
      for (let i = 0; i < kNumLabels; ++i)
      {
        const labelValue = label / this.scale * this.legendScale + 0.5;
        const intLabelValue = Math.trunc(labelValue);
        Tr2Renderer.printfImmediate__XY(renderContext, x, y, 0xffffffff, TriDebugFontStyle.TRI_DFS_RIGHT, "%d", intLabelValue);
        label += labelStep;
        y -= step;
      }
    }

    return TriRenderStep.Result.RS_OK;
  }

  /** Execute's colour of the graph whose name it prints. */
  static scratch = { vec4_0: vec4.create() };

}
