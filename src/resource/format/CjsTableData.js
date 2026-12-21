/**
 * A column of a table: its name and type, and what the source declares of it.
 *
 * @typedef {object} CjsTableColumn
 * @property {string} name The column's name, as the source spells it.
 * @property {string} type A `CjsTableData.Type` name.
 * @property {boolean} [primaryKey] True when the column identifies the row.
 * @property {{table: string, column: string}} [reference] The table and column the value identifies a row of.
 * @property {boolean} [optional] True when a row may leave the column out or hold null.
 * @property {string} [description] Documentation only.
 */

/**
 * The type of a row key held apart from the row (a null keyPath).
 *
 * @typedef {object} CjsTableKey
 * @property {string} type A `CjsTableData.Type` name.
 * @property {boolean} [primaryKey] True when the key identifies the row.
 */

/**
 * Our common decoded table representation: rows and a small schema, the output every table reader translates into. The
 * class is an in-process builder; GetData emits the same plain cjstables document in browsers, Node and workers.
 * Queries and joins stay with consumers. No persistence engine, schema registry, field renaming or hydration is involved.
 * Carbon's db describes a column by its name and type, a row by its column list, and returns rows as rowsets.
 *
 * Modelled on: ColumnDescriptor (db/ColumnDescriptor.h:30-42)
 * Modelled on: RowDescriptor (db/RowDescriptor.h:35-62)
 * Modelled on: NSession (db/NSession.h:12)
 */
export class CjsTableData
{
    /**
     * Column types. A reader translates each type its source declares into one of these, and throws on a type with
     * none. All but `plain` and `map` are `type` decorator names without `@type.`. `array` is a list, `plain` a plain
     * object and `map` a keyed collection whose keys are unique; nothing inside them is typed.
     */
    static Type = {
        boolean: "boolean",
        uint8: "uint8",
        int32: "int32",
        uint32: "uint32",
        int64: "int64",
        uint64: "uint64",
        float32: "float32",
        float64: "float64",
        string: "string",
        wstring: "wstring",
        path: "path",
        uint8Array: "uint8Array",
        array: "array",
        plain: "plain",
        map: "map"
    };

    /**
     * Validates a shared table header without acquiring records. Descriptions are nonoperational.
     *
     * @param {object} definition The table definition.
     * @returns {object} The validated copy.
     */
    static defineTable(definition)
    {
        const table = structuredClone(definition);
        if (!table || typeof table.name !== "string" || !table.name.trim()) throw new TypeError("A table requires a name");
        if (!Array.isArray(table.columns) || !table.columns.length) throw new TypeError("A table requires columns");
        if (table.description !== undefined && typeof table.description !== "string") throw new TypeError("Table description must be a string");
        AssertColumns(table.columns);
        return table;
    }

    /**
     * Emits the column-oriented revision using the same header accepted by TnyDatabase.
     *
     * @param {object} definition The table definition.
     * @param {object[]} records The rows.
     * @param {object} [metadata] Metadata kept with the revision.
     * @returns {object} The revision document.
     */
    static writeRows(definition, records, metadata = {})
    {
        const table = this.defineTable(definition);
        const entries = [];
        for (const row of records)
        {
            const entry = table.columns.map(column => Object.hasOwn(row, column.name) ? row[column.name] : null);
            if (entry.some(value => value === undefined)) throw new TypeError("Undefined table cells are invalid; use null");
            entries.push(entry);
        }
        return structuredClone({ format: "cjstables", version: 2, metadata, tables: [{ ...table, entries }] });
    }

    /**
     * Decodes one column-oriented table to ordinary records without class hydration.
     *
     * @param {object} document The revision document.
     * @param {string} name The table's name.
     * @returns {object[]} The rows.
     */
    static readRows(document, name)
    {
        if (document.format !== "cjstables" || document.version !== 2 || !Array.isArray(document.tables))
            throw new TypeError("Expected column-oriented cjstables version 2");
        const source = document.tables.find(table => table.name === name);
        if (!source) throw new Error(`Unknown table ${name}`);
        const table = this.defineTable(source);
        if (!Array.isArray(source.entries)) throw new TypeError("Table entries must be an array");
        return source.entries.map(entry =>
        {
            if (!Array.isArray(entry) || entry.length !== table.columns.length || entry.some(value => value === undefined))
                throw new TypeError("Invalid column row");
            return Object.fromEntries(table.columns.map((column, index) => [column.name, structuredClone(entry[index])]));
        });
    }

