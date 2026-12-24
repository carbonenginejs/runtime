// Source: trinity/trinity/Tr2DxtCompressor.h:73-89; cpp:832-1066.
import { meta } from "#schema";
import { Tr2DxtCompressionFormat, Tr2DxtCompressionSquishQuality, COMPRESS_SQUISH_QUALITY_DEFAULT } from "#consts/trinity";
import { GetBlockByteSize } from "#consts/render-context";
import { BCN_COMPRESS_CALLBACK, compressSurface, compressionPixelFormat } from "#resource/codecs/bcn";
import { BeCallbackMan, BlueCallbackMan } from "#blue/services/BlueCallbackMan";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

/**
 * Exposes Carbon's free compression functions and enums as a JavaScript namespace.
 * The methods delegate compression to the shared BC codec.
 */
export class Tr2DxtCompressor
{
    /** Original header enum, shared with the DDS implementation. */
    static Tr2DxtCompressionFormat = Tr2DxtCompressionFormat;
    /** Original header enum, shared with the DDS implementation. */
    static Tr2DxtCompressionSquishQuality = Tr2DxtCompressionSquishQuality;
    /** Original default quality sentinel. */
    static COMPRESS_SQUISH_QUALITY_DEFAULT = COMPRESS_SQUISH_QUALITY_DEFAULT;

    /**
     * Carbon surface call. JavaScript cannot observe a changing volatile bool
     * during synchronous execution; pre-cancellation is honored and the async
     * call uses worker termination. Private output prevents partial publication.
     * Carbon's realtime encoder is id Software LGPL code; all native RT modes
     * therefore call the MIT libsquish port, with the required channel transforms.
     *
     * @param {number} format The `Tr2DxtCompressionFormat` to encode to.
     * @param {Uint8Array} input The source pixels.
     * @param {number} width Surface width in pixels.
     * @param {number} height Surface height in pixels.
     * @param {Uint8Array} output Receives the encoded blocks; left unchanged on failure.
     * @param {number} outputPitch Bytes per row of blocks in `output`.
     * @param {boolean} cancel When true, nothing is encoded, and the answer is the one the mode gives without it.
     * @param {number} quality The `Tr2DxtCompressionSquishQuality`; any other value is range fit, as in Carbon.
     * @returns {boolean} False for a format outside the enum; otherwise true, encoded or cancelled. That includes KBC4 and
     *   KBC5 (h:17-18), which Carbon's switch has no case for and answers false (cpp:917-918), and which ours encodes.
     * @throws {RangeError} When the input, the output or the pitch is too small for the surface.
     * @adapted synchronous JavaScript cannot see a cancel flag change mid-call: cancel is a value, read once before the
     *   first block row where Carbon's encoders read it before every row; Ours: libsquish
     *   encodes the realtime modes and the KBC4 and KBC5 modes Carbon returns false for, every mode writes its block
     *   rows at outputPitch, partial blocks clamp their source reads, the YCoCg mode leaves the input unchanged, and
     *   output is published only when the encode completes
     */
    static Tr2DxtCompressSurface(format, input, width, height, output, outputPitch, cancel, quality)
    {
        const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2DxtCompressSurface");
        try
        {
            // Carbon keeps range fit for a quality its switch has no case for (cpp:843-862).
            const squishQuality = quality === Tr2DxtCompressionSquishQuality.TR2DXT_COMPRESS_SQ_ITER_CLUSTER_FIT
                || quality === Tr2DxtCompressionSquishQuality.TR2DXT_COMPRESS_SQ_CLUSTER_FIT
                ? quality : Tr2DxtCompressionSquishQuality.TR2DXT_COMPRESS_SQ_RANGE_FIT;

            // Carbon's format switch answers false for a mode it has no case for (cpp:917-918).
            if (format < 0 || format >= Tr2DxtCompressionFormat.TR2DXT_COMPRESS_COUNT) return false;

            // Carbon's encoders test cancel before each block row and return (cpp:613-618, :654-661, :684-689), and the
            // switch still answers true (cpp:895, :920): a cancel already set encodes nothing.
            if (cancel) return true;

            const temporary = new Uint8Array(output.length); // alloc: transactional output, never published on failure
            compressSurface(input, width, height, format, temporary, { outputPitch, quality: squishQuality });
            copySurface(temporary, output, width, height, format, outputPitch);
            return true;
        }
        finally
        {
            TelemetryZone.end(zone);
        }
    }

