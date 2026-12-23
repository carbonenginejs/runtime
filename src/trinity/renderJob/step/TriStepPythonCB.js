// Source: trinity/trinity/RenderJob/TriStepPythonCB.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { BlueScriptCallback } from "#blue";
import * as CcpLog from "#logging";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** A render step that invokes a host-supplied callback at its point in the job order. */
@be.define({
  name: "TriStepPythonCB",
  // TriStepPythonCB.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepPythonCB_Blue.cpp:11-28, in Carbon's order.
  members: [
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1, "SetCallback" ],
    [ be.METHOD, "SetCallback", be.WRAP ]
  ],
  chainTo: TriRenderStep
})

export class TriStepPythonCB extends TriRenderStep
{

  /**
   * m_callback (BlueScriptCallback)
   *
   * @carbon
   */
  @type.scriptCallback
  callback = null;

  /**
   * Carbon method __init__ -> SetCallback (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @adapted
   * @param {Function|BlueScriptCallback|null} [callback] The callback the step invokes.
   */
  __init__(callback = null)
  {
    this.SetCallback(callback);
  }

  /**
   * Carbon method SetCallback (MAP_METHOD_AND_WRAP): stores the script
   * callback, wrapping a function at the boundary (BlueScriptCallback.from).
   *
   * @adapted
   * @param {Function|BlueScriptCallback|null} callback The callback the step invokes; a function is wrapped.
   */
  SetCallback(callback)
  {
    this.callback = BlueScriptCallback.from(callback);
  }

  /**
   * Carbon `Execute` (TriStepPythonCB.cpp:22-38): invokes the host callback and reports the step complete; a failed
   * callback is logged as an error, as Carbon's `PyFlushError("TriStepPythonCB: Callback failed!")` reports it.
   *
   * @adapted the callback's failure is a thrown error (`BlueScriptCallback.CallVoid`), not a false return, so it is
   *   caught, logged with its stack in place of the Python traceback, and also recorded as a render-context diagnostic.
   * @param {number} _realTime Carbon's realTime; unused.
   * @param {number} _simTime Carbon's simTime; unused.
   * @param {object} renderContext The render context, which records the failure as a diagnostic.
   * @returns {number} `TriRenderStep.Result.RS_OK`, as Carbon's, whether or not the callback failed.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriStepPythonCB::Execute");
    try
    {
      if (this.callback) this.callback.CallVoid();
    }
    catch (error)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s %s", "TriStepPythonCB: Callback failed!", error instanceof Error ? error.stack : error);
      renderContext.AddDiagnostic({ type: "callback-error", step: this, error });
    }
    TelemetryZone.end(zone);
    return TriRenderStep.Result.RS_OK;
  }

}
