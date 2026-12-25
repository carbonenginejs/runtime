import { canCloneFormatOptions } from "./workerOptions.js";
import { StreamType } from "../consts/streamType.js";

/**
 * A format's registered id for diagnostic messages. The format registry is
 * local to this class, so standalone formats need no engine imports.
 *
 * @param {Function} Constructor A CjsFormat subclass.
 * @returns {string} The registered id.
 */
function FormatName(Constructor)
{
  return Constructor.getID();
}

/**
 * One declared output, as built by `CjsFormat.defineOutputs`.
 *
 * @typedef {object} CjsFormatOutputCapability
 * @property {string} output Output selector.
 * @property {number} outputStreams Carbon StreamType flags, zero for non-stream outputs.
 * @property {boolean} hasVideo Derived from `outputStreams`.
 * @property {boolean} hasAudio Derived from `outputStreams`.
 * @property {string} role "runtime" or "debug".
 * @property {string} readMode "sync" or "async".
 * @property {boolean} decoded Whether the output is decoded.
 * @property {boolean} passthrough Whether the output passes the source through.
 * @property {boolean} default Whether this is the default output.
 * @property {string[]} probes Probe variant names that map to this output.
 * @property {string[]} requires Declared requirements.
 */

/**
 * One declared write input, as built by `CjsFormat.defineInputs`.
 *
 * @typedef {object} CjsFormatInputCapability
 * @property {string} input Payload name.
 * @property {string} writeMode "sync" or "async".
 * @property {boolean} lossy Whether writing from this input loses data.
 * @property {boolean} default Whether this is the default input.
 * @property {string[]} options Declared option names.
 */

/**
 * A normalized format support report, returned by `getSupport` and
 * `verifySupport`.
 *
 * @typedef {object} CjsFormatSupportReport
 * @property {string} format Format identity.
 * @property {string} source "path", "buffer" or a caller-provided source.
 * @property {boolean} recognized Whether the format recognized the input.
 * @property {string} output Selected output, or "".
 * @property {boolean} supported Whether the selected output is usable.
 * @property {boolean} verified Whether the real read path ran.
 * @property {string} preferredOutput Output the format prefers, or "".
 * @property {string} reason Human-readable explanation.
 * @property {object|null} metadata Inspection metadata, when any.
 * @property {object|null} capability The selected output entry.
 * @property {object[]} outputs Every declared output with its support state.
 * @property {string[]} warnings Warnings.
 * @property {string[]} errors Error messages.
 * @property {object|null} error Structured error from verification.
 */

const OUTPUT_ROLE_RUNTIME = "runtime";
const OUTPUT_ROLE_DEBUG = "debug";
const READ_MODE_SYNC = "sync";
const READ_MODE_ASYNC = "async";

/**
 * Decorator-free base for every concrete format facade.
 *
 * The format subpaths must remain directly importable from authored source, so
 * this base carries no decorators. Formats return plain support reports;
 * CjsResourceProbe.create__Report() is the optional resource-layer normalization.
 *
 * A concrete format declares these statics (checked by validateContract):
 * - an id, registered with `CjsFormat.register(this, id)` in a static initialization block;
 * - `extensions`: lowercase dotted suffixes offered for routing;
 * - `outputs`: the defineOutputs map of exact output selectors;
 * - `requestResponseType`: how the source is acquired (default "arraybuffer");
 * - `worker`: null, or a browser-worker execution descriptor.
 *
 * An output descriptor carries `output`, `outputStreams` (Carbon StreamType flags), `role`, `readMode`,
 * `decoded`, `passthrough`, `default`, `probes` and `requires`. It declares
 * a reader path; it never claims that path has run for a given input.
 * outputStreams uses Carbon StreamType bits (zero for non-stream outputs);
 * containers declare the stream kinds their representation can carry.
 * hasVideo and hasAudio are derived checks, never separate declarations.
 *
 * Four questions stay separate: `is` (boolean routing), `inspect`
 * (structure), `getSupport` (advice, never verified) and `verifySupport`
 * (proof by the real read). Routing uses `is` or a route probe only; support
 * reports never select a route, so a decoder limitation cannot change which
 * format owns the bytes.
 */
