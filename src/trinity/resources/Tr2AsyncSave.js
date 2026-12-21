// Source: trinity/trinity/Resources/Tr2AsyncSave.h
// Source: trinity/trinity/Resources/Tr2AsyncSave.cpp
import { meta } from "#schema";
import { blue, BlueResManQueue } from "#blue";
import * as CcpLog from "#logging";

/**
 * Carbon's asynchronous-save base: it prepares a save on resMan's main queue, writes the file on its background
 * queue, and tracks the request. A class that saves this way takes it as a base and implements the three hooks,
 * `DoPrepareAsyncSave`, `DoExecuteAsyncSave` and `DoCleanupAsyncSave`. Not exposed to Blue.
 *
 * Carbon: Tr2AsyncSave (trinity/trinity/Resources/Tr2AsyncSave.h:7-66)
 *
 * JavaScript is single-threaded, so Carbon's `CcpAtomic<uint32_t>` flags are plain booleans and the queue ids plain
 * numbers.
 *
 * @carbon
 */
@meta.define("Tr2AsyncSave")
export class Tr2AsyncSave
{
  /**
   * `m_saveFilename` (protected): the file the current save writes.
   * @type {string}
   * @carbon
   */
  _saveFilename = "";

  /**
   * `m_isSaving`: a save was started and has not finished.
   * @type {boolean}
   * @carbon
   */
  _isSaving = false;

  /**
   * `m_isSavePrepared`: the main-queue preparation finished and the write is queued.
   * @type {boolean}
   * @carbon
   */
  _isSavePrepared = false;

  /**
   * `m_saveSucceeded`: the last save, or cleanup, did not fail.
   * @type {boolean}
   * @carbon
   */
  _saveSucceeded = false;

  /**
   * `m_saveCbId`: the background-queue entry, while the write is scheduled.
   * @type {number}
   * @carbon
   */
  _saveCbId = 0;

  /**
   * `m_prepareSaveCbId`: the main-queue entry, while the preparation is scheduled.
   * @type {number}
   * @carbon
   */
  _prepareSaveCbId = 0;

  /**
   * Carbon: ~Tr2AsyncSave (trinity/trinity/Resources/Tr2AsyncSave.cpp:14-17): cancels a pending save without the
   * cleanup hook.
   *
   * @implemented
   */
  _Destructor()
  {
    this._CleanupAsyncSave(false, true);
  }

  /**
   * Whether a save is prepared or queued (Tr2AsyncSave.h:12-15).
   *
   * @implemented
   * @returns {boolean} True while a save is in flight.
   * @carbon
   */
  IsSaving()
  {
    return this._isSavePrepared || this._saveCbId !== 0 || this._prepareSaveCbId !== 0;
  }

  /**
   * Whether no save is running (Tr2AsyncSave.h:16-19).
   *
   * @implemented
   * @returns {boolean} True once the last save finished, or when none was started.
   * @carbon
   */
  IsSaveCompleted()
  {
    return !this._isSaving;
  }

  /**
   * Whether the last save succeeded (Tr2AsyncSave.h:20-23).
   *
   * @implemented
   * @returns {boolean} True when it did not fail.
   * @carbon
   */
  IsSaveSucceeded()
  {
    return this._saveSucceeded;
  }

