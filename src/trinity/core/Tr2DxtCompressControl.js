// Source: trinity/trinity/Tr2DxtCompressor.h:40-67; cpp:926-977.
import { meta } from "#schema";

/**
 * Carbon's completion/cancellation control for a single asynchronous encode.
 *
 * @carbon
 */
export class Tr2DxtCompressControl
{
    /**
     * m_cancel, initially false.
     *
     * @carbon
     */
    _cancel = false;
    /**
     * m_isDone, initially false.
     *
     * @carbon
     */
    _isDone = false;
    /** Browser replacement for the native scheduled task id. */
    _abortController = null;

    /**
     * Abort the owned worker; an AbortController stands in for the background compressor's Cancel.
     *
     * @adapted a browser worker has no job id to cancel: an AbortController stops it, where Carbon calls Cancel( m_id )
     * @carbon
     */
    Cancel()
    {
        this._cancel = true;
        if (this._abortController) this._abortController.abort();
        this._isDone = true;
    }

    /**
     * Whether the task completed or was canceled (cpp:960-963).
     *
     * @returns {boolean} True once the task is done.
     * @implemented
     * @carbon
     */
    IsDone()
    {
        return this._isDone;
    }

    /**
     * Return the native cancellation flag (cpp:968-971).
     *
     * @returns {boolean} True when the task has been asked to cancel.
     * @implemented
     * @carbon
     */
    IsCanceling()
    {
        return this._cancel;
    }

    /**
     * Mark the task completed (cpp:974-977).
     *
     * @implemented
     * @carbon
     */
    Done()
    {
        this._isDone = true;
    }
}

meta.define("Tr2DxtCompressControl")(Tr2DxtCompressControl);
