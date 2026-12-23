import * as CcpLog from "#logging";
import { Message, Operation } from "./protocol.js";
import { CjsResManMainThreadLoader } from "./CjsResManMainThreadLoader.js";
import { meta } from "#schema";

const DEFAULT_WORKER_OPTIONS = {
  type: "module",
  name: "CjsResManWorker"
};

/** The ResMan channel BlueResMan logs on (BlueResMan.js `s_ch`). */
const s_ch = CcpLog.CCP_LOG_DEFINE_CHANNEL("ResMan", "blue");

/** The code `CjsResManWorker` gives a format module it could not import. */
const MODULE_UNAVAILABLE = "CJS_RESOURCE_WORKER_MODULE_UNAVAILABLE";

/**
 * Browser module-worker strategy that correlates source/format requests, transfers owned buffers, propagates cancellation and fatal failure, and delegates unsupported operations to a main-thread loader.
 *
 * One module worker can overlap fetch requests and serializes synchronous
 * reader work on its own event loop. Sources opt in through
 * `CreateWorkerRequest(path, options)`; returning null keeps that read on the
 * main thread. Formats opt in through a static `worker` declaration:
 *
 * - `module` and `exportName` name the format the worker imports;
 * - `outputTypes` restricts dispatch to the listed clone-safe outputs, matched
 *   against `emit` or else `defaultOutput`; other outputs (for example Black's
 *   class-bearing document and runtime outputs) stay on the caller thread;
 * - `transferInput: true` transfers a whole-buffer input instead of cloning
 *   it, detaching the caller's buffer, so declare it only when the caller owns
 *   that buffer exclusively. Input is cloned by default.
 *
 * Format options and path context cross only when clone-safe: primitives,
 * ArrayBuffers, typed arrays, Dates, arrays and plain objects. Functions,
 * symbols, class instances and constructors send the read to the main-thread
 * fallback; shared references and cycles are accepted.
 *
 * A host may have no workers, or a worker may fail, so `Read` and `ReadFormat`
 * fall back to the main-thread loader whenever the worker is the cause:
 *
 * - no `Worker` global, or the Worker constructor throws (a bad URL, a content
 *   security policy, a blocked origin): the loader is unusable until Reset(),
 *   and every read goes to the fallback;
 * - a fatal `error` or `messageerror` event (the worker's own module failed to
 *   load, or the worker died): the same, and the reads it held run on the
 *   fallback instead of rejecting;
 * - the worker cannot import a format module, or the module lacks the export
 *   (`CJS_RESOURCE_WORKER_MODULE_UNAVAILABLE`): that module is unusable until
 *   Reset(), and its reads, this one included, run on the fallback.
 *
 * Each logs once, on the ResMan channel: a notice when the platform has no
 * Worker (Node, tools-core), which is expected, and a warning otherwise. A read that fails inside a working
 * worker (a fetch that 404s, bytes the format rejects) is not a worker
 * failure: the main thread would fail the same way, so its error reaches the
 * caller. `Execute` itself never falls back. A read whose input was
 * transferred (`transferInput`) cannot fall back, because the input is gone.
 * No timeout exists: a worker that never answers leaves its read pending.
 */
export class CjsResManWorkerLoader
{
  /** Main-thread loader that serves operations the worker cannot. Set by the constructor. */
  fallback = null;

  /** Creates the Worker from `workerUrl` and `workerOptions`. Set by the constructor. */
  workerFactory = null;

  /** Module worker entry URL. Set by the constructor. */
  workerUrl = null;

  /** Options passed to the Worker constructor. Set by the constructor. */
  workerOptions = null;

  /** Whether worker execution may be used. */
  enabled = true;

  /** Whether worker creation or the worker itself failed; reads use the fallback until Reset(). */
  failed = false;

  /** The attached Worker-compatible instance, or null before Enable(). */
  worker = null;

  /** Format module URLs the worker could not import; their reads use the fallback until Reset(). */
  unusableModules = new Set();

