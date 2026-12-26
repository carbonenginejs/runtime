import { CjsFormatWriteError } from "../../../format/CjsFormatError.js";
import { decodeFrame, packFrames } from "@carbonenginejs/math/tangents";
import { buildCmfFromShared, buildSharedFromCmf } from "../../cmf/core/shared.js";
import { buildGr2Animations } from "../../cmf/core/gr2Compat.js";
import { composeCmfTransform, invertMatrix4, multiplyMatrix4 } from "../../cmf/core/utils/matrix.js";
import { compressGr2Curve } from "./curveCompressor.js";
import {
    GR2_SECTION_COMPRESSION_BITKNIT2_RAW,
    GR2_SECTION_COMPRESSION_NONE,
    gr2Type,
    gr2Variant,
    writeGr2Container
} from "./container.js";
import { CURVE_FORMATS as F } from "./curves.js";
import { GRANNY_MEMBER_TYPES as M } from "./reader.js";

const POSITION_IDENTITY = [ 0, 0, 0 ];
const ORIENTATION_IDENTITY = [ 0, 0, 0, 1 ];
const SCALE_SHEAR_IDENTITY = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];
/**
 * Build one member definition for `gr2Type`.
 *
 * @param {number} type Granny member type id.
 * @param {string} name Member name.
 * @param {import("./helpers.js").Gr2WriterType|null} [ref=null] Referenced or inline type.
 * @param {number} [arrayWidth=0] Fixed array width; 0 for a scalar.
 * @returns {import("./helpers.js").Gr2WriterMember} The member definition.
 */
const member = (type, name, ref = null, arrayWidth = 0) => ({ type, name, ref, arrayWidth });
/**
 * Create a fresh identity transform record.
 *
 * @returns {{flags: number, position: number[], orientation: number[], scaleShear: number[]}} Identity
 *     transform with flags 7.
 */
const identityTransform = () => ({
    flags: 7,
    position: [ ...POSITION_IDENTITY ],
    orientation: [ ...ORIENTATION_IDENTITY ],
    scaleShear: [ ...SCALE_SHEAR_IDENTITY ]
});

const Int32Element = gr2Type("Int32Element", [ member(M.Int32, "Int32") ]);
const Int16Element = gr2Type("Int16Element", [ member(M.Int16, "Int16") ]);
const UInt16Element = gr2Type("UInt16Element", [ member(M.UInt16, "UInt16") ]);
const UInt8Element = gr2Type("UInt8Element", [ member(M.UInt8, "UInt8") ]);
const Real32Element = gr2Type("Real32Element", [ member(M.Real32, "Real32") ]);
const StringElement = gr2Type("StringElement", [ member(M.String, "String") ]);
const CurveDataHeader = gr2Type("CurveDataHeader", [
    member(M.UInt8, "Format"),
    member(M.UInt8, "Degree")
]);

