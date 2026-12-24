import { IRoot } from "#exposure/IRoot";
// Source: blue/include/IBlueOS.h
//
// The OS as its consumers see it, reached through its own extern beside
// `BeResMan` and `BePaths`:
//
//     extern BLUEIMPORT IBlueOS* BeOS;      // :226
//
// IT IS THE ROOT CLOCK, and that is what this port is for. Of roughly 180
// `BeOS->` calls in Carbon, 71 are the two time getters and 33 are tick and
// sim-rebase registration - so more than half of this service is the clock and
// the pump that drives it. Everything downstream hangs off it:
//
//   BeOS pumps -> IBlueEvents::OnTick( realTime, simTime )
//              -> TriDevice::OnTick advances m_animationTime (TriDevice.cpp:805-823)
//              -> Tr2Renderer::GetAnimationTime reads it back through gTriDev
//
// `TriDevice` registers itself with the cookie "Trinity"
// (`TriDevice.cpp:148,310,678`), which is why the device tick had no caller
// here until this existed.
//
// TIME IS `Be::Time`: a signed 64-bit count of 100-nanosecond ticks, "Same as
// Win32 FILETIME" (`blueexposure/include/BlueTypes.h:29`), so Carbon's epoch is
// 1601. Absolute FILETIME (about 1.3e17 in 2026) is past Number's exact range,
// so every Be::Time in this runtime counts the same ticks from 2026-01-01 UTC
// instead (`BLUE_EPOCH_UNIX_MS` in CcpTime): `GetActualTime`,
// `GetCurrentFrameTime` and `OnTick`'s `realTime` / `simTime` all share that
// one zero, exact to 100 nanoseconds until 2054, and `CcpTime.timeToFileTime` converts
// to Carbon's absolute value where UTC is needed.
//
// The error, startup-argument and process-control half of this interface is
// declared and refused. It is a genuine operating-system service, it has no
// consumer in this runtime, and guessing at it would be inventing.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `IBlueOS` - the clock, the pump, error reporting and process control, per blue/include/IBlueOS.h. */
export class IBlueOS extends IRoot
{
  // ----- Startup and shutdown -----

  /**
   * `Startup` - bring Blue up.
   *
   * @abstract
   * @param {number} _pyOptimizeFlag Python optimisation flag.
   * @carbon
   */
  Startup(_pyOptimizeFlag) {}

  /**
   * `Terminate` - end the process; Blue always shuts down by terminating.
   *
   * @abstract
   * @param {number} _retCode Process exit code.
   * @carbon
   */
  Terminate(_retCode) {}

  /**
   * `RegisterIndispensableTerminationStep` - work a DLL must do before a termination signal.
   *
   * @abstract
   * @param {Function} _callback Called before the process terminates.
   * @carbon
   */
  RegisterIndispensableTerminationStep(_callback) {}

  // ----- Scheduling -----

  /**
   * `RegisterForTicks` - drive an IBlueEvents from the pump, with a cookie of the caller's choosing.
   *
   * @abstract
   * @param {object} _cb An object implementing IBlueEvents.
   * @param {*} _cookie Value identifying the registration.
   * @carbon
   */
  RegisterForTicks(_cb, _cookie) {}

  /**
   * `UnregisterForTicks` - stop driving one.
   *
   * @abstract
   * @param {object} _cb The registered IBlueEvents object.
   * @param {*} _cookie The cookie supplied at registration.
   * @carbon
   */
  UnregisterForTicks(_cb, _cookie) {}

  /**
   * `RegisterForSimTimeRebase` - be told when the simulation clock is moved.
   *
   * @abstract
   * @param {object} _cb An object implementing ISimTimeRebaseNotify.
   * @carbon
   */
  RegisterForSimTimeRebase(_cb) {}

  /**
   * `UnregisterForSimTimeRebase` - stop being told.
   *
   * @abstract
   * @param {object} _cb The registered ISimTimeRebaseNotify object.
   * @carbon
   */
  UnregisterForSimTimeRebase(_cb) {}

  // ----- Error reporting -----