    /**
     * Browser worker adaptation of cpp:1009-1066, returning Promise<boolean>.
     * Failure leaves the output unchanged.
     * Carbon's id Software LGPL realtime encoder is replaced by MIT libsquish.
     * Worker construction options are the existing resource-loader injection.
     *
     * Fix (Tr2DxtCompressor.cpp:935-943, :1033-1066; Carbon known defect CE-470): a control cancelled before the call is
     * already done (:941), so Carbon queues the job (:1043), skips its wait, answers the job's success flag before the
     * job has written it, and frees the job data the queued helper still reads (:1062-1064); a cancel that removes the
     * queued job (CallbackMan.cpp:179-187) leaves the same flag unwritten. Here the first resolves false without
     * queueing, and the second resolves false. A job that has answered keeps its answer, as in Carbon, whose Cancel
     * leaves a done control alone (:938).
     *
     * @param {number} format The `Tr2DxtCompressionFormat` to encode to.
     * @param {Uint8Array} input The source pixels.
     * @param {number} width Surface width in pixels.
     * @param {number} height Surface height in pixels.
     * @param {Uint8Array} output Receives the encoded blocks; left unchanged on failure.
     * @param {number} outputPitch Bytes per row of blocks in `output`.
     * @param {Tr2DxtCompressControl} control Tracks the task; read for cancellation and marked done at the end.
     * @param {number} quality The squish quality; -1 is `COMPRESS_SQUISH_QUALITY_DEFAULT`.
     * @param {object} [options={}] Extra encode inputs: `sourceFormat` and `inputPitch`.
     * @returns {Promise<boolean>} Resolves to whether the surface was encoded into `output`.
     * @adapted a browser worker is asynchronous: returns a Promise where Carbon yields the tasklet until the control is
     *   done, and there is no CanYield test; an options argument carries sourceFormat and inputPitch, neither in Carbon;
     *   a failed encode resolves false, and a missing BeCallbackMan runner rethrows, since a host registers and starts
     *   the worker runner where Carbon's BeCallbackMan always runs; a cancel while the job runs resolves false where
     *   Carbon waits for the job (CallbackMan.cpp:161-175) and answers its true over the rows it wrote: a page cannot
     *   block on a worker, so BeCallbackMan.Cancel rejects the running job's completion and its answer never reaches
     *   this call; fixes Carbon known defect CE-470: a control cancelled before the call or while its job is queued
     *   resolves false; Ours: libsquish encodes the realtime modes, and output is published only when the encode
     *   completes
     */
    static async Tr2DxtCompressSurfaceAsync(format, input, width, height, output, outputPitch, control, quality, options = {})
    {
        let succeeded = false;
        try
        {
            if (control.IsCanceling()) return false;
            control._abortController = new AbortController();
            const result = await queueCompression({ kind: "surface", input, width, height, format,
                options: { quality, sourceFormat: options.sourceFormat, inputPitch: options.inputPitch, outputPitch } },
                control._abortController.signal);
            copySurface(result.data, output, width, height, format, outputPitch);
            succeeded = true;
        }
        catch (error)
        {
            if (error.code === "CJS_CALLBACKMAN_NO_RUNNER") throw error;
            succeeded = false;
        }
        finally
        {
            control._abortController = null;
            control.Done();
        }
        return succeeded;
    }
}

/** Copy only encoded rows, leaving caller pitch padding unchanged. */
function copySurface(source, destination, width, height, format, pitch)
{
    const rowBytes = Math.ceil(width / 4) * GetBlockByteSize(compressionPixelFormat(format));
    const rows = Math.ceil(height / 4), end = (rows - 1) * pitch + rowBytes;
    if (!Number.isSafeInteger(pitch) || pitch < rowBytes || end > source.length || end > destination.length)
        throw new RangeError("Compressed output exceeds its destination");
    for (let row = 0; row < rows; row++) destination.set(source.subarray(row * pitch, row * pitch + rowBytes), row * pitch);
}

