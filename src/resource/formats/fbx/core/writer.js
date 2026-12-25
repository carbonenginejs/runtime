import { isArrayLike } from "../../../format/is.js";
import { CjsByteWriter } from "../../../format/CjsByteWriter.js";
import { CjsFormatWriteError } from "../../../format/CjsFormatError.js";
import { unpackMeshTangents } from "#math/tangent";
import { FBX_RESERVED_BONE_MASK_PROPERTY_NAMES } from "./constants.js";
import { buildCmfFromShared } from "../../cmf/core/shared.js";
import {
    composeCmfTransform,
    invertMatrix4,
    multiplyMatrix4,
    transposeMatrix4
} from "../../cmf/core/utils/matrix.js";
import { maxMorphDisplacement } from "../../cmf/core/utils/morph.js";
import {
    normalizeQuaternion,
    normalizeQuaternionSeries,
    normalizedLerpQuaternion,
    quaternionAngularDifference,
    quaternionSegmentMidpointTick,
    quaternionSegmentNeedsSubdivision
} from "../../cmf/core/utils/quaternion.js";
import { decodeElementArray } from "../../cmf/core/utils/vertex.js";

/** @typedef {import("./helpers.js").FbxWriteNode} FbxWriteNode */
/** @typedef {import("./helpers.js").FbxWriteProperty} FbxWriteProperty */
/** @typedef {import("./helpers.js").FbxWriteCurve} FbxWriteCurve */
/** @typedef {import("./helpers.js").FbxWriteOptions} FbxWriteOptions */
/** @typedef {import("./helpers.js").FbxMorphCarrier} FbxMorphCarrier */

const textEncoder = new TextEncoder();
const BINARY_SIGNATURE = "Kaydara FBX Binary  \0\x1a\0";
const VERSION_7400 = 7400;
const NULL_RECORD_SIZE = 13;
const FBX_TICKS_PER_SECOND = 46186158000;
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const FILE_ID = Uint8Array.from([
    0x28, 0xb3, 0x2a, 0xeb, 0xb6, 0x24, 0xcc, 0xc2,
    0xbf, 0xc8, 0xb0, 0x2a, 0xa9, 0x2b, 0xfc, 0xf1
]);
const FOOT_ID = Uint8Array.from([
    0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66,
    0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e
]);
const FOOT_MAGIC = Uint8Array.from([
    0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e,
    0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b
]);
const IDENTITY_MATRIX4 = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
];
const SUPPORTED_VERTEX_CHANNELS = Object.freeze({
    position: 3,
    normal: 3,
    tangent: 3,
    binormal: 3,
    texcoord0: 2,
    texcoord1: 2,
    color0: 4,
    blendIndice: 4,
    blendWeight: 4
});
const DECL_CHANNELS = {
    Position: [ "position", 0 ],
    Normal: [ "normal", 0 ],
    Tangent: [ "tangent", 0 ],
    Binormal: [ "binormal", 0 ],
    TexCoord: [ "texcoord", null ],
    Color: [ "color", null ],
    BoneIndices: [ "blendIndice", 0 ],
    BoneWeights: [ "blendWeight", 0 ]
};

/**
 * Create an FBX node record for the binary writer.
 *
 * @param {string} name Node name.
 * @param {FbxWriteProperty[]} [properties=[]] Node properties.
 * @param {FbxWriteNode[]} [children=[]] Child nodes.
 * @param {boolean} [forceSentinel=false] Whether to write the null sentinel record even without children.
 * @returns {FbxWriteNode} The node record.
 */
function node(name, properties = [], children = [], forceSentinel = false)
{
    return { name, properties, children, forceSentinel };
}

/**
 * Create an int64 (`L`) property.
 *
 * @param {number|bigint} value Integer value.
 * @returns {FbxWriteProperty} The property record.
 */
function long(value)
{
    return { type: "L", value: BigInt(value) };
}

/**
 * Create a string (`S`) property.
 *
 * @param {*} value Value converted with `String`.
 * @returns {FbxWriteProperty} The property record.
 */
function string(value)
{
    return { type: "S", value: String(value) };
}

/**
 * Create the binary FBX object-name string property that joins a display name and an object class.
 *
 * @param {string} name Object display name.
 * @param {string} className FBX object class.
 * @returns {FbxWriteProperty} The string property record.
 */
function objectName(name, className)
{
    // Binary FBX stores an object's display name and object class in one string.
    // DCC importers split this exact marker; the human-readable `Class::Name`
    // spelling belongs to ASCII FBX syntax and is not interchangeable on wire.
    return string(`${name}\0\x01${className}`);
}

/**
 * Create an int32 (`I`) property.
 *
 * @param {number} value Value truncated to a 32-bit integer.
 * @returns {FbxWriteProperty} The property record.
 */
function integer(value)
{
    return { type: "I", value: Number(value) | 0 };
}

/**
 * Create a float64 (`D`) property.
 *
 * @param {number} value Value converted with `Number`.
 * @returns {FbxWriteProperty} The property record.
 */
function double(value)
{
    return { type: "D", value: Number(value) };
}

/**
 * Create a float64 array (`d`) property.
 *
 * @param {ArrayLike<number>} values Array values.
 * @returns {FbxWriteProperty} The property record.
 */
function doubleArray(values)
{
    return { type: "d", values };
}

/**
 * Create an int32 array (`i`) property.
 *
 * @param {ArrayLike<number>} values Array values.
 * @returns {FbxWriteProperty} The property record.
 */
function intArray(values)
{
    return { type: "i", values };
}

/**
 * Create a float32 array (`f`) property.
 *
 * @param {ArrayLike<number>} values Array values.
 * @returns {FbxWriteProperty} The property record.
 */
function floatArray(values)
{
    return { type: "f", values };
}

/**
 * Create an int64 array (`l`) property.
 *
 * @param {ArrayLike<number|bigint>} values Array values.
 * @returns {FbxWriteProperty} The property record.
 */
function longArray(values)
{
    return { type: "l", values };
}

/**
 * Create a raw bytes (`R`) property.
 *
 * @param {Uint8Array} value Raw bytes.
 * @returns {FbxWriteProperty} The property record.
 */
function raw(value)
{
    return { type: "R", value };
}

/**
 * Encode values as little-endian float32 bytes in base64.
 *
 * @param {ArrayLike<number>} values Values to encode.
 * @returns {string} Base64 text.
 */
function base64Float32(values)
{
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    for (let index = 0; index < values.length; index++) view.setFloat32(index * 4, values[index], true);

    let encoded = "";
    for (let index = 0; index < bytes.length; index += 3)
    {
        const
            a = bytes[index],
            b = bytes[index + 1] ?? 0,
            c = bytes[index + 2] ?? 0,
            value = (a << 16) | (b << 8) | c;
        encoded += BASE64_ALPHABET[(value >> 18) & 63];
        encoded += BASE64_ALPHABET[(value >> 12) & 63];
        encoded += index + 1 < bytes.length ? BASE64_ALPHABET[(value >> 6) & 63] : "=";
        encoded += index + 2 < bytes.length ? BASE64_ALPHABET[value & 63] : "=";
    }
    return encoded;
}

/**
 * Create an FBX write error with a prefixed message.
 *
 * @param {string} message Error message.
 * @param {object} [details={}] Error details.
 * @returns {CjsFormatWriteError} The error, for the caller to throw.
 */
function writeError(message, details = {})
{
    return new CjsFormatWriteError(`FBX write: ${message}`, details);
}

/**
 * Validate an optional FBX object name.
 *
 * @param {*} value Name to validate; undefined, null and "" are accepted.
 * @param {string} label Label for errors.
 * @throws {CjsFormatWriteError} When the name is not a string or contains `::` or a NUL.
 */
function validateName(value, label)
{
    if (value === undefined || value === null || value === "") return;
    if (typeof value !== "string") throw writeError(`${label} must be a string`);
    if (value.includes("::") || value.includes("\0"))
    {
        throw writeError(`${label} contains an FBX-reserved name separator`);
    }
}

/**
 * Validate an array of finite numbers with an exact length.
 *
 * @param {ArrayLike<number>} values Values to check.
 * @param {number} expectedLength Required length.
 * @param {string} label Label for errors.
 * @throws {CjsFormatWriteError} When the length differs or a value is not finite.
 */
function validateFiniteArray(values, expectedLength, label)
{
    if (!isArrayLike(values) || values.length !== expectedLength)
    {
        throw writeError(`${label} must contain ${expectedLength} values`);
    }
    for (let index = 0; index < values.length; index++)
    {
        if (!Number.isFinite(values[index])) throw writeError(`${label} value ${index} is not finite`);
    }
}

/**
 * Compare two array-likes element by element.
 *
 * @param {ArrayLike<*>} a First array.
 * @param {ArrayLike<*>} b Second array.
 * @returns {boolean} True when both are the same object or hold equal values.
 */
function arraysEqual(a, b)
{
    return a === b || (
        isArrayLike(a) && isArrayLike(b) &&
        a.length === b.length &&
        a.every((value, index) => Object.is(value, b[index]) || value === b[index])
    );
}

/**
 * Validate that a mesh has at most one LOD and that its top-level data matches LOD 0.
 *
 * @param {object} mesh CMF mesh.
 * @param {number} meshIndex Mesh index for errors.
 * @throws {CjsFormatWriteError} When the LODs cannot be exported.
 */
function validateLodProjection(mesh, meshIndex)
{
    const lods = mesh.lods ?? [];
    if (!Array.isArray(lods)) throw writeError(`mesh ${meshIndex} lods must be an array`);
    if (lods.length > 1)
    {
        throw writeError(`mesh ${meshIndex} has ${lods.length} LODs; FBX LOD export is not defined`);
    }
    const lod = lods[0];
    if (!lod) return;
    if (mesh.vertex && lod.vertex)
    {
        for (const channel of new Set([ ...Object.keys(mesh.vertex), ...Object.keys(lod.vertex) ]))
        {
            if (!arraysEqual(mesh.vertex[channel] ?? [], lod.vertex[channel] ?? []))
            {
                throw writeError(`mesh ${meshIndex} top-level ${channel} differs from LOD 0`);
            }
        }
    }
    if (mesh.indices && lod.indices && mesh.indices !== lod.indices)
    {
        if (JSON.stringify(mesh.indices) !== JSON.stringify(lod.indices))
        {
            throw writeError(`mesh ${meshIndex} top-level indices differ from LOD 0`);
        }
    }
}

/**
 * Map a CMF vertex declaration element to its vertex channel name.
 *
 * @param {{usage: string, usageIndex?: number}} element Declaration element.
 * @returns {string|null} Channel name, or null when FBX export does not support the element.
 */
function declarationChannel(element)
{
    const mapping = DECL_CHANNELS[element.usage];
    if (!mapping) return null;
    const usageIndex = element.usageIndex ?? 0;
    if (!Number.isInteger(usageIndex)) return null;
    if (mapping[1] !== null && usageIndex !== mapping[1] &&
        ![ "Normal", "Tangent", "Binormal" ].includes(element.usage)) return null;
    if (usageIndex < 0 || usageIndex > 255) return null;
    if ([ "TexCoord", "Color" ].includes(element.usage)) return `${mapping[0]}${usageIndex}`;
    return usageIndex ? `${mapping[0]}${usageIndex}` : mapping[0];
}

/**
 * Get the component count FBX export uses for a vertex channel.
 *
 * @param {string} channel Vertex channel name.
 * @returns {number|null} Component count, or null for an unsupported channel.
 */
