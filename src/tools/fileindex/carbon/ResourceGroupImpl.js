// Source: resources/src/ResourceGroupImpl.h
// Source: resources/src/ResourceGroupImpl.cpp
// Source: resources/src/ResourceGroupFactory.h
//
// The work behind ResourceGroup: CSV and YAML import and export, the
// resource list and its running totals, merge, diff and removal.
//
// Adapted throughout: Carbon's output references are caller-owned
// `{ value }` boxes, `uintmax_t` values are BigInt (wrapping modulo 2^64 as
// Carbon's do), and the resource collection is a plain array. CSV rows are
// split by CjsResFileIndexFormat.readRow, the one spelling of Carbon's column
// rules, and this class applies the model rules on top. YAML is parsed with
// every scalar kept as its source text, as yaml-cpp's `as<std::string>()` reads
// it, and written through the `yaml` package, so the formatting is not
// byte-identical to yaml-cpp.
import { meta } from "#schema";
import { parse, stringify } from "yaml";
import { CjsResFileIndexFormat } from "#resource/formats/resfileindex";
import { DocumentParameter } from "./DocumentParameter.js";
import { Parameter } from "./ParameterInfo.js";
import { ResourceInfo } from "./ResourceInfo.js";
import { ResourceInfoParams } from "./ResourceInfoParams.js";
import { Result } from "./Result.js";
import { ResultType, StatusProgressType, S_DOCUMENT_VERSION } from "./enums.js";
import { StatusSettings } from "./StatusSettings.js";
import { VersionInternal } from "./VersionInternal.js";

/** `uintmax_t` arithmetic: Carbon's totals wrap modulo 2^64. */
const uintmax = value => BigInt.asUintN(64, value);

/** Type names of the resource classes Carbon's factory knows and this port does not (ResourceGroupFactory.cpp:109-138). */
const UNPORTED_RESOURCE_TYPES = new Set([ "BundleResourceGroup", "BinaryChunk", "PatchResourceGroup", "BinaryPatch", "ResourceGroup" ]);

/** `CarbonResources::ResourceGroup::ResourceGroupImpl` - a resource group's data and operations. */
export class ResourceGroupImpl
{
    /** `DocumentType` (ResourceGroupImpl.h:41-45); a namespace-scope enum in Carbon, held on the class here. */
    static DocumentType = Object.freeze({ CSV: 0, YAML: 1 });

    _versionParameter = new DocumentParameter(Parameter.VERSION, ResourceGroupImpl.typeId());

    _type = new DocumentParameter(Parameter.TYPE, ResourceGroupImpl.typeId());

    _numberOfResources = new DocumentParameter(Parameter.NUMBER_OF_RESOURCES, ResourceGroupImpl.typeId());

    _totalResourcesSizeCompressed = new DocumentParameter(Parameter.TOTAL_RESOURCE_SIZE_COMPRESSED, ResourceGroupImpl.typeId());

    _totalResourcesSizeUncompressed = new DocumentParameter(Parameter.TOTAL_RESOURCE_SIZE_UNCOMPRESSED, ResourceGroupImpl.typeId());

    /** @type {ResourceInfo[]} */
    _resourcesParameter = [];

    /**
     * Carbon's constructor: the current document version, this type, and zeroed totals.
     *
     * The resource list starts empty.
     */
    constructor()
    {
        this._versionParameter._value = new VersionInternal(S_DOCUMENT_VERSION);
        this._type._value = ResourceGroupImpl.typeId();
        this._numberOfResources._value = 0n;
        this._totalResourcesSizeCompressed._value = 0n;
        this._totalResourcesSizeUncompressed._value = 0n;
    }

    /**
     * `TypeId`.
     *
     * @implemented
     * @renamed TypeId
     * @returns {string} `"ResourceGroup"`.
     */
    static typeId()
    {
        return "ResourceGroup";
    }

    /**
     * `GetType`.
     *
     * @implemented
     * @returns {string} The class's type id, `"ResourceGroup"`.
     */
    GetType()
    {
        return ResourceGroupImpl.typeId();
    }

    /**
     * `GetSize` - the number of resources held, duplicates included.
     *
     * @implemented
     * @returns {number} The length of the resource list.
     */
    GetSize()
    {
        return this._resourcesParameter.length;
    }

