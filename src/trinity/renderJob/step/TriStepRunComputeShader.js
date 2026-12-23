// Source: trinity/trinity/RenderJob/TriStepRunComputeShader.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** A render step that dispatches a compute shader over its configured group dimensions. */
@be.define({
  notOwned: [
    "effect"
  ],
  name: "TriStepRunComputeShader",
  // TriStepRunComputeShader.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "effect", be.READWRITE ],
    [ be.ATTR, "groupDimX", be.READWRITE ],
    [ be.ATTR, "groupDimY", be.READWRITE ],
    [ be.ATTR, "groupDimZ", be.READWRITE ],
    [ be.ATTR, "indirectionBuffer", be.READWRITE ],
    [ be.ATTR, "offsetForArgs", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 4 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRunComputeShader extends TriRenderStep
{

  /** m_groupDimX (unsigned) [READWRITE] */
  @type.uint32
  groupDimX = 1;

  /** m_groupDimY (unsigned) [READWRITE] */
  @type.uint32
  groupDimY = 1;

  /** m_groupDimZ (unsigned) [READWRITE] */
  @type.uint32
  groupDimZ = 1;

  /** m_effect (Tr2MaterialPtr) [READWRITE] */
  @type.object.ref("Tr2Material")
  effect = null;

  /** m_indirectionBuffer (ITr2GpuBufferPtr) [READWRITE] */
  @type.object.ref("ITr2GpuBuffer")
  indirectionBuffer = null;

  /** m_offsetForArgs (uint32_t) [READWRITE] */
  @type.uint32
  offsetForArgs = 0;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {Tr2Material|null} [effect] The compute effect to dispatch.
   * @param {number} [groupDimX] The thread-group count along X.
   * @param {number} [groupDimY] The thread-group count along Y.
   * @param {number} [groupDimZ] The thread-group count along Z.
   */
  __init__(effect = null, groupDimX = 1, groupDimY = 1, groupDimZ = 1)
  {
    this.effect = effect;
    this.groupDimX = Number(groupDimX) >>> 0;
    this.groupDimY = Number(groupDimY) >>> 0;
    this.groupDimZ = Number(groupDimZ) >>> 0;
  }

  /**
   * Carbon Execute (TriStepRunComputeShader.cpp:37-55): dispatches through
   * Tr2Renderer, indirectly from the provider's buffer when one is bound.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the dispatch runs through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriStepRunComputeShader::Execute");
    if (this.indirectionBuffer)
    {
      const buffer = this.indirectionBuffer.GetGpuBuffer(0);
      if (buffer)
      {
        Tr2Renderer.runComputeShaderIndirect(this.effect, buffer, this.offsetForArgs, renderContext);
      }
    }
    else
    {
      Tr2Renderer.runComputeShader(this.effect, this.groupDimX, this.groupDimY, this.groupDimZ, renderContext);
    }
    TelemetryZone.end(zone);
    return TriRenderStep.Result.RS_OK;
  }

}