export class CjsFormat
{
  /** Optional plain resource metadata; a concrete format creates its own cache. */
  static resCache = null;

  /** The format's default read options, merged under each call's. */
  options = {};

  /** Our per-registration worker policy, separate from decoder options. */
  _workerEnabled = true;

  /**
   * Create a format facade with caller-owned default options.
   * @param {object|null} [options] Default read options.
   */
  constructor(options = null)
  {
    this.options = { ...(options || {}) };
  }

  /**
   * Apply caller-provided instance defaults.
   *
   * @param {object|null} [values=null] Options merged over the current ones.
   * @returns {this} This format.
   */
  SetConfiguration(values = null)
  {
    this.options = { ...this.options, ...(values || {}) };
    return this;
  }

  /**
   * Return caller-provided instance defaults.
   *
   * @param {object|null} [options=null] Per-call overrides.
   * @returns {object} A copy of the effective instance options.
   */
  GetConfiguration(options = null)
  {
    return { ...this.options, ...(options || {}) };
  }

  /**
   * Set our registration's worker permission.
   * @param {boolean} enabled Whether this registration may execute in a worker.
   * @returns {this} This format.
   */
  SetWorkerEnabled(enabled)
  {
    this._workerEnabled = enabled;
    return this;
  }

  /**
   * Describe our transferable read, or keep it on the caller thread.
   * @param {object} [options={}] Per-call decoder options.
   * @returns {object|null} Module, export and plain options, or null.
   */
  GetWorkerRequest(options = {})
  {
    const declaration = this.constructor.worker;
    const values = this.GetConfiguration(options);
    if (!this._workerEnabled || !declaration || !canCloneFormatOptions(values)) return null;
    const output = values.emit ?? declaration.defaultOutput;
    if (declaration.outputTypes && !declaration.outputTypes.includes(output)) return null;
    return { module: String(declaration.module),
      exportName: declaration.exportName || FormatName(this.constructor), options: values };
  }

  /**
   * Our internal data operation; formats may keep standalone output APIs separate.
   * @param {*} input Source bytes.
   * @param {object} [options={}] Per-call decoder options.
   * @param {object|null} [context=null] Resource path context.
   * @returns {Promise<*>} Data suitable for the format's finish operation.
   */
  async ReadDataAsync(input, options = {}, context = null)
  {
    return this.ReadAsync(input, options, context);
  }

  /**
   * Finish our internal read once on the main thread.
   * @param {*} data Decoded data or transferred buffers.
   * @param {object} [_options={}] Per-call decoder options.
   * @param {object|null} [_context=null] Resource path context.
   * @returns {*} Published data, unchanged.
   */
  FinishRead(data, _options = {}, _context = null)
  {
    return data;
  }

  /**
   * Read through the concrete instance implementation.
   *
   * @param {Uint8Array|ArrayBuffer|string} _input Source bytes, or a resource path.
   * @param {object|null} [_options=null] Read options.
   * @throws {Error} When the subclass does not implement it.
   */
  Read(_input, _options = null)
  {
    const error = new Error(`${FormatName(this.constructor)}.Read is not implemented.`);
    error.code = "CJS_FORMAT_READ_NOT_IMPLEMENTED";
    throw error;
  }

  /**
   * Async instance read; synchronous readers inherit this exact fallback.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Read options.
   * @returns {Promise<*>} The format-specific read result.
   */
  async ReadAsync(input, options = null)
  {
    return this.Read(input, options);
  }

  /**
   * Inspect with the instance's normalized options when available.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Inspection options.
   * @returns {object} Format-specific structural metadata.
   */
  Inspect(input, options = null)
  {
    const values = this.GetConfiguration(options || {});
    return this.constructor.inspect(input, values);
  }

