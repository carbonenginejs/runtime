// Source: resources/src/ResourceInfo/ResourceInfo.h
// Source: resources/src/ResourceInfo/ResourceInfo.cpp
//
// One resource in a group: its relative path, stored location, checksum and
// sizes, and the optional binary operation and prefix. Each field is a
// DocumentParameter, so what a document of a given version reads and writes
// comes from ParameterInfo's table.
//
// Adapted throughout: Carbon's output references (`std::string& out`) are
// caller-owned `{ value }` boxes, `uintmax_t` sizes are BigInt, and Carbon's
// operators are the methods `Equals` and `LessThan`. The YAML methods take and
// fill a plain object whose keys are the wire tags, in place of a yaml-cpp
// node and emitter. Every scalar in it is the source text, as `as<std::string>()`
// reads it; see ResourceGroupImpl.ImportFromYamlString.
import { meta } from "#schema";
import { DocumentParameter } from "./DocumentParameter.js";
import { Location } from "./Location.js";
import { Parameter } from "./ParameterInfo.js";
import { ResourceInfoParams } from "./ResourceInfoParams.js";
import { Result } from "./Result.js";
import { ResultType } from "./enums.js";

const UINT32_MAX = 4294967295n;
const UINTMAX_MAX = 18446744073709551615n;

/**
 * yaml-cpp's `as<unsigned>` over a scalar's text: decimal digits, an optional
 * `+`, within the type's range. Anything else throws, as yaml-cpp's
 * `TypedBadConversion` does. Carbon does not catch that exception in
 * `ImportFromYaml`, so neither does this port.
 *
 * Adapted: yaml-cpp also accepts hexadecimal and octal prefixes, which this
 * does not; resource documents write decimal.
 */
function asUnsigned(text, max, tag)
{
    if (typeof text !== "string" || !/^\+?\d+$/u.test(text)) throw new TypeError(`bad conversion: ${tag}`);
    const value = BigInt(text);
    if (value > max) throw new TypeError(`bad conversion: ${tag}`);
    return value;
}

/**
 * `std::filesystem::path` comparison: element by element, with `/` and `\`
 * both separators, as on Windows, repeated separators counted once, and each
 * element compared by code unit. So `a/b` sorts before `a-b` and `a.b`,
 * because it compares `a` with `a-b` first, where plain string order would put
 * it last.
 */
function comparePaths(left, right)
{
    const a = String(left).split(/[\\/]+/u);
    const b = String(right).split(/[\\/]+/u);
    for (let index = 0; index < a.length && index < b.length; index++)
    {
        if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
    }
    return a.length - b.length;
}

/**
 * `CarbonResources::ResourceInfo` - one resource record in a group.
 *
 * @carbon
 */
export class ResourceInfo
{
    /** @carbon */
    _relativePath = new DocumentParameter(Parameter.RELATIVE_PATH, ResourceInfo.typeId());

    /** @carbon */
    _location = new DocumentParameter(Parameter.LOCATION, ResourceInfo.typeId());

    /** @carbon */
    _type = new DocumentParameter(Parameter.TYPE, ResourceInfo.typeId());

    /** @carbon */
    _checksum = new DocumentParameter(Parameter.CHECKSUM, ResourceInfo.typeId());

    /** @carbon */
    _compressedSize = new DocumentParameter(Parameter.COMPRESSED_SIZE, ResourceInfo.typeId());

    /** @carbon */
    _uncompressedSize = new DocumentParameter(Parameter.UNCOMPRESSED_SIZE, ResourceInfo.typeId());

    /** @carbon */
    _binaryOperation = new DocumentParameter(Parameter.BINARY_OPERATION, ResourceInfo.typeId());

    /** @carbon */
    _prefix = new DocumentParameter(Parameter.PREFIX, ResourceInfo.typeId());

