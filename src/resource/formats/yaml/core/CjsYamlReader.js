import {
    LineCounter,
    isAlias,
    isMap,
    isScalar,
    isSeq,
    parseDocument,
    visit
} from "yaml";

import { CjsReader } from "../../../format/CjsReader.js";
import {
    TAG_HANDLE,
    TAG_PRESERVE,
    TAG_REJECT,
    toJsonGraph,
    toYamlSourceText
} from "./helpers.js";

const TAG_PREFIX = "tag:yaml.org,2002:";
const PYTHON_TUPLE = `${TAG_PREFIX}python/tuple`;
const PYTHON_UNICODE = `${TAG_PREFIX}python/unicode`;

// The Python tags `Convert` reads itself, made known to the parser: it resolves them to the same nodes, tag kept, where
// an unknown tag costs it a TAG_RESOLVE_FAILED warning, an error with its stack, at every use. The tuple is known on a
// sequence and the unicode on a scalar only, so either tag on another node is still reported.
const PYTHON_TAGS = [
    { tag: PYTHON_TUPLE, collection: "seq" },
    { tag: PYTHON_UNICODE, resolve: value => value }
];

const STANDARD_TAGS = new Set([
    "binary", "bool", "float", "int", "map", "merge", "null", "omap",
    "pairs", "seq", "set", "str", "timestamp"
].map(name => `${TAG_PREFIX}${name}`));

function canonicalTag(tag)
{
    if (typeof tag !== "string") return tag;
    if (tag.startsWith("!!")) return `${TAG_PREFIX}${tag.slice(2)}`;
    return tag;
}

function displayMessage(error)
{
    return String(error && error.message ? error.message : error).trim();
}

function defineMappingValue(target, key, value)
{
    Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true
    });
}

/**
 * Construction-bound reader that parses one YAML source with the `yaml`
 * library and produces the format's payload, raw, or document graphs while
 * enforcing tag policy and alias limits.
 */
export class CjsYamlReader extends CjsReader
{
    static className = "CjsYamlReader";

    /**
     * YAML source text; set by the constructor.
     * @type {string}
     */
    source = "";

    /**
     * Line counter the parser fills; set by the constructor.
     * @type {LineCounter|null}
     */
    lineCounter = null;

    /**
     * Parsed YAML document; set by the constructor.
     * @type {object|null}
     */
    document = null;

    /**
     * Tags, anchors, aliases, warnings and errors; set by the constructor.
     * @type {object|null}
     */
    inventory = null;

    /**
     * Creates a CjsYamlReader over caller-provided YAML bytes and reader
     * options.
     *
     * @param {string|ArrayBuffer|ArrayBufferView} input YAML text or UTF-8 bytes.
     * @param {import("./helpers.js").CjsYamlValues} [options={}] Normalized reader options.
     */
    constructor(input, options = {})
    {
        super(options);

        const source = toYamlSourceText(input, "CjsYamlFormat");
        this.source = source;
        this.lineCounter = new LineCounter();
        this.document = parseDocument(source, {
            keepSourceTokens: true,
            lineCounter: this.lineCounter,
            prettyErrors: true,
            strict: true,
            uniqueKeys: this.options.uniqueKeys,
            intAsBigInt: this.options.intAsBigInt,
            customTags: PYTHON_TAGS
        });
        this.inventory = this.BuildInventory();
    }

    /**
     * Reads the primary public payload representation from the supplied input
     * for the YAML document reader.
     *
     * @returns {*} The JSON-safe payload graph.
     */
    Read()
    {
        return this.ReadPayload();
    }

    /**
     * Reads payload from the current YAML document reader.
     *
     * @returns {*} The JSON-safe payload graph.
     */
    ReadPayload()
    {
        return toJsonGraph(this.ReadRaw(), this.options);
    }

    /**
     * Reads raw from the current YAML document reader.
     *
     * @returns {*} The converted value, with shared nodes kept as shared references.
     */
    ReadRaw()
    {
        this.AssertSyntax();
        this.AssertAliasLimit();
        return this.Convert(this.document.contents, new Map());
    }