  /**
   * Return the cheap, unverified support report for this instance profile.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Support options.
   * @returns {CjsFormatSupportReport} The advisory report.
   */
  GetSupport(input, options = null)
  {
    const values = this.GetConfiguration(options || {});
    return this.constructor.getSupport(input, values);
  }

  /**
   * Exercise one exact output through the real asynchronous read path.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Support options.
   * @returns {Promise<CjsFormatSupportReport>} The verified report.
   */
  VerifySupport(input, options = null)
  {
    const values = this.GetConfiguration(options || {});
    return this.constructor.verifySupport(input, values);
  }

  /**
   * Static read boundary. Concrete formats normally override this; the base
   * fallback supports the few formats implemented only as instance readers.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Read options.
   * @returns {*} The format-specific read result.
   * @throws {Error} When neither the static nor the instance read is implemented.
   */
  static read(input, options = null)
  {
    const reader = new this(options || {});
    if (reader.Read === CjsFormat.prototype.Read)
    {
      const error = new Error(`${this.name}.read is not implemented.`);
      error.code = "CJS_FORMAT_READ_NOT_IMPLEMENTED";
      throw error;
    }
    return reader.Read(input, options || {});
  }

  /**
   * Async read boundary used by support verification and resource loading.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Read options.
   * @returns {Promise<*>} The format-specific read result.
   */
  static async readAsync(input, options = null)
  {
    if (Object.hasOwn(this, "read")) return this.read(input, options || {});
    const reader = new this(options || {});
    return reader.ReadAsync(input, options || {});
  }

  /**
   * Synchronous structural metadata accessor.
   *
   * Inspection answers what the input is. It does not claim that any decoder
   * output works in the current environment.
   *
   * @param {Uint8Array|ArrayBuffer|string} _input Source bytes, or a resource path.
   * @param {object|null} [_options=null] Inspection options.
   * @returns {object} Format-specific structural metadata.
   * @throws {Error} When the subclass does not implement it.
   */
  static inspect(_input, _options = null)
  {
    const error = new Error(`${this.name}.inspect is not implemented.`);
    error.code = "CJS_FORMAT_INSPECT_NOT_IMPLEMENTED";
    throw error;
  }

  /**
   * Cheap synchronous identification used only for route selection.
   *
   * The filename is the resource's path when the caller has one, and null
   * otherwise. This base answer ignores it; a format whose identity depends on
   * its extension (TGA has no magic bytes) overrides `is` and reads it.
   *
   * @param {string|null} _filename Resource path, or null.
   * @param {*} input Candidate input.
   * @param {object|null} [options] Probe options.
   * @returns {boolean} Whether this format claims the input.
   */
  static is(_filename, input, options = null)
  {
    try
    {
      if (Object.hasOwn(this, "probeSupport"))
      {
        return recognizesProbe(this.probeSupport(input, options || {}));
      }
      this.inspect(input, options || {});
      return true;
    }
    catch
    {
      return false;
    }
  }

  /**
   * Format-specific cheap support probe hook.
   *
   * Concrete formats may override this with header/environment reasoning. The
   * public getSupport() method normalizes its result into the uniform contract.
   *
   * A probe that returns no `variants` already reports every declared output
   * as supported whenever the input is recognised and `supported` is not
   * false or "none", so an override is only worth writing for a condition
   * the output declaration cannot express.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Probe options.
   * @returns {object} A plain support report for getSupport() to normalize.
   */
  static probeSupport(input, options = null)
  {
    try
    {
      return {
        format: this.getID(),
        source: typeof input === "string" ? "path" : "buffer",
        recognized: true,
        metadata: this.inspect(input, options || {}),
        reason: "Container structure recognized."
      };
    }
    catch (error)
    {
      return {
        format: this.getID(),
        source: typeof input === "string" ? "path" : "buffer",
        recognized: false,
        metadata: null,
        reason: error.message || "Input was not recognized.",
        errors: [ error.message || "Input was not recognized." ]
      };
    }
  }

