import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/RenderJob/TriRenderStep.h
// Source: trinity/trinity/RenderJob/TriRenderStep.cpp
import { meta, type } from "#schema";
import { Tr2ProfileTimer } from "../../core/Tr2ProfileTimer.js";


/**
 * Base of every render-job step: an enable flag, a name, and the
 * begin/execute/end contract the owning job drives.
 *
 * @abstract
 */
@be.define({
  name: "TriRenderStep",
  abstract: true,
  // TriRenderStep.h:19-20: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enabled", be.READWRITE ]
  ]
})
export class TriRenderStep extends IRoot
{
  static Result = Object.freeze({
    RS_OK: 0,
    RS_FAILED: 1,
    RS_IN_PROGRESS: 2,
    RS_TERMINATE: 3
  });

  static RS_OK = 0;
  static RS_FAILED = 1;
  static RS_IN_PROGRESS = 2;
  static RS_TERMINATE = 3;

  /** m_enabled (bool) [READWRITE] */
  @type.boolean
  enabled = true;


  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** @type {Tr2ProfileTimer} m_timer (TriRenderStep.h:45): times each run of the step. */
  @type.object.embed("Tr2ProfileTimer")
  _timer = new Tr2ProfileTimer();

  /**
   * Reports whether the owning job should run this step; disabled steps are
   * skipped without advancing any state.
   *
   * @implemented
   * @returns {boolean} The step's enabled flag.
   * @carbon
   */
  IsEnabled()
  {
    return this.enabled;
  }

  /**
   * Before Execute, as the owning job calls it: a GPU marker named for the step, or its class when it has no name, then
   * the step's timer starts (TriRenderStep.cpp:39-53).
   *
   * @adapted the step renews its timer before starting it: our device resources register on use, where Carbon's
   *   register when made (Tr2DeviceResource.cpp:10-13).
   * @param {object} renderContext The render context.
   * @returns {void}
   * @carbon
   */
  BeginExecute(renderContext)
  {
    renderContext.GetRenderContextAL().AddGpuMarker(this.name === "" ? this.ClassType().classId : this.name);
    this._timer.KeepAlive();
    this._timer.Begin(renderContext);
  }

  /**
   * Performs this step's work. Carbon declares this method pure virtual, so a
   * concrete step that omits it is an incomplete implementation and fails
   * loudly when executed.
   *
   * @abstract
   * @param {number} _realTime Real time in Blue ticks.
   * @param {number} _simTime Simulation time in Blue ticks.
   * @param {object} _context The render context.
   * @returns {number} A TriRenderStep.Result value, from the concrete step.
   * @carbon
  */
  @meta.abstract
  Execute(_realTime, _simTime, _context)
  {
  }

  /**
   * Carbon: TriRenderStep::GetCaptureGpuTime (TriRenderStep.cpp:60-63), protected. Whether the step's timer captures GPU time.
   *
   * @returns {boolean}
   * @carbon
   */
  _GetCaptureGpuTime()
  {
    return this._timer.GetCaptureGpuTime();
  }

  /**
   * Carbon: TriRenderStep::SetCaptureGpuTime (TriRenderStep.cpp:65-68), protected. Turns the timer's GPU time capture on or off.
   *
   * @param {boolean} capture Whether to capture.
   * @returns {void}
   * @carbon
   */
  _SetCaptureGpuTime(capture)
  {
    this._timer.SetCaptureGpuTime(capture);
  }

  /**
   * Carbon: TriRenderStep::GetCaptureCpuTime (TriRenderStep.cpp:70-73), protected. Whether the step's timer captures CPU time.
   *
   * @returns {boolean}
   * @carbon
   */
  _GetCaptureCpuTime()
  {
    return this._timer.GetCaptureCpuTime();
  }

  /**
   * Carbon: TriRenderStep::SetCaptureCpuTime (TriRenderStep.cpp:75-78), protected. Turns the timer's CPU time capture on or off.
   *
   * @param {boolean} capture Whether to capture.
   * @returns {void}
   * @carbon
   */
  _SetCaptureCpuTime(capture)
  {
    this._timer.SetCaptureCpuTime(capture);
  }

  /**
   * Carbon: TriRenderStep::GpuTime (TriRenderStep.cpp:80-83), protected. The timer's last GPU time in milliseconds, or -1.
   *
   * @returns {number}
   * @carbon
   */
  _GpuTime()
  {
    return this._timer.GpuTime();
  }

  /**
   * Carbon: TriRenderStep::CpuTime (TriRenderStep.cpp:85-88), protected. The timer's last CPU time in milliseconds, or -1.
   *
   * @returns {number}
   * @carbon
   */
  _CpuTime()
  {
    return this._timer.CpuTime();
  }

  /**
   * Carbon: TriRenderStep::GetStatName (TriRenderStep.cpp:90-93), protected. The name the timer's statistics entries take.
   *
   * @returns {string}
   * @carbon
   */
  _GetStatName()
  {
    return this._timer.GetStatName();
  }

  /**
   * Carbon: TriRenderStep::SetStatName (TriRenderStep.cpp:95-98), protected. Sets the name the timer's statistics entries take.
   *
   * @param {string} name The name.
   * @returns {void}
   * @carbon
   */
  _SetStatName(name)
  {
    this._timer.SetStatName(name);
  }

  /**
   * Hook the owning job calls after Execute, including when Execute threw; the
   * step's timer ends (TriRenderStep.cpp:55-58).
   *
   * @param {object} renderContext The render context.
   * @returns {void}
   * @carbon
   */
  EndExecute(renderContext)
  {
    this._timer.End(renderContext);
  }
}
