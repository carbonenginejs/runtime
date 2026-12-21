import { CjsFormat } from "../../format/CjsFormat.js";
import { CjsTableData } from "../../format/CjsTableData.js";
import { ReadColumns } from "./core/sqliteSchema.js";
import { ReadHeader, TableRows } from "./core/sqlitePages.js";
import { ReadRecord, SqliteError } from "./core/sqliteRecords.js";

const OUTPUT_JSON = "json";
const OUTPUT_PAYLOAD = "payload";
const OUTPUT_RAW = "raw";
const MASTER_ROOT_PAGE = 1;

/**
 * Reads a SQLite 3 container as data.
 *
 * **This is a reader, not a database.** It accepts no SQL and runs no queries.
 * It returns the tables a container holds and every row of them, because that
 * is the whole of what this organization does with a SQLite file: the client's
 * `.static` containers and the prepared static data export are both opened,
 * scanned once, and closed.
 *
 * That scope is what makes it small. A query planner, an index walker, writing,
 * journalling and transactions are most of SQLite and none of this, so none of
 * them are here. Index b-tree pages are never visited: an index holds no data a
 * table scan does not already produce.
 *
 * It exists because the runtime resource layer is browser-safe and ships no SQLite
 * engine, so `.static` containers of the SQLite family previously needed a
 * driver injected by the caller — which meant Node, and in practice the
 * experimental `node:sqlite`. Nothing here touches a filesystem or a binding.
 *
 * Values map as the format defines them: NULL, integers, doubles, text decoded
 * with the database's own encoding, and blobs as `Uint8Array`. An integer wider
 * than `Number.MAX_SAFE_INTEGER` is returned as a `BigInt` rather than silently
 * rounded.
 */
