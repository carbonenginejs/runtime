// Source: trinity/trinity/RenderJob/TriStepRenderFps.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A step that averages the frame rate over a quarter second and reports it as text with a threshold colour. */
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

  /**
   * m_averageFPS - the last computed average, held between recalculations.
   *
   * @carbon
   */
  averageFPS = 0;

  /**
   * m_averageMSPerFrame - the same average expressed as milliseconds.
   *
   * @carbon
   */
  averageMSPerFrame = 1;

  /** @carbon */
  _sumFPSValues = 0;

  /** m_FPSValuesCount (int) @carbon */
  _fpsValuesCount = 0;

  /** m_nextFPSCalculationTime (double) @carbon */
  _nextCalculationTime = 0;

  // Carbon TriStepRenderFps.cpp:84-150. Every frame contributes one sample;
  // the average is only RECOMPUTED every quarter second, and the value in
  // between is the previous average, so the display does not flicker.
  //
  // Carbon reads the frame rate and the clock from its OS layer and draws the
  // text through the debug renderer. Neither is Trinity's: the sample and the
  // time come in as arguments and the caller draws the text, so what remains
  // here is the averaging and the colour choice, which is the part with a
  // right answer.
  //
  // The zero guard matters: Carbon reports zero milliseconds rather than
  // dividing by an average below 1e-5.

  /**
   * Adds one frame-rate sample and recomputes the average when the quarter
   * second has elapsed; returns the average currently being displayed.
   *
   * @adapted Carbon samples its OS layer for the frame rate and clock and draws through the
   *   debug renderer; both are host concerns, so the sample and time are supplied and the text
   *   is the caller's.
   * @param {number} framesPerSecond The frame rate of the current frame.
   * @param {number} nowSeconds The current time in seconds.
   * @returns {number} The average frame rate currently displayed.
   */
  Sample(framesPerSecond, nowSeconds)
  {
    this._fpsValuesCount += 1;
    this._sumFPSValues += Number(framesPerSecond) || 0;

    if (nowSeconds >= this._nextCalculationTime)
    {
      this._nextCalculationTime = nowSeconds + TriStepRenderFps.CALCULATION_INTERVAL;
      this.averageFPS = this._sumFPSValues / this._fpsValuesCount;
      this.averageMSPerFrame = this.averageFPS < 1e-5 ? 0 : 1 / this.averageFPS * 1000;
      this._sumFPSValues = 0;
      this._fpsValuesCount = 0;
    }

    return this.averageFPS;
  }

  /**
   * The text colour for the current average: green above sixty, orange down to
   * thirty, red below that.
   *
   * @implemented
   * @returns {number} One of TriStepRenderFps.Color, as a packed 32-bit value.
   */
  GetTextColor()
  {
    if (this.averageFPS > 59.9) return TriStepRenderFps.Color.GOOD;
    if (this.averageFPS > 29.5) return TriStepRenderFps.Color.FAIR;
    return TriStepRenderFps.Color.POOR;
  }

  /**
   * The screen rectangle the text occupies within a viewport, inset by the
   * configured display offsets.
   *
   * @implemented
   * @param {object} viewport The viewport the text is placed in; its x, y, width and height are read.
   * @param {object} out Receives left, top, right and bottom.
   * @returns {object} out.
   */
  GetDisplayRect(viewport, out)
  {
    const x = viewport.x;
    const y = viewport.y;

    out.left = x + this.displayX;
    out.top = y + this.displayY;
    out.right = x + viewport.width - this.displayX;
    out.bottom = y + viewport.height - this.displayY;
    return out;
  }

  /** Carbon's fixed recalculation interval, in seconds. */
  static CALCULATION_INTERVAL = 0.25;

  /** Carbon's frame-rate threshold colours, as packed ARGB. */
  static Color = Object.freeze({
    GOOD: 0xff00ff00,
    FAIR: 0xffff9900,
    POOR: 0xffff0000
  });

}