    static className = "CjsTableData";
    /** The tables by name, each with its key path, columns and records. */
    tables = new Map();
    /** The caller's provenance for the table set. */
    metadata = {};

    /**
     * Create an empty table set with caller-owned provenance.
     * @param {object} [metadata={}] Structured-cloneable source facts.
     */
    constructor(metadata = {})
    {
        this.metadata = metadata;
    }

    /**
     * Declare one table. A null keyPath means keys live separately from values.
     * @param {string} name Table name.
     * @param {object} [options={}] Key and column metadata.
     * @param {string|null} [options.keyPath=null] Literal field holding a row key, when present.
     * @param {CjsTableKey|null} [options.key=null] The type of a key held apart from its row, when the source declares one.
     * @param {CjsTableColumn[]} [options.columns=[]] The columns the source declares, with no name conversion.
     * @returns {CjsTableData} This builder.
     */
    AddTable(name, { keyPath = null, key = null, columns = [] } = {})
    {
        if (typeof name !== "string" || !name) throw new TypeError("Table name must be nonempty");
        if (keyPath !== null && (typeof keyPath !== "string" || !keyPath)) throw new TypeError("Invalid table keyPath");
        if (key !== null) AssertType(key.type, "the key");
        if (!Array.isArray(columns)) throw new TypeError("Invalid table columns");
        AssertColumns(columns);
        if (this.tables.has(name)) throw new Error(`Duplicate table ${name}`);
        this.tables.set(name, { name, keyPath, key, columns: [...columns], records: new Map() });
        return this;
    }

    /**
     * Append a row without coercing its key or touching nested values.
     * @param {string} name Table name.
     * @param {string|number|bigint} key Stable row key; numeric and string keys differ.
     * @param {*} value Plain structured-cloneable value, including nested maps and bytes.
     * @returns {CjsTableData} This builder.
     */
    Add(name, key, value)
    {
        const table = this._Table(name);
        assertKey(key);
        if (table.records.has(key)) throw new Error(`Duplicate ${name} record key ${String(key)}`);
        if (table.keyPath !== null && (!value || value[table.keyPath] !== key))
            throw new TypeError(`Record key disagrees with ${name}.${table.keyPath}`);
        table.records.set(key, value);
        return this;
    }

    /**
     * Lookup retains an explicit found flag because null is valid table data.
     * @param {string} name Table name.
     * @param {string|number|bigint} key Row key.
     * @returns {{found: boolean, value: *}} The row or a miss.
     */
    Get(name, key)
    {
        const records = this._Table(name).records;
        return records.has(key) ? { found: true, value: records.get(key) } : { found: false, value: null };
    }

    /**
     * Iterate the table without materializing another array.
     * @param {string} name Table name.
     * @returns {IterableIterator<Array<*>>} Key/value entries.
     */
    Entries(name)
    {
        return this._Table(name).records.entries();
    }

    /**
     * The table data: its plain cjstables document. Entries must be structured-cloneable; they are borrowed here, and
     * postMessage/structuredClone owns transport copies. `SetData` reads it back.
     * @returns {object} A versioned cjstables document.
     */
    GetData()
    {
        const tables = [];
        for (const table of this.tables.values())
            tables.push({ name: table.name, keyPath: table.keyPath, key: table.key, columns: [...table.columns], entries: Array.from(table.records) });
        return { format: "cjstables", version: 1, metadata: this.metadata, tables };
    }

    /**
     * Export bounded documents, each independently cloneable across a worker boundary.
     * @param {number} [size=256] Maximum rows per document.
     * @returns {Generator<object>} Table documents in insertion order; empty tables are retained.
     */
    *Batches(size = 256)
    {
        if (!Number.isSafeInteger(size) || size < 1) throw new RangeError("Batch size must be positive");
        for (const table of this.tables.values())
        {
            let batch = new CjsTableData(this.metadata).AddTable(table.name, table);
            let count = 0;
            for (const [key, value] of table.records)
            {
                batch.Add(table.name, key, value);
                if (++count === size)
                {
                    yield batch.GetData();
                    batch = new CjsTableData(this.metadata).AddTable(table.name, table);
                    count = 0;
                }
            }
            if (count || table.records.size === 0) yield batch.GetData();
        }
    }

