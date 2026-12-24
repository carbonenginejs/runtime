// Source: trinity/trinity/ContinueOnMainThread.h
// Source: trinity/trinity/ContinueOnMainThread.cpp
//
// Carbon's deferred-action queue. Callers enqueue work with
// ContinueOnMainThread and the frame drains it with ExecuteMainThreadActions,
// from TriDevice::OnTick (TriDevice.cpp:844) and from EveSpaceScene::Update
// after the asynchronous object pass (EveSpaceScene.cpp:624). JavaScript has a
// single thread, so the mutex has no equivalent; the deferral itself is kept
// because it is observable ordering: controller action Start/Stop and
// updateable Update run at the drain, not at the call that queued them.
//
// Module state mirrors the donor's anonymous namespace (ContinueOnMainThread.cpp:8-13).

import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

// Each std::vector is an array and a count: Carbon's clear empties a vector and keeps its storage, where setting an
// array's length to 0 lets V8 drop it, and the queue then grew it again every frame.

/** `mainThreadActions` - actions queued since the last swap: the first `mainThreadActionCount`. */
let mainThreadActions = [];
let mainThreadActionCount = 0;

/** `actionsToProcess` - the swapped-out batch currently being executed: the first `actionsToProcessCount`. */
let actionsToProcess = [];
let actionsToProcessCount = 0;

/** `invocations` - reentrancy counter; a nested drain only requests another pass. */
let invocations = 0;

/**
 * Queues an action to run at the next ExecuteMainThreadActions
 * (`ContinueOnMainThread.cpp:14-18`). Always enqueues, even when called from
 * inside a drain.
 *
 * @param {Function} action The work to run.
 */
export function ContinueOnMainThread(action)
{
  mainThreadActions[mainThreadActionCount++] = action;
}

/**
 * Carbon's `actionsToProcess.clear()` (`ContinueOnMainThread.cpp:31`, `:49`): the actions go, and with them what
 * they hold; the storage stays.
 */
function ClearActionsToProcess()
{
  for (let i = 0; i < actionsToProcessCount; i++) actionsToProcess[i] = null;
  actionsToProcessCount = 0;
}

/**
 * Runs every queued action (`ContinueOnMainThread.cpp:20-52`).
 *
 * The donor's reentrancy shape is kept: a nested call increments the counter
 * and returns, which makes the outer loop swap and run one more batch. Actions
 * queued during a drain without a nested call wait for the next drain. If an
 * action throws, the rest of its batch is dropped and the counter reset, as
 * the donor's ON_BLOCK_EXIT does (`:29-32`); the exception propagates.
 */
export function ExecuteMainThreadActions()
{
  const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "ExecuteMainThreadActions");
  try
  {
    invocations++;
    if (invocations > 1)
    {
      return;
    }

    try
    {
      while (invocations > 0)
      {
        // actionsToProcess.swap( mainThreadActions ) (cpp:39-42): the storage and the counts trade places.
        const swapped = actionsToProcess;
        actionsToProcess = mainThreadActions;
        mainThreadActions = swapped;
        const swappedCount = actionsToProcessCount;
        actionsToProcessCount = mainThreadActionCount;
        mainThreadActionCount = swappedCount;
        for (let i = 0; i < actionsToProcessCount; i++)
        {
          const action = actionsToProcess[i];
          action();
        }
        ClearActionsToProcess();
        invocations--;
      }
    }
    finally
    {
      invocations = 0;
      ClearActionsToProcess();
    }
  }
  finally
  {
    TelemetryZone.end(zone);
  }
}
