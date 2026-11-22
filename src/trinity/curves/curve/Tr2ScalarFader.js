import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Curves/Fader/Tr2ScalarFader.h
// Source: trinity/trinity/Curves/Fader/Tr2ScalarFader.cpp
import { num } from "#math/num";
import { type } from "#schema";


const TRI_PI = Math.PI;

/**
 * Scalar fade envelope that ramps linearly between 0 and 1 over an authored fade
 * length, and also exposes a separate non-linear kick-in pulse that runs once
 * per fade-in.
 */
@be.define({
  name: "Tr2ScalarFader",
  // Tr2ScalarFader.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2ScalarFader_Blue.cpp:10-15, in Carbon's order.
  members: [
    [ be.ATTR, "value", be.READWRITE ],
    [ be.ATTR, "fading", be.READWRITE ],
    [ be.ATTR, "fadeTime", be.READ ]
  ]
})
export class Tr2ScalarFader extends IRoot
{
  /**
   * Current dimensionless linear fade envelope value; Update clamps active fading to the range 0
   * to 1.
   * @type {number}
   */
  @type.float32
  value = 0;

  /**
   * Signed rate of change in envelope units per second; zero stops the linear fade.
   * @type {number}
   */
  @type.float32
  fading = 0;

  /**
   * Elapsed kick-in time in seconds; negative means inactive. Starting a fade-in resets it to
   * zero.
   * @type {number}
   */
  @type.float32
  fadeTime = -1;

  /**
   * Duration in seconds used by the linear fade rate and kick-in envelope; set by StartFade.
   * @type {number}
   * @carbon
   */
  kickInLength = 3;

  /**
   * Advances the native fade branches using the required EveUpdateContext clock.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext Update context supplying GetDeltaT().
   * @returns {void}
   * @carbon
   */

  Update(updateContext)
  {
    if (this.fading !== 0)
    {
      this.value += this.fading * updateContext.GetDeltaT();
      if (this.value < 0)
      {
        this.value = 0;
        this.fading = 0;
      }
      else if (this.value > 1)
      {
        this.value = 1;
        this.fading = 0;
      }
    }
    if (this.fadeTime >= 0)
    {
      this.fadeTime += updateContext.GetDeltaT();
      if (this.fadeTime > this.kickInLength)
      {
        this.fadeTime = -1;
      }
    }
  }

  /**
   * Starts a fade-in or fade-out over the supplied duration.
   *
   * @implemented
   * @param {boolean} isFadeIn Whether to fade toward one.
   * @param {number} fadeLength Fade duration in seconds.
   * @returns {void}
   * @carbon
   */

  StartFade(isFadeIn, fadeLength)
  {
    this.kickInLength = fadeLength;
    this.fading = isFadeIn ? 1 / this.kickInLength : -1 / this.kickInLength;
    if (isFadeIn)
    {
      this.fadeTime = 0;
    }
  }

  /**
   * Checks whether the fader is inactive and contributes no value.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   */

  IsZero()
  {
    return this.value === 0 && this.fading === 0;
  }

  /**
   * Gets the current linear fade value.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */

  GetFaderValue()
  {
    return this.value;
  }

  /**
   * Checks whether the kick-in envelope is inactive or at its start.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   */

  IsKickInZero()
  {
    return this.fadeTime <= 0;
  }

  /**
   * Gets Carbon's non-linear kick-in envelope value.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */

  GetKickInValue()
  {
    if (this.fadeTime < 0)
    {
      return 0;
    }
    const x = num.clamp(this.fadeTime / this.kickInLength, 0, 1);
    return Math.pow(Math.sin(TRI_PI * Math.pow(x, 0.66)), 3);
  }

}

// Exact native exposure table; no inherited or implicit entries.