    /**
     * Carbon's constructor (ResourceInfo.cpp:62-92). A compressed size of 0 and
     * a binary operation of 0 are left unset, and an empty prefix is reset.
     *
     * Quirk, reproduced: a zero compressed size cannot be told apart from none,
     * so a resource read with `CompressedSize` 0 then fails ExportToCsv with
     * REQUIRED_RESOURCE_PARAMETER_NOT_SET.
     *
     * @param {ResourceInfoParams} [params] Initial values.
     */
    constructor(params = new ResourceInfoParams())
    {
        this._relativePath._value = params.relativePath;
        this._location._value = new Location(params.location);
        this._type._value = ResourceInfo.typeId();
        this._checksum._value = params.checksum;
        if (BigInt(params.compressedSize) > 0n) this._compressedSize._value = BigInt(params.compressedSize);
        this._uncompressedSize._value = BigInt(params.uncompressedSize);
        if (params.binaryOperation) this._binaryOperation._value = params.binaryOperation;
        if (params.prefix !== "") this._prefix._value = params.prefix;
        else this._prefix.Reset();
    }

    /**
     * `TypeId` - the type name this class reads and writes.
     *
     * @implemented
     * @carbon
     * @returns {string} `"Resource"`.
     */
    static typeId()
    {
        return "Resource";
    }

    /**
     * `GetRelativePath` - the relative path into `out.value`; RESOURCE_VALUE_NOT_SET when unset.
     *
     * @adapted writes into a caller-owned `{ value }` box, where Carbon writes a
     *   `std::filesystem::path&`; the path is a string.
     * @carbon
     * @param {{value?: string}} out Receives the relative path.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetRelativePath(out)
    {
        return this._Read(this._relativePath, out);
    }

    /**
     * `GetType` - the type name into `out.value`.
     *
     * @adapted writes into a caller-owned `{ value }` box, where Carbon writes a `std::string&`.
     * @carbon
     * @param {{value?: string}} out Receives the type name.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetType(out)
    {
        return this._Read(this._type, out);
    }

    /**
     * `GetChecksum` - the checksum into `out.value`.
     *
     * @adapted writes into a caller-owned `{ value }` box, where Carbon writes a `std::string&`.
     * @carbon
     * @param {{value?: string}} out Receives the checksum.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetChecksum(out)
    {
        return this._Read(this._checksum, out);
    }

    /**
     * `GetPrefix` - the prefix into `out.value`.
     *
     * @adapted writes into a caller-owned `{ value }` box, where Carbon writes a `std::string&`.
     * @carbon
     * @param {{value?: string}} out Receives the prefix.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetPrefix(out)
    {
        return this._Read(this._prefix, out);
    }

    /**
     * `GetBinaryOperation` - the binary operation into `out.value`.
     *
     * @adapted writes into a caller-owned `{ value }` box, where Carbon writes an `unsigned int&`.
     * @carbon
     * @param {{value?: number}} out Receives the binary operation.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetBinaryOperation(out)
    {
        return this._Read(this._binaryOperation, out);
    }

    /**
     * `GetCompressedSize` - the compressed size (BigInt) into `out.value`.
     *
     * @adapted writes a BigInt into a caller-owned `{ value }` box, where Carbon writes a `uintmax_t&`.
     * @carbon
     * @param {{value?: bigint}} out Receives the compressed size.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetCompressedSize(out)
    {
        return this._Read(this._compressedSize, out);
    }

    /**
     * `GetUncompressedSize` - the uncompressed size (BigInt) into `out.value`.
     *
     * @adapted writes a BigInt into a caller-owned `{ value }` box, where Carbon writes a `uintmax_t&`.
     * @carbon
     * @param {{value?: bigint}} out Receives the uncompressed size.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetUncompressedSize(out)
    {
        return this._Read(this._uncompressedSize, out);
    }

    /**
     * `GetLocation` - the stored location's text into `out.value`.
     *
     * @adapted writes into a caller-owned `{ value }` box, where Carbon writes a `std::string&`.
     * @carbon
     * @param {{value?: string}} out Receives the location's text.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    GetLocation(out)
    {
        if (!this._location.HasValue()) return new Result(ResultType.RESOURCE_VALUE_NOT_SET);
        out.value = this._location.GetValue().ToString();
        return new Result();
    }

    /**
     * `SetRelativePath` - sets the path; the location is not recomputed, as in Carbon.
     *
     * @implemented
     * @carbon
     * @param {string} value The relative path.
     */
    SetRelativePath(value)
    {
        this._relativePath._value = value;
    }

