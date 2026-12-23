// Source: trinity/trinity/RenderJob/TriStepResolve.h
// Source: trinity/trinity/RenderJob/TriStepResolve.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";
import { Failed } from "#trinityal";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


/**
 * Step that resolves one render target into another, optionally regenerating the
 * destination's mip chain afterwards.
 */
@be.define({
  notOwned: [
    "source",
    "destination"
  ],
  name: "TriStepResolve",
  // TriStepResolve.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "source", be.READWRITE ],
    [ be.ATTR, "destination", be.READWRITE ],
    [ be.ATTR, "generateMipmap", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 2 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepResolve extends TriRenderStep
{
  /** m_generateMipmap (bool) [READWRITE] */
  @type.boolean
  generateMipmap = false;

  /** m_source (Tr2RenderTargetPtr) [READWRITE] */
  @type.object.ref("Tr2RenderTarget")
  source = null;

  /** m_destination (Tr2RenderTargetPtr) [READWRITE] */
  @type.object.ref("Tr2RenderTarget")
  destination = null;

  /**
   * Stores the resolve operands in Carbon's destination-first argument order.
   *
   * @adapted
   * @param {Tr2RenderTarget|null} [destination] The render target resolved into.
   * @param {Tr2RenderTarget|null} [source] The render target resolved from.
   */
  __init__(destination = null, source = null)
  {
    this.destination = destination ?? null;
    this.source = source ?? null;
  }

  /**
   * Carbon Execute (TriStepResolve.cpp:13-33): resolve the source's texture
   * into the destination's and, when asked, regenerate the destination's mips.
   * Missing or invalid operands are a no-op; a failed resolve is RS_FAILED.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the resolve runs through.
   * @returns {number} RS_FAILED when the resolve fails, otherwise RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriStepResolve::Execute");
    try
    {
      if (!this.source || !this.destination || !this.source.IsValid() || !this.destination.IsValid())
      {
        return TriRenderJob.StepResult.RS_OK;
      }
      if (Failed(this.source.GetRenderTarget().Resolve(this.destination.GetRenderTarget(), renderContext)))
      {
        return TriRenderJob.StepResult.RS_FAILED;
      }
      if (this.generateMipmap) this.destination.GetRenderTarget().GenerateMipMaps(renderContext);
      return TriRenderJob.StepResult.RS_OK;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }
}