const CurveDataDaKeyframes32f = gr2Type("CurveDataDaKeyframes32f", [
    member(M.Inline, "CurveDataHeader_DaKeyframes32f", CurveDataHeader),
    member(M.Int16, "Dimension"),
    member(M.ReferenceToArray, "Controls", Real32Element)
]);
const CurveDataDaIdentity = gr2Type("CurveDataDaIdentity", [
    member(M.Inline, "CurveDataHeader_DaIdentity", CurveDataHeader),
    member(M.Int16, "Dimension")
]);
const CurveDataDaConstant32f = gr2Type("CurveDataDaConstant32f", [
    member(M.Inline, "CurveDataHeader_DaConstant32f", CurveDataHeader),
    member(M.Int16, "Padding"),
    member(M.ReferenceToArray, "Controls", Real32Element)
]);
const CurveDataD3Constant32f = gr2Type("CurveDataD3Constant32f", [
    member(M.Inline, "CurveDataHeader_D3Constant32f", CurveDataHeader),
    member(M.Int16, "Padding"),
    member(M.Real32, "Controls", null, 3)
]);
const CurveDataD4Constant32f = gr2Type("CurveDataD4Constant32f", [
    member(M.Inline, "CurveDataHeader_D4Constant32f", CurveDataHeader),
    member(M.Int16, "Padding"),
    member(M.Real32, "Controls", null, 4)
]);
const CurveDataDaK32fC32f = gr2Type("CurveDataDaK32fC32f", [
    member(M.Inline, "CurveDataHeader_DaK32fC32f", CurveDataHeader),
    member(M.Int16, "Padding"),
    member(M.ReferenceToArray, "Knots", Real32Element),
    member(M.ReferenceToArray, "Controls", Real32Element)
]);
const CurveDataDaK16uC16u = gr2Type("CurveDataDaK16uC16u", [
    member(M.Inline, "CurveDataHeader_DaK16uC16u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.ReferenceToArray, "ControlScaleOffsets", Real32Element),
    member(M.ReferenceToArray, "KnotsControls", UInt16Element)
]);
const CurveDataDaK8uC8u = gr2Type("CurveDataDaK8uC8u", [
    member(M.Inline, "CurveDataHeader_DaK8uC8u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.ReferenceToArray, "ControlScaleOffsets", Real32Element),
    member(M.ReferenceToArray, "KnotsControls", UInt8Element)
]);
const CurveDataD4nK16uC15u = gr2Type("CurveDataD4nK16uC15u", [
    member(M.Inline, "CurveDataHeader_D4nK16uC15u", CurveDataHeader),
    member(M.UInt16, "ScaleOffsetTableEntries"),
    member(M.Real32, "OneOverKnotScale"),
    member(M.ReferenceToArray, "KnotsControls", UInt16Element)
]);
const CurveDataD4nK8uC7u = gr2Type("CurveDataD4nK8uC7u", [
    member(M.Inline, "CurveDataHeader_D4nK8uC7u", CurveDataHeader),
    member(M.UInt16, "ScaleOffsetTableEntries"),
    member(M.Real32, "OneOverKnotScale"),
    member(M.ReferenceToArray, "KnotsControls", UInt8Element)
]);
const CurveDataD3K16uC16u = gr2Type("CurveDataD3K16uC16u", [
    member(M.Inline, "CurveDataHeader_D3K16uC16u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", UInt16Element)
]);
const CurveDataD3K8uC8u = gr2Type("CurveDataD3K8uC8u", [
    member(M.Inline, "CurveDataHeader_D3K8uC8u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", UInt8Element)
]);
const CurveDataD9I1K16uC16u = gr2Type("CurveDataD9I1K16uC16u", [
    member(M.Inline, "CurveDataHeader_D9I1K16uC16u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScale"),
    member(M.Real32, "ControlOffset"),
    member(M.ReferenceToArray, "KnotsControls", UInt16Element)
]);
const CurveDataD9I1K8uC8u = gr2Type("CurveDataD9I1K8uC8u", [
    member(M.Inline, "CurveDataHeader_D9I1K8uC8u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScale"),
    member(M.Real32, "ControlOffset"),
    member(M.ReferenceToArray, "KnotsControls", UInt8Element)
]);
const CurveDataD9I3K16uC16u = gr2Type("CurveDataD9I3K16uC16u", [
    member(M.Inline, "CurveDataHeader_D9I3K16uC16u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", UInt16Element)
]);
const CurveDataD9I3K8uC8u = gr2Type("CurveDataD9I3K8uC8u", [
    member(M.Inline, "CurveDataHeader_D9I3K8uC8u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", UInt8Element)
]);
const CurveDataD3I1K32fC32f = gr2Type("CurveDataD3I1K32fC32f", [
    member(M.Inline, "CurveDataHeader_D3I1K32fC32f", CurveDataHeader),
    member(M.Int16, "Padding"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", Real32Element)
]);
const CurveDataD3I1K16uC16u = gr2Type("CurveDataD3I1K16uC16u", [
    member(M.Inline, "CurveDataHeader_D3I1K16uC16u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", UInt16Element)
]);
const CurveDataD3I1K8uC8u = gr2Type("CurveDataD3I1K8uC8u", [
    member(M.Inline, "CurveDataHeader_D3I1K8uC8u", CurveDataHeader),
    member(M.UInt16, "OneOverKnotScaleTrunc"),
    member(M.Real32, "ControlScales", null, 3),
    member(M.Real32, "ControlOffsets", null, 3),
    member(M.ReferenceToArray, "KnotsControls", UInt8Element)
]);
const Curve = gr2Type("Curve", [ member(M.VariantReference, "CurveData") ]);
const TransformTrack = gr2Type("TransformTrack", [
    member(M.String, "Name"),
    member(M.Int32, "Flags"),
    member(M.Inline, "OrientationCurve", Curve),
    member(M.Inline, "PositionCurve", Curve),
    member(M.Inline, "ScaleShearCurve", Curve)
]);
const VectorTrack = gr2Type("VectorTrack", [
    member(M.String, "Name"),
    member(M.UInt32, "TrackKey"),
    member(M.Int32, "Dimension"),
    member(M.Inline, "ValueCurve", Curve)
]);
const TransformLodError = gr2Type("TransformLodError", [ member(M.Real32, "Real32") ]);
const TextTrackEntry = gr2Type("TextTrackEntry", [
    member(M.Real32, "TimeStamp"),
    member(M.String, "Text")
]);
const TextTrack = gr2Type("TextTrack", [
    member(M.String, "Name"),
    member(M.ReferenceToArray, "Entries", TextTrackEntry)
]);
const PeriodicLoop = gr2Type("PeriodicLoop", [
    member(M.Real32, "Radius"),
    member(M.Real32, "dAngle"),
    member(M.Real32, "dZ"),
    member(M.Real32, "BasisX", null, 3),
    member(M.Real32, "BasisY", null, 3),
    member(M.Real32, "Axis", null, 3)
]);
const TrackGroup = gr2Type("TrackGroup", [
    member(M.String, "Name"),
    member(M.ReferenceToArray, "VectorTracks", VectorTrack),
    member(M.ReferenceToArray, "TransformTracks", TransformTrack),
    member(M.ReferenceToArray, "TransformLODErrors", TransformLodError),
    member(M.ReferenceToArray, "TextTracks", TextTrack),
    member(M.Transform, "InitialPlacement"),
    member(M.Int32, "AccumulationFlags"),
    member(M.Real32, "LoopTranslation", null, 3),
    member(M.Reference, "PeriodicLoop", PeriodicLoop),
    member(M.VariantReference, "ExtendedData")
]);
const Animation = gr2Type("Animation", [
    member(M.String, "Name"),
    member(M.Real32, "Duration"),
    member(M.Real32, "TimeStep"),
    member(M.Real32, "Oversampling"),
    member(M.ArrayOfReferences, "TrackGroups", TrackGroup),
    member(M.Int32, "DefaultLoopCount"),
    member(M.Int32, "Flags"),
    member(M.VariantReference, "ExtendedData")
]);

const ArtToolInfo = gr2Type("ArtToolInfo", [
    member(M.String, "FromArtToolName"),
    member(M.Int32, "ArtToolMajorRevision"),
    member(M.Int32, "ArtToolMinorRevision"),
    member(M.Int32, "ArtToolPointerSize"),
    member(M.Real32, "UnitsPerMeter"),
    member(M.Real32, "Origin", null, 3),
    member(M.Real32, "RightVector", null, 3),
    member(M.Real32, "UpVector", null, 3),
    member(M.Real32, "BackVector", null, 3),
    member(M.VariantReference, "ExtendedData")
]);
const ExporterInfo = gr2Type("ExporterInfo", [
    member(M.String, "ExporterName"),
    member(M.Int32, "ExporterMajorRevision"),
    member(M.Int32, "ExporterMinorRevision"),
    member(M.Int32, "ExporterCustomization"),
    member(M.Int32, "ExporterBuildNumber"),
    member(M.VariantReference, "ExtendedData")
]);
const TextureLayout = gr2Type("TextureLayout", [
    member(M.Int32, "BytesPerPixel"),
    member(M.Int32, "ShiftForComponent", null, 4),
    member(M.Int32, "BitsForComponent", null, 4)
]);
const TextureMipLevel = gr2Type("TextureMipLevel", [
    member(M.Int32, "Stride"),
    member(M.ReferenceToArray, "PixelBytes", UInt8Element)
]);
const TextureImage = gr2Type("TextureImage", [ member(M.ReferenceToArray, "MIPLevels", TextureMipLevel) ]);
const Texture = gr2Type("Texture", [
    member(M.String, "FromFileName"),
    member(M.Int32, "TextureType"),
    member(M.Int32, "Width"),
    member(M.Int32, "Height"),
    member(M.Int32, "Encoding"),
    member(M.Int32, "SubFormat"),
    member(M.Inline, "Layout", TextureLayout),
    member(M.ReferenceToArray, "Images", TextureImage),
    member(M.VariantReference, "ExtendedData")
]);
let Material;
const MaterialMap = gr2Type("MaterialMap", [
    member(M.String, "Usage"),
    member(M.Reference, "Map", null)
]);
Material = gr2Type("Material", [
    member(M.String, "Name"),
    member(M.ReferenceToArray, "Maps", MaterialMap),
    member(M.Reference, "Texture", Texture),
    member(M.VariantReference, "ExtendedData")
]);
// Resolve the recursive material-map reference after both type objects exist.
MaterialMap.members[1] = { ...MaterialMap.members[1], ref: Material };

const Bone = gr2Type("Bone", [
    member(M.String, "Name"),
    member(M.Int32, "ParentIndex"),
    member(M.Transform, "Transform"),
    member(M.Real32, "InverseWorldTransform", null, 16),
    member(M.Real32, "LODError"),
    member(M.VariantReference, "ExtendedData")
]);
const Skeleton = gr2Type("Skeleton", [
    member(M.String, "Name"),
    member(M.ReferenceToArray, "Bones", Bone),
    member(M.Int32, "LODType"),
    member(M.VariantReference, "ExtendedData")
]);
const VertexAnnotationSet = gr2Type("VertexAnnotationSet", [
    member(M.String, "Name"),
    member(M.ReferenceToVariantArray, "VertexAnnotations"),
    member(M.Int32, "IndicesMapFromVertexToAnnotation"),
    member(M.ReferenceToArray, "VertexAnnotationIndices", Int32Element)
]);
const VertexData = gr2Type("VertexData", [
    member(M.ReferenceToVariantArray, "Vertices"),
    member(M.ReferenceToArray, "VertexComponentNames", StringElement),
    member(M.ReferenceToArray, "VertexAnnotationSets", VertexAnnotationSet)
]);
const TriMaterialGroup = gr2Type("TriMaterialGroup", [
    member(M.Int32, "MaterialIndex"),
    member(M.Int32, "TriFirst"),
    member(M.Int32, "TriCount")
]);
const TriAnnotationSet = gr2Type("TriAnnotationSet", [
    member(M.String, "Name"),
    member(M.ReferenceToVariantArray, "TriAnnotations"),
    member(M.Int32, "IndicesMapFromTriToAnnotation"),
    member(M.ReferenceToArray, "TriAnnotationIndices", Int32Element)
]);
const TriTopology = gr2Type("TriTopology", [
    member(M.ReferenceToArray, "Groups", TriMaterialGroup),
    member(M.ReferenceToArray, "Indices", Int32Element),
    member(M.ReferenceToArray, "Indices16", Int16Element),
    member(M.ReferenceToArray, "VertexToVertexMap", Int32Element),
    member(M.ReferenceToArray, "VertexToTriangleMap", Int32Element),
    member(M.ReferenceToArray, "SideToNeighborMap", Int32Element),
    member(M.ReferenceToArray, "PolygonIndexStarts", Int32Element),
    member(M.ReferenceToArray, "PolygonIndices", Int32Element),
    member(M.ReferenceToArray, "BonesForTriangle", Int32Element),
    member(M.ReferenceToArray, "TriangleToBoneIndices", Int32Element),
    member(M.ReferenceToArray, "TriAnnotationSets", TriAnnotationSet)
]);
const MorphTarget = gr2Type("MorphTarget", [
    member(M.String, "ScalarName"),
    member(M.Reference, "VertexData", VertexData),
    member(M.Int32, "DataIsDeltas")
]);
const MaterialBinding = gr2Type("MaterialBinding", [ member(M.Reference, "Material", Material) ]);
const BoneBinding = gr2Type("BoneBinding", [
    member(M.String, "BoneName"),
    member(M.Real32, "OBBMin", null, 3),
    member(M.Real32, "OBBMax", null, 3),
    member(M.ReferenceToArray, "TriangleIndices", Int32Element)
]);
const Mesh = gr2Type("Mesh", [
    member(M.String, "Name"),
    member(M.Reference, "PrimaryVertexData", VertexData),
    member(M.ReferenceToArray, "MorphTargets", MorphTarget),
    member(M.Reference, "PrimaryTopology", TriTopology),
    member(M.ReferenceToArray, "MaterialBindings", MaterialBinding),
    member(M.ReferenceToArray, "BoneBindings", BoneBinding),
    member(M.VariantReference, "ExtendedData")
]);
const MeshBinding = gr2Type("MeshBinding", [ member(M.Reference, "Mesh", Mesh) ]);
const Model = gr2Type("Model", [
    member(M.String, "Name"),
    member(M.Reference, "Skeleton", Skeleton),
    member(M.Transform, "InitialPlacement"),
    member(M.ReferenceToArray, "MeshBindings", MeshBinding),
    member(M.VariantReference, "ExtendedData")
]);
const FileInfo = gr2Type("FileInfo", [
    member(M.Reference, "ArtToolInfo", ArtToolInfo),
    member(M.Reference, "ExporterInfo", ExporterInfo),
    member(M.String, "FromFileName"),
    member(M.ArrayOfReferences, "Textures", Texture),
    member(M.ArrayOfReferences, "Materials", Material),
    member(M.ArrayOfReferences, "Skeletons", Skeleton),
    member(M.ArrayOfReferences, "VertexDatas", VertexData),
    member(M.ArrayOfReferences, "TriTopologies", TriTopology),
    member(M.ArrayOfReferences, "Meshes", Mesh),
    member(M.ArrayOfReferences, "Models", Model),
    member(M.ArrayOfReferences, "TrackGroups", TrackGroup),
    member(M.ArrayOfReferences, "Animations", Animation),
    member(M.VariantReference, "ExtendedData")
]);

// EVE's MeshBoundsInfo extended data (GeometryUtils.h:35-66, types at GeometryUtils.cpp:231-256). A LOD mesh carries
// it to name its source mesh and the largest screen size it is drawn at; a reader then takes each area's bounds from
// it in place of the vertices' (TriGeometryRes.cpp:985-1030, 1130-1134). Registered only when a file has LODs.
const BoundingBox = gr2Type("BoundingBox", [
    member(M.Real32, "min", null, 3),
    member(M.Real32, "max", null, 3)
]);
const AreaBoundsInfo = gr2Type("AreaBoundsInfo", [
    member(M.Inline, "bounds", BoundingBox),
    member(M.Int32, "vertexCount")
]);
const UvDensityInfo = gr2Type("UvDensityInfo", [ member(M.Real32, "density") ]);
const MeshBoundsInfo = gr2Type("MeshBoundsInfo", [
    member(M.String, "typeName"),
    member(M.Inline, "bounds", BoundingBox),
    member(M.ReferenceToArray, "areaInfo", AreaBoundsInfo),
    member(M.Int32, "sourceMeshIndex"),
    member(M.Int32, "maxScreenSize"),
    member(M.ReferenceToArray, "uvDensities", UvDensityInfo)
]);
const MESH_BOUNDS_TYPES = [ BoundingBox, AreaBoundsInfo, UvDensityInfo, MeshBoundsInfo ];

/** FLT_MAX, the empty box's corners (BoundingBoxInitialize, BoundingBox.cpp:118-127). */
const FLT_MAX = 3.4028234663852886e38;

const STATIC_TYPES = [
    Int32Element, Int16Element, UInt16Element, UInt8Element, Real32Element, StringElement,
    CurveDataHeader, Curve, TransformTrack, VectorTrack, TransformLodError,
    TextTrackEntry, TextTrack, PeriodicLoop, TrackGroup, Animation, ArtToolInfo,
    ExporterInfo, TextureLayout, TextureMipLevel, TextureImage, Texture, MaterialMap,
    Material, Bone, Skeleton, VertexAnnotationSet, VertexData, TriMaterialGroup,
    TriAnnotationSet, TriTopology, MorphTarget, MaterialBinding, BoneBinding, Mesh,
    MeshBinding, Model, FileInfo
];

/**
 * Validate writer options and fill their defaults.
 *
 * @param {object} options Caller writer options.
 * @param {string} [options.tangentMode="preserve"] Tangent layout.
 * @param {string} [options.sectionCompression="none"] Section storage.
 * @param {boolean} [options.compressedCurves=true] False writes float curves.
 * @param {number} [options.tolerance] Scalar/general curve error.
 * @param {number} [options.positionTolerance] Position curve error.
 * @param {number} [options.orientationTolerance] Orientation curve angular error.
 * @param {number} [options.scaleShearTolerance] Scale/shear curve error.
 * @param {string} [options.sourceName=""] Value written to `FromFileName`.
 * @returns {import("./helpers.js").Gr2WriterOptions} The validated options.
 * @throws {CjsFormatWriteError} When `tangentMode` or `sectionCompression` is unknown.
 */
function validateOptions(options)
{
    const tangentMode = options.tangentMode ?? "preserve";
    if (![ "preserve", "packed", "unpacked" ].includes(tangentMode))
    {
        throw new CjsFormatWriteError(`GR2 writer unknown tangentMode "${tangentMode}"`);
    }
    const sectionCompression = options.sectionCompression ?? GR2_SECTION_COMPRESSION_NONE;
    if (![ GR2_SECTION_COMPRESSION_NONE, GR2_SECTION_COMPRESSION_BITKNIT2_RAW ].includes(sectionCompression))
    {
        throw new CjsFormatWriteError(`GR2 writer unknown sectionCompression "${sectionCompression}"`);
    }
    return {
        tangentMode,
        sectionCompression,
        compressedCurves: options.compressedCurves !== false,
        tolerance: options.tolerance,
        positionTolerance: options.positionTolerance,
        orientationTolerance: options.orientationTolerance,
        scaleShearTolerance: options.scaleShearTolerance,
        sourceName: options.sourceName ?? ""
    };
}

/**
 * Expand quaternion-packed tangent frames into normal, tangent and binormal channels.
 *
 * @param {ArrayLike<number>} values Four components per vertex; the w sign selects the normal direction.
 * @returns {{normal: number[], tangent: number[], binormal: number[]}} Flat xyz channels.
 */
function unpackQuaternionFrames(values)
{
    const result = { normal: [], tangent: [], binormal: [] };
    for (let offset = 0; offset < values.length; offset += 4)
    {
        const
            x = values[offset], y = values[offset + 1], z = values[offset + 2],
            sign = values[offset + 3] < 0 ? -1 : 1,
            w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)),
            x2 = x * x, y2 = y * y, z2 = z * z,
            xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z,
            xw = 2 * x * w, yw = 2 * y * w, zw = 2 * z * w;
        result.tangent.push(1 - 2 * y2 - 2 * z2, xy + zw, xz - yw);
        result.binormal.push(xy - zw, 1 - 2 * x2 - 2 * z2, yz + xw);
        result.normal.push((xz + yw) * sign, (yz - xw) * sign, (1 - 2 * x2 - 2 * y2) * sign);
    }
    return result;
}

/**
 * Expand legacy angle-packed tangent frames into normal, tangent and binormal channels.
 *
 * @param {Array<number>} values Four packed components per vertex.
 * @returns {{normal: number[], tangent: number[], binormal: number[]}} Flat xyz channels.
 */
function unpackLegacyFrames(values)
{
    const result = { normal: [], tangent: [], binormal: [] };
    for (let offset = 0; offset < values.length; offset += 4)
    {
        const frame = decodeFrame(values.slice(offset, offset + 4));
        result.normal.push(...frame.N);
        result.tangent.push(...frame.T);
        result.binormal.push(...frame.B);
    }
    return result;
}

/**
 * Choose the tangent data to write for one vertex set.
 *
 * @param {object} vertex Vertex channels (`packedTangentLegacy`, `packedTangent`, `normal`, `tangent`,
 *     `binormal`).
 * @param {number} count Vertex count.
 * @param {"preserve"|"packed"|"unpacked"} tangentMode Tangent layout to write.
 * @returns {{packed: boolean, values: (ArrayLike<number>|{normal: ArrayLike<number>,
 *     tangent: ArrayLike<number>, binormal: ArrayLike<number>}|null)}} Packed frames, explicit channels, or
 *     null values when the source has no tangent data.
 */
function tangentData(vertex, count, tangentMode)
{
    const
        { normal = [], tangent = [], binormal = [], packedTangent = [], packedTangentLegacy = [] } = vertex,
        legacy = packedTangentLegacy.length === count * 4
            ? packedTangentLegacy
            : tangent.length === count * 4 && !normal.length && !binormal.length
                ? tangent
                : null,
        quaternion = packedTangent.length === count * 4 ? packedTangent : null,
        explicit = normal.length === count * 3 && tangent.length === count * 3 && binormal.length === count * 3
            ? { normal, tangent, binormal }
            : null,
        packed = tangentMode === "packed" || tangentMode === "preserve" && !!(legacy || quaternion);
    if (!legacy && !quaternion && !explicit) return { packed, values: null };
    if (packed)
    {
        if (legacy) return { packed: true, values: legacy };
        const frame = explicit ?? unpackQuaternionFrames(quaternion);
        return { packed: true, values: packFrames(frame.normal, frame.tangent, frame.binormal) };
    }
    return { packed: false, values: explicit ?? (legacy ? unpackLegacyFrames(legacy) : unpackQuaternionFrames(quaternion)) };
}

/**
 * Check one vertex channel's length.
 *
 * @param {ArrayLike<number>|undefined} values Channel values.
 * @param {number} width Components per vertex.
 * @param {number} count Vertex count.
 * @param {string} name Channel name, used in the error.
 * @returns {ArrayLike<number>|null} The values, or null when the channel is absent or empty.
 * @throws {CjsFormatWriteError} When the length is not `width * count`.
 */
function channel(values, width, count, name)
{
    if (!values || !values.length) return null;
    if (values.length !== width * count)
    {
        throw new CjsFormatWriteError(`GR2 writer vertex channel ${name} has ${values.length} values, expected ${width * count}`);
    }
    return values;
}

/**
 * Build a reflected vertex type and its `granny_vertex_data` record.
 *
 * @param {object} vertex Vertex channels.
 * @param {import("./helpers.js").Gr2WriterOptions} options Validated writer options.
 * @param {string} typeSuffix Suffix that makes the vertex type name unique.
 * @returns {{type: import("./helpers.js").Gr2WriterType, value: object}} The vertex type and vertex-data record.
 * @throws {CjsFormatWriteError} When positions are not complete xyz values or a channel length is wrong.
 */
function vertexData(vertex, options, typeSuffix)
{
    const positions = vertex.position ?? [];
    if (positions.length % 3 !== 0)
    {
        throw new CjsFormatWriteError("GR2 writer positions must contain complete xyz values");
    }
    const count = positions.length / 3;
    const fields = [ member(M.Real32, "Position", null, 3) ];
    const sources = [ [ "Position", positions, 3, value => value ] ];
    const add = (name, values, width, type, encode = value => value) =>
    {
        if (!channel(values, width, count, name)) return;
        fields.push(member(type, name, null, width));
        sources.push([ name, values, width, encode ]);
    };

    add("BoneWeights", vertex.blendWeight, 4, M.NormalUInt8,
        value => Math.round(Math.max(0, Math.min(1, value)) * 255));
    const maxBoneIndex = (vertex.blendIndice ?? []).reduce((maximum, value) => Math.max(maximum, value), 0);
    add("BoneIndices", vertex.blendIndice, 4, maxBoneIndex > 255 ? M.UInt16 : M.UInt8, value => value);

    const tangents = tangentData(vertex, count, options.tangentMode);
    if (tangents.values)
    {
        if (tangents.packed)
        {
            add("Tangent", tangents.values, 4, M.NormalUInt8,
                value => Math.round(Math.max(0, Math.min(1, value)) * 255));
        }
        else
        {
            add("Normal", tangents.values.normal, 3, M.Real32);
            add("Tangent", tangents.values.tangent, 3, M.Real32);
            add("Binormal", tangents.values.binormal, 3, M.Real32);
        }
    }
    else
    {
        // Normals without a tangent frame, as EVE's morph targets store them
        // (vertex type Position, Normal).
        add("Normal", vertex.normal, 3, M.Real32);
    }
    add("DiffuseColor0", vertex.color0, 4, M.NormalUInt8,
        value => Math.round(Math.max(0, Math.min(1, value)) * 255));
    add("TextureCoordinates0", vertex.texcoord0, 2, M.Real32);
    add("TextureCoordinates1", vertex.texcoord1, 2, M.Real32);

    const type = gr2Type(`Vertex_${typeSuffix}`, fields);
    const vertices = new Array(count);
    for (let index = 0; index < count; index++)
    {
        const item = {};
        for (const [ name, values, width, encode ] of sources)
        {
            const output = new Array(width);
            for (let component = 0; component < width; component++)
            {
                output[component] = encode(values[index * width + component]);
            }
            item[name] = output;
        }
        vertices[index] = item;
    }
    return {
        type,
        value: {
            Vertices: gr2Variant(type, vertices),
            VertexComponentNames: fields.map(field => field.name),
            VertexAnnotationSets: []
        }
    };
}

/**
 * Build a `granny_tri_topology` record from index groups.
 *
 * @param {Array<{faces?: ArrayLike<number>, firstElement?: number}>} groups Index groups, one material each.
 * @param {Uint16Array|Uint32Array|number[]|null} [indexBuffer=null] Complete index stream; null concatenates
 *     the group faces.
 * @returns {object} The topology record.
 * @throws {CjsFormatWriteError} When indices are not a complete non-negative triangle list.
 */
function buildTopology(groups, indexBuffer = null)
{
    // The container encoder consumes plain reflected arrays. This temporary
    // writer copy is not retained by the decoded geometry resource.
    const indices = indexBuffer ? Array.from(indexBuffer) : [];
    if (indices.length % 3 || indices.some(index => !Number.isInteger(index) || index < 0))
    {
        throw new CjsFormatWriteError("GR2 writer requires a complete non-negative triangle index stream");
    }
    const topologyGroups = [];
    let triangle = 0;
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++)
    {
        const faces = groups[groupIndex].faces ?? [];
        if (faces.length % 3 !== 0)
        {
            throw new CjsFormatWriteError(`GR2 writer index group ${groupIndex} is not a triangle list`);
        }
        for (const index of faces)
        {
            if (!Number.isInteger(index) || index < 0) throw new CjsFormatWriteError("GR2 writer indices must be non-negative integers");
            if (!indexBuffer) indices.push(index);
        }
        const triangleCount = faces.length / 3;
        const first = indexBuffer ? groups[groupIndex].firstElement ?? triangle : triangle;
        topologyGroups.push({ MaterialIndex: groupIndex, TriFirst: first, TriCount: triangleCount });
        triangle += triangleCount;
    }
    const use16 = indexBuffer instanceof Uint16Array ||
        (!(indexBuffer instanceof Uint32Array) && indices.every(index => index <= 0x7fff));
    return {
        Groups: topologyGroups,
        Indices: use16 ? [] : indices,
        Indices16: use16 ? indices : [],
        VertexToVertexMap: [],
        VertexToTriangleMap: [],
        SideToNeighborMap: [],
        PolygonIndexStarts: [],
        PolygonIndices: [],
        BonesForTriangle: [],
        TriangleToBoneIndices: [],
        TriAnnotationSets: []
    };
}