  /**
   * Waits until the save completes (Tr2AsyncSave.cpp:19-27), yielding while it waits.
   *
   * @adapted a JavaScript thread cannot block: the wait is a Promise, and each turn yields to the event loop where Carbon calls PyOS->Yield.
   * @returns {Promise<void>} Settles once IsSaveCompleted is true.
   * @carbon
   */
  async WaitForSave()
  {
    while (!this.IsSaveCompleted())
    {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  /**
   * Starts a save: records the file and queues the preparation on resMan's main queue (Tr2AsyncSave.cpp:29-46).
   * Protected in Carbon; the class that saves calls it.
   *
   * @implemented
   * @param {string} filename The file to write.
   * @returns {boolean} False when a save is already in flight.
   * @carbon
   */
  _StartAsyncSave(filename)
  {
    if (this._isSavePrepared || this._saveCbId || this._prepareSaveCbId)
    {
      CcpLog.CCP_LOGWARN("Can't save to file %S - currently being saved to file %S", filename, this._saveFilename);
      return false;
    }

    this._saveFilename = filename;

    this._isSaving = true;
    this._saveSucceeded = false;
    this._isSavePrepared = false;

    this._prepareSaveCbId = blue.resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, Tr2AsyncSave._staticPrepare, this, 0);
    return true;
  }

  /**
   * Cancels or cleans up a save: drops its queued entries, logs a cancelled save, runs the cleanup hook unless called
   * from the destructor, and records the outcome (Tr2AsyncSave.cpp:85-117). Protected in Carbon.
   *
   * @implemented
   * @param {boolean} failed Whether the save failed.
   * @param {boolean} [fromDestructor=false] Called from the destructor: the hook is not run.
   * @returns {void}
   * @carbon
   */
  _CleanupAsyncSave(failed, fromDestructor = false)
  {
    let saveInProgress = false;
    const saveCbId = this._saveCbId;
    if (saveCbId)
    {
      saveInProgress = true;
      blue.resMan.CancelFromQueue(BlueResManQueue.BRMQ_BACKGROUND, saveCbId);
      this._saveCbId = 0;
    }

    const prepareSaveCbId = this._prepareSaveCbId;
    if (prepareSaveCbId)
    {
      saveInProgress = true;
      blue.resMan.CancelFromQueue(BlueResManQueue.BRMQ_MAIN, prepareSaveCbId);
      this._prepareSaveCbId = 0;
    }

    if (saveInProgress)
    {
      CcpLog.CCP_LOGERR("Save canceled for '%S'", this._saveFilename);
    }

    if (!fromDestructor)
    {
      this._DoCleanupAsyncSave();
    }

    this._isSaving = false;
    this._saveSucceeded = !failed;
    this._isSavePrepared = false;
  }

  /**
   * Prepares the save on the main queue (`DoPrepareAsyncSave`), then queues the write on the background queue
   * (Tr2AsyncSave.cpp:54-70). Private in Carbon.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _PrepareSave()
  {
    // Clear out the prepare task ID, even if this fails, so we can try again in the future (Carbon's ON_BLOCK_EXIT).
    try
    {
      if (!this._DoPrepareAsyncSave())
      {
        this._CleanupAsyncSave(true);
        return;
      }

      this._isSavePrepared = true;

      this._saveCbId = blue.resMan.AddToQueue(BlueResManQueue.BRMQ_BACKGROUND, Tr2AsyncSave._staticSave, this, 0);
    }
    finally
    {
      this._prepareSaveCbId = 0;
    }
  }

  /**
   * Writes the file on the background queue (`DoExecuteAsyncSave`) and cleans up with its outcome
   * (Tr2AsyncSave.cpp:78-83). Private in Carbon.
   *
   * @adapted a browser writes a file asynchronously, so the hook's result is awaited; the save stays in flight
   *   (`IsSaving`) until it settles.
   * @returns {Promise<void>} Settles once the save is cleaned up.
   * @carbon
   */
  async _DoSave()
  {
    const OK = await this._DoExecuteAsyncSave();
    this._saveCbId = 0;
    this._CleanupAsyncSave(!OK);
  }

  /**
   * Carbon's `virtual bool DoPrepareAsyncSave() = 0` (Tr2AsyncSave.h:37): main-thread preparation.
   *
   * @abstract
   * @returns {boolean} Whether the save may go on.
   * @carbon
   */
  @meta.abstract
  _DoPrepareAsyncSave()
  {
  }

  /**
   * Carbon's `virtual bool DoExecuteAsyncSave() = 0` (Tr2AsyncSave.h:39): the write, on the background queue.
   *
   * @abstract
   * @returns {boolean|Promise<boolean>} Whether the file was written; `_DoSave` awaits it.
   * @carbon
   */
  @meta.abstract
  _DoExecuteAsyncSave()
  {
  }

  /**
   * Carbon's `virtual void DoCleanupAsyncSave() = 0` (Tr2AsyncSave.h:42): frees what the save used.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  _DoCleanupAsyncSave()
  {
  }

  /**
   * Carbon: Tr2AsyncSave::StaticPrepare (trinity/trinity/Resources/Tr2AsyncSave.cpp:48-52), the main-queue callback.
   *
   * @implemented
   * @param {Tr2AsyncSave} context The saving object, the queue entry's context.
   * @returns {void}
   * @carbon
   */
  static _staticPrepare(context)
  {
    context._PrepareSave();
  }

  /**
   * Carbon: Tr2AsyncSave::StaticSave (trinity/trinity/Resources/Tr2AsyncSave.cpp:72-76), the background-queue
   * callback.
   *
   * @implemented
   * @param {Tr2AsyncSave} context The saving object, the queue entry's context.
   * @returns {void}
   * @carbon
   */
  static _staticSave(context)
  {
    context._DoSave();
  }
}