function vertexChannelWidth(channel)
{
    if (Object.hasOwn(SUPPORTED_VERTEX_CHANNELS, channel)) return SUPPORTED_VERTEX_CHANNELS[channel];
    const match = /^(normal|tangent|binormal|texcoord|color)([0-9]+)$/u.exec(channel);
    if (!match) return null;
    if (match[1] === "texcoord") return 2;
    if (match[1] === "color") return 4;
    return 3;
}

/**
 * Validate that every vertex channel and declaration element of a mesh is exportable.
 *
 * @param {object} mesh CMF mesh.
 * @param {number} meshIndex Mesh index for errors.
 * @throws {CjsFormatWriteError} When a channel or declaration element is unsupported.
 */
function validateVertexDeclaration(mesh, meshIndex)
{
    const vertex = vertexData(mesh);
    for (const [ channel, values ] of Object.entries(vertex))
    {
        if (!isArrayLike(values) || !values.length) continue;
        if (vertexChannelWidth(channel) === null)
        {
            throw writeError(`mesh ${meshIndex} vertex channel "${channel}" is not supported by FBX export`);
        }
    }
    for (const element of mesh.decl ?? [])
    {
        if (!declarationChannel(element))
        {
            throw writeError(
                `mesh ${meshIndex} declaration ${element.usage ?? "unknown"}[${element.usageIndex ?? 0}] ` +
                "is not supported by FBX export"
            );
        }
    }
}

/**
 * Get a mesh's first LOD.
 *
 * @param {object} mesh CMF mesh.
 * @returns {object} LOD 0, or an empty object when the mesh has no LODs.
 */
function baseLod(mesh)
{
    return (mesh.lods ?? [])[0] ?? {};
}

/**
 * Get a mesh's vertex channels, falling back to LOD 0.
 *
 * @param {object} mesh CMF mesh.
 * @returns {Object<string, ArrayLike<number>>} Vertex channels by name.
 */
function vertexData(mesh)
{
    return mesh.vertex ?? baseLod(mesh).vertex ?? {};
}

/**
 * Get a mesh's index groups, falling back to LOD 0.
 *
 * @param {object} mesh CMF mesh.
 * @returns {Array<{name?: string, faces?: ArrayLike<number>}>} Index groups.
 */
function indexGroups(mesh)
{
    return mesh.indices ?? baseLod(mesh).indices ?? [];
}

/**
 * Validate a CMF mesh for FBX export.
 *
 * @param {object} mesh CMF mesh.
 * @param {number} meshIndex Mesh index for errors.
 * @throws {CjsFormatWriteError} When the mesh, its indices or its channels cannot be exported.
 */
function validateMesh(mesh, meshIndex)
{
    if (!mesh || typeof mesh !== "object") throw writeError(`mesh ${meshIndex} must be an object`);
    validateName(mesh.name, `mesh ${meshIndex} name`);
    validateLodProjection(mesh, meshIndex);
    validateVertexDeclaration(mesh, meshIndex);
    const positions = vertexData(mesh).position ?? [];
    if (!isArrayLike(positions) || positions.length % 3)
    {
        throw writeError(`mesh ${meshIndex} positions must be an array of vec3 values`);
    }
    for (let index = 0; index < positions.length; index++)
    {
        if (!Number.isFinite(positions[index]))
        {
            throw writeError(`mesh ${meshIndex} position ${index} is not finite`);
        }
    }
    if ((mesh.topology ?? "TriangleList") !== "TriangleList")
    {
        throw writeError(`mesh ${meshIndex} topology "${mesh.topology}" is not supported`);
    }

    const vertexCount = positions.length / 3;
    const groups = indexGroups(mesh);
    if (!Array.isArray(groups)) throw writeError(`mesh ${meshIndex} indices must be an array`);
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++)
    {
        const group = groups[groupIndex];
        if (!group || typeof group !== "object")
        {
            throw writeError(`mesh ${meshIndex} index group ${groupIndex} must be an object`);
        }
        validateName(group.name, `mesh ${meshIndex} index group ${groupIndex} name`);
        const faces = group.faces ?? [];
        if (!isArrayLike(faces) || faces.length % 3)
        {
            throw writeError(`mesh ${meshIndex} index group ${groupIndex} must contain triangles`);
        }
        for (let faceIndex = 0; faceIndex < faces.length; faceIndex++)
        {
            const value = faces[faceIndex];
            if (!Number.isInteger(value) || value < 0 || value >= vertexCount)
            {
                throw writeError(
                    `mesh ${meshIndex} index group ${groupIndex} references vertex ${value} outside 0..${vertexCount - 1}`
                );
            }
        }
    }

    for (const [ channel, values ] of Object.entries(vertexData(mesh)))
    {
        const width = vertexChannelWidth(channel);
        if (width === null) continue;
        if (!values.length || channel === "position") continue;
        const validLengths = /^(?:tangent|binormal)(?:[0-9]+)?$/u.test(channel)
            ? [ vertexCount * 3, vertexCount * 4 ]
            : /^color(?:[0-9]+)?$/u.test(channel)
                ? [ vertexCount * 3, vertexCount * 4 ]
            : [ vertexCount * width ];
        if (!isArrayLike(values) || !validLengths.includes(values.length))
        {
            throw writeError(`mesh ${meshIndex} ${channel} must contain ${validLengths.join(" or ")} values`);
        }
        for (let index = 0; index < values.length; index++)
        {
            if (!Number.isFinite(values[index])) throw writeError(`mesh ${meshIndex} ${channel} value ${index} is not finite`);
        }
    }
}

/**
 * Build the FBX PolygonVertexIndex array, marking each triangle's last corner with a bitwise NOT.
 *
 * @param {object} mesh CMF mesh.
 * @returns {number[]} Polygon vertex indices.
 */
function polygonVertexIndices(mesh)
{
    const result = [];
    for (const group of indexGroups(mesh))
    {
        const faces = group.faces ?? [];
        for (let index = 0; index < faces.length; index += 3)
        {
            result.push(faces[index], faces[index + 1], ~faces[index + 2]);
        }
    }
    return result;
}

/**
 * Expand a per-vertex channel to per-polygon-vertex values.
 *
 * @param {object} mesh CMF mesh.
 * @param {string} channel Vertex channel name.
 * @param {number} width Output component count; missing components are written as 1.
 * @param {number} meshIndex Mesh index for errors.
 * @returns {number[]} Expanded values, or an empty array when the channel is absent.
 * @throws {CjsFormatWriteError} When the channel length is wrong or a value is not finite.
 */
function polygonVertexChannel(mesh, channel, width, meshIndex)
{
    const source = vertexData(mesh)[channel] ?? [];
    if (!source.length) return [];
    const vertexCount = (vertexData(mesh).position ?? []).length / 3;
    const sourceWidth = /^(?:tangent|binormal)(?:[1-9][0-9]*)?$/u.test(channel) && source.length === vertexCount * 4
        ? 4
        : /^color(?:[0-9]+)?$/u.test(channel) && source.length === vertexCount * 3
            ? 3
        : width;
    if (!isArrayLike(source) || source.length !== vertexCount * sourceWidth)
    {
        throw writeError(`mesh ${meshIndex} ${channel} must contain ${vertexCount} vec${sourceWidth} values`);
    }
    for (let index = 0; index < source.length; index++)
    {
        if (!Number.isFinite(source[index]))
        {
            throw writeError(`mesh ${meshIndex} ${channel} value ${index} is not finite`);
        }
    }
    const output = [];
    for (const group of indexGroups(mesh))
    {
        for (const vertexIndex of group.faces ?? [])
        {
            const offset = vertexIndex * sourceWidth;
            for (let component = 0; component < width; component++)
            {
                output.push(component < sourceWidth ? source[offset + component] : 1);
            }
        }
    }
    return output;
}

/**
 * Create a ByPolygonVertex/Direct layer element node.
 *
 * @param {string} name Layer element node name.
 * @param {string} valueName Child node name that holds the values.
 * @param {number[]} values Expanded values.
 * @param {number} usageIndex Layer element index.
 * @returns {FbxWriteNode} The layer element node.
 */
function layerElement(name, valueName, values, usageIndex)
{
    return node(name, [ integer(usageIndex) ], [
        node("Version", [ integer(101) ]),
        node("Name", [ string(usageIndex ? `${valueName}_${usageIndex}` : "") ]),
        node("MappingInformationType", [ string("ByPolygonVertex") ]),
        node("ReferenceInformationType", [ string("Direct") ]),
        node(valueName, [ doubleArray(values) ])
    ]);
}

/**
 * Build the child nodes of a mesh Geometry object: vertices, polygon indices, layer elements and layers.
 *
 * @param {object} mesh CMF mesh.
 * @param {number} meshIndex Mesh index for errors.
 * @param {FbxWriteOptions} options Normalized write options.
 * @param {boolean} [options.flipV] When not false, UV V coordinates are written as `1 - v`.
 * @returns {FbxWriteNode[]} Geometry child nodes.
 */
function geometryChildren(mesh, meshIndex, options)
{
    const children = [
        node("Vertices", [ doubleArray(vertexData(mesh).position ?? []) ]),
        node("PolygonVertexIndex", [ intArray(polygonVertexIndices(mesh)) ])
    ];
    const layers = new Map();
    const addLayerReference = (usageIndex, reference) =>
    {
        if (!layers.has(usageIndex)) layers.set(usageIndex, []);
        layers.get(usageIndex).push(reference);
    };
    for (const [ prefix, elementName, valueName, width ] of [
        [ "normal", "LayerElementNormal", "Normals", 3 ],
        [ "tangent", "LayerElementTangent", "Tangents", 3 ],
        [ "binormal", "LayerElementBinormal", "Binormals", 3 ],
        [ "color", "LayerElementColor", "Colors", 4 ]
    ])
    {
        for (const [ usageIndex, channel ] of vertexChannelUsages(mesh, prefix))
        {
            const values = polygonVertexChannel(mesh, channel, width, meshIndex);
            if (!values.length) continue;
            children.push(layerElement(elementName, valueName, values, usageIndex));
            addLayerReference(usageIndex, layerElementReference(elementName, usageIndex));
        }
    }

    for (const [ usageIndex, channel ] of vertexChannelUsages(mesh, "texcoord"))
    {
        const values = polygonVertexChannel(mesh, channel, 2, meshIndex);
        if (!values.length) continue;
        if (options.flipV !== false)
        {
            for (let index = 1; index < values.length; index += 2) values[index] = 1 - values[index];
        }
        children.push(node("LayerElementUV", [ integer(usageIndex) ], [
            node("Version", [ integer(101) ]),
            node("Name", [ string(usageIndex ? `UVMap_${usageIndex}` : "UVMap") ]),
            node("MappingInformationType", [ string("ByPolygonVertex") ]),
            node("ReferenceInformationType", [ string("Direct") ]),
            node("UV", [ doubleArray(values) ])
        ]));
        addLayerReference(usageIndex, layerElementReference("LayerElementUV", usageIndex));
    }

    const materialIndices = [];
    for (let groupIndex = 0; groupIndex < indexGroups(mesh).length; groupIndex++)
    {
        const triangleCount = (indexGroups(mesh)[groupIndex].faces ?? []).length / 3;
        for (let triangle = 0; triangle < triangleCount; triangle++) materialIndices.push(groupIndex);
    }
    if (materialIndices.length)
    {
        children.push(node("LayerElementMaterial", [ integer(0) ], [
            node("Version", [ integer(101) ]),
            node("Name", [ string("") ]),
            node("MappingInformationType", [ string("ByPolygon") ]),
            node("ReferenceInformationType", [ string("IndexToDirect") ]),
            node("Materials", [ intArray(materialIndices) ])
        ]));
        addLayerReference(0, layerElementReference("LayerElementMaterial", 0));
    }
    for (const [ layerIndex, references ] of Array.from(layers).sort((left, right) => left[0] - right[0]))
    {
        children.push(node("Layer", [ integer(layerIndex) ], [
            node("Version", [ integer(100) ]),
            ...references
        ]));
    }
    return children;
}