  /** Errors that rejected pending requests because the worker failed, not because a job did. */
  _workerFailures = new WeakSet();

  /** Whether the worker's failure has been logged since the last Reset(). */
  _failureLogged = false;

  /** `_OnError` bound to this loader for add/removeEventListener. Set by the constructor. */
  _boundError = null;

  /** `_OnMessage` bound to this loader for add/removeEventListener. Set by the constructor. */
  _boundMessage = null;

  /** Next request id to send. */
  _nextId = 1;

  /** Pending requests by id. */
  _pending = new Map();

  /**
   * @param {object} [options={}] Worker construction and fallback options.
   * @param {CjsResManMainThreadLoader|object} [options.fallback] Unsupported-operation fallback.
   * @param {Worker|object} [options.worker] Existing Worker-compatible instance.
   * @param {(url: string|URL, options: object) => Worker|object} [options.workerFactory] Worker factory.
   * @param {string|URL} [options.workerUrl] Module worker entry URL.
   * @param {object} [options.workerOptions] Options passed to the Worker constructor.
   * @param {boolean} [options.enabled=true] Whether worker execution may be used.
   */
  constructor(options = {}) {
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      throw new TypeError("CjsResManWorkerLoader options must be an object.");
    }

    this.fallback = options.fallback || new CjsResManMainThreadLoader();
    this.workerFactory = options.workerFactory || CjsResManWorkerLoader._defaultWorkerFactory;
    if (typeof this.workerFactory !== "function") {
      throw new TypeError("CjsResManWorkerLoader workerFactory must be a function.");
    }
    this.workerUrl = options.workerUrl
      || new URL("./CjsResManWorker.js", import.meta.url);
    this.workerOptions = {
      ...DEFAULT_WORKER_OPTIONS,
      ...(options.workerOptions || {})
    };
    this.enabled = options.enabled !== false;
    this.failed = false;
    this.worker = options.worker || null;
    this._boundMessage = event => this._OnMessage(event);
    this._boundError = event => this._OnError(event);
    if (this.worker) this._Attach(this.worker);
  }

  /**
   * Enable and lazily create the configured worker.
   *
   * @param {string|URL} [workerUrl] Optional replacement worker URL.
   * @returns {boolean} Whether a worker is ready.
   */
  Enable(workerUrl = this.workerUrl) {
    this.enabled = true;
    if (workerUrl !== undefined && workerUrl !== null) this.workerUrl = workerUrl;
    if (this.worker) return true;
    if (this.failed) return false;

    try {
      const worker = this.workerFactory(this.workerUrl, this.workerOptions);
      if (!worker || typeof worker.postMessage !== "function") {
        throw new TypeError("Worker factory did not return a Worker-compatible object.");
      }
      this.worker = worker;
      this._Attach(worker);
      return true;
    } catch (error) {
      this.worker = null;
      this.failed = true;
      // A platform with no Worker at all (Node, tools-core) is expected, so it is a notice.
      const noWorker = this.workerFactory === CjsResManWorkerLoader._defaultWorkerFactory && typeof Worker === "undefined";
      this._LogFailure(error, noWorker ? CcpLog.LogType.LOGTYPE_NOTICE : CcpLog.LogType.LOGTYPE_WARN);
      return false;
    }
  }

  /**
   * Stop worker use and reject every pending request.
   *
   * @param {*} [reason] Optional failure reason.
   * @returns {CjsResManWorkerLoader} This loader.
   */
  Disable(reason = null) {
    const worker = this.worker;
    if (worker) {
      this._Detach(worker);
      worker.terminate();
    }
    this.worker = null;
    this.enabled = false;
    this.failed = reason !== null && reason !== undefined;

    if (this._pending.size) {
      const error = CjsResManWorkerLoader._normalizeWorkerError(
        reason || CjsResManWorkerLoader._createWorkerUnavailableError("Resource worker was disabled.")
      );
      this._workerFailures.add(error);
      for (const request of this._pending.values()) {
        CjsResManWorkerLoader._cleanupPendingRequest(request);
        request.reject(error);
      }
      this._pending.clear();
    }
    return this;
  }

  /**
   * Clear a previous creation/fatal failure so a later enable can retry.
   *
   * @returns {CjsResManWorkerLoader} This loader.
   */
  Reset() {
    this.failed = false;
    this.enabled = true;
    this.unusableModules.clear();
    this._failureLogged = false;
    return this;
  }

  /**
   * Replace the unsupported-operation fallback.
   *
   * @param {CjsResManMainThreadLoader} fallback The main-thread loader.
   * @returns {CjsResManWorkerLoader} This loader.
   */
  SetFallback(fallback) {
    this.fallback = fallback;
    return this;
  }

  /**
   * Report whether worker execution is configured and constructible.
   *
   * @returns {boolean}
   */
  IsAvailable() {
    return this.enabled && (Boolean(this.worker) || this.Enable());
  }

  /**
   * Read a source through its declared worker request, falling back when the
   * source is not worker-aware or a worker cannot be created.
   *
   * @param {object|Function} source Source implementation.
   * @param {string} path Normalized resource path.
   * @param {object} [options={}] Source options.
   * @returns {Promise<*>|*} Source result.
   */
  Read(source, path, options = {}) {
    // A host's source may leave CreateWorkerRequest out; its reads then stay on the main thread.
    if (!source.CreateWorkerRequest) return this.fallback.Read(source, path, options);

    const request = CjsResManWorkerLoader._normalizeWorkerRequest(source.CreateWorkerRequest(path, options));
    if (!request || !this.IsAvailable()) {
      return this.fallback.Read(source, path, options);
    }
    const transfer = CjsResManWorkerLoader._normalizeTransferList(request.transfer);
    return this.Execute(request.operation, request.payload, {
      signal: request.signal || options.signal,
      transfer
    }).catch(error => {
      // A transferred buffer is detached once posted, so the main thread cannot read it again.
      if (!this._workerFailures.has(error) || transfer.length > 0) throw error;
      return this.fallback.Read(source, path, options);
    });
  }

  /**
   * Test whether a registered format can be safely dispatched to this worker.
   *
   * @param {object} descriptor Registered format descriptor.
   * @param {object} [formatOptions={}] Normalized format options.
   * @param {object|null} [context=null] Clone-safe normalized resource path context.
   * @returns {boolean}
   */
  CanReadFormat(descriptor, formatOptions = {}, context = null) {
    if (!descriptor.Format) {
      formatOptions = descriptor.GetConfiguration(formatOptions);
      const request = descriptor.GetWorkerRequest(formatOptions);
      return Boolean(request && !this.unusableModules.has(String(request.module))
        && CjsResManWorkerLoader._canCloneWorkerValue(request.options)
        && CjsResManWorkerLoader._canCloneWorkerValue(context) && this.IsAvailable());
    }
    const declaration = CjsResManWorkerLoader._normalizeFormatWorkerDeclaration(descriptor);
    return Boolean(
      declaration
      && !this.unusableModules.has(declaration.module)
      && CjsResManWorkerLoader._isWorkerFormatOutputSupported(declaration, formatOptions)
      && CjsResManWorkerLoader._canCloneWorkerValue(formatOptions)
      && CjsResManWorkerLoader._canCloneWorkerValue(context)
      && this.IsAvailable()
    );
  }

  /**
   * Execute a worker-safe format reader or use the main-thread fallback.
   *
   * Inputs are cloned by default so shared source-cache ownership is not
   * detached. A format may explicitly declare `transferInput: true` when its
   * caller guarantees exclusive ownership.
   *
   * @param {object} descriptor Registered format descriptor.
   * @param {*} input Reader input.
   * @param {object} [formatOptions={}] Normalized format options.
   * @param {object|null} [context=null] Clone-safe normalized resource path context.
   * @returns {Promise<*>} Format result.
   */
  ReadFormat(descriptor, input, formatOptions = {}, context = null) {
    if (!descriptor.Format) {
      formatOptions = descriptor.GetConfiguration(formatOptions);
      const request = descriptor.GetWorkerRequest(formatOptions);
      if (!request || this.unusableModules.has(String(request.module))
        || !CjsResManWorkerLoader._canCloneWorkerValue(request.options)
        || !CjsResManWorkerLoader._canCloneWorkerValue(context) || !this.IsAvailable()) {
        return this.fallback.ReadFormat(descriptor, input, formatOptions, context);
      }
      // Source cache bytes remain attached. Only the worker's output is transferred.
      return this.Execute(Operation.FORMAT_READ, {
        ...request, input, context, nativeData: true
      }).then(
        data => descriptor.FinishRead(data, formatOptions, context),
        error => this._FallBackFromFormatRead(error, String(request.module), false,
          () => this.fallback.ReadFormat(descriptor, input, formatOptions, context))
      );
    }
    const declaration = CjsResManWorkerLoader._normalizeFormatWorkerDeclaration(descriptor);
    if (!declaration
      || this.unusableModules.has(declaration.module)
      || !CjsResManWorkerLoader._isWorkerFormatOutputSupported(declaration, formatOptions)
      || !CjsResManWorkerLoader._canCloneWorkerValue(formatOptions)
      || !CjsResManWorkerLoader._canCloneWorkerValue(context)
      || !this.IsAvailable()) {
      return this.fallback.ReadFormat(descriptor, input, formatOptions, context);
    }

    const transfer = declaration.transferInput
      ? CjsResManWorkerLoader._getExclusiveInputTransferables(input)
      : [];
    return this.Execute(Operation.FORMAT_READ, {
      module: declaration.module,
      exportName: declaration.exportName,
      input,
      options: formatOptions,
      context
    }, { transfer }).catch(error => this._FallBackFromFormatRead(error, declaration.module, transfer.length > 0,
      () => this.fallback.ReadFormat(descriptor, input, formatOptions, context)));
  }

  /**
   * Decide what a failed worker format read becomes: the fallback's read when
   * the worker was the cause, else the error itself.
   *
   * @param {*} error The worker read's rejection.
   * @param {string} module The format module the worker was asked to import.
   * @param {boolean} transferred Whether the input was transferred, and is gone.
   * @param {() => Promise<*>} readHere Reads the same input on the fallback.
   * @returns {Promise<*>} The fallback's result.
   * @throws {*} The error, when a working worker reported it or the input is gone.
   */
  _FallBackFromFormatRead(error, module, transferred, readHere) {
    const moduleUnavailable = error.code === MODULE_UNAVAILABLE;
    if (moduleUnavailable && !this.unusableModules.has(module)) {
      this.unusableModules.add(module);
      CcpLog.CCP_LOGWARN_CH(s_ch, "Resource worker cannot import %s (%s); its reads run on the main thread.",
        module, error.message);
    }
    if ((!moduleUnavailable && !this._workerFailures.has(error)) || transferred) throw error;
    return readHere();
  }

  /**
   * Dispatch one operation using the stable worker message protocol.
   *
   * @param {string} operation Operation name.
   * @param {*} payload Structured-cloneable operation payload.
   * @param {object} [options={}] Transfer and cancellation options.
   * @returns {Promise<*>} Worker result.
   */
  Execute(operation, payload, options = {}) {
    if (typeof operation !== "string" || operation.trim() === "") {
      return Promise.reject(new TypeError("Worker operation must be a non-empty string."));
    }
    if (!this.IsAvailable()) {
      const error = CjsResManWorkerLoader._createWorkerUnavailableError();
      this._workerFailures.add(error);
      return Promise.reject(error);
    }
    const signal = options.signal || null;
    if (signal !== null && signal.aborted) return Promise.reject(CjsResManWorkerLoader._createAbortError(signal.reason));

    const id = this._nextId++;
    let resolve;
    let reject;
    const promise = new Promise((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    const request = {
      id,
      resolve,
      reject,
      signal,
      onAbort: null
    };
    if (signal && typeof signal.addEventListener === "function") {
      request.onAbort = () => {
        if (!this._pending.delete(id)) return;
        CjsResManWorkerLoader._cleanupPendingRequest(request);
        try {
          this.worker.postMessage({
            type: Message.CANCEL,
            id
          });
        } catch {
          // The local abort remains authoritative if the worker is already gone.
        }
        reject(CjsResManWorkerLoader._createAbortError(signal.reason));
      };
      signal.addEventListener("abort", request.onAbort, { once: true });
    }
    this._pending.set(id, request);

    try {
      this.worker.postMessage({
        type: Message.EXECUTE,
        id,
        operation,
        payload
      }, CjsResManWorkerLoader._normalizeTransferList(options.transfer));
    } catch (error) {
      this._pending.delete(id);
      CjsResManWorkerLoader._cleanupPendingRequest(request);
      reject(error);
    }
    return promise;
  }

  /**
   * Return the number of unresolved worker requests.
   *
   * @returns {number}
   */
  GetPendingCount() {
    return this._pending.size;
  }

  /**
   * Attach this loader's result and failure listeners to a worker.
   * A worker without `addEventListener` gets `onmessage`, `onerror` and `onmessageerror` handlers instead.
   *
   * @param {Worker|object} worker The worker.
   */
  _Attach(worker) {
    if (typeof worker.addEventListener === "function") {
      worker.addEventListener("message", this._boundMessage);
      worker.addEventListener("error", this._boundError);
      worker.addEventListener("messageerror", this._boundError);
    } else {
      worker.onmessage = this._boundMessage;
      worker.onerror = this._boundError;
      worker.onmessageerror = this._boundError;
    }
  }

  /**
   * Detach this loader's result and failure listeners from a worker.
   * A worker without `removeEventListener` has its handlers cleared when they are this loader's.
   *
   * @param {Worker|object} worker The worker.
   */
  _Detach(worker) {
    if (typeof worker.removeEventListener === "function") {
      worker.removeEventListener("message", this._boundMessage);
      worker.removeEventListener("error", this._boundError);
      worker.removeEventListener("messageerror", this._boundError);
    } else {
      if (worker.onmessage === this._boundMessage) worker.onmessage = null;
      if (worker.onerror === this._boundError) worker.onerror = null;
      if (worker.onmessageerror === this._boundError) worker.onmessageerror = null;
    }
  }

  /**
   * Settle the pending request identified by one worker result message.
   * A message that is not a result, or names no pending request, is ignored.
   *
   * @param {MessageEvent} event The worker message; `data` holds `type`, `id`, `ok`, and `result` or `error`.
   */
  _OnMessage(event) {
    const data = event.data;
    if (!data || data.type !== Message.RESULT) return;
    const request = this._pending.get(data.id);
    if (!request) return;
    this._pending.delete(data.id);
    CjsResManWorkerLoader._cleanupPendingRequest(request);
    if (data.ok) request.resolve(data.result);
    else request.reject(CjsResManWorkerLoader._normalizeWorkerError(data.error));
  }

  /**
   * Disable worker execution after a fatal worker or message failure.
   * The failure is logged once until `Reset`.
   *
   * @param {ErrorEvent|MessageEvent|Event} event The worker's `error` or `messageerror` event.
   */
  _OnError(event) {
    const reason = event.error || event;
    this.Disable(reason);
    this._LogFailure(reason, CcpLog.LogType.LOGTYPE_WARN);
  }

  /**
   * Log, once until Reset(), that the worker is unavailable and reads run on the main thread.
   *
   * @param {*} reason The failure.
   * @param {number} type LogType: a notice when the platform has no Worker, else a warning.
   * @returns {void}
   */
  _LogFailure(reason, type) {
    if (this._failureLogged) return;
    this._failureLogged = true;
    CcpLog.LogFuncChannel(s_ch, type, 0, "Resource worker unavailable (%s); reads run on the main thread.",
      reason.message || reason.type || String(reason));
  }

  /**
   * Creates a host Worker or throws when Worker is unavailable.
   *
   * @param {string|URL} url Worker script URL.
   * @param {WorkerOptions} [options] Options passed to the host Worker constructor.
   * @returns {Worker} Newly constructed worker.
   */
  static _defaultWorkerFactory(url, options)
  {
    if (typeof Worker === "undefined") {
      throw new ReferenceError("Browser Worker is not available.");
    }
    return new Worker(url, options);
  }

  /**
   * Normalizes an optional source-worker operation and its transfer list.
   *
   * @param {object|false|null|undefined} request Source worker request, or a value disabling worker dispatch.
   * @returns {{operation: string, payload: *, signal: *, transfer: Array<*>}|null} Normalized request, or null when disabled.
   */
  static _normalizeWorkerRequest(request)
  {
    if (request === null || request === undefined || request === false) return null;
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      throw new TypeError("CreateWorkerRequest must return an object or null.");
    }
    if (typeof request.operation !== "string" || request.operation.trim() === "") {
      throw new TypeError("Worker source request requires a non-empty operation.");
    }
    return {
      operation: request.operation,
      payload: request.payload,
      signal: request.signal || null,
      transfer: CjsResManWorkerLoader._normalizeTransferList(request.transfer)
    };
  }

  /**
   * Resolves the worker module, export and outputs declared by a descriptor or format class.
   *
   * @param {object} descriptor Format descriptor with a Format class and an optional worker declaration.
   * @returns {{module: string, exportName: string, outputTypes: string[]|null, defaultOutput: string|undefined, transferInput: boolean}|null} Resolved declaration, or null when no usable module is declared.
   */
  static _normalizeFormatWorkerDeclaration(descriptor)
  {
    const { Format } = descriptor;
    const declaration = descriptor.worker || Format.worker;
    if (!declaration) return null;

    const value = typeof declaration === "string"
      ? { module: declaration }
      : declaration;
    if (!value || typeof value !== "object" || !value.module) return null;
    return {
      module: String(value.module),
      exportName: String(value.exportName || Format.getID()),
      outputTypes: Array.isArray(value.outputTypes)
        ? value.outputTypes.map(String)
        : null,
      defaultOutput: value.defaultOutput === undefined
        ? undefined
        : String(value.defaultOutput),
      transferInput: value.transferInput === true
    };
  }

  /**
   * Checks the requested or default output against the declared worker outputs.
   *
   * @param {{outputTypes: string[]|null, defaultOutput: string|undefined}} declaration Normalized worker declaration.
   * @param {object} formatOptions Format options whose emit value selects the output.
   * @returns {boolean} Whether the declaration supports the selected output.
   */
  static _isWorkerFormatOutputSupported(declaration, formatOptions)
  {
    if (!declaration.outputTypes) return true;
    const output = formatOptions.emit ?? declaration.defaultOutput;
    return output !== undefined && declaration.outputTypes.includes(String(output));
  }

  /**
   * Returns the supplied transfer array or an empty array and rejects other values.
   *
   * @param {Array<*>|null|undefined} value Supplied transfer list.
   * @returns {Array<*>} The supplied array, or a new empty array; elements are not validated.
   */
  static _normalizeTransferList(value)
  {
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) {
      throw new TypeError("Worker transfer list must be an array.");
    }
    return value;
  }

  /**
   * Returns the input buffer when the input spans its whole buffer, otherwise an empty array.
   *
   * @param {*} input Candidate buffer or buffer view.
   * @returns {Array<ArrayBuffer|SharedArrayBuffer>} The input buffer or a full-span view's backing buffer, otherwise an empty array.
   */
  static _getExclusiveInputTransferables(input)
  {
    if (input instanceof ArrayBuffer) return [ input ];
    if (ArrayBuffer.isView(input)
      && input.byteOffset === 0
      && input.byteLength === input.buffer.byteLength) {
      return [ input.buffer ];
    }
    return [];
  }

  /**
   * Checks the supported primitive, array, plain-object, buffer and date subset, allowing shared references and cycles.
   *
   * @param {*} value Candidate worker value.
   * @param {Set<object>} [seen=new Set()] Objects already visited during this traversal.
   * @returns {boolean} Whether the value graph contains only supported cloneable values.
   */
  static _canCloneWorkerValue(value, seen = new Set())
  {
    if (value === null || value === undefined) return true;
    const type = typeof value;
    if (type === "string" || type === "number" || type === "boolean" || type === "bigint") {
      return true;
    }
    if (type !== "object") return false;
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value) || value instanceof Date) {
      return true;
    }
    // A REVISIT IS NOT A REFUSAL. `seen` is a visited set, never unwound, so it
    // cannot tell a cycle from a shared subobject - and `structuredClone` handles
    // BOTH. Returning false here rejected `{ a: shared, b: shared }`, an entirely
    // ordinary options shape, and silently cost the worker dispatch for it.
    if (seen.has(value)) return true;
    seen.add(value);
    if (Array.isArray(value)) {
      return value.every(entry => CjsResManWorkerLoader._canCloneWorkerValue(entry, seen));
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return false;
    return Object.values(value).every(entry => CjsResManWorkerLoader._canCloneWorkerValue(entry, seen));
  }

  /**
   * Removes the pending request's abort listener when installed.
   *
   * @param {{signal: AbortSignal|object|null|undefined, onAbort: Function|null}} request Pending request and its abort listener.
   * @returns {void}
   */
  static _cleanupPendingRequest(request)
  {
    if (request.signal && request.onAbort
      && typeof request.signal.removeEventListener === "function") {
      request.signal.removeEventListener("abort", request.onAbort);
    }
  }

  /**
   * Creates an error identifying an unavailable resource worker.
   *
   * @param {string} [message="Resource worker is unavailable."] Failure message.
   * @returns {Error} Error named CjsResManWorkerUnavailableError with code CJS_RESOURCE_WORKER_UNAVAILABLE.
   */
  static _createWorkerUnavailableError(message = "Resource worker is unavailable.")
  {
    const error = new Error(message);
    error.name = "CjsResManWorkerUnavailableError";
    error.code = "CJS_RESOURCE_WORKER_UNAVAILABLE";
    return error;
  }

  /**
   * Preserves an Error reason or creates an AbortError with the ABORT_ERR code.
   *
   * @param {*} [reason] Original Error or value used as the abort message.
   * @returns {Error} Original Error, or a new AbortError with code ABORT_ERR.
   */
  static _createAbortError(reason)
  {
    if (reason instanceof Error) return reason;
    const error = new Error(reason === undefined ? "Resource worker request was aborted." : String(reason));
    error.name = "AbortError";
    error.code = "ABORT_ERR";
    return error;
  }

  /**
   * Preserves an Error or reconstructs the worker diagnostic fields on a new error.
   *
   * @param {*} value Original Error or serialized worker diagnostic.
   * @returns {Error} Original Error, or an Error carrying the available worker diagnostic fields.
   */
  static _normalizeWorkerError(value)
  {
    if (value instanceof Error) return value;
    const error = new Error(value.message || "Resource worker operation failed.");
    error.name = value.name || "CjsResManWorkerError";
    for (const key of [ "code", "operation", "path", "status", "statusText" ]) {
      if (value[key] !== undefined) error[key] = value[key];
    }
    return error;
  }
}

meta.define("CjsResManWorkerLoader")(CjsResManWorkerLoader);