    /**
     * `SetCompressedSize`.
     *
     * @implemented
     * @carbon
     * @param {bigint|number|string} value The compressed size; converted with BigInt().
     */
    SetCompressedSize(value)
    {
        this._compressedSize._value = BigInt(value);
    }

    /**
     * `SetUncompressedSize`.
     *
     * @implemented
     * @carbon
     * @param {bigint|number|string} value The uncompressed size; converted with BigInt().
     */
    SetUncompressedSize(value)
    {
        this._uncompressedSize._value = BigInt(value);
    }

    /**
     * `SetDataChecksum` - sets the checksum and recomputes the location
     * (ResourceInfo.cpp:1272-1277). Carbon ignores UpdateLocation's result.
     *
     * @implemented
     * @carbon
     * @param {string} value The checksum.
     */
    SetDataChecksum(value)
    {
        this._checksum._value = value;
        this.UpdateLocation();
    }

    /**
     * `UpdateLocation` - the location recomputed from the relative path and
     * checksum (ResourceInfo.cpp:1065-1087).
     *
     * Quirk, reproduced: the prefix is not part of the path it hashes, so a
     * prefixed resource gets a different location from the one a build writes.
     *
     * @implemented
     * @carbon
     * @returns {Result} Success, the failure from reading the relative path, or the location's failure.
     */
    UpdateLocation()
    {
        const out = {};
        const result = this.GetRelativePath(out);
        if (result.type !== ResultType.SUCCESS) return result;
        const location = new Location();
        const located = location.SetFromRelativePathAndDataChecksum(out.value, this._checksum.GetValue());
        if (located.type !== ResultType.SUCCESS) return located;
        this._location._value = location;
        return new Result();
    }

    /**
     * `operator==` - the same relative path; data is not compared
     * (ResourceInfo.cpp:1037-1049). Paths compare as `std::filesystem::path`.
     *
     * @adapted relative paths are strings, so `comparePaths` compares them element by element,
     *   as `std::filesystem::path` does.
     * @renamed operator==
     * @carbon
     * @param {ResourceInfo} other The resource to compare with.
     * @returns {boolean} True when both relative paths are set and equal; false when either is unset.
     */
    Equals(other)
    {
        if (!this._relativePath.HasValue()) return false;
        if (!other._relativePath.HasValue()) return false;
        return comparePaths(this._relativePath.GetValue(), other._relativePath.GetValue()) === 0;
    }

    /**
     * `operator<` - ordered by relative path as `std::filesystem::path`
     * (ResourceInfo.cpp:1051-1063).
     *
     * Quirk, reproduced: with neither path set, the answer is false; with only
     * this one unset it is true; with only the other unset it is also true.
     *
     * @adapted relative paths are strings, so `comparePaths` orders them element by element,
     *   as `std::filesystem::path` does.
     * @renamed operator<
     * @param {ResourceInfo} other The resource to compare with.
     * @returns {boolean} Whether this resource sorts before `other`.
     */
    LessThan(other)
    {
        if (!this._relativePath.HasValue()) return other._relativePath.HasValue();
        if (!other._relativePath.HasValue()) return true;
        return comparePaths(this._relativePath.GetValue(), other._relativePath.GetValue()) < 0;
    }