    /**
     * Iterates the resources in their current order; Carbon's `begin`/`end`.
     *
     * @returns {Iterator<ResourceInfo>} An iterator over the resource list.
     */
    [Symbol.iterator]()
    {
        return this._resourcesParameter[Symbol.iterator]();
    }

    /**
     * `AddResource` (ResourceGroupImpl.cpp:2919-2946): appends and counts the
     * resource before checking it, then adds its sizes to the totals.
     *
     * Bug, reproduced: after a YAML import without TotalResourcesSizeCompressed
     * the compressed total is unset, and adding a resource that has a
     * compressed size reads it anyway, which throws `bad_optional_access`
     * (CE-40).
     *
     * @implemented
     * @param {ResourceInfo} resource The resource to add.
     * @returns {Result} The failure from reading its uncompressed size, or success.
     */
    AddResource(resource)
    {
        this._resourcesParameter.push(resource);
        this._numberOfResources._value = uintmax(this._numberOfResources.GetValue() + 1n);
        const size = {};
        const result = resource.GetUncompressedSize(size);
        if (result.type !== ResultType.SUCCESS) return result;
        this._totalResourcesSizeUncompressed._value = uintmax(this._totalResourcesSizeUncompressed.GetValue() + size.value);
        if (resource.GetCompressedSize(size).type === ResultType.SUCCESS)
        {
            this._totalResourcesSizeCompressed._value = uintmax(this._totalResourcesSizeCompressed.GetValue() + size.value);
        }
        return new Result();
    }

    /**
     * `ImportFromData` - CSV or YAML text, by document type (ResourceGroupImpl.cpp:1178-1203).
     *
     * @implemented
     * @param {string} data The document text.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @param {number} [documentType=ResourceGroupImpl.DocumentType.YAML] A DocumentType value.
     * @returns {Result} The import's result, or UNSUPPORTED_FILE_FORMAT for an unknown document type.
     */
    ImportFromData(data, status = new StatusSettings(), documentType = ResourceGroupImpl.DocumentType.YAML)
    {
        if (documentType === ResourceGroupImpl.DocumentType.CSV) return this.ImportFromCSV(data, status);
        if (documentType === ResourceGroupImpl.DocumentType.YAML) return this.ImportFromYamlString(data, status);
        return new Result(ResultType.UNSUPPORTED_FILE_FORMAT);
    }