/**
 * List the usage indices and channel names of a mesh's vertex channels with a prefix.
 *
 * @param {object} mesh CMF mesh.
 * @param {string} prefix Channel prefix, such as "normal" or "texcoord".
 * @returns {Array<[number, string]>} Usage index and channel name pairs, sorted by usage index.
 * @throws {CjsFormatWriteError} When a usage index exceeds 255 or two channels share one.
 */
function vertexChannelUsages(mesh, prefix)
{
    const vertex = vertexData(mesh);
    const byIndex = new Map();
    const baseName = prefix === "texcoord" || prefix === "color" ? `${prefix}0` : prefix;
    for (const name of Object.keys(vertex))
    {
        let usageIndex = null;
        if (name === baseName) usageIndex = 0;
        else
        {
            const match = new RegExp(`^${prefix}([0-9]+)$`, "u").exec(name);
            if (match) usageIndex = Number(match[1]);
        }
        if (usageIndex === null || !vertex[name] || !vertex[name].length) continue;
        if (usageIndex > 255)
        {
            throw writeError(`vertex channel ${name} has a usage index outside 0..255`);
        }
        if (byIndex.has(usageIndex) && byIndex.get(usageIndex) !== name)
        {
            throw writeError(`vertex channels ${byIndex.get(usageIndex)} and ${name} use the same ${prefix} index`);
        }
        byIndex.set(usageIndex, name);
    }
    return Array.from(byIndex).sort((left, right) => left[0] - right[0]);
}

/**
 * Create a Layer's LayerElement reference node.
 *
 * @param {string} type Layer element node name.
 * @param {number} typedIndex Layer element index.
 * @returns {FbxWriteNode} The reference node.
 */
function layerElementReference(type, typedIndex)
{
    return node("LayerElement", [], [
        node("Type", [ string(type) ]),
        node("TypedIndex", [ integer(typedIndex) ])
    ]);
}

/**
 * Convert a quaternion to XYZ Euler angles in degrees.
 *
 * @param {number[]} quaternion Quaternion as [x, y, z, w].
 * @returns {number[]} Euler angles in degrees.
 * @throws {CjsFormatWriteError} When the quaternion cannot be normalized.
 */
function quaternionToEulerXyz(quaternion)
{
    let normalized;
    try
    {
        normalized = normalizeQuaternion(quaternion, "FBX rotation");
    }
    catch (error)
    {
        throw writeError(error.message);
    }
    const [ x, y, z, w ] = normalized;
    const yValue = Math.max(-1, Math.min(1, 2 * (w * y - z * x)));
    const toDegrees = 180 / Math.PI;
    return [
        Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)) * toDegrees,
        Math.asin(yValue) * toDegrees,
        Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * toDegrees
    ];
}

/**
 * Create a Properties70 `P` node with numeric values.
 *
 * @param {string} name Property name.
 * @param {string} type Property type.
 * @param {string} flags Property flags.
 * @param {Iterable<number>} values Property values.
 * @returns {FbxWriteNode} The property node.
 */
function propertyNode(name, type, flags, values)
{
    return node("P", [
        string(name),
        string(type),
        string(""),
        string(flags),
        ...Array.from(values, (value) => double(value))
    ]);
}

/**
 * Create a Properties70 `P` node with a KString value.
 *
 * @param {string} name Property name.
 * @param {string} value String value.
 * @returns {FbxWriteNode} The property node.
 */
function stringPropertyNode(name, value)
{
    return node("P", [ string(name), string("KString"), string(""), string("U"), string(value) ]);
}

/**
 * Expand per-vertex values to per-polygon-vertex values.
 *
 * @param {object} mesh CMF mesh.
 * @param {ArrayLike<number>} values Per-vertex values.
 * @param {number} width Component count per vertex.
 * @returns {number[]} Expanded values.
 */
function expandPolygonVertexValues(mesh, values, width)
{
    const expanded = [];
    for (const group of indexGroups(mesh))
    {
        for (const vertexIndex of group.faces ?? [])
        {
            expanded.push(...values.slice(vertexIndex * width, vertexIndex * width + width));
        }
    }
    return expanded;
}

/**
 * Validate a CMF skeleton, its hierarchy, inverse binds and bone masks for FBX export.
 *
 * @param {object} skeleton CMF skeleton.
 * @param {number} skeletonIndex Skeleton index for errors.
 * @throws {CjsFormatWriteError} When the skeleton cannot be exported.
 */
function validateSkeleton(skeleton, skeletonIndex)
{
    if (!skeleton || typeof skeleton !== "object")
    {
        throw writeError(`skeleton ${skeletonIndex} must be an object`);
    }
    validateName(skeleton.name, `skeleton ${skeletonIndex} name`);
    const bones = skeleton.bones ?? [];
    const parents = skeleton.parents ?? [];
    const restTransforms = skeleton.restTransforms ?? [];
    const inverseBinds = skeleton.invBindTransforms ?? [];
    if (!Array.isArray(bones) || !isArrayLike(parents) ||
        parents.length !== bones.length || restTransforms.length !== bones.length ||
        inverseBinds.length !== bones.length)
    {
        throw writeError(`skeleton ${skeletonIndex} bone, parent, rest, and inverse-bind counts must match`);
    }
    if (new Set(bones).size !== bones.length)
    {
        throw writeError(`skeleton ${skeletonIndex} contains duplicate bone names`);
    }
    if (bones.length && parents.filter(parent => parent === 0xffffffff).length !== 1)
    {
        throw writeError(`skeleton ${skeletonIndex} must contain exactly one root bone for FBX export`);
    }

    const worldTransforms = new Array(bones.length);
    for (let boneIndex = 0; boneIndex < bones.length; boneIndex++)
    {
        const parent = parents[boneIndex];
        validateName(bones[boneIndex], `skeleton ${skeletonIndex} bone ${boneIndex} name`);
        if (!bones[boneIndex]) throw writeError(`skeleton ${skeletonIndex} bone ${boneIndex} name is empty`);
        if (parent !== 0xffffffff && (!Number.isInteger(parent) || parent < 0 || parent >= boneIndex))
        {
            throw writeError(`skeleton ${skeletonIndex} bone ${boneIndex} has invalid parent ${parent}`);
        }
        const rest = restTransforms[boneIndex];
        if (!rest || typeof rest !== "object")
        {
            throw writeError(`skeleton ${skeletonIndex} rest transform ${boneIndex} must be an object`);
        }
        validateFiniteArray(rest.position, 3, `skeleton ${skeletonIndex} rest position ${boneIndex}`);
        validateFiniteArray(rest.rotation, 4, `skeleton ${skeletonIndex} rest rotation ${boneIndex}`);
        validateFiniteArray(rest.scale, 3, `skeleton ${skeletonIndex} rest scale ${boneIndex}`);
        let local;
        try
        {
            local = composeCmfTransform(rest.position, rest.rotation, rest.scale);
            invertMatrix4(inverseBinds[boneIndex]);
        }
        catch (error)
        {
            throw writeError(`skeleton ${skeletonIndex} bone ${boneIndex}: ${error.message}`);
        }
        const world = parent === 0xffffffff ? local : multiplyMatrix4(local, worldTransforms[parent]);
        const identity = multiplyMatrix4(world, inverseBinds[boneIndex]);
        if (identity.some((value, index) => Math.abs(value - (index % 5 === 0 ? 1 : 0)) > 1e-4))
        {
            throw writeError(`skeleton ${skeletonIndex} inverse bind ${boneIndex} disagrees with its rest hierarchy`);
        }
        worldTransforms[boneIndex] = world;
    }

    const masks = skeleton.boneMasks ?? [];
    if (!Array.isArray(masks)) throw writeError(`skeleton ${skeletonIndex} bone masks must be an array`);
    const maskNames = new Set();
    for (let maskIndex = 0; maskIndex < masks.length; maskIndex++)
    {
        const mask = masks[maskIndex] ?? {};
        validateName(mask.name, `skeleton ${skeletonIndex} bone mask ${maskIndex} name`);
        if (!mask.name || maskNames.has(mask.name) ||
            FBX_RESERVED_BONE_MASK_PROPERTY_NAMES.includes(mask.name))
        {
            throw writeError(`skeleton ${skeletonIndex} bone mask ${maskIndex} has an empty, duplicate, or reserved name`);
        }
        maskNames.add(mask.name);
        if (!Array.isArray(mask.weights))
        {
            throw writeError(`skeleton ${skeletonIndex} bone mask ${maskIndex} weights must be an array`);
        }
        const indices = new Set();
        for (const entry of mask.weights)
        {
            if (!entry || !Number.isInteger(entry.index) || entry.index < 0 || entry.index >= bones.length || indices.has(entry.index))
            {
                throw writeError(`skeleton ${skeletonIndex} bone mask ${maskIndex} has an invalid or duplicate bone index`);
            }
            if (!Number.isFinite(entry.weight) || entry.weight < 0 || entry.weight > 1)
            {
                throw writeError(`skeleton ${skeletonIndex} bone mask ${maskIndex} weight must be within 0..1`);
            }
            indices.add(entry.index);
        }
    }
}

/**
 * Build the Properties70 node of a bone Model.
 *
 * @param {object} skeleton CMF skeleton.
 * @param {number} boneIndex Bone index.
 * @param {string[]} [morphProperties=[]] Morph property names written on the root bone.
 * @returns {FbxWriteNode} The Properties70 node.
 */
function boneProperties(skeleton, boneIndex, morphProperties = [])
{
    const rest = skeleton.restTransforms[boneIndex];
    const children = [
        propertyNode("Lcl Translation", "Lcl Translation", "A", rest.position),
        propertyNode("Lcl Rotation", "Lcl Rotation", "A", quaternionToEulerXyz(rest.rotation)),
        propertyNode("Lcl Scaling", "Lcl Scaling", "A", rest.scale)
    ];
    if (skeleton.parents[boneIndex] === 0xffffffff)
    {
        children.push(stringPropertyNode("CjsSkeletonName", skeleton.name ?? ""));
        for (const name of morphProperties.filter(name => !(skeleton.boneMasks ?? []).some(mask =>
            mask.name === name && (mask.weights ?? []).some(weight => weight.index === boneIndex))))
        {
            children.push(propertyNode(name, "Number", "U", [ 0 ]));
        }
    }
    for (const mask of skeleton.boneMasks ?? [])
    {
        const entry = (mask.weights ?? []).find((weight) => weight.index === boneIndex);
        if (entry) children.push(propertyNode(mask.name ?? "", "Number", "U", [ entry.weight ]));
    }
    return node("Properties70", [], children);
}

/**
 * Append bone Models, their connections and bind Poses for every CMF skeleton.
 *
 * @param {object} cmf Native CMF root.
 * @param {FbxWriteNode[]} objects Objects list to append to.
 * @param {FbxWriteNode[]} connections Connections list to append to.
 * @param {function(): bigint} allocateId Object id allocator.
 * @param {FbxMorphCarrier|null} morphCarrier Carbon morph animation carrier, or null.
 * @returns {bigint[][]} Bone object ids per skeleton.
 * @throws {CjsFormatWriteError} When an inverse bind matrix cannot be inverted.
 */