    /**
     * Reconstruct a builder from a worker result or concatenate streamed documents.
     * @param {object} document A cjstables version-one document.
     * @returns {CjsTableData} This builder.
     */
    Append(document)
    {
        if (document.format !== "cjstables" || document.version !== 1 || !Array.isArray(document.tables))
            throw new TypeError("Expected cjstables version 1");
        const pending = new CjsTableData();
        for (const source of document.tables)
        {
            if (!pending.tables.has(source.name)) pending.AddTable(source.name, source);
            AssertSameTable(pending._Table(source.name), source);
            for (const [key, value] of source.entries) pending.Add(source.name, key, value);
        }
        for (const source of pending.tables.values())
        {
            const target = this.tables.get(source.name);
            if (!target) continue;
            AssertSameTable(target, source);
            for (const key of source.records.keys())
                if (target.records.has(key)) throw new Error(`Duplicate ${source.name} record key ${String(key)}`);
        }
        for (const source of pending.tables.values())
        {
            if (!this.tables.has(source.name)) this.AddTable(source.name, source);
            for (const [key, value] of source.records) this.Add(source.name, key, value);
        }
        return this;
    }

    /**
     * Reads table data (`GetData`'s document, including one delivered by a worker) into this empty builder: its
     * metadata, then its tables (`Append`).
     * @param {object} document A cjstables document.
     * @returns {CjsTableData} This builder.
     */
    SetData(document)
    {
        this.metadata = document.metadata ?? {};
        return this.Append(document);
    }

    /**
     * Import records whose key is a literal field, or their ordinal when keyPath is null.
     * @param {Iterable<*>} records Rows in source order.
     * @param {object} [options={}] Table metadata.
     * @param {string} [options.name="records"] Table name.
     * @param {string|null} [options.keyPath=null] Explicit key field; never inferred from casing.
     * @param {object} [options.metadata={}] Provenance.
     * @returns {CjsTableData} A single-table builder.
     */
    static fromRecords(records, { name = "records", keyPath = null, metadata = {} } = {})
    {
        const result = new CjsTableData(metadata).AddTable(name, { keyPath });
        let ordinal = 0;
        for (const row of records) result.Add(name, keyPath === null ? ordinal++ : row[keyPath], row);
        return result;
    }

    /**
     * Resolve a declared table without silently creating a new namespace.
     * @param {string} name Table name.
     * @returns {object} The internal table record.
     */
    _Table(name)
    {
        const table = this.tables.get(name);
        if (!table) throw new Error(`Unknown table ${name}`);
        return table;
    }
}

/** The names of `CjsTableData.Type`. */
const TYPES = new Set(Object.values(CjsTableData.Type));

/**
 * Reject a type that is not a `CjsTableData.Type` name.
 * @param {*} type Candidate type.
 * @param {string} label What carries it, for the error.
 * @returns {void}
 */
function AssertType(type, label)
{
    if (!TYPES.has(type)) throw new TypeError(`Invalid type for ${label}`);
}

/**
 * Validate column descriptors: unique names, a type name, and the optional facts with their types.
 * @param {CjsTableColumn[]} columns Candidate columns.
 * @returns {void}
 */
function AssertColumns(columns)
{
    const names = new Set();
    for (const column of columns)
    {
        if (!column || typeof column.name !== "string" || !column.name || names.has(column.name))
            throw new TypeError("Column names must be unique nonempty strings");
        names.add(column.name);
        AssertType(column.type, column.name);
        if (column.primaryKey !== undefined && typeof column.primaryKey !== "boolean") throw new TypeError("primaryKey must be boolean");
        if (column.optional !== undefined && typeof column.optional !== "boolean") throw new TypeError("optional must be boolean");
        if (column.reference !== undefined && (typeof column.reference.table !== "string" || !column.reference.table
            || typeof column.reference.column !== "string" || !column.reference.column))
            throw new TypeError(`Invalid reference for ${column.name}`);
        if (column.description !== undefined && typeof column.description !== "string") throw new TypeError("Column description must be a string");
    }
}

/**
 * Reject a table document whose key or columns differ from the declared table's.
 * @param {object} target The declared table.
 * @param {object} source The incoming table document.
 * @returns {void}
 */
function AssertSameTable(target, source)
{
    if (target.keyPath !== source.keyPath || JSON.stringify(target.key) !== JSON.stringify(source.key)
        || JSON.stringify(target.columns) !== JSON.stringify(source.columns))
        throw new TypeError(`Incompatible table metadata for ${source.name}`);
}

/**
 * Validate scalar identities without rounding wide integers or coercing strings.
 * @param {*} key Candidate key.
 * @returns {void}
 */
function assertKey(key)
{
    if (typeof key === "string" || typeof key === "bigint" || Number.isSafeInteger(key)) return;
    throw new TypeError("Table keys must be strings, safe integers or bigints");
}