    /**
     * Reads document from the current YAML document reader.
     *
     * @returns {import("./helpers.js").CjsYamlDocument} The inventory and converted value.
     */
    ReadDocument()
    {
        let value = null;
        const errors = this.inventory.errors.slice();

        if (!errors.length)
        {
            try
            {
                this.AssertAliasLimit();
                value = this.Convert(this.document.contents, new Map());
            }
            catch (error)
            {
                errors.push(this.DescribeError(error));
            }
        }

        return {
            format: { id: "yaml" },
            source: { name: this.options.sourceName, length: this.source.length },
            root: { kind: this.RootKind() },
            value,
            tags: this.inventory.tags,
            anchors: this.inventory.anchors,
            aliases: this.inventory.aliases,
            warnings: this.inventory.warnings,
            errors
        };
    }

    /**
     * Returns structural metadata without materializing the decoded payload for
     * the YAML document reader.
     *
     * @returns {import("./helpers.js").CjsYamlInspection} The structural metadata.
     */
    Inspect()
    {
        return {
            format: { id: "yaml" },
            source: { name: this.options.sourceName, length: this.source.length },
            root: { kind: this.RootKind() },
            tags: this.inventory.tags,
            anchors: this.inventory.anchors,
            aliases: this.inventory.aliases,
            warnings: this.inventory.warnings,
            errors: this.inventory.errors
        };
    }

    /**
     * Classifies the root YAML node before conversion for the YAML document
     * reader.
     *
     * @returns {string} "null", "mapping", "sequence", "scalar", "alias" or "unknown".
     */
    RootKind()
    {
        const node = this.document.contents;
        if (node === null) return "null";
        if (isMap(node)) return "mapping";
        if (isSeq(node)) return "sequence";
        if (isScalar(node)) return "scalar";
        if (isAlias(node)) return "alias";
        return "unknown";
    }

    /**
     * Validates syntax against YAML document reader constraints and throws on
     * failure.
     *
     * @throws {SyntaxError} When the parser reported an error.
     */
    AssertSyntax()
    {
        if (!this.document.errors.length) return;
        const first = this.document.errors[0];
        const source = this.options.sourceName ? ` in ${this.options.sourceName}` : "";
        throw new SyntaxError(`CjsYamlFormat${source}: ${displayMessage(first)}`);
    }

    /**
     * Validates alias limit against YAML document reader constraints and throws
     * on failure.
     *
     * @throws {RangeError} When the alias count exceeds maxAliasCount.
     */
    AssertAliasLimit()
    {
        if (this.inventory.aliases.length <= this.options.maxAliasCount) return;
        const source = this.options.sourceName ? ` in ${this.options.sourceName}` : "";
        throw new RangeError(`CjsYamlFormat${source}: alias count ${this.inventory.aliases.length} exceeds maxAliasCount ${this.options.maxAliasCount}`);
    }

    /**
     * Converts the current value into the normalized YAML document reader
     * representation.
     *
     * @param {import("yaml").Node|null|undefined} node YAML node to convert.
     * @param {Map<import("yaml").Node, *>} memo Converted values keyed by node, for shared references.
     * @returns {*} The converted value.
     * @throws {Error} When an alias is unresolved or a tag violates the tag policy.
     */
    Convert(node, memo)
    {
        if (node === null || node === undefined) return null;

        if (isAlias(node))
        {
            const source = node.resolve(this.document);
            if (!source) throw this.NodeError(node, `unresolved alias "${node.source}"`);
            return this.Convert(source, memo);
        }

        if (memo.has(node)) return memo.get(node);

        const tag = this.CustomTag(node);
        if (tag)
        {
            this.AssertTagAllowed(tag, node);
            const handler = this.FindTagHandler(tag);

            if (handler)
            {
                const value = this.ConvertBase(node, memo, true);
                const handled = handler(value, this.TagContext(tag, node));
                memo.set(node, handled);
                return handled;
            }

            if ((tag === PYTHON_TUPLE || tag === PYTHON_UNICODE) && this.options.preservePythonTags)
            {
                const wrapper = { [this.options.tagField]: tag };
                memo.set(node, wrapper);
                wrapper[this.options.valueField] = this.ConvertBase(node, memo, false);
                return wrapper;
            }

            if (tag === PYTHON_TUPLE)
            {
                if (!isSeq(node)) throw this.NodeError(node, `${tag} must decorate a sequence`);
                return this.ConvertBase(node, memo, true);
            }

            if (tag === PYTHON_UNICODE)
            {
                if (!isScalar(node) || typeof node.value !== "string")
                {
                    throw this.NodeError(node, `${tag} must decorate a string scalar`);
                }
                return node.value;
            }

            if (this.options.tagPolicy === TAG_REJECT)
            {
                throw this.NodeError(node, `custom tag "${tag}" is rejected by tagPolicy`);
            }

            if (this.options.tagPolicy === TAG_HANDLE)
            {
                throw this.NodeError(node, `custom tag "${tag}" has no explicit handler`);
            }

            if (this.options.tagPolicy === TAG_PRESERVE)
            {
                const wrapper = { [this.options.tagField]: tag };
                memo.set(node, wrapper);
                wrapper[this.options.valueField] = this.ConvertBase(node, memo, false);
                return wrapper;
            }
        }

        return this.ConvertBase(node, memo, true);
    }