function appendSkeletons(cmf, objects, connections, allocateId, morphCarrier)
{
    const skeletonBoneIds = [];
    for (let skeletonIndex = 0; skeletonIndex < (cmf.skeletons ?? []).length; skeletonIndex++)
    {
        const skeleton = cmf.skeletons[skeletonIndex];
        validateSkeleton(skeleton, skeletonIndex);
        const bones = skeleton.bones ?? [];
        const parents = skeleton.parents ?? [];
        const ids = bones.map(() => allocateId());
        skeletonBoneIds.push(ids);
        for (let boneIndex = 0; boneIndex < bones.length; boneIndex++)
        {
            const parent = parents[boneIndex];
            objects.push(node(
                "Model",
                [ long(ids[boneIndex]), objectName(bones[boneIndex], "Model"), string("LimbNode") ],
                [ boneProperties(
                    skeleton,
                    boneIndex,
                    morphCarrier && morphCarrier.skeletonIndex === skeletonIndex ? morphCarrier.names : []
                ) ]
            ));
            connections.push(node("C", [
                string("OO"),
                long(ids[boneIndex]),
                long(parent === 0xffffffff ? 0 : ids[parent])
            ]));
        }

        const inverseBinds = skeleton.invBindTransforms ?? [];
        if (bones.length)
        {
            const poseChildren = [
                node("Type", [ string("BindPose") ]),
                node("Version", [ integer(100) ]),
                node("NbPoseNodes", [ integer(bones.length) ])
            ];
            for (let boneIndex = 0; boneIndex < bones.length; boneIndex++)
            {
                let bindMatrix;
                try
                {
                    bindMatrix = transposeMatrix4(invertMatrix4(inverseBinds[boneIndex]));
                }
                catch (error)
                {
                    throw writeError(`skeleton ${skeletonIndex} inverse bind ${boneIndex}: ${error.message}`);
                }
                poseChildren.push(node("PoseNode", [], [
                    node("Node", [ long(ids[boneIndex]) ]),
                    node("Matrix", [ doubleArray(bindMatrix) ])
                ]));
            }
            const poseId = allocateId();
            objects.push(node(
                "Pose",
                [ long(poseId), objectName(skeleton.name || `Skeleton_${skeletonIndex}`, "Pose"), string("BindPose") ],
                poseChildren
            ));
        }
    }
    return skeletonBoneIds;
}

/**
 * Append the Skin deformer and Cluster sub-deformers of a skinned mesh.
 *
 * @param {object} mesh CMF mesh.
 * @param {number} meshIndex Mesh index for errors.
 * @param {bigint} geometryId Geometry object id.
 * @param {object} cmf Native CMF root.
 * @param {bigint[][]} skeletonBoneIds Bone object ids per skeleton.
 * @param {FbxWriteNode[]} objects Objects list to append to.
 * @param {FbxWriteNode[]} connections Connections list to append to.
 * @param {function(): bigint} allocateId Object id allocator.
 * @throws {CjsFormatWriteError} When bindings, skin channels or weights are invalid.
 */
function appendSkin(mesh, meshIndex, geometryId, cmf, skeletonBoneIds, objects, connections, allocateId)
{
    const bindings = mesh.boneBindings ?? [];
    if (!Array.isArray(bindings)) throw writeError(`mesh ${meshIndex} bone bindings must be an array`);
    const blendIndices = vertexData(mesh).blendIndice ?? [];
    const blendWeights = vertexData(mesh).blendWeight ?? [];
    if (!bindings.length)
    {
        if (mesh.skeleton !== null && mesh.skeleton !== undefined || blendIndices.length || blendWeights.length)
        {
            throw writeError(`mesh ${meshIndex} has skeleton or skin channels without bone bindings`);
        }
        return;
    }
    if (!Number.isInteger(mesh.skeleton) || mesh.skeleton < 0 || mesh.skeleton >= (cmf.skeletons ?? []).length)
    {
        throw writeError(`mesh ${meshIndex} has bone bindings but invalid skeleton ${mesh.skeleton}`);
    }
    const skeleton = cmf.skeletons[mesh.skeleton];
    const boneNames = skeleton.bones ?? [];
    const vertexCount = (vertexData(mesh).position ?? []).length / 3;
    if (blendIndices.length !== vertexCount * 4 || blendWeights.length !== vertexCount * 4)
    {
        throw writeError(`mesh ${meshIndex} skin channels must contain four indices and weights per vertex`);
    }
    const bindingNames = bindings.map((binding, bindingIndex) =>
    {
        if (!binding || typeof binding !== "object")
        {
            throw writeError(`mesh ${meshIndex} bone binding ${bindingIndex} must be an object`);
        }
        const name = binding.name ?? "";
        validateName(name, `mesh ${meshIndex} bone binding ${bindingIndex} name`);
        if (!name) throw writeError(`mesh ${meshIndex} bone binding ${bindingIndex} name is empty`);
        return name;
    });
    if (new Set(bindingNames).size !== bindingNames.length)
    {
        throw writeError(`mesh ${meshIndex} contains duplicate bone binding names`);
    }

    const usedBindings = new Set();
    for (let vertexIndex = 0; vertexIndex < vertexCount; vertexIndex++)
    {
        let totalWeight = 0;
        for (let component = 0; component < 4; component++)
        {
            const
                offset = vertexIndex * 4 + component,
                bindingIndex = blendIndices[offset],
                weight = blendWeights[offset];
            if (!Number.isInteger(bindingIndex) || bindingIndex < 0 || bindingIndex >= bindings.length)
            {
                throw writeError(`mesh ${meshIndex} vertex ${vertexIndex} has invalid blend index ${bindingIndex}`);
            }
            if (!Number.isFinite(weight) || weight < 0)
            {
                throw writeError(`mesh ${meshIndex} vertex ${vertexIndex} has invalid blend weight ${weight}`);
            }
            if (weight > 0)
            {
                usedBindings.add(bindingIndex);
                totalWeight += weight;
            }
        }
        if (totalWeight > 0 && Math.abs(totalWeight - 1) > 1e-4)
        {
            throw writeError(`mesh ${meshIndex} vertex ${vertexIndex} blend weights sum to ${totalWeight}, not 1`);
        }
    }
    const skinId = allocateId();
    objects.push(node(
        "Deformer",
        [ long(skinId), objectName(mesh.name || `Mesh_${meshIndex}`, "Deformer"), string("Skin") ],
        [ node("Version", [ integer(101) ]), node("Link_DeformAcuracy", [ double(50) ]) ]
    ));
    connections.push(node("C", [ string("OO"), long(skinId), long(geometryId) ]));
    for (let bindingIndex = 0; bindingIndex < bindings.length; bindingIndex++)
    {
        if (!usedBindings.has(bindingIndex)) continue;
        const name = bindingNames[bindingIndex];
        const boneIndex = boneNames.indexOf(name);
        if (boneIndex < 0)
        {
            throw writeError(`mesh ${meshIndex} bone binding "${name}" is absent from skeleton ${mesh.skeleton}`);
        }
        const weightsByVertex = new Map();
        for (let vertexIndex = 0; vertexIndex < vertexCount; vertexIndex++)
        {
            for (let component = 0; component < 4; component++)
            {
                const offset = vertexIndex * 4 + component;
                if (blendIndices[offset] !== bindingIndex || !(blendWeights[offset] > 0)) continue;
                weightsByVertex.set(vertexIndex, (weightsByVertex.get(vertexIndex) ?? 0) + blendWeights[offset]);
            }
        }
        const clusterId = allocateId();
        const indices = [ ...weightsByVertex.keys() ];
        const weights = indices.map((vertexIndex) => weightsByVertex.get(vertexIndex));
        const linkMatrix = transposeMatrix4(invertMatrix4(skeleton.invBindTransforms[boneIndex]));
        objects.push(node(
            "Deformer",
            [ long(clusterId), objectName(name, "SubDeformer"), string("Cluster") ],
            [
                node("Version", [ integer(100) ]),
                node("UserData", [ string(""), string("") ]),
                node("Indexes", [ intArray(indices) ]),
                node("Weights", [ doubleArray(weights) ]),
                node("Transform", [ doubleArray(IDENTITY_MATRIX4) ]),
                node("TransformLink", [ doubleArray(linkMatrix) ]),
                node("Mode", [ string("Normalize") ])
            ]
        ));
        connections.push(node("C", [ string("OO"), long(clusterId), long(skinId) ]));
        connections.push(node("C", [ string("OO"), long(skeletonBoneIds[mesh.skeleton][boneIndex]), long(clusterId) ]));
    }
}

/**
 * Append the BlendShape deformer, channels and Shape geometries of a mesh's morph targets.
 *
 * @param {object} mesh CMF mesh.
 * @param {number} meshIndex Mesh index for errors.
 * @param {bigint} geometryId Geometry object id.
 * @param {FbxWriteNode[]} objects Objects list to append to.
 * @param {FbxWriteNode[]} connections Connections list to append to.
 * @param {function(): bigint} allocateId Object id allocator.
 * @param {Map<string, bigint[]>} morphChannels BlendShapeChannel ids by morph target name, filled in.
 * @returns {FbxWriteNode[]} Custom-normal properties for the mesh Model.
 * @throws {CjsFormatWriteError} When morph metadata or payloads cannot be exported.
 */
