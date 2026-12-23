import { CjsFormat, toJsonAcyclic } from "#resource/format";
import { CjsBlackRecordReader } from "./CjsBlackRecordReader.js";

/** The format's extension and magic (BlackReader.cpp:54). */
const EXTENSION = ".black";
const FOURCC = 0xb1acf11e;

const OUTPUT_JSON = "json";
const OUTPUT_PAYLOAD = "payload";
const OUTPUTS = new Set([ OUTPUT_JSON, OUTPUT_PAYLOAD ]);

/**
 * The Black file's authored records as plain data, read by CjsBlackRecordReader without building objects. Its one
 * consumer is Graphene's SOF draft store, which reads SOF records itself; this format goes when that store moves to
 * `cjs.sof` with the rest of Graphene's SOF code. Black objects load through resMan (`LoadObject`, whose reader
 * `GetReaderForStream` makes).
 */
export class CjsBlackFormat extends CjsFormat
{
    /** The default output: "json" or "payload". */
    _emit = OUTPUT_JSON;

    /**
     * @param {{emit?: string}} [options] The default output.
     */
    constructor(options = {})
    {
        super();
        this.SetConfiguration(options);
    }

    /**
     * Sets the default output.
     *
     * @param {{emit?: string}} [options] Format values.
     * @returns {CjsBlackFormat} This format.
     */
    SetConfiguration(options = {})
    {
        this._emit = CjsBlackFormat._normalizeOptions(options, this._emit).emit;
        return this;
    }

    /**
     * The format values, with per-call ones applied.
     *
     * @param {{emit?: string}} [options] Per-call values.
     * @returns {{emit: string}} The values.
     */
    GetConfiguration(options = {})
    {
        return CjsBlackFormat._normalizeOptions(options, this._emit);
    }

    /**
     * Reads with the default output.
     * It reads through `CjsBlackFormat.read` with this format's values.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Black bytes.
     * @param {{emit?: string}} [options={}] Per-call values.
     * @returns {object} The payload (json: as JSON-compatible data).
     */
    Read(input, options = {})
    {
        return CjsBlackFormat.read(input, this.GetConfiguration(options));
    }

    /**
     * Reads the payload: the file's authored records.
     * It reads through `CjsBlackFormat.readPayload` with this format's values.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Black bytes.
     * @param {{emit?: string}} [options={}] Per-call values.
     * @returns {{comments: object[], object: object}} The payload.
     */
    ReadPayload(input, options = {})
    {
        return CjsBlackFormat.readPayload(input, this.GetConfiguration(options));
    }

    /**
     * Converts format output to JSON-compatible data.
     *
     * @param {any} value Format output.
     * @returns {any} Plain JSON-compatible data.
     */
    ToJSON(value)
    {
        return CjsBlackFormat.toJSON(value);
    }

    /**
     * One-shot read with the requested output.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Black bytes.
     * @param {{emit?: string}} [options] Format values.
     * @returns {object} The payload (json: as JSON-compatible data).
     */
    static read(input, options = {})
    {
        const { emit } = CjsBlackFormat._normalizeOptions(options, OUTPUT_JSON);
        const payload = CjsBlackFormat.readPayload(input);
        return emit === OUTPUT_JSON ? CjsBlackFormat.toJSON(payload) : payload;
    }

    /**
     * One-shot payload read: the file's records, with each object's class
     * and shared objects as `_id`/`_ref`.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Black bytes.
     * @param {{emit?: string}} [options] Format values.
     * @returns {{comments: object[], object: object}} The payload.
     */
    static readPayload(input, options = {})
    {
        CjsBlackFormat._normalizeOptions(options, OUTPUT_PAYLOAD);
        return new CjsBlackRecordReader().ReadRecord(CjsBlackFormat._view(input));
    }

    /**
     * JSON-compatible conversion.
     *
     * @param {any} value Format output.
     * @returns {any} Plain JSON-compatible data.
     */
    static toJSON(value)
    {
        return toJsonAcyclic(value, "Reader");
    }

    /**
     * Whether the bytes start with Black's magic.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Candidate bytes.
     * @returns {boolean} True when the little-endian Black magic is present.
     */
    static probeSupport(input)
    {
        if (!(input instanceof ArrayBuffer) && !ArrayBuffer.isView(input)) return false;
        const view = input instanceof ArrayBuffer ? new DataView(input) : new DataView(input.buffer, input.byteOffset, input.byteLength);
        return view.byteLength >= 4 && view.getUint32(0, true) === FOURCC;
    }

    static
    {
      CjsFormat.register(this, "CjsBlackFormat");
    }

    static extensions = [ EXTENSION ];

    static fourCC = FOURCC;

    static outputs = CjsFormat.defineOutputs({
        json: { default: true, decoded: true },
        payload: { decoded: true }
    });

    /**
     * The format values: only the output is a choice.
     *
     * @param {{emit?: string}} options Values to apply.
     * @param {string} emit The output when none is given.
     * @returns {{emit: string}} The values.
     * @throws {TypeError} For an unknown option or output.
     */
    static _normalizeOptions(options, emit)
    {
        for (const key of Object.keys(options))
        {
            if (key !== "emit") throw new TypeError(`CjsBlackFormat: unknown option "${key}".`);
        }
        const value = options.emit ?? emit;
        if (!OUTPUTS.has(value)) throw new TypeError(`CjsBlackFormat: unknown output "${value}".`);
        return { emit: value };
    }

    /**
     * A byte view over the input.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Black bytes.
     * @returns {Uint8Array} The view.
     * @throws {TypeError} When the input is not bytes.
     */
    static _view(input)
    {
        if (input instanceof Uint8Array) return input;
        if (input instanceof ArrayBuffer) return new Uint8Array(input); // alloc: returned input-sized byte view; shares the caller's buffer
        if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength); // alloc: returned byte view preserves the caller's offset and length
        throw new TypeError("CjsBlackFormat reads bytes: an ArrayBuffer or a view of one.");
    }
}