    /**
     * Converts base into the normalized YAML document reader representation.
     *
     * @param {import("yaml").Node} node YAML node to convert, ignoring any custom tag.
     * @param {Map<import("yaml").Node, *>} memo Converted values keyed by node.
     * @param {boolean} memoize True to record the new container in memo.
     * @returns {*} The converted value.
     * @throws {Error} When a mapping key repeats or the node is unsupported.
     */
    ConvertBase(node, memo, memoize)
    {
        if (isScalar(node)) return node.value;

        if (isSeq(node))
        {
            const out = [];
            if (memoize) memo.set(node, out);
            for (const item of node.items) out.push(this.Convert(item, memo));
            return out;
        }

        if (isMap(node))
        {
            const out = {};
            if (memoize) memo.set(node, out);
            for (const pair of node.items)
            {
                const key = this.MapKey(pair.key);
                if (this.options.uniqueKeys && Object.prototype.hasOwnProperty.call(out, key))
                {
                    throw this.NodeError(pair.key, `duplicate mapping key "${key}"`);
                }
                // Defining the property prevents keys such as "__proto__" from
                // mutating the result object's prototype.
                defineMappingValue(out, key, this.Convert(pair.value, memo));
            }
            return out;
        }

        throw this.NodeError(node, "unsupported YAML node");
    }

    /**
     * Converts a YAML mapping key into its JavaScript property representation
     * for the YAML document reader.
     *
     * @param {import("yaml").Node|null} node Mapping key node.
     * @returns {string} The property name.
     * @throws {Error} When the key is not a scalar.
     */
    MapKey(node)
    {
        if (!isScalar(node)) throw this.NodeError(node, "mapping keys must be scalar values");
        return String(node.value);
    }

    /**
     * Converts a YAML custom-tag node through its registered handler for the
     * YAML document reader.
     *
     * @param {import("yaml").Node} node YAML node.
     * @returns {string|null} The canonical custom tag, or null for none or a standard tag.
     */
    CustomTag(node)
    {
        const tag = canonicalTag(node.tag);
        return tag && !STANDARD_TAGS.has(tag) ? tag : null;
    }

    /**
     * Validates tag allowed against YAML document reader constraints and throws
     * on failure.
     *
     * @param {string} tag Canonical custom tag.
     * @param {import("yaml").Node} node Tagged node, for the error location.
     * @throws {Error} When allowedTags is set and does not contain the tag.
     */
    AssertTagAllowed(tag, node)
    {
        if (!this.options.allowedTags) return;
        const allowed = new Set(this.options.allowedTags.map(canonicalTag));
        if (!allowed.has(tag)) throw this.NodeError(node, `custom tag "${tag}" is not in allowedTags`);
    }

    /**
     * Finds tag handler in the current YAML document reader.
     *
     * @param {string} tag Canonical custom tag.
     * @returns {Function|null} The handler for the tag or its short form, or null.
     */
    FindTagHandler(tag)
    {
        const handlers = this.options.tagHandlers;
        const short = tag.startsWith(TAG_PREFIX) ? `!!${tag.slice(TAG_PREFIX.length)}` : tag;
        if (handlers instanceof Map) return handlers.get(tag) || handlers.get(short) || null;
        return handlers[tag] || handlers[short] || null;
    }

    /**
     * Builds the context passed to a YAML custom-tag handler for the YAML
     * document reader.
     *
     * @param {string} tag Canonical custom tag.
     * @param {import("yaml").Node} node Tagged node.
     * @returns {{tag: string, sourceName: string|null, location: import("./helpers.js").CjsYamlLocation|null}} The handler context.
     */
    TagContext(tag, node)
    {
        return {
            tag,
            sourceName: this.options.sourceName,
            location: this.TagLocation(node)
        };
    }