function appendMorphs(mesh, meshIndex, geometryId, objects, connections, allocateId, morphChannels)
{
    const { targets = [], decl: declaration = [] } = mesh.morphTargets ?? {};
    const base = vertexData(mesh).position ?? [];
    const lodTargets = baseLod(mesh).morphTargets ?? [];
    if (!Array.isArray(targets) || !Array.isArray(lodTargets) || !Array.isArray(declaration))
    {
        throw writeError(`mesh ${meshIndex} morph metadata and LOD payloads must be arrays`);
    }
    if (!targets.length)
    {
        if (lodTargets.length || declaration.length)
        {
            throw writeError(`mesh ${meshIndex} has morph payload or declaration data without target metadata`);
        }
        return [];
    }
    if (!base.length) throw writeError(`mesh ${meshIndex} cannot export morph targets without base vertices`);
    if (lodTargets.length !== targets.length)
    {
        throw writeError(`mesh ${meshIndex} morph metadata and LOD target counts differ`);
    }
    for (const element of declaration)
    {
        const channel = declarationChannel(element);
        if (![ "position", "normal", "tangent", "binormal" ].includes(channel))
        {
            throw writeError(
                `mesh ${meshIndex} morph declaration ${element.usage ?? "unknown"}[${element.usageIndex ?? 0}] ` +
                "is not supported by FBX export"
            );
        }
    }

    const targetNames = [];
    const uniqueTargetNames = new Set();
    for (let targetIndex = 0; targetIndex < targets.length; targetIndex++)
    {
        const target = targets[targetIndex];
        if (!target || typeof target !== "object")
        {
            throw writeError(`mesh ${meshIndex} morph target ${targetIndex} metadata must be an object`);
        }
        validateName(target.name, `mesh ${meshIndex} morph target ${targetIndex} name`);
        const name = target.name || `Morph_${targetIndex}`;
        if (uniqueTargetNames.has(name))
        {
            throw writeError(`mesh ${meshIndex} has duplicate morph target name "${name}"`);
        }
        uniqueTargetNames.add(name);
        targetNames.push(name);
    }

    const customProperties = [];
    const blendShapeId = allocateId();
    objects.push(node("Deformer", [
        long(blendShapeId),
        objectName(mesh.name || String(meshIndex), "Deformer"),
        string("BlendShape")
    ]));
    connections.push(node("C", [ string("OO"), long(blendShapeId), long(geometryId) ]));
    for (let targetIndex = 0; targetIndex < targets.length; targetIndex++)
    {
        const name = targetNames[targetIndex];
        const targetVertex = (lodTargets[targetIndex] ?? {}).vertex;
        if (!targetVertex || typeof targetVertex !== "object")
        {
            throw writeError(`mesh ${meshIndex} morph target "${name}" has no LOD 0 vertex payload`);
        }
        for (const [ channel, values ] of Object.entries(targetVertex))
        {
            if (!isArrayLike(values) || !values.length) continue;
            if (![ "position", "normal", "tangent", "binormal" ].includes(channel))
            {
                throw writeError(`mesh ${meshIndex} morph target "${name}" channel "${channel}" is not supported`);
            }
        }
        const absolutePositions = targetVertex.position && targetVertex.position.length
            ? targetVertex.position
            : base;
        if (!isArrayLike(absolutePositions) || absolutePositions.length !== base.length)
        {
            throw writeError(`mesh ${meshIndex} morph target "${name}" positions do not match the base mesh`);
        }
        validateFiniteArray(absolutePositions, base.length, `mesh ${meshIndex} morph target "${name}" position`);
        const deltas = absolutePositions.length
            ? absolutePositions.map((value, index) => value - base[index])
            : new Array(base.length).fill(0);
        const displacement = maxMorphDisplacement(deltas);
        if (!Number.isFinite(targets[targetIndex].maxDisplacement) ||
            Math.abs(targets[targetIndex].maxDisplacement - displacement) > Math.max(1e-5, displacement * 1e-5))
        {
            throw writeError(`mesh ${meshIndex} morph target "${name}" maxDisplacement does not match its deltas`);
        }

        const absoluteNormals = targetVertex.normal ?? [];
        let normalDeltas = [];
        if (absoluteNormals.length)
        {
            const baseNormals = vertexData(mesh).normal ?? [];
            validateFiniteArray(baseNormals, base.length, `mesh ${meshIndex} base normal`);
            validateFiniteArray(absoluteNormals, base.length, `mesh ${meshIndex} morph target "${name}" normal`);
            normalDeltas = absoluteNormals.map((value, index) => value - baseNormals[index]);
            customProperties.push(stringPropertyNode(
                `bsNormals_${name}`,
                base64Float32(expandPolygonVertexValues(mesh, absoluteNormals, 3))
            ));
        }
        for (const channel of [ "tangent", "binormal" ])
        {
            const values = targetVertex[channel] ?? [];
            if (values.length)
            {
                validateFiniteArray(values, base.length, `mesh ${meshIndex} morph target "${name}" ${channel}`);
                throw writeError(`mesh ${meshIndex} morph target "${name}" ${channel} deltas cannot be represented exactly in FBX`);
            }
        }
        const indices = [];
        const sparseDeltas = [];
        const sparseNormalDeltas = [];
        for (let vertexIndex = 0; vertexIndex < base.length / 3; vertexIndex++)
        {
            const offset = vertexIndex * 3;
            const delta = deltas.slice(offset, offset + 3);
            const normalDelta = normalDeltas.slice(offset, offset + 3);
            if (delta.some((value) => value !== 0) || normalDelta.some((value) => value !== 0))
            {
                indices.push(vertexIndex);
                sparseDeltas.push(...delta);
                if (normalDeltas.length) sparseNormalDeltas.push(...normalDelta);
            }
        }
        if (!indices.length && base.length)
        {
            indices.push(0);
            sparseDeltas.push(0, 0, 0);
            if (normalDeltas.length) sparseNormalDeltas.push(0, 0, 0);
        }
        const channelId = allocateId();
        const shapeId = allocateId();
        objects.push(node(
            "Deformer",
            [ long(channelId), objectName(name, "SubDeformer"), string("BlendShapeChannel") ],
            [ node("FullWeights", [ doubleArray([ 100 ]) ]) ]
        ));
        const shapeChildren = [
            node("Version", [ integer(100) ]),
            node("Indexes", [ intArray(indices) ]),
            node("Vertices", [ doubleArray(sparseDeltas) ])
        ];
        if (sparseNormalDeltas.length)
        {
            shapeChildren.push(node("Normals", [ doubleArray(sparseNormalDeltas) ]));
        }
        objects.push(node(
            "Geometry",
            [ long(shapeId), objectName(name, "Geometry"), string("Shape") ],
            shapeChildren
        ));
        connections.push(node("C", [ string("OO"), long(channelId), long(blendShapeId) ]));
        connections.push(node("C", [ string("OO"), long(shapeId), long(channelId) ]));
        if (!morphChannels.has(name)) morphChannels.set(name, []);
        morphChannels.get(name).push(channelId);
    }
    return customProperties;
}

/**
 * Map bone names to their exported object ids.
 *
 * @param {object} cmf Native CMF root.
 * @param {bigint[][]} skeletonBoneIds Bone object ids per skeleton.
 * @returns {Map<string, bigint[]>} Object ids by bone name.
 */
function buildBoneTargetMap(cmf, skeletonBoneIds)
{
    const targets = new Map();
    for (let skeletonIndex = 0; skeletonIndex < (cmf.skeletons ?? []).length; skeletonIndex++)
    {
        const skeleton = cmf.skeletons[skeletonIndex];
        for (let boneIndex = 0; boneIndex < (skeleton.bones ?? []).length; boneIndex++)
        {
            const name = skeleton.bones[boneIndex];
            if (!targets.has(name)) targets.set(name, []);
            targets.get(name).push(skeletonBoneIds[skeletonIndex][boneIndex]);
        }
    }
    return targets;
}

/**
 * Convert seconds to FBX ticks.
 *
 * @param {number} seconds Time in seconds.
 * @param {string} label Label for errors.
 * @returns {number} FBX tick count.
 * @throws {CjsFormatWriteError} When the time is negative, not finite, or outside the safe tick range.
 */
function animationTick(seconds, label)
{
    if (!Number.isFinite(seconds) || seconds < 0)
    {
        throw writeError(`${label} must be a finite non-negative time`);
    }
    const tick = Math.round(seconds * FBX_TICKS_PER_SECOND);
    if (!Number.isSafeInteger(tick)) throw writeError(`${label} exceeds the safe FBX tick range`);
    return tick;
}

/**
 * Decode a CMF animation curve's knots and values and convert knots to FBX ticks.
 *
 * @param {object} curve CMF animation curve.
 * @param {number} animationIndex Animation index for errors.
 * @param {number} channelIndex Channel index for errors.
 * @returns {FbxWriteCurve} The decoded curve.
 * @throws {CjsFormatWriteError} When the curve is missing, unsupported or inconsistent.
 */
function decodeAnimationCurve(curve, animationIndex, channelIndex)
{
    if (!curve)
    {
        throw writeError(`animation ${animationIndex} channel ${channelIndex} references a missing curve`);
    }
    if (curve.interpolation !== "Step" && curve.interpolation !== "Linear")
    {
        throw writeError(`animation ${animationIndex} curve interpolation "${curve.interpolation}" is not supported`);
    }
    const knots = decodeElementArray(curve.knots, curve.knotType);
    const values = decodeElementArray(curve.values, curve.valueType);
    if (knots.length !== curve.knotCount || values.length !== curve.knotCount * curve.valueDimension)
    {
        throw writeError(`animation ${animationIndex} channel ${channelIndex} has inconsistent curve lengths`);
    }
    const ticks = knots.map((knot, index) => animationTick(knot, `animation ${animationIndex} knot ${index}`));
    for (let index = 1; index < ticks.length; index++)
    {
        if (ticks[index] < ticks[index - 1])
        {
            throw writeError(`animation ${animationIndex} knots must produce ascending FBX ticks`);
        }
    }
    if (values.some((value) => !Number.isFinite(value)))
    {
        throw writeError(`animation ${animationIndex} values must be finite`);
    }
    if (!ticks.length)
    {
        throw writeError(`animation ${animationIndex} channel ${channelIndex} has no keys`);
    }
    return { ...curve, knots, ticks, values };
}

/**
 * Encode one component of a decoded curve as FBX key times, values and attribute flags.
 *
 * @param {FbxWriteCurve} curve Decoded curve.
 * @param {number} component Component index.
 * @returns {{ticks: number[], values: number[], flags: number[]}} FBX key data.
 * @throws {CjsFormatWriteError} When identical-time keys cannot be represented in FBX.
 */
function encodeAnimationCurveComponent(curve, component)
{
    const sourceValues = [];
    for (let index = component; index < curve.values.length; index += curve.valueDimension)
    {
        sourceValues.push(curve.values[index]);
    }
    const ticks = [];
    const values = [];
    const flags = [];
    for (let index = 0; index < curve.ticks.length;)
    {
        const tick = curve.ticks[index];
        let end = index + 1;
        while (end < curve.ticks.length && curve.ticks[end] === tick) end++;
        const count = end - index;
        if (!ticks.length)
        {
            if (count !== 1) throw writeError("animation curve has a malformed first identical-time key");
            ticks.push(tick);
            values.push(sourceValues[index]);
            flags.push(curve.interpolation === "Step" ? 0x02 : 0x04);
        }
        else
        {
            const before = sourceValues[index];
            if (count === 1)
            {
                ticks.push(tick);
                values.push(before);
                flags.push(curve.interpolation === "Step" ? 0x02 : 0x04);
                index = end;
                continue;
            }
            if (curve.interpolation !== "Linear" || count !== 2)
            {
                throw writeError("animation curve has non-canonical identical-time keys");
            }
            const after = sourceValues[index + 1];
            if (before !== after)
            {
                if (before !== values[values.length - 1])
                {
                    throw writeError("animation curve combines a linear arrival with an identical-time discontinuity that FBX cannot represent");
                }
                flags[flags.length - 1] = 0x02;
            }
            ticks.push(tick);
            values.push(after);
            flags.push(0x04);
        }
        index = end;
    }
    return { ticks, values, flags };
}

/**
 * Shift an angle by whole turns to the value nearest a reference.
 *
 * @param {number} value Angle in degrees.
 * @param {number} reference Reference angle in degrees.
 * @returns {number} Shifted angle in degrees.
 */
function nearestAngle(value, reference)
{
    return value + 360 * Math.round((reference - value) / 360);
}

/**
 * Convert XYZ Euler angles in degrees to a normalized quaternion.
 *
 * @param {number[]} values Euler angles in degrees.
 * @returns {number[]} Quaternion as [x, y, z, w].
 */
function quaternionFromEulerXyz(values)
{
    const
        toRadians = Math.PI / 360,
        x = values[0] * toRadians,
        y = values[1] * toRadians,
        z = values[2] * toRadians,
        sx = Math.sin(x),
        cx = Math.cos(x),
        sy = Math.sin(y),
        cy = Math.cos(y),
        sz = Math.sin(z),
        cz = Math.cos(z);
    return normalizeQuaternion([
        sx * cy * cz - cx * sy * sz,
        cx * sy * cz + sx * cy * sz,
        cx * cy * sz - sx * sy * cz,
        cx * cy * cz + sx * sy * sz
    ], "FBX Euler rotation");
}

/**
 * Convert a quaternion to the XYZ Euler angles closest to a previous key.
 *
 * @param {number[]} quaternion Quaternion as [x, y, z, w].
 * @param {number[]|null} previous Previous Euler angles in degrees, or null for the principal angles.
 * @returns {number[]} Euler angles in degrees.
 */