/**
 * List the LOD sources of a shared mesh, or the mesh itself when it has none.
 *
 * @param {object} mesh Shared mesh record.
 * @returns {Array<{vertex: object, indices: object[], indexBuffer: (ArrayLike<number>|undefined),
 *     morphTargets: object[], threshold?: number, index?: number}>} LOD sources in order.
 */
function lodSources(mesh)
{
    const lods = (mesh.lods ?? []).filter(lod => lod.vertex && lod.indices);
    const baseTargets = mesh.morphTargets ?? [];
    if (!lods.length) return [ { vertex: mesh.vertex ?? {}, indices: mesh.indices ?? [], indexBuffer: mesh.indexBuffer, morphTargets: baseTargets } ];
    return lods.map((lod, index) => ({
        vertex: lod.vertex,
        indices: lod.indices,
        indexBuffer: lod.indexBuffer,
        threshold: lod.threshold,
        morphTargets: (lod.morphTargets ?? []).map((target, targetIndex) => ({
            ...baseTargets[targetIndex],
            ...target
        })),
        index
    }));
}

/**
 * Build a LOD mesh's MeshBoundsInfo: its source mesh, the largest screen size it is drawn at, its bounds, and each
 * area's bounds and vertex count, counted as DetermineAreaBoundsAndVertCount does (TriGeometryRes.cpp, unique
 * indices). No UV densities.
 *
 * @param {{vertex: object, indices: object[], threshold: number}} lod The LOD source.
 * @param {number} sourceMeshIndex The file mesh index of the LOD's first mesh.
 * @param {import("./helpers.js").Gr2WriterType[]} dynamicTypes Receives the MeshBoundsInfo types.
 * @returns {import("./helpers.js").Gr2WriterVariant} The extended data.
 */