    /**
     * `SetParametersFromResource` - copies another resource's fields that a
     * document of this version carries (ResourceInfo.cpp:906-1035). The type is
     * not copied: it stays this class's own.
     *
     * Quirk, reproduced: an unset binary operation returns SUCCESS
     * immediately, so nothing after it would run. It is the last field, so
     * nothing is skipped today.
     *
     * @implemented
     * @carbon
     * @param {ResourceInfo|null} other The resource to copy from; a falsy value is FAIL.
     * @param {import('./VersionInternal.js').VersionInternal} documentVersion The document version that decides which
     *   fields are copied.
     * @returns {Result} Success, FAIL, or the first failure from reading a required field.
     */
    SetParametersFromResource(other, documentVersion)
    {
        if (!other) return new Result(ResultType.FAIL);

        for (const [ parameter, getter ] of [
            [ this._relativePath, "GetRelativePath" ],
            [ this._location, "GetLocation" ],
            [ this._checksum, "GetChecksum" ],
            [ this._uncompressedSize, "GetUncompressedSize" ]
        ])
        {
            if (!parameter.IsParameterExpectedInDocumentVersion(documentVersion)) continue;
            const out = {};
            const result = other[getter](out);
            if (result.type !== ResultType.SUCCESS) return result;
            parameter._value = parameter === this._location ? new Location(out.value) : out.value;
        }

        if (this._compressedSize.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const out = {};
            if (other.GetCompressedSize(out).type === ResultType.SUCCESS) this._compressedSize._value = out.value;
            else this._compressedSize.Reset();
        }

        if (this._prefix.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const out = {};
            const result = other.GetPrefix(out);
            if (result.type === ResultType.SUCCESS) this._prefix._value = out.value;
            else if (result.type !== ResultType.RESOURCE_VALUE_NOT_SET) return result;
            else this._prefix.Reset();
        }

        if (this._binaryOperation.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const out = {};
            const result = other.GetBinaryOperation(out);
            if (result.type !== ResultType.SUCCESS)
            {
                if (result.type === ResultType.RESOURCE_VALUE_NOT_SET)
                {
                    this._binaryOperation.Reset();
                    return new Result();
                }
                return result;
            }
            if (out.value !== 0) this._binaryOperation._value = out.value;
            else this._binaryOperation.Reset();
        }

        return new Result();
    }