function closestEulerXyz(quaternion, previous)
{
    const principal = quaternionToEulerXyz(quaternion);
    if (!previous) return principal;

    const candidates = [];
    const addCandidate = (values) => candidates.push(values.map((value, axis) => nearestAngle(value, previous[axis])));
    addCandidate(principal);
    addCandidate([ principal[0] + 180, 180 - principal[1], principal[2] + 180 ]);

    if (Math.abs(Math.abs(principal[1]) - 90) < 1e-5)
    {
        const relation = 2 * Math.atan2(quaternion[0], quaternion[3]) * 180 / Math.PI;
        for (let turn = -2; turn <= 2; turn++)
        {
            const value = relation + turn * 360;
            if (principal[1] > 0)
            {
                addCandidate([
                    (previous[0] + previous[2] + value) / 2,
                    90,
                    (previous[0] + previous[2] - value) / 2
                ]);
            }
            else
            {
                addCandidate([
                    (previous[0] - previous[2] + value) / 2,
                    -90,
                    (-previous[0] + previous[2] + value) / 2
                ]);
            }
        }
    }

    const valid = candidates.filter((candidate) =>
    {
        const converted = quaternionFromEulerXyz(candidate);
        const dot = Math.abs(converted.reduce((sum, value, index) => sum + value * quaternion[index], 0));
        return dot > 1 - 1e-6;
    });
    return (valid.length ? valid : candidates).reduce((best, candidate) =>
    {
        const score = candidate.reduce((sum, value, axis) => sum + (value - previous[axis]) ** 2, 0);
        return !best || score < best.score ? { values: candidate, score } : best;
    }, null).values;
}

/**
 * Bake a quaternion rotation curve into an XYZ Euler curve, subdividing linear segments as needed.
 *
 * @param {FbxWriteCurve} curve Decoded quaternion curve.
 * @returns {FbxWriteCurve} Euler curve with `valueDimension` 3.
 * @throws {CjsFormatWriteError} When the quaternions are invalid or a segment needs too many keys.
 */
function bakeQuaternionCurveToEuler(curve)
{
    const quaternions = curve.values.slice();
    try
    {
        normalizeQuaternionSeries(quaternions, "FBX rotation curve");
    }
    catch (error)
    {
        throw writeError(error.message);
    }
    const source = [];
    let previous = null;
    for (let index = 0; index < curve.ticks.length; index++)
    {
        const quaternion = quaternions.slice(index * 4, index * 4 + 4);
        previous = closestEulerXyz(quaternion, previous);
        source.push({ tick: curve.ticks[index], quaternion, euler: previous });
    }
    if (curve.interpolation === "Step" || source.length < 2)
    {
        return { ...curve, values: source.flatMap(key => key.euler), valueDimension: 3 };
    }

    const output = [ source[0] ];
    const appendSegment = (start, end, alpha0, alpha1, depth) =>
    {
        const tick = quaternionSegmentMidpointTick(start.tick, end.tick);
        if (tick <= start.tick || tick >= end.tick)
        {
            output.push(end);
            return;
        }
        const needsSubdivision = quaternionSegmentNeedsSubdivision(start.tick, end.tick, (_tick, local) =>
        {
            const
                alpha = alpha0 + (alpha1 - alpha0) * local,
                quaternion = normalizedLerpQuaternion(sourceQuaternion0, sourceQuaternion1, alpha),
                linearEuler = start.euler.map((value, axis) => value + (end.euler[axis] - value) * local),
                linearQuaternion = quaternionFromEulerXyz(linearEuler);
            return quaternionAngularDifference(quaternion, linearQuaternion);
        });
        if (!needsSubdivision)
        {
            output.push(end);
            return;
        }
        if (depth >= 12)
        {
            throw writeError("rotation curve requires more than 4096 baked keys per source segment");
        }
        const
            local = (tick - start.tick) / (end.tick - start.tick),
            alpha = alpha0 + (alpha1 - alpha0) * local,
            quaternion = normalizedLerpQuaternion(sourceQuaternion0, sourceQuaternion1, alpha),
            linearEuler = start.euler.map((value, axis) => value + (end.euler[axis] - value) * local);
        const middle = { tick, quaternion, euler: closestEulerXyz(quaternion, linearEuler) };
        appendSegment(start, middle, alpha0, alpha, depth + 1);
        appendSegment(middle, end, alpha, alpha1, depth + 1);
    };

    let sourceQuaternion0;
    let sourceQuaternion1;
    for (let index = 1; index < source.length; index++)
    {
        sourceQuaternion0 = source[index - 1].quaternion;
        sourceQuaternion1 = source[index].quaternion;
        appendSegment(source[index - 1], source[index], 0, 1, 0);
    }
    return {
        ...curve,
        ticks: output.map(key => key.tick),
        values: output.flatMap(key => key.euler),
        valueDimension: 3
    };
}

/**
 * Build the child nodes of an AnimationCurve object for one curve component.
 *
 * @param {FbxWriteCurve} curve Decoded curve.
 * @param {number} component Component index.
 * @returns {FbxWriteNode[]} AnimationCurve child nodes.
 */
function animationCurveNodeChildren(curve, component)
{
    const { ticks, values, flags } = encodeAnimationCurveComponent(curve, component);
    return [
        node("Default", [ double(values[0] ?? 0) ]),
        node("KeyVer", [ integer(4009) ]),
        node("KeyTime", [ longArray(ticks) ]),
        node("KeyValueFloat", [ floatArray(values) ]),
        node("KeyAttrFlags", [ intArray(flags) ]),
        node("KeyAttrDataFloat", [ floatArray(new Array(flags.length * 4).fill(0)) ]),
        node("KeyAttrRefCount", [ intArray(new Array(flags.length).fill(1)) ])
    ];
}

/**
 * Create a Properties70 `P` node with a KTime value.
 *
 * @param {string} name Property name.
 * @param {number} tick Time in FBX ticks.
 * @returns {FbxWriteNode} The property node.
 */
function timePropertyNode(name, tick)
{
    return node("P", [ string(name), string("KTime"), string("Time"), string(""), long(tick) ]);
}

/**
 * Append an AnimationCurve object and connect it to a curve node property.
 *
 * @param {FbxWriteNode[]} objects Objects list to append to.
 * @param {FbxWriteNode[]} connections Connections list to append to.
 * @param {function(): bigint} allocateId Object id allocator.
 * @param {bigint} curveNodeId AnimationCurveNode object id.
 * @param {string} label Curve object name.
 * @param {FbxWriteCurve} curve Decoded curve.
 * @param {number} component Component index.
 * @param {string} property Connected curve node property, such as "d|X".
 */
function appendAnimationCurve(
    objects,
    connections,
    allocateId,
    curveNodeId,
    label,
    curve,
    component,
    property
)
{
    const curveId = allocateId();
    objects.push(node(
        "AnimationCurve",
        [ long(curveId), objectName(label, "AnimCurve"), string("") ],
        animationCurveNodeChildren(curve, component)
    ));
    connections.push(node("C", [ string("OP"), long(curveId), long(curveNodeId), string(property) ]));
}

/**
 * Append AnimationStack, AnimationLayer, curve node and curve objects for every CMF animation.
 *
 * @param {object} cmf Native CMF root.
 * @param {FbxWriteNode[]} objects Objects list to append to.
 * @param {FbxWriteNode[]} connections Connections list to append to.
 * @param {function(): bigint} allocateId Object id allocator.
 * @param {bigint[][]} skeletonBoneIds Bone object ids per skeleton.
 * @param {Map<string, bigint[]>} morphChannels BlendShapeChannel ids by morph target name.
 * @param {FbxMorphCarrier|null} morphCarrier Carbon morph animation carrier, or null.
 * @throws {CjsFormatWriteError} When an animation, channel or curve cannot be exported.
 */
function appendAnimations(
    cmf,
    objects,
    connections,
    allocateId,
    skeletonBoneIds,
    morphChannels,
    morphCarrier
)
{
    const boneTargets = buildBoneTargetMap(cmf, skeletonBoneIds);
    for (let animationIndex = 0; animationIndex < (cmf.animations ?? []).length; animationIndex++)
    {
        const animation = cmf.animations[animationIndex];
        if (!animation || typeof animation !== "object")
        {
            throw writeError(`animation ${animationIndex} must be an object`);
        }
        validateName(animation.name, `animation ${animationIndex} name`);
        if (!Array.isArray(animation.channels) || !Array.isArray(animation.curves))
        {
            throw writeError(`animation ${animationIndex} channels and curves must be arrays`);
        }
        if (!animation.channels.length)
        {
            throw writeError(`animation ${animationIndex} has no channels`);
        }
        const durationTick = animationTick(animation.duration ?? 0, `animation ${animationIndex} duration`);
        const stackId = allocateId();
        const layerId = allocateId();
        const name = animation.name || `Animation_${animationIndex}`;
        objects.push(node(
            "AnimationStack",
            [ long(stackId), objectName(name, "AnimStack"), string("") ],
            [ node("Properties70", [], [
                timePropertyNode("LocalStart", 0),
                timePropertyNode("LocalStop", durationTick)
            ]) ]
        ));
        objects.push(node(
            "AnimationLayer",
            [ long(layerId), objectName("BaseLayer", "AnimLayer"), string("") ],
            [],
            true
        ));
        connections.push(node("C", [ string("OO"), long(layerId), long(stackId) ]));

        const curves = animation.curves ?? [];
        const usedCurves = new Set();
        const authoredTargets = new Set();
        for (let channelIndex = 0; channelIndex < (animation.channels ?? []).length; channelIndex++)
        {
            const channel = animation.channels[channelIndex];
            if (!channel || typeof channel !== "object" || !Number.isInteger(channel.curveIndex))
            {
                throw writeError(`animation ${animationIndex} channel ${channelIndex} is malformed`);
            }
            usedCurves.add(channel.curveIndex);
            const curve = decodeAnimationCurve(curves[channel.curveIndex], animationIndex, channelIndex);
            if (curve.ticks.length && curve.ticks[curve.ticks.length - 1] > durationTick)
            {
                throw writeError(`animation ${animationIndex} duration ends before channel ${channelIndex}`);
            }
            const curveNodeId = allocateId();
            const target = channel.target ?? "";
            validateName(target, `animation ${animationIndex} channel ${channelIndex} target`);
            if (!target) throw writeError(`animation ${animationIndex} channel ${channelIndex} target is empty`);
            const targetKey = `${channel.targetType}\0${target}`;
            if (authoredTargets.has(targetKey))
            {
                throw writeError(`animation ${animationIndex} authors ${channel.targetType} target ${JSON.stringify(target)} more than once`);
            }
            authoredTargets.add(targetKey);
            objects.push(node(
                "AnimationCurveNode",
                [ long(curveNodeId), objectName(`${target}_${channel.targetType}`, "AnimCurveNode"), string("") ]
            ));
            connections.push(node("C", [ string("OO"), long(curveNodeId), long(layerId) ]));

            if (channel.targetType === "MorphTarget")
            {
                if (curve.valueDimension !== 1) throw writeError(`morph animation "${target}" must have dimension 1`);
                const targets = morphChannels.get(target) ?? [];
                if (!targets.length) throw writeError(`morph animation target "${target}" was not exported`);
                const carbonCurve = { ...curve, values: [ ...curve.values ] };
                curve.values = curve.values.map((value) => value * 100);
                for (const channelId of targets)
                {
                    connections.push(node("C", [ string("OP"), long(curveNodeId), long(channelId), string("DeformPercent") ]));
                }
                appendAnimationCurve(
                    objects,
                    connections,
                    allocateId,
                    curveNodeId,
                    `${name}_${target}`,
                    curve,
                    0,
                    "d|DeformPercent"
                );
                if (morphCarrier)
                {
                    const rootBoneId = skeletonBoneIds[morphCarrier.skeletonIndex][morphCarrier.rootBoneIndex];
                    if (rootBoneId === undefined)
                    {
                        throw writeError("Carbon morph animation carrier root was not exported");
                    }
                    const carbonCurveNodeId = allocateId();
                    objects.push(node(
                        "AnimationCurveNode",
                        [ long(carbonCurveNodeId), objectName(`${target}_Carbon`, "AnimCurveNode"), string("") ]
                    ));
                    connections.push(node("C", [ string("OO"), long(carbonCurveNodeId), long(layerId) ]));
                    connections.push(node("C", [
                        string("OP"),
                        long(carbonCurveNodeId),
                        long(rootBoneId),
                        string(target)
                    ]));
                    appendAnimationCurve(
                        objects,
                        connections,
                        allocateId,
                        carbonCurveNodeId,
                        `${name}_${target}_Carbon`,
                        carbonCurve,
                        0,
                        "d|X"
                    );
                }
                continue;
            }

            const boneIds = boneTargets.get(target) ?? [];
            if (boneIds.length !== 1)
            {
                throw writeError(`bone animation target "${target}" resolves to ${boneIds.length} exported bones`);
            }
            let property;
            if (channel.targetType === "BonePosition") property = "Lcl Translation";
            else if (channel.targetType === "BoneRotation") property = "Lcl Rotation";
            else if (channel.targetType === "BoneScale") property = "Lcl Scaling";
            else throw writeError(`animation target type "${channel.targetType}" is not supported`);
            const expectedDimension = channel.targetType === "BoneRotation" ? 4 : 3;
            if (curve.valueDimension !== expectedDimension)
            {
                throw writeError(`${channel.targetType} animation "${target}" must have dimension ${expectedDimension}`);
            }
            if (channel.targetType === "BoneRotation")
            {
                Object.assign(curve, bakeQuaternionCurveToEuler(curve));
            }
            connections.push(node("C", [ string("OP"), long(curveNodeId), long(boneIds[0]), string(property) ]));
            for (let component = 0; component < 3; component++)
            {
                const axis = "XYZ"[component];
                appendAnimationCurve(
                    objects,
                    connections,
                    allocateId,
                    curveNodeId,
                    `${name}_${target}_${axis}`,
                    curve,
                    component,
                    `d|${axis}`
                );
            }
        }
        if (usedCurves.size !== animation.curves.length ||
            [ ...usedCurves ].some(index => index < 0 || index >= animation.curves.length))
        {
            throw writeError(`animation ${animationIndex} contains an unused or invalid curve`);
        }
    }
}