  /**
   * Cheap synchronous output support report.
   *
   * This is advisory: it may use headers, structure, and current environment
   * features, but never claims that the decoder ran. Every output entry is
   * therefore returned with verified:false.
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Support options.
   * @param {string} [options.emit] Output to select.
   * @param {string} [options.source] Source label used when the probe gives none.
   * @returns {CjsFormatSupportReport} The advisory report.
   */
  static getSupport(input, options = null)
  {
    const values = options && typeof options === "object" ? options : {};
    let report;
    try
    {
      report = this.probeSupport(input, values);
    }
    catch (error)
    {
      report = {
        format: this.getID(),
        source: typeof input === "string" ? "path" : "buffer",
        recognized: false,
        reason: error.message || "Support probe failed.",
        errors: [ error.message || "Support probe failed." ]
      };
    }
    return normalizeSupportReport(this, report, values);
  }

  /**
   * Prove one exact output by exercising the real asynchronous reader.
   *
   * This is an explicit diagnostic/capability operation. Normal resource
   * loading calls readAsync() once and treats its successful result as proof;
   * it must not verify and then decode the same payload a second time.
   *
   * Proof is output-specific: `options.emit` selects the output, defaulting to
   * the declared default. An undeclared output fails with
   * CJS_FORMAT_OUTPUT_UNDECLARED without running a reader. Otherwise the
   * report has `verified: true` and either `supported: true` or a structured
   * `error` (name, code, message, details, cause).
   *
   * @param {Uint8Array|ArrayBuffer|string} input Source bytes, or a resource path.
   * @param {object|null} [options=null] Support options.
   * @param {string} [options.emit] Output to verify.
   * @returns {Promise<CjsFormatSupportReport>} The verified report.
   */
  static async verifySupport(input, options = null)
  {
    const values = options && typeof options === "object" ? options : {};
    const report = this.getSupport(input, values);
    const capability = this.getOutputCapability(report.output);

    if (!capability)
    {
      const message = report.output
        ? `${FormatName(this)} declares no output ${JSON.stringify(report.output)}.`
        : `${FormatName(this)} declares no verifiable default output.`;
      return {
        ...report,
        supported: false,
        verified: true,
        reason: message,
        error: {
          name: "Error",
          code: "CJS_FORMAT_OUTPUT_UNDECLARED",
          message
        }
      };
    }

    try
    {
      await this.readAsync(input, { ...values, emit: capability.output });
      return createVerification(report, capability, true, null);
    }
    catch (error)
    {
      return createVerification(report, capability, false, error);
    }
  }

  /**
   * Return the canonical declaration for one output selector.
   *
   * @param {string|null} [output=null] Output name, or null for the default.
   * @returns {CjsFormatOutputCapability|null} The declaration, or null.
   */
  static getOutputCapability(output = null)
  {
    if (!output)
    {
      return Object.values(this.outputs).find(entry => entry.default) || null;
    }
    const normalized = String(output).toLowerCase();
    return Object.values(this.outputs).find(entry =>
      entry.output.toLowerCase() === normalized) || null;
  }

  /**
   * Whether this format can be written, optionally from one named input.
   *
   * @param {string} [input] Payload name, or omitted for "at all".
   * @returns {boolean} True when a matching input is declared.
   */
  static canWrite(input = null)
  {
    return this.getInputCapability(input) !== null;
  }

  /**
   * Look up one declared write input, or the default when none is named.
   *
   * @param {string|null} [input=null] Payload name, or null for the default.
   * @returns {CjsFormatInputCapability|null} The declaration, or null.
   */
  static getInputCapability(input = null)
  {
    if (!input)
    {
      return Object.values(this.inputs).find(entry => entry.default) || null;
    }
    const normalized = String(input).toLowerCase();
    return Object.values(this.inputs).find(entry =>
      entry.input.toLowerCase() === normalized) || null;
  }