function meshBoundsInfo(lod, sourceMeshIndex, dynamicTypes)
{
    for (const type of MESH_BOUNDS_TYPES) if (!dynamicTypes.includes(type)) dynamicTypes.push(type);
    const position = lod.vertex.position;
    const meshMin = [ FLT_MAX, FLT_MAX, FLT_MAX ], meshMax = [ -FLT_MAX, -FLT_MAX, -FLT_MAX ];
    const areaInfo = lod.indices.map(group =>
    {
        const min = [ FLT_MAX, FLT_MAX, FLT_MAX ], max = [ -FLT_MAX, -FLT_MAX, -FLT_MAX ];
        const seen = new Set();
        for (const index of group.faces)
        {
            seen.add(index);
            for (let k = 0; k < 3; k++)
            {
                const value = position[index * 3 + k];
                if (value < min[k]) min[k] = value;
                if (value > max[k]) max[k] = value;
            }
        }
        for (let k = 0; k < 3; k++)
        {
            if (min[k] < meshMin[k]) meshMin[k] = min[k];
            if (max[k] > meshMax[k]) meshMax[k] = max[k];
        }
        return { bounds: { min, max }, vertexCount: seen.size };
    });
    return gr2Variant(MeshBoundsInfo, {
        typeName: "MeshBoundsInfo",
        bounds: { min: meshMin, max: meshMax },
        areaInfo,
        sourceMeshIndex,
        maxScreenSize: Math.trunc(lod.threshold),
        uvDensities: []
    });
}