/**
 * Create a Properties70 `P` node with an int value.
 *
 * @param {string} name Property name.
 * @param {number} value Integer value.
 * @returns {FbxWriteNode} The property node.
 */
function integerPropertyNode(name, value)
{
    return node("P", [ string(name), string("int"), string("Integer"), string(""), integer(value) ]);
}

/**
 * Create a Properties70 `P` node with a double value.
 *
 * @param {string} name Property name.
 * @param {number} value Number value.
 * @returns {FbxWriteNode} The property node.
 */
function numberPropertyNode(name, value)
{
    return node("P", [ string(name), string("double"), string("Number"), string(""), double(value) ]);
}

/**
 * Build the header, file id, creator and global settings root nodes.
 *
 * @param {number} version FBX version.
 * @returns {FbxWriteNode[]} Header root nodes.
 */
function headerNodes(version)
{
    return [
        node("FBXHeaderExtension", [], [
            node("FBXHeaderVersion", [ integer(1003) ]),
            node("FBXVersion", [ integer(version) ]),
            node("EncryptionType", [ integer(0) ]),
            node("CreationTimeStamp", [], [
                node("Version", [ integer(1000) ]),
                node("Year", [ integer(1970) ]),
                node("Month", [ integer(1) ]),
                node("Day", [ integer(1) ]),
                node("Hour", [ integer(10) ]),
                node("Minute", [ integer(0) ]),
                node("Second", [ integer(0) ]),
                node("Millisecond", [ integer(0) ])
            ]),
            node("Creator", [ string("CarbonEngineJS") ]),
            node("SceneInfo", [ string("GlobalInfo\u0000\u0001SceneInfo"), string("UserData") ], [
                node("Type", [ string("UserData") ]),
                node("Version", [ integer(100) ]),
                node("MetaData", [], [
                    node("Version", [ integer(100) ]),
                    node("Title", [ string("") ]),
                    node("Subject", [ string("") ]),
                    node("Author", [ string("CarbonEngineJS") ]),
                    node("Keywords", [ string("") ]),
                    node("Revision", [ string("") ]),
                    node("Comment", [ string("") ])
                ])
            ])
        ]),
        node("FileId", [ raw(FILE_ID) ]),
        node("CreationTime", [ string("1970-01-01 10:00:00:000") ]),
        node("Creator", [ string("CarbonEngineJS") ]),
        node("GlobalSettings", [], [
            node("Version", [ integer(1000) ]),
            node("Properties70", [], [
                integerPropertyNode("UpAxis", 1),
                integerPropertyNode("UpAxisSign", 1),
                integerPropertyNode("FrontAxis", 2),
                integerPropertyNode("FrontAxisSign", 1),
                integerPropertyNode("CoordAxis", 0),
                integerPropertyNode("CoordAxisSign", 1),
                integerPropertyNode("OriginalUpAxis", 1),
                integerPropertyNode("OriginalUpAxisSign", 1),
                numberPropertyNode("UnitScaleFactor", 100),
                numberPropertyNode("OriginalUnitScaleFactor", 100)
            ])
        ])
    ];
}

/**
 * Build the Documents, References and Definitions root nodes.
 *
 * @param {FbxWriteNode[]} objects Object nodes counted in the definitions.
 * @param {Array<{name?: string}>} animations CMF animations; the first names the active stack.
 * @returns {FbxWriteNode[]} Document root nodes.
 */
function documentNodes(objects, animations)
{
    const counts = new Map();
    for (const object of objects) counts.set(object.name, (counts.get(object.name) ?? 0) + 1);
    const definitionChildren = [
        node("Version", [ integer(100) ]),
        node("Count", [ integer(objects.length) ])
    ];
    for (const [ name, count ] of [ ...counts ].sort(([ a ], [ b ]) => a.localeCompare(b)))
    {
        definitionChildren.push(node("ObjectType", [ string(name) ], [
            node("Count", [ integer(count) ])
        ]));
    }
    return [
        node("Documents", [], [
            node("Count", [ integer(1) ]),
            node("Document", [ long(0x434a53464e58444fn), string("Scene"), string("Scene") ], [
                node("Properties70", [], [
                    node("P", [ string("SourceObject"), string("object"), string(""), string("") ]),
                    stringPropertyNode("ActiveAnimStackName", activeStackName(animations))
                ]),
                node("RootNode", [ long(0) ])
            ])
        ]),
        node("References", [], [], true),
        node("Definitions", [], definitionChildren)
    ];
}

/**
 * Get the name of the active animation stack, the first animation's.
 *
 * @param {Array<{name?: string}>} animations CMF animations.
 * @returns {string} The name, or "" when there is none.
 */
function activeStackName(animations)
{
    return animations.length ? animations[0].name ?? "" : "";
}

/**
 * Build the Takes root node.
 *
 * @param {Array<{name?: string, duration?: number}>} animations CMF animations.
 * @returns {FbxWriteNode} The Takes node.
 */
function takesNode(animations)
{
    const children = [ node("Current", [ string(activeStackName(animations)) ]) ];
    for (let index = 0; index < animations.length; index++)
    {
        const
            animation = animations[index],
            name = animation.name || `Animation_${index}`,
            stop = animationTick(animation.duration ?? 0, `animation ${index} duration`);
        children.push(node("Take", [ string(name) ], [
            node("FileName", [ string("") ]),
            node("LocalTime", [ long(0), long(stop) ]),
            node("ReferenceTime", [ long(0), long(stop) ])
        ]));
    }
    return node("Takes", [], children);
}

/**
 * Collect the morph target names that CMF animations target.
 *
 * @param {object} cmf Native CMF root.
 * @returns {string[]} Unique morph target names.
 */
function animatedMorphTargetNames(cmf)
{
    const names = new Set();
    for (const animation of cmf.animations ?? [])
    {
        for (const channel of animation.channels ?? [])
        {
            if (channel && channel.targetType === "MorphTarget" && channel.target) names.add(channel.target);
        }
    }
    return Array.from(names);
}

/**
 * Resolve the skeleton root that carries morph animation properties in Carbon compatibility mode.
 *
 * @param {object} cmf Native CMF root.
 * @param {FbxWriteOptions} options Normalized write options.
 * @param {string} options.compatibility Compatibility mode; only "carbon" uses a carrier.
 * @param {number|string|null} [options.morphAnimationRoot] Requested skeleton index, skeleton name or root bone name.
 * @returns {FbxMorphCarrier|null} The carrier, or null when none is needed.
 * @throws {CjsFormatWriteError} When a target name is reserved or no single carrier skeleton resolves.
 */
function resolveMorphAnimationCarrier(cmf, options)
{
    const names = animatedMorphTargetNames(cmf);
    if (options.compatibility !== "carbon" || !names.length) return null;
    const reserved = names.find(name => FBX_RESERVED_BONE_MASK_PROPERTY_NAMES.includes(name));
    if (reserved)
    {
        throw writeError(`Carbon morph animation target ${JSON.stringify(reserved)} collides with a reserved Model property`);
    }

    const skeletons = cmf.skeletons ?? [];
    let skeletonIndex = null;
    if (options.morphAnimationRoot !== undefined && options.morphAnimationRoot !== null)
    {
        const requested = options.morphAnimationRoot;
        const matches = skeletons.flatMap((skeleton, index) =>
            requested === index || requested === skeleton.name ||
            (typeof requested === "string" && (skeleton.bones ?? []).some((bone, boneIndex) =>
                skeleton.parents[boneIndex] === 0xffffffff && bone === requested))
                ? [ index ]
                : []
        );
        if (matches.length !== 1)
        {
            throw writeError(`morphAnimationRoot ${JSON.stringify(requested)} resolves to ${matches.length} skeletons`);
        }
        skeletonIndex = matches[0];
    }
    else
    {
        const candidates = new Set();
        for (const mesh of cmf.meshes ?? [])
        {
            const { targets = [] } = mesh.morphTargets ?? {};
            if (!targets.some(target => names.includes(target.name))) continue;
            if (Number.isInteger(mesh.skeleton)) candidates.add(mesh.skeleton);
        }
        if (candidates.size !== 1)
        {
            throw writeError(
                `Carbon morph animation requires one skeleton carrier; found ${candidates.size} (set morphAnimationRoot explicitly)`
            );
        }
        [ skeletonIndex ] = candidates;
    }

    const skeleton = skeletons[skeletonIndex];
    if (!skeleton || !(skeleton.bones ?? []).length)
    {
        throw writeError(`Carbon morph animation carrier skeleton ${skeletonIndex} is empty`);
    }
    return {
        skeletonIndex,
        rootBoneIndex: skeleton.parents.findIndex(parent => parent === 0xffffffff),
        names
    };
}