  /**
   * Validate one format's authoritative input map.
   *
   * Mirrors `defineOutputs`, including the one-default rule: a format that can
   * be written from several payloads still has one obvious answer to "write
   * this", and leaving that to argument order is how a caller ends up writing
   * the wrong thing silently.
   *
   * `lossy` is declared rather than inferred. It is the fact a caller most
   * needs before choosing a writer - a converter that reaches for JPEG to save
   * space and destroys an alpha channel it needed has made a mistake nothing
   * downstream can detect.
   *
   * @param {Object<string, object>} [definitions={}] Input descriptors by name.
   * @returns {Object<string, CjsFormatInputCapability>} The validated input map.
   * @throws {TypeError} When the map or a descriptor is invalid.
   */
  static defineInputs(definitions = {})
  {
    if (!definitions || typeof definitions !== "object" || Array.isArray(definitions))
    {
      throw new TypeError("CjsFormat.defineInputs requires an object map.");
    }

    const inputs = {};
    let defaults = 0;
    for (const [ input, definition ] of Object.entries(definitions))
    {
      if (!input || !definition || typeof definition !== "object" || Array.isArray(definition))
      {
        throw new TypeError("Each format input requires a non-empty name and descriptor.");
      }
      const writeMode = definition.writeMode || READ_MODE_SYNC;
      if (![ READ_MODE_SYNC, READ_MODE_ASYNC ].includes(writeMode))
      {
        throw new TypeError(`Format input ${input} has invalid writeMode ${JSON.stringify(writeMode)}.`);
      }
      if (definition.default === true) defaults++;
      inputs[input] = {
        input,
        writeMode,
        lossy: definition.lossy === true,
        default: definition.default === true,
        options: [ ...(definition.options || []) ]
      };
    }
    if (defaults > 1) throw new TypeError("A format may declare only one default input.");
    if (Object.keys(inputs).length > 0 && defaults !== 1)
    {
      throw new TypeError("A format with inputs must declare exactly one default input.");
    }
    return inputs;
  }

  /**
   * Validate one format's authoritative output map.
   *
   * @param {Object<string, object>} [definitions={}] Output descriptors by name.
   * @returns {Object<string, CjsFormatOutputCapability>} The validated output map.
   * @throws {TypeError} When the map or a descriptor is invalid.
   */
  static defineOutputs(definitions = {})
  {
    if (!definitions || typeof definitions !== "object" || Array.isArray(definitions))
    {
      throw new TypeError("CjsFormat.defineOutputs requires an object map.");
    }

    const outputs = {};
    let defaults = 0;
    for (const [ output, definition ] of Object.entries(definitions))
    {
      if (!output || !definition || typeof definition !== "object" || Array.isArray(definition))
      {
        throw new TypeError("Each format output requires a non-empty name and descriptor.");
      }
      const role = definition.role || OUTPUT_ROLE_RUNTIME;
      const readMode = definition.readMode || READ_MODE_SYNC;
      if (![ OUTPUT_ROLE_RUNTIME, OUTPUT_ROLE_DEBUG ].includes(role))
      {
        throw new TypeError(`Format output ${output} has invalid role ${JSON.stringify(role)}.`);
      }
      if (![ READ_MODE_SYNC, READ_MODE_ASYNC ].includes(readMode))
      {
        throw new TypeError(`Format output ${output} has invalid readMode ${JSON.stringify(readMode)}.`);
      }
      if (definition.default === true) defaults++;
      const outputStreams = definition.outputStreams ?? 0;
      if (!Number.isInteger(outputStreams) || outputStreams < 0 || outputStreams > StreamType.STREAM_AUDIO_VIDEO)
      {
        throw new TypeError("Format output " + output + " requires a valid StreamType mask.");
      }
      const probes = definition.probes ?? definition.probe ?? output;
      outputs[output] = {
        output,
        outputStreams,
        get hasVideo() { return Boolean(this.outputStreams & StreamType.STREAM_VIDEO); },
        get hasAudio() { return Boolean(this.outputStreams & StreamType.STREAM_AUDIO); },
        role,
        readMode,
        decoded: definition.decoded === true,
        passthrough: definition.passthrough === true,
        default: definition.default === true,
        probes: (Array.isArray(probes) ? probes : [ probes ]).map(String),
        requires: [ ...(definition.requires || []) ]
      };
    }
    if (defaults > 1) throw new TypeError("A format may declare only one default output.");
    if (Object.keys(outputs).length > 0 && defaults !== 1)
    {
      throw new TypeError("A format with outputs must declare exactly one default output.");
    }
    return outputs;
  }