  /**
   * `SetError` - report a BLUEERROR or HRESULT, optionally naming the reporter.
   *
   * @abstract
   * @param {number} _error A BLUEERROR value or an HRESULT.
   * @param {*} _reporter Class id of the reporter, or null.
   * @param {string|null} _format printf-style message format, or null.
   * @param {...*} _args Format arguments.
   * @carbon
   */
  SetError(_error, _reporter, _format, ..._args) {}

  /**
   * `GetError` - the error log by index, null once there are no more.
   *
   * @abstract
   * @param {number} _index Index into the error log, from 0.
   * @carbon
   */
  GetError(_index) {}

  /**
   * `FormatError` - the error log formatted as a report.
   *
   * @abstract
   * @carbon
   */
  FormatError() {}

  /**
   * `GetLanguageId` - the language the client is running in.
   *
   * @abstract
   * @carbon
   */
  GetLanguageId() {}

  // ----- Management -----

  /**
   * `PumpOS` - one pump cycle: advance the clocks and tick every registrant.
   *
   * @abstract
   * @carbon
   */
  PumpOS() {}

  // ----- Information -----

  /**
   * `GetInfo` - the BeInfo record: real and simulation time, dilation, fps, pump counters.
   *
   * @abstract
   * @carbon
   */
  GetInfo() {}

  /**
   * `GetActualTime` - the wallclock, adjusted for server sync, in Blue ticks on the runtime epoch.
   *
   * @abstract
   * @carbon
   */
  GetActualTime() {}

  /**
   * `IsPackaged` - whether the client is running from a package.
   *
   * @abstract
   * @carbon
   */
  IsPackaged() {}

  /**
   * `GetCurrentFrameTime` - the cached smoothed time for this frame, in Blue ticks on the runtime epoch.
   *
   * @abstract
   * @carbon
   */
  GetCurrentFrameTime() {}

  /**
   * `RunStackless` - whether the stackless scheduler is in use.
   *
   * @abstract
   * @carbon
   */
  RunStackless() {}

  /**
   * `SetStartupArgs` - the command line, after any expansion from an @ file.
   *
   * @abstract
   * @param {string[]} _args The expanded command-line arguments.
   * @carbon
   */
  SetStartupArgs(_args) {}

  /**
   * `GetStartupArgs` - that expanded command line.
   *
   * @abstract
   * @carbon
   */
  GetStartupArgs() {}

  /**
   * `HasStartupArg` - whether an argument was passed.
   *
   * @abstract
   * @param {string} _arg The argument to look for.
   * @carbon
   */
  HasStartupArg(_arg) {}

  /**
   * `GetInitTab` - the Python init table.
   *
   * @abstract
   * @param {Array<*>} _tabs Receives the Python init table entries.
   * @carbon
   */
  GetInitTab(_tabs) {}

  /**
   * `GetStartupArgValue` - the value of a /arg=value argument.
   *
   * @abstract
   * @param {string} _arg The argument name.
   * @carbon
   */
  GetStartupArgValue(_arg) {}

  /**
   * `SetMarkupZonesInPython` - whether profiling zones are marked up in Python.
   *
   * @abstract
   * @param {boolean} _markupZonesInPython Whether to mark up profiling zones in Python.
   * @carbon
   */
  SetMarkupZonesInPython(_markupZonesInPython) {}

  /**
   * `ConstructPathListFromManifest` - the path list a manifest describes.
   *
   * @abstract
   * @param {string[]} _pathlist Receives the paths.
   * @param {boolean} _verifyManifest Whether to verify the manifest.
   * @carbon
   */
  ConstructPathListFromManifest(_pathlist, _verifyManifest) {}
}

for (const method of [
  "Startup", "Terminate", "RegisterIndispensableTerminationStep",
  "RegisterForTicks", "UnregisterForTicks", "RegisterForSimTimeRebase", "UnregisterForSimTimeRebase",
  "SetError", "GetError", "FormatError", "GetLanguageId",
  "PumpOS",
  "GetInfo", "GetActualTime", "IsPackaged", "GetCurrentFrameTime", "RunStackless",
  "SetStartupArgs", "GetStartupArgs", "HasStartupArg", "GetInitTab", "GetStartupArgValue",
  "SetMarkupZonesInPython", "ConstructPathListFromManifest"
])
{
  meta.decorateMethod(IBlueOS, method, meta.abstract);
}

be.interface("IBlueOS")(IBlueOS);
