// Source: trinity/trinity/RenderJob/TriStepRenderFps.h
// Source: trinity/trinity/RenderJob/TriStepRenderFps.cpp
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { blue, CcpTime } from "#blue";
import { formatMessage } from "#logging";
import { g_ccpStatistics_vertexCount } from "#trinityal";
import { CcpStatistics } from "../../../global/statistics/CcpStatistics.js";
import { TriRenderStep } from "./TriRenderStep.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { TriDebugFont, TriDebugFontStyle } from "../../core/TriDebugTextRenderer.js";
import { GetEffectPathDefaults } from "../../shader/effectPath.js";

/**
 * A step that prints the frame statistics in a corner of the viewport: the build, the display resolution, the frame
 * number, the frame rate averaged over a quarter second with its milliseconds, the draw calls and the vertex count.
 * The text is green above sixty frames a second, orange above thirty and red below.
 */
@be.define({
  name: "TriStepRenderFps",
  // TriStepRenderFps.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepRenderFps_Blue.cpp:12-47, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "displayX", be.READWRITE ],
    [ be.ATTR, "displayY", be.READWRITE ],
    [ be.ATTR, "alignRight", be.READWRITE ],
    [ be.ATTR, "alignBottom", be.READWRITE ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderFps extends TriRenderStep
{

  /** m_alignBottom (bool) [READWRITE] */
  @type.boolean
  alignBottom = true;

  /** m_alignRight (bool) [READWRITE] */
  @type.boolean
  alignRight = true;

  /** m_displayX (int) [READWRITE] */
  @type.int32
  displayX = 0;

  /** m_displayY (int) [READWRITE] */
  @type.int32
  displayY = 0;

  /** m_sumFPSValues (double): the frame rates collected for the next average. @carbon */
  _sumFPSValues = 0;

  /** m_FPSValuesCount (int): how many are collected. @carbon */
  _FPSValuesCount = 0;

  /** m_nextFPSCalculationTime (double): when the next average is taken, in seconds. @carbon */
  _nextFPSCalculationTime = 0;

  /** m_dpCount (CcpStaticStatisticsEntry*): the AL's draw-call counter, or null when it is not registered. @carbon */
  _dpCount = null;

  /** m_averageFPS (double): the frame rate shown. @carbon */
  _averageFPS = 0;

  /** m_averageMSPerFrame (double): the same average as milliseconds a frame. @carbon */
  _averageMSPerFrame = 1;

  /**
   * Carbon's constructor (TriStepRenderFps.cpp:56-76): finds the AL's draw-call counter among the statistics.
   */
  constructor()
  {
    super();
    this._dpCount = CcpStatistics.GetEntryArray().find(entry => entry.GetName() === "Trinity/AL/sceneDrawcallCount") ?? null;
  }

  /**
   * Carbon Execute (TriStepRenderFps.cpp:83-288). Each frame adds BeOS's frame rate to the running sum; every quarter
   * second the sum becomes the average shown, and its milliseconds (zero below 1e-5 frames a second). The text goes
   * through Tr2Renderer's debug text at once, in the viewport inset by displayX and displayY, aligned right and bottom
   * as set.
   *
   * Carbon's build lines come from compile-time macros a script does not have: Build Date and Build Time print
   * empty, Flavor prints the release build's name, and Platform the effect platform name, which is the
   * TRINITY_PLATFORM_NAME substitute. Only the no-upscaler branch is ported, as no backend has an upscaler (each
   * GetUpscalingInfo answers NONE), and the Rosetta and Wine lines are left out as neither applies in a browser.
   *
   * @adapted the build lines come from compile-time macros, and no backend has an upscaler.
   * @param {number} realTime The frame's real time, in ticks.
   * @param {number} simTime The frame's simulation time, in ticks.
   * @param {Tr2RenderContext} renderContext The context to draw through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(realTime, simTime, renderContext)
  {
    const fpsCalculationTime = 0.25;

    const vp = renderContext.GetEffectStateManager().GetViewport();
    const screenFPSPos = {
      left: vp.x + this.displayX,
      top: vp.y + this.displayY,
      right: vp.x + vp.width - this.displayX,
      bottom: vp.y + vp.height - this.displayY
    };

    const beOSInfo = blue.os.GetInfo();
    const nowTime = CcpTime.timeAsDouble(beOSInfo.realTime);

    this._FPSValuesCount += 1;
    this._sumFPSValues += beOSInfo.fps;

    if (nowTime >= this._nextFPSCalculationTime)
    {
      this._nextFPSCalculationTime = nowTime + fpsCalculationTime;

      this._averageFPS = this._sumFPSValues / this._FPSValuesCount;
      this._averageMSPerFrame = this._averageFPS < 1e-5 ? 0 : 1 / this._averageFPS * 1000;

      this._sumFPSValues = 0;
      this._FPSValuesCount = 0;
    }

    let textColor;
    if (this._averageFPS > 59.9)
    {
      textColor = 0xff00ff00;
    }
    else if (this._averageFPS > 29.5)
    {
      textColor = 0xffff9900;
    }
    else
    {
      textColor = 0xffff0000;
    }

    const dpCount = this._dpCount ? Math.trunc(this._dpCount.GetValue()) : 0;
    const vertCount = Math.trunc(g_ccpStatistics_vertexCount.GetValue());

    const { width, height } = Tr2RenderContext_GetMainThreadRenderContext().GetRenderTargetSize();
    const displayResolution = `${width}x${height}`;

    const fpsCounterBuffer = formatMessage("%11.2f", [ this._averageFPS ]);

    // No backend has an upscaler, so this is the technique NONE branch's empty text (cpp:232-235).
    const upscalingBuffer = "";

    const str =
      " Build Date: %11s\n" +
      " Build Time: %11s\n" +
      "   Platform: %11s\n" +
      "     Flavor: %11s\n" +
      "%s" + // This is upscaling information
      "Display Res: %11s\n" +
      "      Frame: %11.0lld\n" +
      "        FPS: %11s\n" +
      "         MS: %11.2f\n" +
      " Draw Calls: %11.0d\n" +
      " Vert Count: %11.0d";

    const fpsBuffer = formatMessage(str, [
      "",
      "",
      GetEffectPathDefaults().platformName,
      "release",
      upscalingBuffer,
      displayResolution,
      Tr2Renderer.GetCurrentFrameCounter(),
      fpsCounterBuffer,
      this._averageMSPerFrame,
      dpCount,
      vertCount
    ]);

    let flags = 0;
    if (this.alignRight)
    {
      flags |= TriDebugFontStyle.TRI_DFS_RIGHT;
    }
    if (this.alignBottom)
    {
      flags |= TriDebugFontStyle.TRI_DFS_BOTTOM;
    }

    Tr2Renderer.printfImmediate__Rect(renderContext, TriDebugFont.TRI_DBG_FONT_LARGE, screenFPSPos, flags, textColor, fpsBuffer);

    return TriRenderStep.RS_OK;
  }

}