  /**
   * Assert the canonical format surface without requiring optional outputs.
   *
   * @param {Function} Constructor A CjsFormat subclass.
   * @throws {TypeError} When the subclass breaks the format surface.
   */
  static validateContract(Constructor)
  {
    Constructor.getID();
    if (!Array.isArray(Constructor.extensions))
    {
      throw new TypeError(`${FormatName(Constructor)} must declare extensions.`);
    }
    if (!Constructor.outputs || typeof Constructor.outputs !== "object"
      || Array.isArray(Constructor.outputs))
    {
      throw new TypeError(`${FormatName(Constructor)} must declare outputs.`);
    }
    if (typeof Constructor.requestResponseType !== "string" || !Constructor.requestResponseType)
    {
      throw new TypeError(`${FormatName(Constructor)} must declare a requestResponseType.`);
    }
    if (Constructor.worker !== null)
    {
      if (!Constructor.worker || typeof Constructor.worker !== "object")
      {
        throw new TypeError(`${FormatName(Constructor)}.worker must be null or a descriptor object.`);
      }
      if (typeof Constructor.worker.module !== "string" || !Constructor.worker.module
        || typeof Constructor.worker.exportName !== "string" || !Constructor.worker.exportName
        || !Array.isArray(Constructor.worker.outputTypes))
      {
        throw new TypeError(`${FormatName(Constructor)}.worker has an invalid execution descriptor.`);
      }
      for (const output of Constructor.worker.outputTypes)
      {
        if (!Constructor.getOutputCapability(output))
        {
          throw new TypeError(`${FormatName(Constructor)}.worker names undeclared output ${JSON.stringify(output)}.`);
        }
      }
      if (Constructor.worker.defaultOutput && !Constructor.getOutputCapability(Constructor.worker.defaultOutput))
      {
        throw new TypeError(`${FormatName(Constructor)}.worker names an undeclared default output.`);
      }
    }
    for (const retired of [ "type", "inputTypes", "outputTypes", "debugOutputTypes", "implementationStatus" ])
    {
      if (Object.hasOwn(Constructor, retired))
      {
        throw new TypeError(`${FormatName(Constructor)} must not declare retired static ${retired}.`);
      }
    }
    let defaults = 0;
    for (const [ output, capability ] of Object.entries(Constructor.outputs))
    {
      if (capability.output !== output)
      {
        throw new TypeError(`${FormatName(Constructor)} output ${output} has a mismatched descriptor.`);
      }
      if (capability.default) defaults++;
    }
    if (Object.keys(Constructor.outputs).length > 0 && defaults !== 1)
    {
      throw new TypeError(`${FormatName(Constructor)} must declare exactly one default output.`);
    }
  }

  static OutputType = Object.freeze({
    AUDIO: "audio",
    CMF: "cmf",
    DOCUMENT: "document",
    GR2: "gr2",
    IMAGE: "image",
    JSON: "json",
    MEDIA: "media",
    METADATA: "metadata",
    OGG: "ogg",
    PAYLOAD: "payload",
    PCM: "pcm",
    RAW: "raw",
    RGBA: "rgba",
    RUNTIME: "runtime",
    SCHEMA: "schema",
    SHADER: "shader",
    SHARED: "shared",
    TEXTURE: "texture",
    VIDEO: "video"
  });

  /**
   * Format class to registered id. Read only through getID().
   *
   * @type {Map<Function, string>}
   */
  static _ids = new Map();