/**
 * Build mesh, vertex-data, topology and material records for every mesh LOD.
 *
 * @param {object} shared Shared geometry root.
 * @param {import("./helpers.js").Gr2WriterOptions} options Validated writer options.
 * @param {import("./helpers.js").Gr2WriterType[]} dynamicTypes Receives the generated vertex types.
 * @returns {{meshes: object[], vertexDatas: object[], topologies: object[], materials: object[],
 *     sourceIndices: number[]}} The records, and the shared mesh index of each mesh record.
 */
function buildMeshes(shared, options, dynamicTypes)
{
    const meshes = [];
    const vertexDatas = [];
    const topologies = [];
    const materials = [];
    const sourceIndices = [];
    for (let meshIndex = 0; meshIndex < (shared.meshes ?? []).length; meshIndex++)
    {
        const source = shared.meshes[meshIndex];
        const lods = lodSources(source);
        // The file index of this mesh's first LOD, which its later LODs name as their source.
        const sourceMeshIndex = meshes.length;
        for (let lodIndex = 0; lodIndex < lods.length; lodIndex++)
        {
            const lod = lods[lodIndex];
            const primary = vertexData(lod.vertex ?? {}, options, `${meshIndex}_${lodIndex}`);
            dynamicTypes.push(primary.type);
            vertexDatas.push(primary.value);
            const topology = buildTopology(lod.indices ?? [], lod.indexBuffer);
            topologies.push(topology);

            const meshMaterials = (lod.indices ?? []).map((group, groupIndex) => ({
                Name: group.name ?? `area_${groupIndex}`,
                Maps: [],
                Texture: null,
                ExtendedData: null
            }));
            for (const material of meshMaterials) materials.push(material);

            const morphTargets = [];
            for (let targetIndex = 0; targetIndex < (lod.morphTargets ?? []).length; targetIndex++)
            {
                const target = lod.morphTargets[targetIndex];
                const data = vertexData(target.vertex ?? {}, options, `${meshIndex}_${lodIndex}_m${targetIndex}`);
                dynamicTypes.push(data.type);
                vertexDatas.push(data.value);
                morphTargets.push({
                    ScalarName: target.name ?? `morph_${targetIndex}`,
                    VertexData: data.value,
                    DataIsDeltas: target.dataIsDeltas === false ? 0 : 1
                });
            }
            const name = lodIndex === 0 ? source.name ?? "" : `${source.name ?? ""} LOD ${lod.threshold ?? lodIndex}`;
            meshes.push({
                Name: name,
                PrimaryVertexData: primary.value,
                MorphTargets: morphTargets,
                PrimaryTopology: topology,
                MaterialBindings: meshMaterials.map(material => ({ Material: material })),
                BoneBindings: (source.boneBindings ?? []).map(binding =>
                {
                    const bounds = binding.bounds ?? {};
                    return {
                        BoneName: binding.name ?? "",
                        OBBMin: binding.minBounds ?? bounds.min ?? [ 0, 0, 0 ],
                        OBBMax: binding.maxBounds ?? bounds.max ?? [ 0, 0, 0 ],
                        TriangleIndices: []
                    };
                }),
                ExtendedData: lodIndex === 0 ? null : meshBoundsInfo(lod, sourceMeshIndex, dynamicTypes),
                skeletonIndex: source.skeleton ?? null
            });
            sourceIndices.push(meshIndex);
        }
    }
    return { meshes, vertexDatas, topologies, materials, sourceIndices };
}