    /**
     * Creates a YAML conversion error annotated with node location for the YAML
     * document reader.
     *
     * @param {import("yaml").Node|null} node Node the error refers to.
     * @param {string} message Error message.
     * @returns {Error} The error, with code "YAML_TAG_POLICY" and location.
     */
    NodeError(node, message)
    {
        const at = node && node.tag ? this.TagLocation(node) : this.Location(node);
        const source = this.options.sourceName ? `${this.options.sourceName}:` : "";
        const where = at ? `${source}${at.line}:${at.column}` : (this.options.sourceName || "YAML input");
        const error = new Error(`CjsYamlFormat ${where}: ${message}`);
        error.code = "YAML_TAG_POLICY";
        error.location = at;
        return error;
    }

    /**
     * Returns normalized source-location metadata for a YAML node for the YAML
     * document reader.
     *
     * @param {import("yaml").Node|null} node YAML node.
     * @returns {import("./helpers.js").CjsYamlLocation|null} The node start location, or null without a range.
     */
    Location(node)
    {
        if (!node || !Array.isArray(node.range)) return null;
        const pos = this.lineCounter.linePos(node.range[0]);
        return { offset: node.range[0], line: pos.line, column: pos.col };
    }

    /**
     * Returns normalized source-location metadata for a YAML tag for the YAML
     * document reader.
     *
     * @param {import("yaml").Node|null} node Tagged YAML node.
     * @returns {import("./helpers.js").CjsYamlLocation|null} The tag location, falling back to the node location.
     */
    TagLocation(node)
    {
        const fallback = this.Location(node);
        if (!fallback || !node.tag) return fallback;

        const lineStart = this.source.lastIndexOf("\n", node.range[0] - 1) + 1;
        const prefix = this.source.slice(lineStart, node.range[0]);
        const tags = [ ...prefix.matchAll(/!<[^>]+>|!!?[^\s[\]{},]+/g) ];
        const match = tags[tags.length - 1];
        if (!match) return fallback;

        const offset = lineStart + match.index;
        const pos = this.lineCounter.linePos(offset);
        return { offset, line: pos.line, column: pos.col };
    }

    /**
     * Builds a public description of error from the current YAML document
     * reader.
     *
     * @param {Error|import("yaml").YAMLError} error Parser or conversion error.
     * @returns {import("./helpers.js").CjsYamlErrorDescription} The error description.
     */
    DescribeError(error)
    {
        const linePos = error && error.linePos && error.linePos[0];
        return {
            code: error && error.code ? error.code : "YAML_ERROR",
            message: displayMessage(error),
            location: error && error.location ? error.location : (linePos ? {
                line: linePos.line,
                column: linePos.col
            } : null)
        };
    }

    /**
     * Builds inventory for the current YAML document reader.
     *
     * @returns {{tags: Array<object>, anchors: Array<object>, aliases: Array<object>, warnings: Array<import("./helpers.js").CjsYamlErrorDescription>, errors: Array<import("./helpers.js").CjsYamlErrorDescription>}} The tags, anchors, aliases, warnings and errors.
     */
    BuildInventory()
    {
        const tags = [];
        const anchors = [];
        const aliases = [];

        visit(this.document, (_key, node) =>
        {
            if (!node || typeof node !== "object") return;
            const tag = this.CustomTag(node);
            // Only a tagged, anchored or alias node is listed, so only one is located.
            if (!tag && !node.anchor && !isAlias(node)) return;
            const location = tag ? this.TagLocation(node) : this.Location(node);
            if (tag) tags.push({ tag, kind: this.NodeKind(node), location });
            if (node.anchor) anchors.push({ name: node.anchor, kind: this.NodeKind(node), location });
            if (isAlias(node)) aliases.push({ name: node.source, location });
        });

        return {
            tags,
            anchors,
            aliases,
            warnings: this.document.warnings.map(error => this.DescribeError(error)),
            errors: this.document.errors.map(error => this.DescribeError(error))
        };
    }

    /**
     * Returns the public kind label for a YAML node for the YAML document
     * reader.
     *
     * @param {import("yaml").Node} node YAML node.
     * @returns {string} "mapping", "sequence", "scalar", "alias" or "unknown".
     */
    NodeKind(node)
    {
        if (isMap(node)) return "mapping";
        if (isSeq(node)) return "sequence";
        if (isScalar(node)) return "scalar";
        if (isAlias(node)) return "alias";
        return "unknown";
    }
}