  /**
   * Register a format class's id. Each concrete format calls this from a
   * static initialization block in its own class body, so a class that did not
   * register itself has no id, even when its parent did.
   *
   * @param {Function} Format The format class.
   * @param {string} id The format's stable, non-empty identity.
   * @returns {void}
   * @throws {TypeError} When the id is not a non-empty string.
   * @throws {Error} When the class is already registered, or another class holds the id.
   */
  static register(Format, id)
  {
    if (typeof id !== "string" || !id)
    {
      throw new TypeError(`${Format.name} must register a non-empty string id.`);
    }

    if (CjsFormat._ids.has(Format))
    {
      throw new Error(`${Format.name} is already registered as "${CjsFormat._ids.get(Format)}".`);
    }

    for (const [ Other, otherId ] of CjsFormat._ids)
    {
      if (otherId === id)
      {
        throw new Error(`Format id "${id}" is already held by ${Other.name}.`);
      }
    }

    CjsFormat._ids.set(Format, id);
  }

  /**
   * Get this format class's registered id: callers ask the format they hold,
   * `Format.getID()`. Every read of a format id goes through here, and a class
   * answers only for its own registration.
   *
   * @returns {string} The registered id.
   * @throws {TypeError} When the class is not a registered format.
   */
  static getID()
  {
    const id = CjsFormat._ids.get(this);

    if (id === undefined)
    {
      throw new TypeError(`${this.name} is not a registered format.`);
    }

    return id;
  }

  static extensions = [];

  /**
   * Whether an extension (without the dot) is one of this format's, case-insensitively: Carbon's image handlers'
   * CheckExtension (Tr2ImageHandler.h:74-80), which the IO hubs ask every format.
   *
   * @param {string} extension Extension.
   * @returns {boolean} Whether this format reads it.
   */
  static checkExtension(extension)
  {
    const wanted = `.${extension.toLowerCase()}`;

    return this.extensions.includes(wanted);
  }

  static outputs = {};

  /**
   * What this format can be written FROM, empty when it cannot be written.
   *
   * The counterpart of `outputs`, and empty by default so that declaring a
   * writer is a deliberate act and every existing format keeps saying "read
   * only" without being touched. A caller asks `canWrite()` rather than
   * probing for a `write` method, because the presence of a function is not a
   * contract - it says nothing about what payload it takes or whether the
   * result is lossy.
   */
  static inputs = {};

  static requestResponseType = "arraybuffer";

  static worker = null;
}

function normalizeSupportReport(Format, rawReport, options)
{
  const raw = typeof rawReport === "boolean"
    ? { recognized: rawReport, supported: rawReport }
    : rawReport && typeof rawReport === "object" ? rawReport : {};
  const requested = options.emit ?? null;
  const capability = Format.getOutputCapability(requested);
  const legacyVariants = Array.isArray(raw.variants) ? raw.variants : [];
  const rawPositive = raw.supported === true
    || raw.supported === "full"
    || raw.supported === "partial";
  const recognized = raw.recognized === true
    || (raw.recognized !== false && (raw.metadata != null || rawPositive));

  const outputs = Object.values(Format.outputs).map(entry =>
  {
    const variant = findLegacyVariant(entry, legacyVariants);
    const supported = variant
      ? variant.supported === true
      : recognized && (legacyVariants.length === 0 ? raw.supported !== false && raw.supported !== "none" : false);
    const { codec, reason, requires } = variant ?? {};
    return {
      ...entry,
      supported,
      verified: false,
      codec: codec || "",
      reason: reason
        || raw.reason
        || (supported ? "Output appears usable from structural evidence." : "Output was not supported by the structural probe."),
      requires: [ ...(requires || entry.requires) ]
    };
  });

  const selected = capability
    ? outputs.find(entry => entry.output === capability.output) || null
    : null;
  // The declared default is consulted BEFORE falling back to declaration
  // order. `default: true` is the format stating which output it wants asked
  // for, so ignoring it here meant a probe had to repeat that choice by hand as
  // `preferredOutput` — and a format whose outputs are all `role: "debug"`
  // (webp, gif) otherwise resolved to whichever happened to be declared first.
  // An explicit `raw.preferredOutput` still wins, because that is the probe
  // reporting a per-input decision rather than a standing preference.
  const usable = outputs.find(entry => entry.supported && entry.role === OUTPUT_ROLE_RUNTIME)
    || outputs.find(entry => entry.supported && entry.default)
    || outputs.find(entry => entry.supported);
  const preferredOutput = resolvePreferredOutput(raw.preferredOutput, outputs) || (usable ? usable.output : "");

  const format = Format.getID();

  return {
    format,
    source: raw.source || options.source || "buffer",
    recognized,
    output: capability ? capability.output : requested === null ? "" : String(requested),
    supported: selected !== null && selected.supported,
    verified: false,
    preferredOutput,
    reason: (selected !== null && selected.reason) || raw.reason || (recognized ? "Input recognized." : "Input not recognized."),
    metadata: raw.metadata ?? null,
    capability: selected,
    outputs: outputs,
    warnings: [ ...(raw.warnings || []) ],
    errors: [ ...(raw.errors || []) ],
    error: null
  };
}