export class CjsSqliteFormat extends CjsFormat {
  /**
   * Reports whether bytes are a SQLite container, by signature.
   *
   * @param {string|null} _filename Resource path; this format ignores it.
   * @param {Uint8Array|ArrayBuffer} input Candidate bytes.
   * @returns {boolean} True when the header signature matches.
   */
  static is(_filename, input) {
    try {
      ReadHeader(Normalize(input));

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Reports whether these bytes are a SQLite container, on the signature.
   *
   * The signature is the whole claim: the header either says
   * `SQLite format 3` or it does not, so this is verified by content rather
   * than inferred from a name — which matters because `.static` carries three
   * unrelated families and the extension proves nothing.
   *
   * @param {ArrayBuffer|ArrayBufferView} input Container bytes.
   * @param {object} [options] Probe options.
   * @returns {object} Resource probe.
   */
  static probeSupport(input, options = null) {
    const recognized = this.is(null, input);
    return {
      format: this.getID(),
      source: (options ?? {}).source || "buffer",
      recognized,
      supported: recognized,
      preferredOutput: recognized ? OUTPUT_JSON : "",
      reason: recognized
        ? "Recognized a SQLite 3 container."
        : "The header signature is not SQLite 3.",
      variants: [
        { kind: OUTPUT_JSON, supported: recognized },
        { kind: "cjstables", supported: recognized },
        { kind: OUTPUT_PAYLOAD, supported: recognized },
        { kind: OUTPUT_RAW, supported: recognized }
      ],
      metadata: recognized ? this.inspect(input) : { family: this.getID(), decodable: false }
    };
  }

  /**
   * Return header facts without reading table rows.
   *
   * @param {Uint8Array|ArrayBuffer} input Container bytes.
   * @returns {object} Family, decodability and the parsed header.
   */
  static inspect(input) {
    const header = ReadHeader(Normalize(input));
    return { family: this.getID(), decodable: true, header };
  }

  /**
   * Reads every table and row.
   *
   * @param {Uint8Array|ArrayBuffer} input Container bytes.
   * @param {object} [options] Read options.
   * @param {string} [options.emit] `cjstables`, `json`, `payload` or `raw`.
   * @param {string} [options.output] Legacy output alias.
   * @param {string[]} [options.tables] Read only these tables.
   * @returns {object} A cjstables document, or tables keyed by name for the legacy outputs.
   */
  static read(input, options = {}) {
    const output = options.emit ?? options.output ?? OUTPUT_JSON;
    if (output === "cjstables") {
      const data = new CjsTableData(options.metadata ?? {});
      for (const batch of this.readBatches(input, options)) data.Append(batch);
      return data.GetData();
    }
    const bytes = Normalize(input);
    const header = ReadHeader(bytes);
    const schema = ReadMaster(bytes, header);

    if (output === OUTPUT_RAW) {
      return { header, schema };
    }

    const wanted = options.tables ? new Set(options.tables) : null;
    const tables = {};

    for (const entry of schema) {
      if (entry.type !== "table" || (wanted && !wanted.has(entry.name))) {
        continue;
      }

      // A table with no root page holds nothing: a view, or WITHOUT ROWID.
      tables[entry.name] = entry.rootPage
        ? ReadTable(bytes, header, entry, output === OUTPUT_JSON)
        : [];
    }

    return tables;
  }

  /**
   * Reads to plain JSON-compatible values, converting blobs to arrays.
   *
   * @param {Uint8Array|ArrayBuffer} input Container bytes.
   * @param {object} [options={}] Read options, as for `read`; `emit` is forced to `json`.
   * @returns {object} Tables keyed by name, each an array of row objects.
   */
  static readJSON(input, options = {}) {
    return this.read(input, { ...options, emit: OUTPUT_JSON });
  }

  /**
   * Reads with blobs left as `Uint8Array` and wide integers as `BigInt`.
   *
   * @param {Uint8Array|ArrayBuffer} input Container bytes.
   * @param {object} [options={}] Read options, as for `read`; `emit` is forced to `payload`.
   * @returns {object} Tables keyed by name, each an array of row objects.
   */
  static readPayload(input, options = {}) {
    return this.read(input, { ...options, emit: OUTPUT_PAYLOAD });
  }

  /**
   * Returns the parsed header and `sqlite_master` entries, decoding no rows.
   *
   * @param {Uint8Array|ArrayBuffer} input Container bytes.
   * @param {object} [options={}] Read options, as for `read`; `emit` is forced to `raw`.
   * @returns {{header: object, schema: Array<object>}} Parsed header and master entries.
   */
  static readRaw(input, options = {}) {
    return this.read(input, { ...options, emit: OUTPUT_RAW });
  }

  /**
   * Lists the tables a container holds, without reading their rows.
   *
   * @param {Uint8Array|ArrayBuffer} input Container bytes.
   * @returns {Array<object>} One entry per table.
   */
  static tables(input) {
    const bytes = Normalize(input);

    return ReadMaster(bytes, ReadHeader(bytes)).filter(entry => entry.type === "table");
  }


  /**
   * Yield bounded tables while retaining SQLite rowids as external identities.
   * Blobs and wide integers retain their native representations. Optional
   * keyPaths explicitly select named identity columns for particular tables.
   * Each table's columns carry the types, primary keys and references its
   * `CREATE TABLE` declares, translated.
   * @param {ArrayBuffer|ArrayBufferView} input Database bytes.
   * @param {object} [options={}] tables, keyPaths, metadata and batchSize.
   * @returns {Generator<object>} Plain cjstables documents.
   * @throws {TypeError} When a read column has NUMERIC affinity or no declared type.
   */
  static *readBatches(input, options = {}) {
    const { batchSize = 256, keyPaths = {}, metadata = {} } = options;
    if (!Number.isSafeInteger(batchSize) || batchSize < 1) throw new RangeError("Batch size must be positive");
    const bytes = Normalize(input);
    const header = ReadHeader(bytes);
    const wanted = options.tables ? new Set(options.tables) : null;
    const master = ReadMaster(bytes, header);
    for (const entry of master) {
      if (entry.type !== "table" || (wanted && !wanted.has(entry.name))) continue;
      const columns = TableColumns(entry, master);
      const keyPath = Object.hasOwn(keyPaths, entry.name) ? keyPaths[entry.name] : null;
      let batch = new CjsTableData(metadata).AddTable(entry.name, { columns, keyPath });
      let count = 0;
      let total = 0;
      const rows = entry.rootPage ? IterateTable(bytes, header, entry, false) : [];
      for (const [rowid, value] of rows) {
        batch.Add(entry.name, keyPath === null ? rowid : value[keyPath], value);
        total++;
        if (++count === batchSize) {
          yield batch.GetData();
          batch = new CjsTableData(metadata).AddTable(entry.name, { columns, keyPath });
          count = 0;
        }
      }
      if (count || total === 0) yield batch.GetData();
    }
  }

  static worker = { module: import.meta.url, exportName: "CjsSqliteFormat", outputTypes: [ "json", "payload", "raw", "cjstables" ], defaultOutput: "json" };

  static {
    CjsFormat.register(this, "CjsSqliteFormat");
  }

  static extensions = [ ".sqlite", ".db", ".sqlite3" ];

  static outputs = CjsFormat.defineOutputs({
      json: { default: true, decoded: true },
      payload: { decoded: true },
      cjstables: { decoded: true },
      raw: { role: "debug", decoded: true }
  });
}

/** Reads `sqlite_master`, which is always the table b-tree rooted at page 1. */
function ReadMaster(bytes, header) {
  const entries = [];

  for (const row of TableRows(bytes, header, MASTER_ROOT_PAGE)) {
    const [ type, name, tableName, rootPage, sql ] = ReadRecord(row.payload, header.encoding);

    entries.push({
      type: String(type ?? ""),
      name: String(name ?? ""),
      tableName: String(tableName ?? ""),
      rootPage: Number(rootPage ?? 0),
      sql: sql === null || sql === undefined ? "" : String(sql)
    });
  }

  return entries;
}

/**
 * The table type of a declared column type, by SQLite's type affinity (sqlite.org/datatype3.html § 3.1, whose rules
 * apply in this order). INTEGER affinity is a 64-bit signed integer.
 *
 * @param {string} declared The declared type as written, or "".
 * @param {string} label The column, for the error.
 * @returns {string} A `CjsTableData.Type` name.
 * @throws {TypeError} For NUMERIC affinity, or a column with no declared type, which may hold any value.
 */
function TableType(declared, label) {
  const type = declared.toUpperCase();
  if (type.includes("INT")) return CjsTableData.Type.int64;
  if (type.includes("CHAR") || type.includes("CLOB") || type.includes("TEXT")) return CjsTableData.Type.string;
  if (type.includes("BLOB")) return CjsTableData.Type.uint8Array;
  if (type.includes("REAL") || type.includes("FLOA") || type.includes("DOUB")) return CjsTableData.Type.float64;
  throw new TypeError(declared === ""
    ? `SQLite column ${label} declares no type and has no table type`
    : `SQLite column ${label} type ${declared} has NUMERIC affinity and no table type`);
}

/**
 * The name of a table's one primary-key column, which a REFERENCES clause that names no column refers to.
 *
 * @param {object[]} master The `sqlite_master` entries.
 * @param {string} name The referenced table.
 * @returns {string} The column's name.
 * @throws {TypeError} When the table is not in the file or has no single primary-key column.
 */
function PrimaryKeyName(master, name) {
  const entry = master.find(candidate => candidate.type === "table" && candidate.name === name);
  const keys = entry === undefined ? [] : ReadColumns(entry.sql).columns.filter(column => column.primaryKey);
  if (keys.length !== 1) throw new TypeError(`SQLite reference to ${name} names no column, and ${name} has no single primary key`);
  return keys[0].name;
}

/**
 * The table's columns as its `CREATE TABLE` declares them: type, primary key and reference. A column may hold null
 * unless it is NOT NULL or the rowid's alias.
 *
 * @param {object} entry The table's `sqlite_master` entry.
 * @param {object[]} master The `sqlite_master` entries.
 * @returns {object[]} AddTable's columns.
 */
function TableColumns(entry, master) {
  const { columns, rowidAlias } = ReadColumns(entry.sql);
  return columns.map((column, index) => {
    const result = { name: column.name, type: TableType(column.type, `${entry.name}.${column.name}`) };
    if (column.primaryKey) result.primaryKey = true;
    if (column.reference !== null)
      result.reference = { table: column.reference.table, column: column.reference.column ?? PrimaryKeyName(master, column.reference.table) };
    if (!column.notNull && index !== rowidAlias) result.optional = true;
    return result;
  });
}

/** Reads one table's rows as objects, named from its `CREATE TABLE` text. */
function ReadTable(bytes, header, entry, json) {
  return Array.from(IterateTable(bytes, header, entry, json), pair => pair[1]);
}

/** Decode one row at a time; the external key is SQLite's signed integer rowid. */
function* IterateTable(bytes, header, entry, json) {
  const { names, rowidAlias } = ReadColumns(entry.sql);

  for (const row of TableRows(bytes, header, entry.rootPage)) {
    const values = ReadRecord(row.payload, header.encoding);
    const record = {};

    for (let index = 0; index < values.length; index += 1) {
      // Positional names keep a row readable when the statement could not be
      // parsed, rather than dropping columns that certainly hold data.
      const name = names[index] ?? `column${index}`;
      const value = index === rowidAlias && values[index] === null ? row.rowid : values[index];

      record[name] = json ? ToJSON(value) : value;
    }

    yield [row.rowid, record];
  }
}

/** Converts a decoded value to something `JSON.stringify` keeps losslessly. */
function ToJSON(value) {
  if (value instanceof Uint8Array) {
    return Array.from(value);
  }

  // A BigInt has no JSON form; a decimal string keeps every digit.
  return typeof value === "bigint" ? value.toString(10) : value;
}

/** Accepts the byte forms every other format here accepts. */
function Normalize(input) {
  if (input instanceof Uint8Array) {
    return input;
  }

  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }

  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }

  throw SqliteError("A SQLite container must be supplied as bytes.");
}


