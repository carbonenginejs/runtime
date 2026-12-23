/**
 * Columns, taken from the `CREATE TABLE` text SQLite stores verbatim.
 *
 * There is no column catalogue in the file: `sqlite_master` keeps the original
 * statement and nothing else, so the columns have to come from parsing it. This
 * reads each column's name, its declared type, and the PRIMARY KEY, NOT NULL and
 * REFERENCES constraints, written on the column or as a table constraint. It does
 * not evaluate checks, defaults or expressions.
 */

/** Matches the identifier forms SQLite accepts for a column name. */
const IDENTIFIER = /^(?:"((?:[^"]|"")*)"|`((?:[^`]|``)*)`|\[([^\]]*)\]|([A-Za-z_][A-Za-z0-9_$]*))/u;

/** Clauses that begin a table constraint rather than a column definition. */
const CONSTRAINTS = new Set([
  "constraint", "primary", "unique", "check", "foreign"
]);

/** The words that end a declared type and begin a column constraint. */
const TYPE_END = /\b(?:constraint|primary|not|null|unique|check|default|collate|references|generated|as)\b/iu;

/**
 * One column's declaration.
 *
 * @typedef {object} SqliteColumn
 * @property {string} name The column's name.
 * @property {string} type The declared type as written, or "" when none is.
 * @property {boolean} primaryKey True when the column is, or is part of, the primary key.
 * @property {boolean} notNull True when the column is declared NOT NULL.
 * @property {{table: string, column: string|null}|null} reference The table and column it references; a null
 *   column means the referenced table's primary key.
 */

/**
 * Splits text at top-level commas.
 *
 * Depth tracking matters because a column can carry a parenthesised type or
 * check, and quoted text can contain either a comma or a bracket.
 */
function SplitColumns(body) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;

  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];

    if (quote) {
      if (character === quote) {
        quote = null;
      }

      continue;
    }

    if (character === "\"" || character === "'" || character === "`") {
      quote = character;
    } else if (character === "[") {
      quote = "]";
    } else if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
    } else if (character === "," && depth === 0) {
      parts.push(body.slice(start, index));
      start = index + 1;
    }
  }

  parts.push(body.slice(start));

  return parts;
}

/** The name an identifier match spells, unquoted. */
function MatchName(match) {
  return (match[1] ?? match[2] ?? match[3] ?? match[4]).replace(/""/gu, "\"").replace(/``/gu, "`");
}

/** The identifiers of the first parenthesised, comma-separated list in text, such as `(a, "b")`. */
function ReadNameList(text) {
  const from = text.indexOf("(");
  return SplitColumns(text.slice(from + 1, text.indexOf(")", from)))
    .map(part => MatchName(IDENTIFIER.exec(part.trim())));
}

/**
 * The table and column a REFERENCES clause names.
 *
 * @param {string} text The clause, from REFERENCES on.
 * @returns {{table: string, column: string|null}} The column is null when the clause names none.
 */
function ReadReference(text) {
  const rest = text.replace(/^references\s*/iu, "");
  const match = IDENTIFIER.exec(rest);
  const after = rest.slice(match[0].length).trimStart();
  return { table: MatchName(match), column: after.startsWith("(") ? ReadNameList(after)[0] : null };
}

/**
 * Returns the columns declared by one `CREATE TABLE` statement.
 *
 * @param {string} sql Statement as stored in `sqlite_master`.
 * @returns {{ names: string[], rowidAlias: number, columns: SqliteColumn[] }}
 *   Names in declaration order, the index of the rowid's alias if there is
 *   one, and each column's declaration.
 */
export function ReadColumns(sql) {
  const open = sql.indexOf("(");
  const close = sql.lastIndexOf(")");

  if (open < 0 || close < open) {
    return { names: [], rowidAlias: -1, columns: [] };
  }

  const names = [];
  const columns = [];
  const tableConstraints = [];
  let rowidAlias = -1;

  for (const part of SplitColumns(sql.slice(open + 1, close))) {
    const text = part.trim();

    if (!text) {
      continue;
    }

    const match = IDENTIFIER.exec(text);

    if (!match) {
      continue;
    }

    const name = MatchName(match);

    // A table-level constraint is not a column, and its first word says so.
    if (!match[1] && !match[2] && !match[3] && CONSTRAINTS.has(name.toLowerCase())) {
      tableConstraints.push(text);
      continue;
    }

    const rest = text.slice(match[0].length);

    // An INTEGER PRIMARY KEY column IS the rowid: its record value is stored
    // as NULL and the real value only exists in the cell's rowid field.
    if (/^\s*integer\s+primary\s+key\b/iu.test(rest)) {
      rowidAlias = names.length;
    }

    // Quoted text (a default, a check) is dropped before the constraint words are looked for.
    const bare = rest.replace(/'(?:[^']|'')*'/gu, "''");
    const typeEnd = bare.search(TYPE_END);
    const references = bare.search(/\breferences\b/iu);

    names.push(name);
    columns.push({
      name,
      type: (typeEnd < 0 ? bare : bare.slice(0, typeEnd)).trim(),
      primaryKey: /\bprimary\s+key\b/iu.test(bare),
      notNull: /\bnot\s+null\b/iu.test(bare),
      reference: references < 0 ? null : ReadReference(bare.slice(references))
    });
  }

  for (const text of tableConstraints) {
    // A named constraint, CONSTRAINT name ..., is read from the word after its name.
    const clause = /^constraint\s/iu.test(text) ? text.replace(/^constraint\s+/iu, "").replace(IDENTIFIER, "").trimStart() : text;

    if (/^primary\s+key\b/iu.test(clause)) {
      const keys = ReadNameList(clause);
      for (const key of keys) {
        FindColumn(columns, key).primaryKey = true;
      }

      // A primary key of one column declared INTEGER is the rowid's alias however it is written, so
      // `id INTEGER, PRIMARY KEY (id)` stores id as the rowid as `id INTEGER PRIMARY KEY` does.
      const column = keys.length === 1 ? FindColumn(columns, keys[0]) : null;
      if (column !== null && column.type.toLowerCase() === "integer") rowidAlias = columns.indexOf(column);
    } else if (/^foreign\s+key\b/iu.test(clause)) {
      const references = clause.search(/\breferences\b/iu);
      const keys = ReadNameList(clause.slice(0, references));
      const target = ReadReference(clause.slice(references));
      const targetColumns = target.column === null ? null : ReadNameList(clause.slice(references));
      keys.forEach((key, index) => {
        FindColumn(columns, key).reference = { table: target.table, column: targetColumns === null ? null : targetColumns[index] };
      });
    }
  }

  return { names, rowidAlias, columns };
}

/**
 * The column a table constraint names. SQLite compares identifiers without regard to ASCII case, so
 * `PRIMARY KEY (ID)` names column `id`.
 *
 * @param {Array<{name: string}>} columns The table's columns.
 * @param {string} key The name the constraint gives.
 * @returns {{name: string}} The column.
 */
function FindColumn(columns, key) {
  const lower = key.toLowerCase();
  return columns.find(column => column.name.toLowerCase() === lower);
}