function recognizesProbe(report)
{
  if (report === true) return true;
  if (!report || typeof report !== "object" || report.recognized === false) return false;
  return report.recognized === true
    || report.supported === true
    || report.supported === "full"
    || report.supported === "partial"
    || report.metadata != null;
}

function findLegacyVariant(capability, variants)
{
  const probes = new Set(capability.probes.map(value => value.toLowerCase()));
  const matches = variants.filter(variant =>
  {
    for (const value of [ variant.output, variant.kind ])
    {
      if (value != null && probes.has(String(value).toLowerCase())) return true;
    }
    return false;
  });
  const output = capability.output.toLowerCase();
  return matches.find(variant => String(variant.output || "").toLowerCase() === output)
    || matches.find(variant => String(variant.kind || "").toLowerCase() === output)
    || matches.find(variant => variant.supported === true)
    || matches[0]
    || null;
}

function resolvePreferredOutput(preferredOutput, outputs)
{
  if (!preferredOutput) return "";
  const normalized = String(preferredOutput).toLowerCase();
  const direct = outputs.find(entry => entry.output.toLowerCase() === normalized);
  return direct ? direct.output : "";
}

function createVerification(report, capability, supported, error)
{
  const errorReport = error ? serializeError(error) : null;
  const outputs = report.outputs.map(entry => entry.output === capability.output
    ? {
      ...entry,
      supported,
      verified: true,
      reason: supported ? "The real asynchronous read path completed successfully." : errorReport.message
    }
    : entry);
  return {
    ...report,
    recognized: supported ? true : report.recognized,
    supported,
    verified: true,
    reason: supported ? "The real asynchronous read path completed successfully." : errorReport.message,
    capability: outputs.find(entry => entry.output === capability.output) || null,
    outputs: outputs,
    errors: errorReport ? [ ...report.errors, errorReport.message ] : report.errors,
    error: errorReport
  };
}

function serializeError(error)
{
  const details = {};
  for (const [ key, value ] of Object.entries(error))
  {
    if ([ "name", "code", "message", "cause" ].includes(key)) continue;
    details[key] = value;
  }
  return {
    name: error.name || "Error",
    code: error.code || "CJS_FORMAT_VERIFY_FAILED",
    message: error.message || String(error),
    details: details,
    cause: error.cause
      ? {
        name: error.cause.name || "Error",
        code: error.cause.code || "",
        message: error.cause.message || String(error.cause)
      }
      : null
  };
}

export const CjsFormatOutputRole = Object.freeze({
  RUNTIME: OUTPUT_ROLE_RUNTIME,
  DEBUG: OUTPUT_ROLE_DEBUG
});

export const CjsFormatReadMode = Object.freeze({
  SYNC: READ_MODE_SYNC,
  ASYNC: READ_MODE_ASYNC
});