/**
 * Build every root node of an FBX document from a native CMF root.
 *
 * @param {object} cmf Native CMF root.
 * @param {FbxWriteOptions} options Normalized write options.
 * @param {number} [options.version] FBX version written to the header.
 * @returns {FbxWriteNode[]} Root nodes.
 * @throws {CjsFormatWriteError} When the CMF root is malformed.
 */
function buildDocument(cmf, options)
{
    if (!cmf || !Array.isArray(cmf.meshes))
    {
        throw writeError("input must be a native CMF root with a meshes array");
    }
    if (!Array.isArray(cmf.skeletons ?? []) || !Array.isArray(cmf.animations ?? []))
    {
        throw writeError("CMF skeletons and animations must be arrays");
    }

    const objects = [];
    const connections = [];
    let nextId = 1n;
    const allocateId = () => nextId++;
    const morphCarrier = resolveMorphAnimationCarrier(cmf, options);
    const skeletonBoneIds = appendSkeletons(cmf, objects, connections, allocateId, morphCarrier);
    const morphChannels = new Map();
    for (let meshIndex = 0; meshIndex < cmf.meshes.length; meshIndex++)
    {
        const mesh = cmf.meshes[meshIndex];
        validateMesh(mesh, meshIndex);
        const geometryId = allocateId();
        const modelId = allocateId();
        const name = mesh.name || `Mesh_${meshIndex}`;
        objects.push(node(
            "Geometry",
            [ long(geometryId), objectName(name, "Geometry"), string("Mesh") ],
            geometryChildren(mesh, meshIndex, options)
        ));
        const model = node("Model", [ long(modelId), objectName(name, "Model"), string("Mesh") ]);
        objects.push(model);
        connections.push(node("C", [ string("OO"), long(geometryId), long(modelId) ]));
        connections.push(node("C", [ string("OO"), long(modelId), long(0) ]));

        for (let groupIndex = 0; groupIndex < indexGroups(mesh).length; groupIndex++)
        {
            const materialId = allocateId();
            const materialName = indexGroups(mesh)[groupIndex].name ?? `Material_${groupIndex}`;
            objects.push(node("Material", [ long(materialId), objectName(materialName, "Material"), string("") ]));
            connections.push(node("C", [ string("OO"), long(materialId), long(modelId) ]));
        }
        appendSkin(mesh, meshIndex, geometryId, cmf, skeletonBoneIds, objects, connections, allocateId);
        const morphProperties = appendMorphs(
            mesh,
            meshIndex,
            geometryId,
            objects,
            connections,
            allocateId,
            morphChannels
        );
        if (morphProperties.length) model.children.push(node("Properties70", [], morphProperties));
    }
    appendAnimations(cmf, objects, connections, allocateId, skeletonBoneIds, morphChannels, morphCarrier);

    return [
        ...headerNodes(options.version ?? VERSION_7400),
        ...documentNodes(objects, cmf.animations ?? []),
        node("Objects", [], objects, true),
        node("Connections", [], connections, true),
        takesNode(cmf.animations ?? [])
    ];
}

/**
 * Write one property with its type code.
 *
 * @param {CjsByteWriter} writer Output writer.
 * @param {FbxWriteProperty} property Property to write.
 * @throws {CjsFormatWriteError} When the property type is unsupported.
 */
function writeProperty(writer, property)
{
    writer.u8(property.type.charCodeAt(0));
    switch (property.type)
    {
        case "L":
            writer.i64(property.value);
            break;
        case "I":
            writer.i32(property.value);
            break;
        case "D":
            writer.f64(property.value);
            break;
        case "S":
        {
            const bytes = textEncoder.encode(property.value);
            writer.u32(bytes.byteLength);
            writer.bytes(bytes);
            break;
        }
        case "R":
            writer.u32(property.value.byteLength);
            writer.bytes(property.value);
            break;
        case "d":
            writer.u32(property.values.length);
            writer.u32(0);
            writer.u32(property.values.length * 8);
            for (const value of property.values) writer.f64(value);
            break;
        case "i":
            writer.u32(property.values.length);
            writer.u32(0);
            writer.u32(property.values.length * 4);
            for (const value of property.values) writer.i32(value);
            break;
        case "f":
            writer.u32(property.values.length);
            writer.u32(0);
            writer.u32(property.values.length * 4);
            for (const value of property.values) writer.f32(value);
            break;
        case "l":
            writer.u32(property.values.length);
            writer.u32(0);
            writer.u32(property.values.length * 8);
            for (const value of property.values) writer.i64(value);
            break;
        default:
            throw writeError(`unsupported property type "${property.type}"`);
    }
}

/**
 * Encode a node's properties.
 *
 * @param {FbxWriteProperty[]} properties Properties to encode.
 * @returns {Uint8Array} Encoded property bytes.
 */
function encodeProperties(properties)
{
    const writer = new CjsByteWriter();
    for (const property of properties) writeProperty(writer, property);
    return writer.toBytes();
}

/**
 * Write a node record, its children and its end offset.
 *
 * @param {CjsByteWriter} writer Output writer.
 * @param {FbxWriteNode} value Node to write.
 * @throws {CjsFormatWriteError} When the name exceeds 255 bytes or the output exceeds 32-bit offsets.
 */
function writeNode(writer, value)
{
    const name = textEncoder.encode(value.name);
    if (name.byteLength > 255)
    {
        throw writeError(`node name "${value.name}" exceeds 255 UTF-8 bytes`);
    }
    const properties = encodeProperties(value.properties);
    const endOffset = writer.u32(0);
    writer.u32(value.properties.length);
    writer.u32(properties.byteLength);
    writer.u8(name.byteLength);
    writer.bytes(name);
    writer.bytes(properties);
    for (const child of value.children) writeNode(writer, child);
    if (value.children.length || value.forceSentinel) writer.reserve(NULL_RECORD_SIZE);
    if (writer.length > 0xffffffff)
    {
        throw writeError("FBX 7400 output exceeds the 32-bit node offset limit");
    }
    writer.patchU32(endOffset, writer.length);
}

/**
 * Write a deterministic, uncompressed binary FBX 7400 document from native CMF.
 *
 * The output uses the standard binary document envelope and an uncompressed
 * geometry/deformation subset shared with the runtime reader.
 *
 * @param {object} cmf Native CMF root with a `meshes` array.
 * @param {object} [options={}] Write options.
 * @param {number} [options.version=7400] FBX version; only 7400 is supported.
 * @param {string} [options.compatibility="source"] "source" or "carbon".
 * @param {number|string|null} [options.morphAnimationRoot] Carbon morph animation carrier skeleton index or name.
 * @param {boolean} [options.flipV] When not false, UV V coordinates are written as `1 - v`.
 * @returns {Uint8Array} Binary FBX bytes.
 * @throws {CjsFormatWriteError} When the version is not 7400 or the CMF root cannot be exported.
 */
export function writeFbx(cmf, options = {})
{
    const normalizedOptions = normalizeWriteOptions(options);
    const version = normalizedOptions.version;
    if (version !== VERSION_7400)
    {
        throw writeError(`only binary FBX ${VERSION_7400} is supported`);
    }

    const writer = new CjsByteWriter();
    writer.utf8(BINARY_SIGNATURE);
    writer.u32(version);
    for (const root of buildDocument(cmf, normalizedOptions)) writeNode(writer, root);
    writer.reserve(NULL_RECORD_SIZE);
    writer.bytes(FOOT_ID);
    writer.u32(0);
    let padding = (16 - (writer.length % 16)) % 16;
    if (!padding) padding = 16;
    writer.reserve(padding);
    writer.u32(version);
    writer.reserve(120);
    writer.bytes(FOOT_MAGIC);
    return writer.toBytes();
}

/**
 * Validate FBX write options and fill their defaults.
 *
 * @param {object} options Write options.
 * @param {number} [options.version] FBX version.
 * @param {string} [options.compatibility="source"] "source" or "carbon".
 * @param {number|string|null} [options.morphAnimationRoot] Carbon morph animation carrier skeleton index or name.
 * @returns {FbxWriteOptions} Normalized options.
 * @throws {TypeError} When an option is invalid.
 */
function normalizeWriteOptions(options)
{
    if (!options || typeof options !== "object") throw new TypeError("CjsFbxFormat: options must be an object");
    const compatibility = options.compatibility ?? "source";
    if (compatibility !== "source" && compatibility !== "carbon")
    {
        throw new TypeError('CjsFbxFormat: compatibility must be "source" or "carbon"');
    }
    const morphAnimationRoot = options.morphAnimationRoot;
    if (morphAnimationRoot !== undefined && morphAnimationRoot !== null &&
        !Number.isInteger(morphAnimationRoot) && typeof morphAnimationRoot !== "string")
    {
        throw new TypeError("CjsFbxFormat: morphAnimationRoot must be a skeleton index or name");
    }
    return {
        ...options,
        version: options.version ?? VERSION_7400,
        compatibility,
        morphAnimationRoot
    };
}

/**
 * Copy shared vertex channels and unpack packed tangents into explicit channels.
 *
 * @param {Object<string, ArrayLike<number>>|undefined} source Shared vertex channels.
 * @param {number} vertexCount Vertex count.
 * @returns {Object<string, ArrayLike<number>>} Copied vertex channels.
 */
function unpackSharedVertexForFbx(source, vertexCount)
{
    const vertex = { ...source };
    const { packedTangentLegacy: packed, tangent = [], normal = [], binormal = [] } = vertex;

    if (isArrayLike(packed) && packed.length && !tangent.length && !normal.length && !binormal.length)
    {
        vertex.tangent = packed;
        if (unpackMeshTangents({ vertex }, vertexCount)) delete vertex.packedTangentLegacy;
    }
    else
    {
        unpackMeshTangents({ vertex }, vertexCount);
    }
    return vertex;
}

/**
 * Count the positions of shared vertex channels.
 *
 * @param {Object<string, ArrayLike<number>>|undefined} vertex Shared vertex channels.
 * @returns {number} Position count, 0 when there are none.
 */
function positionCount(vertex)
{
    return vertex && vertex.position ? Math.floor(vertex.position.length / 3) : 0;
}

/**
 * Copy shared geometry with packed tangents unpacked on every mesh and morph target.
 *
 * @param {object} input Shared geometry root.
 * @returns {object} Copied shared geometry root.
 */
function unpackSharedTangentsForFbx(input)
{
    return {
        ...input,
        meshes: (input.meshes ?? []).map(mesh =>
        {
            const vertexCount = positionCount(mesh.vertex);
            return {
                ...mesh,
                vertex: unpackSharedVertexForFbx(mesh.vertex, vertexCount),
                morphTargets: (mesh.morphTargets ?? []).map(target =>
                {
                    const targetCount = (target.vertexIndices ?? []).length || positionCount(target.vertex) || vertexCount;
                    return {
                        ...target,
                        vertex: unpackSharedVertexForFbx(target.vertex, targetCount)
                    };
                })
            };
        })
    };
}

/**
 * Convert shared/GR2-shaped geometry through CMF and write binary FBX.
 *
 * @param {object} input Shared or GR2-shaped geometry root.
 * @param {object} [options={}] Options passed to `buildCmfFromShared` and `writeFbx`.
 * @returns {Uint8Array} Binary FBX bytes.
 */
export function writeSharedFbx(input, options = {})
{
    // FBX has no packed-tangent representation. CMF correctly preserves the
    // shared source layout, so this destination-specific writer owns the
    // explicit, non-mutating expansion before CMF construction.
    return writeFbx(buildCmfFromShared(unpackSharedTangentsForFbx(input), options), options);
}