/**
 * Build `granny_skeleton` records from CMF skeletons.
 *
 * @param {object} cmf Native CMF v1 graph.
 * @returns {object[]} Skeleton records.
 */
function buildSkeletons(cmf)
{
    return (cmf.skeletons ?? []).map((skeleton) =>
    {
        const { bones = [], restTransforms = [], parents = [], invBindTransforms = [] } = skeleton;
        const world = new Array(bones.length);
        return {
            Name: skeleton.name ?? "",
            Bones: bones.map((name, index) =>
            {
                const
                    rest = restTransforms[index] ?? {},
                    position = rest.position ?? [ 0, 0, 0 ],
                    orientation = rest.rotation ?? [ 0, 0, 0, 1 ],
                    scale = rest.scale ?? [ 1, 1, 1 ],
                    local = composeCmfTransform(position, orientation, scale),
                    parent = parents[index] ?? 0xffffffff;
                world[index] = parent === 0xffffffff || parent < 0
                    ? local
                    : multiplyMatrix4(local, world[parent]);
                return {
                    Name: name,
                    ParentIndex: parent === 0xffffffff ? -1 : parent,
                    Transform: {
                        flags: 7,
                        position,
                        orientation,
                        scaleShear: [ scale[0], 0, 0, 0, scale[1], 0, 0, 0, scale[2] ]
                    },
                    InverseWorldTransform: invBindTransforms[index] ?? invertMatrix4(world[index]),
                    LODError: 0,
                    ExtendedData: null
                };
            }),
            LODType: 0,
            ExtendedData: null
        };
    });
}

/**
 * Wrap a packed curve in its curve-data variant.
 *
 * @param {import("./helpers.js").Gr2PackedCurve} curve Packed curve.
 * @param {import("./helpers.js").Gr2WriterType[]} dynamicTypes Receives the curve-data type when not present.
 * @returns {import("./helpers.js").Gr2WriterVariant} The curve-data variant.
 * @throws {CjsFormatWriteError} When the curve format cannot be written.
 */