    /**
     * `ExportToCsv` - `prefix:/path,location,checksum,uncompressed,compressed`
     * and `,operation` when set (ResourceInfo.cpp:1290-1360). Backslashes in the
     * path become slashes. The document version is not consulted, as in Carbon.
     *
     * @adapted writes the line into a caller-owned `{ value }` box, where Carbon writes a `std::string&`.
     * @carbon
     * @param {{value?: string}} out Receives the CSV line on success.
     * @param {import('./VersionInternal.js').VersionInternal} _documentVersion Unused.
     * @returns {Result} Success, or REQUIRED_RESOURCE_PARAMETER_NOT_SET when a required field is unset.
     */
    ExportToCsv(out, _documentVersion)
    {
        let result = this._prefix.HasValue() ? this._prefix.GetValue() + ":/" : "";
        if (!this._relativePath.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
        const relativePath = {};
        const got = this.GetRelativePath(relativePath);
        if (got.type !== ResultType.SUCCESS) return got;
        result += String(relativePath.value).replaceAll("\\", "/") + ",";
        if (!this._location.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
        result += this._location.GetValue().ToString() + ",";
        if (!this._checksum.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
        result += this._checksum.GetValue() + ",";
        if (!this._uncompressedSize.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
        result += this._uncompressedSize.GetValue() + ",";
        if (!this._compressedSize.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
        result += this._compressedSize.GetValue();
        if (this._binaryOperation.HasValue()) result += "," + this._binaryOperation.GetValue();
        out.value = result;
        return new Result();
    }

    /**
     * `ImportFromYaml` - reads the fields a document of this version carries
     * (ResourceInfo.cpp:802-899). A missing required field is
     * MALFORMED_RESOURCE_INPUT; a missing binary operation or compressed size
     * is unset; a missing prefix leaves the prefix as it was.
     *
     * @adapted reads a plain object of wire tag to scalar text, where Carbon reads a yaml-cpp node.
     * @param {Object<string, string>} resource Wire tag to scalar source text.
     * @param {import('./VersionInternal.js').VersionInternal} documentVersion The group's document version, unclamped, as Carbon passes it.
     * @returns {Result} The result.
     * @throws {TypeError} Where yaml-cpp's conversion throws; Carbon does not catch it either.
     * @carbon
     */
    ImportFromYaml(resource, documentVersion)
    {
        const has = tag => Object.hasOwn(resource, tag);

        if (this._binaryOperation.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const tag = this._binaryOperation.GetTag();
            if (has(tag)) this._binaryOperation._value = Number(asUnsigned(resource[tag], UINT32_MAX, tag));
            else this._binaryOperation.Reset();
        }

        for (const parameter of [ this._relativePath, this._location, this._type, this._checksum ])
        {
            if (!parameter.IsParameterExpectedInDocumentVersion(documentVersion)) continue;
            const tag = parameter.GetTag();
            if (!has(tag)) return new Result(ResultType.MALFORMED_RESOURCE_INPUT);
            const text = String(resource[tag]);
            parameter._value = parameter === this._location ? new Location(text) : text;
        }

        if (this._uncompressedSize.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const tag = this._uncompressedSize.GetTag();
            if (!has(tag)) return new Result(ResultType.MALFORMED_RESOURCE_INPUT);
            this._uncompressedSize._value = asUnsigned(resource[tag], UINTMAX_MAX, tag);
        }

        if (this._compressedSize.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const tag = this._compressedSize.GetTag();
            if (has(tag)) this._compressedSize._value = asUnsigned(resource[tag], UINTMAX_MAX, tag);
            else this._compressedSize.Reset();
        }

        if (this._prefix.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            const tag = this._prefix.GetTag();
            if (has(tag)) this._prefix._value = String(resource[tag]);
        }

        return new Result();
    }

    /**
     * `ExportToYaml` - writes the fields a document of this version carries,
     * in Carbon's order: RelativePath, Type, Location, Checksum,
     * UncompressedSize, then CompressedSize, BinaryOperation and Prefix when
     * set (ResourceInfo.cpp:1164-1266).
     *
     * @adapted fills a plain object keyed by wire tag, in emit order, where Carbon streams to a
     *   yaml-cpp emitter.
     * @param {Object<string, unknown>} out Wire tag to value, filled in emit order.
     * @param {import('./VersionInternal.js').VersionInternal} documentVersion Output document version.
     * @returns {Result} The result.
     * @carbon
     */
    ExportToYaml(out, documentVersion)
    {
        if (this._relativePath.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            if (!this._relativePath.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
            const relativePath = {};
            const got = this.GetRelativePath(relativePath);
            if (got.type !== ResultType.SUCCESS) return got;
            out[this._relativePath.GetTag()] = String(relativePath.value).replaceAll("\\", "/");
        }
        if (this._type.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            if (!this._type.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
            out[this._type.GetTag()] = this._type.GetValue();
        }
        if (this._location.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            if (!this._location.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
            out[this._location.GetTag()] = this._location.GetValue().ToString();
        }
        if (this._checksum.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            if (!this._checksum.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
            out[this._checksum.GetTag()] = this._checksum.GetValue();
        }
        if (this._uncompressedSize.IsParameterExpectedInDocumentVersion(documentVersion))
        {
            if (!this._uncompressedSize.HasValue()) return new Result(ResultType.REQUIRED_RESOURCE_PARAMETER_NOT_SET);
            out[this._uncompressedSize.GetTag()] = this._uncompressedSize.GetValue();
        }
        for (const parameter of [ this._compressedSize, this._binaryOperation, this._prefix ])
        {
            if (parameter.IsParameterExpectedInDocumentVersion(documentVersion) && parameter.HasValue())
            {
                out[parameter.GetTag()] = parameter.GetValue();
            }
        }
        return new Result();
    }

    /**
     * A field's value into `out.value`, or RESOURCE_VALUE_NOT_SET; Carbon's getters each do this inline.
     *
     * @param {DocumentParameter} parameter The field to read.
     * @param {{value?: *}} out Receives the field's value when it is set.
     * @returns {Result} Success, or RESOURCE_VALUE_NOT_SET.
     */
    _Read(parameter, out)
    {
        if (!parameter.HasValue()) return new Result(ResultType.RESOURCE_VALUE_NOT_SET);
        out.value = parameter.GetValue();
        return new Result();
    }

    /**
     * `GetDataStream` - not ported: needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataStream()
    {
        throw new Error("ResourceInfo.GetDataStream is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetData` - not ported: needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetData()
    {
        throw new Error("ResourceInfo.GetData is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataStream` - not ported: needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataStream()
    {
        throw new Error("ResourceInfo.PutDataStream is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutData` - not ported: needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutData()
    {
        throw new Error("ResourceInfo.PutData is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `SetParametersFromData` - not ported: needs hashing and compression of file contents.
     *
     * @notImplemented not yet ported: needs hashing and compression of file contents
     * @carbon
     */
    SetParametersFromData()
    {
        throw new Error("ResourceInfo.SetParametersFromData is not implemented: it needs hashing and compression of file contents.");
    }

    /**
     * `SetParametersFromSourceStream` - not ported: needs hashing and compression of file contents.
     *
     * @notImplemented not yet ported: needs hashing and compression of file contents
     * @carbon
     */
    SetParametersFromSourceStream()
    {
        throw new Error("ResourceInfo.SetParametersFromSourceStream is not implemented: it needs hashing and compression of file contents.");
    }

    /**
     * `GetDataLocalRelative` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataLocalRelative()
    {
        throw new Error("ResourceInfo.GetDataLocalRelative is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetDataLocalCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataLocalCdn()
    {
        throw new Error("ResourceInfo.GetDataLocalCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetDataRemoteCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataRemoteCdn()
    {
        throw new Error("ResourceInfo.GetDataRemoteCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetDataStreamLocalRelative` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataStreamLocalRelative()
    {
        throw new Error("ResourceInfo.GetDataStreamLocalRelative is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetDataStreamLocalCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataStreamLocalCdn()
    {
        throw new Error("ResourceInfo.GetDataStreamLocalCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetDataStreamRemoteCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    GetDataStreamRemoteCdn()
    {
        throw new Error("ResourceInfo.GetDataStreamRemoteCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataLocalRelative` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataLocalRelative()
    {
        throw new Error("ResourceInfo.PutDataLocalRelative is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataLocalCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataLocalCdn()
    {
        throw new Error("ResourceInfo.PutDataLocalCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataStreamLocalRelative` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataStreamLocalRelative()
    {
        throw new Error("ResourceInfo.PutDataStreamLocalRelative is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataStreamLocalCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataStreamLocalCdn()
    {
        throw new Error("ResourceInfo.PutDataStreamLocalCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataStreamRemoteCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataStreamRemoteCdn()
    {
        throw new Error("ResourceInfo.PutDataStreamRemoteCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `PutDataRemoteCdn` - not ported: it needs Carbon's streams and CDN access.
     *
     * @notImplemented not yet ported: needs Carbon's streams and CDN access
     * @carbon
     */
    PutDataRemoteCdn()
    {
        throw new Error("ResourceInfo.PutDataRemoteCdn is not implemented: it needs Carbon's streams and CDN access.");
    }

    /**
     * `GetDestinationPath` - not ported: needs Carbon's destination settings.
     *
     * @notImplemented not yet ported: needs Carbon's destination settings
     * @carbon
     */
    GetDestinationPath()
    {
        throw new Error("ResourceInfo.GetDestinationPath is not implemented: it needs Carbon's destination settings.");
    }
}

meta.define("ResourceInfo")(ResourceInfo);