/**
 * Queues one encode on BeCallbackMan by name, as Carbon queues `Tr2DxtCompressSurfaceAsyncHelper`
 * (cpp:1027-1030, :1063). BeCallbackMan runs it on a worker, or through Update on the main thread when the
 * host has no workers. A queued job is removed on cancel; a running one finishes and BeCallbackMan drops its result
 * (CallbackMan.cpp:405). Carbon's encoder also polls its cancel flag at every block row (cpp:653-660); a
 * worker cannot see a main-thread flag without shared memory, so a running encode always completes. A job that has
 * answered is returned even when the signal is aborted after it.
 * Input is cloned on a worker and never detached; output stays private until the caller publishes it.
 *
 * @param {object} payload Clone-safe bitmap or surface request.
 * @param {AbortSignal} [signal] Cancels the job.
 * @returns {Promise<object>} Complete output.
 * @throws {DOMException} An AbortError when the signal is aborted before the job answers.
 * @throws {Error} When BeCallbackMan cannot run the job: not started with `BCN_CALLBACK_MODULES` registered.
 * @throws {TypeError} When the job's result has no `Uint8Array` data.
 */
async function queueCompression(payload, signal)
{
    if (signal && signal.aborted) throw new DOMException("Compression canceled", "AbortError");

    const id = { value: 0 };
    const cancel = () => BeCallbackMan.Cancel(id.value);
    if (signal) signal.addEventListener("abort", cancel, { once: true });
    try
    {
        let result;
        try
        {
            result = await BeCallbackMan.Add__Name(BCN_COMPRESS_CALLBACK, payload, BlueCallbackMan.BCBF_NONE, id);
        }
        catch (error)
        {
            if (error.name === "AbortError") throw new DOMException("Compression canceled", "AbortError");
            if (error.code === "CJS_CALLBACKMAN_NO_RUNNER")
            {
                const setup = new Error("Tr2DxtCompressor: BeCallbackMan is not started with BCN_CALLBACK_MODULES registered; "
                    + "register them and Start it, or compress synchronously with compressBitmap or compressSurface.", { cause: error });
                setup.code = error.code;
                throw setup;
            }
            throw error;
        }
        if (!(result.data instanceof Uint8Array)) throw new TypeError("Invalid DDS compression worker output");
        return result;
    }
    finally
    {
        if (signal) signal.removeEventListener("abort", cancel);
    }
}

/**
 * Compresses a whole bitmap packet on BeCallbackMan. Ours: Carbon has only the surface entry
 * (`Tr2DxtCompressSurfaceAsync`); host bitmaps, texture loads and the texture pipeline compress whole packets.
 *
 * @param {object} packet Uncompressed bitmap packet: description, data and metadata, as `CjsDdsFormat.readBitmap` gives.
 * @param {number} format Carbon compression mode.
 * @param {object} [options={}] Encoder options and cancellation.
 * @param {number} [options.quality] Squish quality 0-2.
 * @param {boolean} [options.srgb] Output sRGB storage.
 * @param {AbortSignal} [options.signal] Cancels the job, including one that answers after the signal is aborted.
 * @returns {Promise<object>} The compressed packet.
 * @throws {DOMException} An AbortError when the signal is aborted, before or after the job answers.
 */
export async function compressBitmapAsync(packet, format, options = {})
{
    const result = await queueCompression({ kind: "bitmap", packet, format,
        options: { quality: options.quality, srgb: options.srgb } }, options.signal);
    if (options.signal && options.signal.aborted) throw new DOMException("Compression canceled", "AbortError");
    return result;
}

meta.define("Tr2DxtCompressor")(Tr2DxtCompressor);

/** Carbon free-function entry point, forwarded to Tr2DxtCompressor. */
export const Tr2DxtCompressSurface = Tr2DxtCompressor.Tr2DxtCompressSurface;
/** Original Carbon asynchronous free-function door. */
export const Tr2DxtCompressSurfaceAsync = Tr2DxtCompressor.Tr2DxtCompressSurfaceAsync;

export { Tr2DxtCompressionFormat, Tr2DxtCompressionSquishQuality, COMPRESS_SQUISH_QUALITY_DEFAULT } from "#consts/trinity";