function curveVariant(curve, dynamicTypes)
{
    const header = { Format: curve.format, Degree: curve.degree | 0 };
    const variant = (type, value) =>
    {
        if (!dynamicTypes.includes(type)) dynamicTypes.push(type);
        return gr2Variant(type, value);
    };
    switch (curve.format)
    {
        case F.DA_KEYFRAMES_32F:
            return variant(CurveDataDaKeyframes32f, {
                CurveDataHeader_DaKeyframes32f: header,
                Dimension: curve.dimension,
                Controls: curve.controls
            });

        case F.DA_K32F_C32F:
            return variant(CurveDataDaK32fC32f, {
                CurveDataHeader_DaK32fC32f: header, Padding: 0,
                Knots: curve.knots, Controls: curve.controls
            });

        case F.DA_IDENTITY:
            return variant(CurveDataDaIdentity, {
                CurveDataHeader_DaIdentity: header, Dimension: curve.dimension
            });

        case F.DA_CONSTANT_32F:
            return variant(CurveDataDaConstant32f, {
                CurveDataHeader_DaConstant32f: header, Padding: 0, Controls: curve.controls
            });

        case F.D3_CONSTANT_32F:
            return variant(CurveDataD3Constant32f, {
                CurveDataHeader_D3Constant32f: header, Padding: 0, Controls: curve.controls
            });

        case F.D4_CONSTANT_32F:
            return variant(CurveDataD4Constant32f, {
                CurveDataHeader_D4Constant32f: header, Padding: 0, Controls: curve.controls
            });

        case F.DA_K16U_C16U:
            return variant(CurveDataDaK16uC16u, {
                CurveDataHeader_DaK16uC16u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScaleOffsets: curve.controlScaleOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.DA_K8U_C8U:
            return variant(CurveDataDaK8uC8u, {
                CurveDataHeader_DaK8uC8u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScaleOffsets: curve.controlScaleOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D4N_K16U_C15U:
            return variant(CurveDataD4nK16uC15u, {
                CurveDataHeader_D4nK16uC15u: header,
                ScaleOffsetTableEntries: curve.scaleOffsetTableEntries,
                OneOverKnotScale: curve.oneOverKnotScale,
                KnotsControls: curve.knotsControls
            });

        case F.D4N_K8U_C7U:
            return variant(CurveDataD4nK8uC7u, {
                CurveDataHeader_D4nK8uC7u: header,
                ScaleOffsetTableEntries: curve.scaleOffsetTableEntries,
                OneOverKnotScale: curve.oneOverKnotScale,
                KnotsControls: curve.knotsControls
            });

        case F.D3_K16U_C16U:
            return variant(CurveDataD3K16uC16u, {
                CurveDataHeader_D3K16uC16u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D3_K8U_C8U:
            return variant(CurveDataD3K8uC8u, {
                CurveDataHeader_D3K8uC8u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D9I1_K16U_C16U:
            return variant(CurveDataD9I1K16uC16u, {
                CurveDataHeader_D9I1K16uC16u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScale: curve.controlScales[0],
                ControlOffset: curve.controlOffsets[0],
                KnotsControls: curve.knotsControls
            });

        case F.D9I3_K16U_C16U:
            return variant(CurveDataD9I3K16uC16u, {
                CurveDataHeader_D9I3K16uC16u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D9I1_K8U_C8U:
            return variant(CurveDataD9I1K8uC8u, {
                CurveDataHeader_D9I1K8uC8u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScale: curve.controlScales[0],
                ControlOffset: curve.controlOffsets[0],
                KnotsControls: curve.knotsControls
            });

        case F.D9I3_K8U_C8U:
            return variant(CurveDataD9I3K8uC8u, {
                CurveDataHeader_D9I3K8uC8u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D3I1_K32F_C32F:
            return variant(CurveDataD3I1K32fC32f, {
                CurveDataHeader_D3I1K32fC32f: header,
                Padding: 0,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D3I1_K16U_C16U:
            return variant(CurveDataD3I1K16uC16u, {
                CurveDataHeader_D3I1K16uC16u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        case F.D3I1_K8U_C8U:
            return variant(CurveDataD3I1K8uC8u, {
                CurveDataHeader_D3I1K8uC8u: header,
                OneOverKnotScaleTrunc: curve.oneOverKnotScaleTrunc,
                ControlScales: curve.controlScales,
                ControlOffsets: curve.controlOffsets,
                KnotsControls: curve.knotsControls
            });

        default:
            throw new CjsFormatWriteError(`GR2 writer cannot serialize curve format ${curve.format}`);
    }
}

/**
 * Compress one curve and build its `granny_curve2` record.
 *
 * @param {object} source Explicit curve, or a record with `error` that writes a constant curve.
 * @param {number} dimension Control dimension.
 * @param {number} duration Animation duration.
 * @param {import("./helpers.js").Gr2WriterOptions} options Validated writer options.
 * @param {import("./helpers.js").Gr2WriterType[]} dynamicTypes Receives the curve-data type.
 * @param {object} [curveOptions] Per-curve options.
 * @param {boolean} [curveOptions.asQuaternion] Treat controls as quaternions.
 * @param {ReadonlyArray<number>} [curveOptions.identity] Identity value for the curve.
 * @returns {{CurveData: import("./helpers.js").Gr2WriterVariant}} The curve record.
 */
function writeCurve(source, dimension, duration, options, dynamicTypes, curveOptions = {})
{
    const explicit = source.error
        ? {
            degree: 0,
            knots: [ 0 ],
            controls: [ ...(curveOptions.identity ?? new Array(dimension).fill(0)) ]
        }
        : source;
    const packed = compressGr2Curve(explicit, dimension, {
        compressed: options.compressedCurves,
        duration,
        tolerance: options.tolerance,
        positionTolerance: options.positionTolerance,
        orientationTolerance: options.orientationTolerance,
        scaleShearTolerance: options.scaleShearTolerance,
        asQuaternion: curveOptions.asQuaternion === true,
        identity: curveOptions.identity
    });
    return { CurveData: curveVariant(packed, dynamicTypes) };
}

/**
 * Build `granny_animation` records and the flat track-group list from CMF animations.
 *
 * @param {object} cmf Native CMF v1 graph.
 * @param {import("./helpers.js").Gr2WriterOptions} options Validated writer options.
 * @param {import("./helpers.js").Gr2WriterType[]} dynamicTypes Receives the curve-data types.
 * @returns {{animations: object[], trackGroups: object[]}} Animation records and every track group.
 */
function buildAnimations(cmf, options, dynamicTypes)
{
    const animations = buildGr2Animations(cmf).map((animation) => ({
        Name: animation.name,
        Duration: animation.duration,
        TimeStep: animation.timeStep,
        Oversampling: animation.oversampling,
        TrackGroups: animation.trackGroups.map((group) => ({
            Name: group.name,
            VectorTracks: group.vectorTracks.map((track) => ({
                Name: track.name,
                TrackKey: 0,
                Dimension: track.dimension,
                ValueCurve: writeCurve(track.valueCurve, track.dimension, animation.duration, options, dynamicTypes)
            })),
            TransformTracks: group.transformTracks.map((track) => ({
                Name: track.name,
                Flags: track.flags,
                OrientationCurve: writeCurve(track.orientation, 4, animation.duration, options, dynamicTypes, {
                    asQuaternion: true,
                    identity: ORIENTATION_IDENTITY
                }),
                PositionCurve: writeCurve(track.position, 3, animation.duration, options, dynamicTypes, {
                    identity: POSITION_IDENTITY
                }),
                ScaleShearCurve: writeCurve(track.scaleShear, 9, animation.duration, options, dynamicTypes, {
                    identity: SCALE_SHEAR_IDENTITY
                })
            })),
            TransformLODErrors: [],
            TextTracks: [],
            InitialPlacement: identityTransform(),
            AccumulationFlags: 0,
            LoopTranslation: [ 0, 0, 0 ],
            PeriodicLoop: null,
            ExtendedData: null
        })),
        DefaultLoopCount: animation.defaultLoopCount,
        Flags: animation.flags,
        ExtendedData: null
    }));
    const trackGroups = [];
    for (const animation of animations)
    {
        for (const group of animation.TrackGroups) trackGroups.push(group);
    }
    return { animations, trackGroups };
}

/**
 * Build the `granny_file_info` root and the type set that describes it.
 *
 * @param {object} cmf Native CMF v1 graph.
 * @param {object} shared Shared geometry built from the CMF graph.
 * @param {import("./helpers.js").Gr2WriterOptions} options Validated writer options.
 * @returns {{types: import("./helpers.js").Gr2WriterType[], root: object}} Type set and root record.
 */
function buildFileInfo(cmf, shared, options)
{
    const dynamicTypes = [];
    const geometry = buildMeshes(shared, options, dynamicTypes);
    const skeletons = buildSkeletons(cmf);
    const models = skeletons.map((skeleton, skeletonIndex) => ({
        Name: skeleton.Name,
        Skeleton: skeleton,
        InitialPlacement: identityTransform(),
        MeshBindings: geometry.meshes
            .filter(mesh => mesh.skeletonIndex === skeletonIndex)
            .map(mesh => ({ Mesh: mesh })),
        ExtendedData: null
    }));
    const animation = buildAnimations(cmf, options, dynamicTypes);
    return {
        types: [ ...STATIC_TYPES, ...dynamicTypes ],
        root: {
            ArtToolInfo: null,
            ExporterInfo: {
                ExporterName: "CarbonEngineJS",
                ExporterMajorRevision: 1,
                ExporterMinorRevision: 0,
                ExporterCustomization: 0,
                ExporterBuildNumber: 0,
                ExtendedData: null
            },
            FromFileName: options.sourceName,
            Textures: [],
            Materials: geometry.materials,
            Skeletons: skeletons,
            VertexDatas: geometry.vertexDatas,
            TriTopologies: geometry.topologies,
            Meshes: geometry.meshes,
            Models: models,
            TrackGroups: animation.trackGroups,
            Animations: animation.animations,
            ExtendedData: null
        }
    };
}

/**
 * Serialize a native CMF graph to a canonical 32-bit little-endian GR2 file.
 *
 * Output is a version-7 Granny container holding the standard reflected
 * `granny_file_info` geometry and animation graph in one outer section, with
 * pointer and mixed-marshalling fixups, a 2.12 type tag and the file CRC. CMF
 * LODs become separate `Name LOD <threshold>` meshes, each after its first
 * LOD and carrying EVE `MeshBoundsInfo` extended data (its source mesh, the
 * threshold as its largest screen size, and its area bounds); materials, mesh
 * bindings, skin and inverse-bind data, morph targets, and skeletal or
 * scalar-morph animation are written. Not written: GSF, cameras, lights,
 * textures, every other `ExtendedData` (null), UV densities, and
 * size-reducing Oodle1/BitKnit2 section coding.
 *
 * Packed tangent output uses the legacy angle frame; CMF `PackedTangent`
 * (quaternion) and `PackedTangentLegacy` inputs are both accepted.
 *
 * Curve packing picks the smallest representation whose decoded samples stay
 * within tolerance, moving from 8-bit to 16-bit to float. Granny format 0
 * (`DaKeyframes32f`) is never selected: its implicit timing depends on
 * file-level `TimeStep` semantics that are not established.
 *
 * @param {object} input Native CMF v1 graph.
 * @param {object} [writerOptions] Writer options.
 * @param {"preserve"|"packed"|"unpacked"} [writerOptions.tangentMode] Default
 *     `"preserve"` keeps the source layout; `"packed"` writes one
 *     normalized-uint8 `Tangent[4]` frame; `"unpacked"` writes float
 *     normal/tangent/binormal channels.
 * @param {"none"|"bitknit2Raw"} [writerOptions.sectionCompression] Default
 *     `"none"`. `"bitknit2Raw"` frames the section and both fixup tables as
 *     BitKnit2 raw quanta (format 4); it adds bytes and is not compression.
 * @param {boolean} [writerOptions.compressedCurves] Default `true`; `false`
 *     writes float knot/control curves.
 * @param {number} [writerOptions.tolerance] Scalar/general curve error, default 0.1.
 * @param {number} [writerOptions.positionTolerance] Default 0.1.
 * @param {number} [writerOptions.orientationTolerance] Angular error in
 *     radians, default 0.1 degrees.
 * @param {number} [writerOptions.scaleShearTolerance] Default 0.1.
 * @param {string} [writerOptions.sourceName] Written to `FromFileName`, default "".
 * @returns {Uint8Array} Complete GR2 file bytes.
 */
export function writeGr2(input, writerOptions = {})
{
    const options = validateOptions(writerOptions);
    if (!input || input.version !== 1 || !Array.isArray(input.meshes))
    {
        throw new CjsFormatWriteError("CjsGr2Format.write expects a native CMF v1 graph");
    }
    const shared = buildSharedFromCmf(input);
    const fileInfo = buildFileInfo(input, shared, options);
    return writeGr2Container(FileInfo, fileInfo.root, fileInfo.types, {
        sectionCompression: options.sectionCompression
    });
}

/**
 * Convert shared or GR2-shaped geometry through CMF, then serialize GR2.
 *
 * A four-component `tangent` with no `normal` or `binormal` is a packed frame
 * and enters CMF as `PackedTangentLegacy`, so the CMF step keeps the packed
 * layout instead of expanding it.
 *
 * @param {object} input Shared geometry root or GR2 JSON graph.
 * @param {object} [writerOptions] Writer options, as for `writeGr2`; also passed to the CMF conversion.
 * @returns {Uint8Array} Complete GR2 file bytes.
 * @throws {CjsFormatWriteError} When `tangentMode` or `sectionCompression` is unknown.
 */
export function writeSharedGr2(input, writerOptions = {})
{
    const options = validateOptions(writerOptions);
    const cmf = buildCmfFromShared(input, writerOptions);
    return writeGr2(cmf, options);
}

export const writer = { write: writeGr2, writeShared: writeSharedGr2 };