    /**
     * `ImportFromCSV` (ResourceGroupImpl.cpp:1322-1463): each non-empty line
     * becomes a resource, and the group becomes document version 0.1.0.
     *
     * @adapted the columns are split by CjsResFileIndexFormat.readRow, whose
     *   JSDoc lists Carbon's column rules; where it throws, Carbon returns
     *   MALFORMED_RESOURCE_INPUT. The ResourceInfo constructor then leaves a zero
     *   compressed size and a zero operation unset, as in Carbon.
     * @param {*} data The CSV text; converted to a string.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} Success, MALFORMED_RESOURCE_INPUT for a row that does not split, or the first failure from
     *   AddResource.
     */
    ImportFromCSV(data, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 10, "Importing Resource Group from CSV file.");
        const nested = new StatusSettings();
        status.Update(StatusProgressType.PERCENTAGE, 10, 90, "Importing Resource Group from CSV file.", nested);
        try
        {
            for (const line of String(data).split("\n"))
            {
                if (line === "") continue;
                let row;
                try
                {
                    row = CjsResFileIndexFormat.readRow(line);
                }
                catch
                {
                    return new Result(ResultType.MALFORMED_RESOURCE_INPUT);
                }
                const params = new ResourceInfoParams();
                params.relativePath = row.relativePath;
                params.prefix = row.prefix;
                params.location = row.location;
                params.checksum = row.checksum;
                params.uncompressedSize = row.uncompressedSize;
                params.compressedSize = row.compressedSize;
                params.binaryOperation = row.binaryOperation ?? 0;

                this._versionParameter._value = new VersionInternal(0, 1, 0);
                const result = this.AddResource(new ResourceInfo(params));
                if (result.type !== ResultType.SUCCESS) return result;
                nested.Update(StatusProgressType.UNBOUNDED, 0, 0, "Imported resource: " + params.relativePath);
            }
            return new Result();
        }
        finally
        {
            nested.Dispose();
        }
    }

    /**
     * `ImportFromYamlString` (ResourceGroupImpl.cpp:1551-1563). A parse error is
     * FAILED_TO_PARSE_YAML.
     *
     * @adapted parsed with YAML's failsafe schema, so every scalar stays its
     *   source text, as yaml-cpp nodes do until `as<T>()` converts them. A
     *   checksum of `0123` stays `0123`.
     * @param {*} data The YAML text; converted to a string.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} FAILED_TO_PARSE_YAML, or the result of ImportFromYaml.
     */
    ImportFromYamlString(data, status = new StatusSettings())
    {
        let document;
        try
        {
            document = parse(String(data), { schema: "failsafe" });
        }
        catch
        {
            return new Result(ResultType.FAILED_TO_PARSE_YAML);
        }
        return this.ImportFromYaml(document ?? {}, status);
    }

    /**
     * `ImportFromYaml` (ResourceGroupImpl.cpp:1565-1683): the header, then each
     * resource.
     *
     * Checked in Carbon's order: Type (MALFORMED_RESOURCE_GROUP when absent,
     * FILE_TYPE_MISMATCH when wrong), Version (absent is malformed; a major
     * version above Carbon's is DOCUMENT_VERSION_UNSUPPORTED; a newer minor
     * version warns), NumberOfResources, TotalResourcesSizeCompressed (absent
     * unsets the total), TotalResourcesSizeUnCompressed, the group's own
     * fields, and Resources. The header totals are only checked for presence:
     * the totals are rebuilt by AddResource.
     *
     * Quirk, reproduced: the clamped version the warning computes is never
     * used. Resources are read against the document's own version.
     *
     * @adapted reads a parsed plain object, where Carbon reads a yaml-cpp node, and sends no
     *   per-resource progress update (ResourceGroupImpl.cpp:1655-1669).
     * @param {object} document The parsed YAML document, every scalar a string.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} Success, or the first failure in the order above.
     */
    ImportFromYaml(document, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 30, "Importing from Yaml file.");
        const has = tag => document !== null && typeof document === "object" && Object.hasOwn(document, tag);

        if (!has(this._type.GetTag())) return new Result(ResultType.MALFORMED_RESOURCE_GROUP);
        this._type._value = String(document[this._type.GetTag()]);
        if (this._type.GetValue() !== this.GetType()) return new Result(ResultType.FILE_TYPE_MISMATCH);

        if (!has(this._versionParameter.GetTag())) return new Result(ResultType.MALFORMED_RESOURCE_GROUP);
        const version = new VersionInternal();
        version.FromString(String(document[this._versionParameter.GetTag()]));
        this._versionParameter._value = version;
        if (this._versionParameter.GetValue().getMajor() > S_DOCUMENT_VERSION.major)
        {
            return new Result(ResultType.DOCUMENT_VERSION_UNSUPPORTED);
        }
        if (version.GreaterThan(new VersionInternal(S_DOCUMENT_VERSION)))
        {
            status.Update(StatusProgressType.WARNING, 0, 0, "Supplied resource group version greater than resources build max version. Some data may be lost during import.");
        }

        if (!has(this._numberOfResources.GetTag())) return new Result(ResultType.MALFORMED_RESOURCE_GROUP);
        if (!has(this._totalResourcesSizeCompressed.GetTag())) this._totalResourcesSizeCompressed.Reset();
        if (!has(this._totalResourcesSizeUncompressed.GetTag())) return new Result(ResultType.MALFORMED_RESOURCE_GROUP);

        const special = this.ImportGroupSpecialisedYaml(document);
        if (special.type !== ResultType.SUCCESS) return special;

        if (!has("Resources")) return new Result(ResultType.MALFORMED_RESOURCE_GROUP);
        const resources = Array.isArray(document.Resources) ? document.Resources : [];

        const nested = new StatusSettings();
        status.Update(StatusProgressType.PERCENTAGE, 30, 70, "Processing Resources.", nested);
        try
        {
            for (const node of resources)
            {
                const out = {};
                const created = this.CreateResourceFromYaml(node, out);
                if (created.type !== ResultType.SUCCESS) return created;
                const added = this.AddResource(out.value);
                if (added.type !== ResultType.SUCCESS) return added;
            }
        }
        finally
        {
            nested.Dispose();
        }
        return new Result();
    }

    /**
     * `CreateResourceFromYaml` (ResourceGroupImpl.cpp:1534-1549), through
     * Carbon's factory `CreateResourceInfoFromYamlNode` and
     * `CreateResourceInfoFromString` (ResourceGroupFactory.cpp:86-138).
     *
     * A resource without a Type, or with a type Carbon does not know, is
     * MALFORMED_RESOURCE with Carbon's message. It is read against the group's
     * unclamped document version, as Carbon passes it.
     *
     * @adapted throws for the bundle, patch and group resource types Carbon's factory creates,
     *   which are not ported; the node is a parsed plain object.
     * @throws {Error} For a type Carbon knows and this port does not: the bundle and patch resource classes.
     * @param {object} node The resource's parsed YAML node.
     * @param {{value?: ResourceInfo}} out Receives the new resource on success.
     * @returns {Result} Success, MALFORMED_RESOURCE, or the resource's import failure.
     */
    CreateResourceFromYaml(node, out)
    {
        if (node === null || typeof node !== "object" || !Object.hasOwn(node, "Type"))
        {
            return new Result(ResultType.MALFORMED_RESOURCE, "Tried to load a resource info without a 'Type' attribute.");
        }
        const type = String(node.Type);
        if (UNPORTED_RESOURCE_TYPES.has(type)) throw new Error(`ResourceGroupImpl: resource type ${type} is not ported.`);
        if (type !== ResourceInfo.typeId()) return new Result(ResultType.MALFORMED_RESOURCE, `Unexpected Resource Info Type: '${type}'.`);

        const resource = new ResourceInfo();
        const imported = resource.ImportFromYaml(node, this._versionParameter.GetValue());
        if (imported.type !== ResultType.SUCCESS) return imported;
        out.value = resource;
        return new Result();
    }

    /**
     * `ImportGroupSpecialisedYaml` - a plain group reads no fields of its own.
     *
     * @implemented
     * @param {object} _document The parsed YAML document; unused.
     * @returns {Result} Success.
     */
    ImportGroupSpecialisedYaml(_document)
    {
        return new Result();
    }

    /**
     * `ExportGroupSpecialisedYaml` - a plain group writes no fields of its own.
     *
     * @implemented
     * @param {object} _out The document being built; unused.
     * @param {VersionInternal} _version The output version; unused.
     * @returns {Result} Success.
     */
    ExportGroupSpecialisedYaml(_out, _version)
    {
        return new Result();
    }

    /**
     * `GetGroupSpecificResourcesToBundle` - a plain group adds none.
     *
     * @implemented
     * @param {*} _out The list resources would be added to; unused.
     * @returns {Result} Success.
     */
    GetGroupSpecificResourcesToBundle(_out)
    {
        return new Result();
    }

    /**
     * `ExportToData` - the group as YAML text (ResourceGroupImpl.cpp:1310-1320).
     *
     * @implemented
     * @param {{value?: string}} out Receives the YAML text.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @param {VersionInternal} [version=new VersionInternal(S_DOCUMENT_VERSION)] The output document version.
     * @returns {Result} The result of ExportYaml.
     */
    ExportToData(out, status = new StatusSettings(), version = new VersionInternal(S_DOCUMENT_VERSION))
    {
        return this.ExportYaml(version, out, status);
    }

    /**
     * `ExportYaml` (ResourceGroupImpl.cpp:1705-1819): the header, then each
     * resource at the output version, which is clamped to the group's own
     * version and to Carbon's current one. TotalResourcesSizeCompressed is
     * written only when set.
     *
     * @adapted the header and resources are built as an object in Carbon's
     *   emit order and serialized by the `yaml` package.
     * @param {VersionInternal} version The requested output version.
     * @param {{value?: string}} out Receives the YAML text on success.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} Success, DOCUMENT_VERSION_UNSUPPORTED for an invalid version, or the first export failure.
     */
    ExportYaml(version, out, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 20, "Exporting Yaml");
        if (!version.isVersionValid()) return new Result(ResultType.DOCUMENT_VERSION_UNSUPPORTED);
        let selected = version;
        if (selected.GreaterThan(this._versionParameter.GetValue())) selected = this._versionParameter.GetValue();
        if (selected.GreaterThan(new VersionInternal(S_DOCUMENT_VERSION))) selected = new VersionInternal(S_DOCUMENT_VERSION);

        const document = {};
        document[this._versionParameter.GetTag()] = selected.ToString();
        document[this._type.GetTag()] = this._type.GetValue();
        document[this._numberOfResources.GetTag()] = this._numberOfResources.GetValue();
        if (this._totalResourcesSizeCompressed.HasValue())
        {
            document[this._totalResourcesSizeCompressed.GetTag()] = this._totalResourcesSizeCompressed.GetValue();
        }
        document[this._totalResourcesSizeUncompressed.GetTag()] = this._totalResourcesSizeUncompressed.GetValue();
        const special = this.ExportGroupSpecialisedYaml(document, selected);
        if (special.type !== ResultType.SUCCESS) return special;

        document.Resources = [];
        for (const resource of this._resourcesParameter)
        {
            const row = {};
            const result = resource.ExportToYaml(row, selected);
            if (result.type !== ResultType.SUCCESS) return result;
            document.Resources.push(row);
        }
        out.value = stringify(document);
        return new Result();
    }

    /**
     * `ExportCsv` (ResourceGroupImpl.cpp:1821-1872): only version 0.0.0, one
     * line per resource, appended to `out.value`.
     *
     * Quirk, reproduced: Carbon sorts the group's own list by relative path
     * inside this const method, so exporting reorders the group.
     *
     * @adapted appends to a caller-owned `{ value }` box, and sends none of Carbon's nested
     *   progress updates (ResourceGroupImpl.cpp:1847-1869).
     * @param {VersionInternal} version The output version; anything but 0.0.0 is UNSUPPORTED_FILE_FORMAT.
     * @param {{value: string}} out Receives the lines, appended to its existing text.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} Success, UNSUPPORTED_FILE_FORMAT, or the first resource export failure.
     */
    ExportCsv(version, out, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 10, "Exporting  to CSV");
        if (version.getMajor() > 0 || version.getMinor() > 0 || version.getPatch() > 0) return new Result(ResultType.UNSUPPORTED_FILE_FORMAT);
        this._resourcesParameter.sort(ResourceGroupImpl._Compare);
        for (const resource of this._resourcesParameter)
        {
            const row = {};
            const result = resource.ExportToCsv(row, this._versionParameter.GetValue());
            if (result.type !== ResultType.SUCCESS) return result;
            out.value += row.value + "\n";
        }
        return new Result();
    }

    /**
     * `Merge` (ResourceGroupImpl.cpp:3071-3136): `std::set_union` of the two
     * sorted lists, taking the incoming group's resource where both have the
     * path, each copied into the merged group.
     *
     * @implemented
     * @param {ResourceGroupMergeParams} params The group to merge in and the group that receives the union.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} Success, RESOURCE_GROUP_NOT_SET when either group is missing, or the first copy or add
     *   failure.
     */
    Merge(params, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 20, "Merging resource groups.");
        if (!params.mergedResourceGroup) return new Result(ResultType.RESOURCE_GROUP_NOT_SET);
        if (!params.resourceGroupToMerge) return new Result(ResultType.RESOURCE_GROUP_NOT_SET);
        const incoming = [ ...params.resourceGroupToMerge._impl._resourcesParameter ].sort(ResourceGroupImpl._Compare);
        const current = [ ...this._resourcesParameter ].sort(ResourceGroupImpl._Compare);

        const union = [];
        let a = 0;
        let b = 0;
        while (a < incoming.length || b < current.length)
        {
            if (b === current.length) union.push(incoming[a++]);
            else if (a === incoming.length) union.push(current[b++]);
            else if (incoming[a].LessThan(current[b])) union.push(incoming[a++]);
            else if (current[b].LessThan(incoming[a])) union.push(current[b++]);
            else
            {
                union.push(incoming[a++]);
                b++;
            }
        }

        for (const resource of union)
        {
            const out = {};
            const copied = this.CreateResourceFromResource(resource, out);
            if (copied.type !== ResultType.SUCCESS) return copied;
            const added = params.mergedResourceGroup._impl.AddResource(out.value);
            if (added.type !== ResultType.SUCCESS) return added;
        }
        return new Result();
    }

    /**
     * `CreateResourceFromResource` (ResourceGroupImpl.cpp:1465-1532): a copy
     * through SetParametersFromResource at the group's version.
     *
     * Any other type gives success and no copy. Carbon's fourth branch tests the bundle type a second time (cpp:1503),
     * so it never runs.
     *
     * @adapted throws for the patch (BinaryPatch) and bundle (BinaryChunk) resources, which Carbon copies and which are not ported
     * @throws {Error} For a patch or bundle resource.
     * @param {ResourceInfo} resource The resource to copy.
     * @param {{value?: ResourceInfo|null}} out Receives the copy, or null.
     * @returns {Result} The failure from reading the resource's type, the result of SetParametersFromResource, or
     *   success.
     */
    CreateResourceFromResource(resource, out)
    {
        out.value = null;
        const type = {};
        const result = resource.GetType(type);
        if (result.type !== ResultType.SUCCESS) return result;
        if (type.value === ResourceInfo.typeId())
        {
            out.value = new ResourceInfo();
            return out.value.SetParametersFromResource(resource, this._versionParameter.GetValue());
        }
        if (type.value === "BinaryPatch" || type.value === "BinaryChunk") throw new Error(`ResourceGroupImpl: resource type ${type.value} is not ported.`);
        return new Result();
    }

    /**
     * `DiffChangesAsLists` (ResourceGroupImpl.cpp:3138-3225): paths added or
     * changed since the other group go to `additions`, and paths it has that
     * this does not go to `subtractions`.
     *
     * @adapted one walk over the two sorted lists, where Carbon runs `Diff`
     *   (set_difference, set_intersection and lower_bound over whole resources,
     *   cpp:3227-3425) and then collates. The lists agree while each path is
     *   unique. They differ when a group holds a path twice, where Carbon's
     *   lower_bound always pairs with the first copy. They also differ on a
     *   checksum error, where this has already filled `subtractions`.
     * @param {ResourceGroupDiffAgainstGroupParams} params The group to compare against and the `additions` and
     *   `subtractions` lists to fill.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Result} Success, RESOURCE_GROUP_NOT_SET, REQUIRED_INPUT_PARAMETER_NOT_SET when a list is missing, or a
     *   checksum failure.
     */
    DiffChangesAsLists(params, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 20, "Diffing changes as lists.");
        if (!params.resourceGroupToDiffAgainst) return new Result(ResultType.RESOURCE_GROUP_NOT_SET);
        if (!params.additions || !params.subtractions) return new Result(ResultType.REQUIRED_INPUT_PARAMETER_NOT_SET);
        const left = [ ...this._resourcesParameter ].sort(ResourceGroupImpl._Compare);
        const right = [ ...params.resourceGroupToDiffAgainst._impl._resourcesParameter ].sort(ResourceGroupImpl._Compare);
        let a = 0;
        let b = 0;
        const changes = [];
        const added = [];
        while (a < left.length || b < right.length)
        {
            if (b === right.length || (a < left.length && left[a].LessThan(right[b]))) added.push(left[a++]._relativePath.GetValue());
            else if (a === left.length || right[b].LessThan(left[a])) params.subtractions.push(right[b++]._relativePath.GetValue());
            else
            {
                const x = {};
                const y = {};
                const first = left[a].GetChecksum(x);
                const second = right[b].GetChecksum(y);
                if (first.type !== ResultType.SUCCESS) return first;
                if (second.type !== ResultType.SUCCESS) return second;
                if (x.value !== y.value) changes.push(left[a]._relativePath.GetValue());
                a++;
                b++;
            }
        }
        for (const name of changes) params.additions.push(name);
        for (const name of added) params.additions.push(name);
        return new Result();
    }

    /**
     * `RemoveResource` (ResourceGroupImpl.cpp:3027-3069): removes the first
     * resource with the same relative path.
     *
     * Quirk, reproduced: the count is decremented before the sizes are read,
     * so a resource without a compressed size leaves the count one lower and
     * the resource still in the group.
     *
     * @implemented
     * @param {ResourceInfo} resource A resource with the relative path to remove.
     * @returns {Result} Success, RESOURCE_NOT_FOUND, or the failure from reading a size.
     */
    RemoveResource(resource)
    {
        const index = this._resourcesParameter.findIndex(item => item.Equals(resource));
        if (index < 0) return new Result(ResultType.RESOURCE_NOT_FOUND);
        const found = this._resourcesParameter[index];
        this._numberOfResources._value = uintmax(this._numberOfResources.GetValue() - 1n);
        const uncompressed = {};
        const first = found.GetUncompressedSize(uncompressed);
        if (first.type !== ResultType.SUCCESS) return first;
        const compressed = {};
        const second = found.GetCompressedSize(compressed);
        if (second.type !== ResultType.SUCCESS) return second;
        this._totalResourcesSizeUncompressed._value = uintmax(this._totalResourcesSizeUncompressed.GetValue() - uncompressed.value);
        this._totalResourcesSizeCompressed._value = uintmax(this._totalResourcesSizeCompressed.GetValue() - compressed.value);
        this._resourcesParameter.splice(index, 1);
        return new Result();
    }

    /**
     * `RemoveResources` (ResourceGroupImpl.cpp:2948-3000): removes each listed
     * path; a missing one is an error only when `errorIfResourceNotFound`.
     *
     * @implemented
     * @param {ResourceGroupRemoveResourcesParams} params The relative paths to remove and whether a missing one fails.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting; unused.
     * @returns {Result} Success, RESOURCE_LIST_NOT_SET, or the first failing removal.
     */
    RemoveResources(params, status = new StatusSettings())
    {
        if (!params.resourcesToRemove) return new Result(ResultType.RESOURCE_LIST_NOT_SET);
        for (const relativePath of params.resourcesToRemove)
        {
            const value = new ResourceInfoParams();
            value.relativePath = relativePath;
            const result = this.RemoveResource(new ResourceInfo(value));
            if (result.type !== ResultType.SUCCESS && (result.type !== ResultType.RESOURCE_NOT_FOUND || params.errorIfResourceNotFound)) return result;
        }
        return new Result();
    }

    /**
     * `GetLargestResourceSize` (ResourceGroupImpl.cpp:3002-3025): the largest uncompressed size into `out.value`.
     *
     * @adapted writes a BigInt into a caller-owned `{ value }` box, where Carbon writes a
     *   `uintmax_t&`.
     * @param {{value?: bigint}} out Receives the largest uncompressed size; 0n for an empty group.
     * @returns {Result} Success, or the failure from reading a size.
     */
    GetLargestResourceSize(out)
    {
        out.value = 0n;
        for (const resource of this._resourcesParameter)
        {
            const size = {};
            const result = resource.GetUncompressedSize(size);
            if (result.type !== ResultType.SUCCESS) return result;
            if (size.value > out.value) out.value = size.value;
        }
        return new Result();
    }

    /**
     * `ImportFromFile` (ResourceGroupImpl.cpp:1205-1264): `.txt` is CSV;
     * `.yml`, `.yaml` and no extension are YAML.
     *
     * @adapted asynchronous, reading through the host's injected
     *   `params.read(filename)`, which returns text or UTF-8 bytes. Bytes are
     *   decoded strictly: invalid UTF-8 is FAILED_TO_OPEN_FILE, not replacement
     *   characters.
     * @throws {TypeError} When no reader was injected.
     * @param {ResourceGroupImportFromFileParams} params The file name and the injected reader.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Promise<Result>} FILE_NOT_FOUND without a file name, FAILED_TO_OPEN_FILE when the read fails,
     *   UNSUPPORTED_FILE_FORMAT for another extension, or the import's result.
     */
    async ImportFromFile(params, status = new StatusSettings())
    {
        status.Update(StatusProgressType.PERCENTAGE, 0, 20, "Importing Resource Group from file.");
        if (!params.filename) return new Result(ResultType.FILE_NOT_FOUND);
        if (typeof params.read !== "function") throw new TypeError("ImportFromFile requires an injected read(filename) function");
        let data;
        try
        {
            data = await params.read(params.filename);
            if (data instanceof Uint8Array) data = new TextDecoder("utf-8", { fatal: true }).decode(data);
            if (typeof data !== "string") throw new TypeError("Reader must return text or Uint8Array");
        }
        catch
        {
            return new Result(ResultType.FAILED_TO_OPEN_FILE);
        }
        const name = String(params.filename).replaceAll("\\", "/").split("/").pop();
        const dot = name.lastIndexOf(".");
        const extension = dot <= 0 ? "" : name.slice(dot);
        const nested = new StatusSettings();
        status.Update(StatusProgressType.PERCENTAGE, 20, 80, "Importing Resource Group from file.", nested);
        try
        {
            if (extension === ".txt") return this.ImportFromCSV(data, nested);
            if (extension === ".yml" || extension === ".yaml" || extension === "") return this.ImportFromYamlString(data, nested);
            return new Result(ResultType.UNSUPPORTED_FILE_FORMAT);
        }
        finally
        {
            nested.Dispose();
        }
    }

    /**
     * `ExportToFile` (ResourceGroupImpl.cpp:1266-1308): CSV for version 0.0.x,
     * YAML otherwise.
     *
     * @adapted asynchronous, writing through the host's injected
     *   `params.write(filename, text)`; a throw or `false` is FAILED_TO_SAVE_FILE.
     * @throws {TypeError} When no writer was injected.
     * @param {ResourceGroupExportToFileParams} params The file name, output document version and injected writer.
     * @param {StatusSettings} [status=new StatusSettings()] Progress reporting.
     * @returns {Promise<Result>} The export's failure, FAILED_TO_SAVE_FILE, or success.
     */
    async ExportToFile(params, status = new StatusSettings())
    {
        if (typeof params.write !== "function") throw new TypeError("ExportToFile requires an injected write(filename, text) function");
        status.Update(StatusProgressType.PERCENTAGE, 0, 10, "Exporting Resource Group to file: " + params.filename);
        const version = params.outputDocumentVersion;
        const data = { value: "" };
        const nested = new StatusSettings();
        status.Update(StatusProgressType.PERCENTAGE, 10, 90, "Exporting Resource Group to file: " + params.filename, nested);
        let result;
        try
        {
            result = version.getMajor() === 0 && version.getMinor() === 0
                ? this.ExportCsv(version, data, nested)
                : this.ExportYaml(version, data, nested);
        }
        finally
        {
            nested.Dispose();
        }
        if (result.type !== ResultType.SUCCESS) return result;
        try
        {
            if (await params.write(params.filename, data.value) === false) return new Result(ResultType.FAILED_TO_SAVE_FILE);
        }
        catch
        {
            return new Result(ResultType.FAILED_TO_SAVE_FILE);
        }
        return new Result();
    }

    /**
     * `std::sort` comparator over `ResourceInfo::operator<`.
     *
     * @param {ResourceInfo} a The first resource.
     * @param {ResourceInfo} b The second resource.
     * @returns {number} -1 when `a` sorts first, 1 when `b` does, otherwise 0.
     */
    static _Compare(a, b)
    {
        return a.LessThan(b) ? -1 : b.LessThan(a) ? 1 : 0;
    }

    /**
     * `CreateFromDirectory` - not ported: needs a file system to walk and file hashing.
     *
     * @notImplemented not yet ported: needs a file system to walk and file hashing
     */
    CreateFromDirectory()
    {
        throw new Error("ResourceGroupImpl.CreateFromDirectory is not implemented: it needs a file system to walk and file hashing.");
    }

    /**
     * `CreateBundle` - not ported: needs chunking and compression.
     *
     * @notImplemented not yet ported: needs chunking and compression
     */
    CreateBundle()
    {
        throw new Error("ResourceGroupImpl.CreateBundle is not implemented: it needs chunking and compression.");
    }

    /**
     * `ConstructPatchResourceInfo` - not ported: the patch resource classes are not ported.
     *
     * @notImplemented not yet ported: the patch resource classes are not ported
     */
    ConstructPatchResourceInfo()
    {
        throw new Error("ResourceGroupImpl.ConstructPatchResourceInfo is not implemented: the patch resource classes are not ported.");
    }

    /**
     * `CreatePatch` - not ported: needs binary diffing.
     *
     * @notImplemented not yet ported: needs binary diffing
     */
    CreatePatch()
    {
        throw new Error("ResourceGroupImpl.CreatePatch is not implemented: it needs binary diffing.");
    }

    /**
     * `Diff` - not ported; DiffChangesAsLists walks the lists itself.
     *
     * @notImplemented not yet ported: DiffChangesAsLists walks the lists itself
     */
    Diff()
    {
        throw new Error("ResourceGroupImpl.Diff is not implemented; DiffChangesAsLists walks the lists itself.");
    }

    /**
     * `CreateFromFilter` - not ported: ResourceFilter is not ported.
     *
     * @notImplemented not yet ported: ResourceFilter is not ported
     * @renamed CreateFromFilter
     */
    static createFromFilter()
    {
        throw new Error("ResourceGroupImpl.createFromFilter is not implemented: ResourceFilter is not ported.");
    }
}

meta.define(ResourceGroupImpl, {
  name: "ResourceGroupImpl",
  carbon: "ResourceGroup::ResourceGroupImpl"
});
