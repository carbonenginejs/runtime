// Source: imageio/Tr2DdsHandler.cpp:524-774,961-1003.
// Corrects Carbon's DDS topology and sRGB descriptions. Logical extents stay unpadded.
import { BitmapDimensions } from "#imageio";
import { GetBytesPerPixel, IsCompressedFormat, PixelFormat as P } from "../../../consts/pixelFormat.js";
import { TextureType as T } from "../../../consts/textureType.js";
import { CjsByteWriter } from "../../../format/CjsByteWriter.js";
import { getRawDataSize } from "../../../codecs/bcn/carbon/dxtCompression.js";
import { saveCcpMetadata } from "./ccpMetadata.js";
import { DDSFMT_L8, DDSFMT_L16, s_ddsFormats } from "./ddsFormats.js";

// DDS_PIXELFORMAT flags (Tr2DdsHandler.cpp:15-19).
const DDS_FOURCC = 0x4;
const DDS_RGB = 0x40;
const DDS_RGBA = 0x41;
const DDS_LUMINANCE = 0x20000;

const LEGACY_FOURCC = new Map([
    [P.PIXEL_FORMAT_BC1_UNORM, "DXT1"],
    [P.PIXEL_FORMAT_BC2_UNORM, "DXT3"],
    [P.PIXEL_FORMAT_BC3_UNORM, "DXT5"],
    [P.PIXEL_FORMAT_BC4_UNORM, "ATI1"],
    [P.PIXEL_FORMAT_BC5_UNORM, "ATI2"]
]);
const SRGB_FORMATS = new Set([P.PIXEL_FORMAT_BC1_UNORM_SRGB,
    P.PIXEL_FORMAT_BC2_UNORM_SRGB, P.PIXEL_FORMAT_BC3_UNORM_SRGB]);

/**
 * MakePixelFormat's uncompressed branch: the first `s_ddsFormats` row with the pixel format and a bit count of its
 * bytes per pixel times eight, or null when the table has none (Tr2DdsHandler.cpp:532-575).
 *
 * @param {number} pixelFormat A `PixelFormat` value.
 * @returns {?import("./ddsFormats.js").FormatDescriptor} The row, or null.
 */
function findUncompressedFormat(pixelFormat)
{
    const bitcount = GetBytesPerPixel(pixelFormat) * 8;
    for (let i = 0; i < s_ddsFormats.length; i++)
    {
        const descriptor = s_ddsFormats[i];
        if (descriptor.pixelFormat === pixelFormat && descriptor.bitcount === bitcount) return descriptor;
    }
    return null;
}

/**
 * Whether MakePixelFormat takes the format: an uncompressed format `s_ddsFormats` lists, or the BC1-BC5 compressed
 * subset the writer implements (Tr2DdsHandler.cpp:961-970).
 *
 * @param {?(import("#imageio").BitmapDimensions|import("#imageio").HostBitmap)} dimensions Bitmap dimensions, or null.
 * @returns {boolean} True for 1D, 2D, 3D or cube storage in a listed uncompressed format, or BC1-BC5 UNORM (BC1-BC3 sRGB).
 */
export function isDdsSaveSupported(dimensions)
{
    if (dimensions === null || dimensions === undefined) return false;
    const format = dimensions.GetFormat(), type = dimensions.GetType();
    return (LEGACY_FOURCC.has(format) || SRGB_FORMATS.has(format) || findUncompressedFormat(format) !== null) &&
        [T.TEX_TYPE_1D, T.TEX_TYPE_2D, T.TEX_TYPE_3D, T.TEX_TYPE_CUBE].includes(type);
}

/**
 * Pack a four-character DDS identifier into its little-endian integer.
 *
 * @param {string} text Four ASCII characters.
 * @returns {number} The packed value.
 */
function fourCC(text)
{
    return text.charCodeAt(0) | (text.charCodeAt(1) << 8) | (text.charCodeAt(2) << 16) | (text.charCodeAt(3) << 24);
}

/**
 * Save BC1-BC5 storage, or uncompressed storage in a format `s_ddsFormats` lists, preserving every subresource.
 * Carbon writes to a stream; the format API returns the complete DDS bytes.
 * @param {import("./helpers.js").DdsBitmapPacket} packet Native bitmap description, storage and metadata.
 * @returns {Uint8Array} DDS file bytes.
 * @throws {TypeError} When the format is neither a supported BC format nor a listed uncompressed format.
 * @throws {RangeError} For invalid dimensions, topology, mip count or storage size.
 */
export function writeDds(packet)
{
    const d = packet.description;
    const bd = BitmapDimensions.create__AllFields(d.type, d.format, d.width, d.height, d.depth, d.mipCount, d.arraySize);
    if (!isDdsSaveSupported(bd)) throw new TypeError("DDS writer requires a BC1-BC5 UNORM bitmap or a listed uncompressed format");
    const format = bd.GetFormat(), compressed = IsCompressedFormat(format);
    const descriptor = compressed ? null : findUncompressedFormat(format);
    const width = bd.GetWidth(), height = bd.GetHeight(), depth = bd.GetDepth();
    const faces = bd.GetArraySize(), mips = bd.GetTrueMipCount(), type = bd.GetType();
    const volume = type === T.TEX_TYPE_3D, cube = type === T.TEX_TYPE_CUBE;
    for (const value of [width, height, depth, faces, mips])
        if (!Number.isSafeInteger(value) || value < 1 || value > 0xffffffff) throw new RangeError("Invalid DDS dimensions");
    if ((volume && faces !== 1) || (cube && (faces % 6 || width !== height)) ||
        (type === T.TEX_TYPE_1D && height !== 1) || (!volume && depth !== 1))
        throw new RangeError("Invalid DDS texture topology");
    if (mips > Math.floor(Math.log2(Math.max(width, height, volume ? depth : 1))) + 1)
        throw new RangeError("DDS mip count exceeds the logical texture extent");
    if (!(packet.data instanceof Uint8Array) || packet.data.length !== getRawDataSize(bd))
        throw new RangeError("DDS bitmap storage does not match its dimensions");
    // Correction to Tr2DdsHandler.cpp:579-600,740-745: use DX10 for sRGB, cube arrays and 1D descriptions.
    // Its arraySize counts cubes rather than faces for a cube texture.
    const dx10 = SRGB_FORMATS.has(format) || type === T.TEX_TYPE_1D || (cube ? faces > 6 : faces > 1);
    const metadataWriter = new CjsByteWriter();
    if (packet.metadata) saveCcpMetadata(metadataWriter, packet.metadata.metadata);
    const metadataBytes = metadataWriter.toBytes();
    // Reserve the optional trailer too; otherwise appending even 20 bytes can
    // double a volume-sized backing buffer.
    const writer = new CjsByteWriter((dx10 ? 148 : 128) + packet.data.length + metadataBytes.length);
    writer.u32(fourCC("DDS ")); writer.u32(124);
    // LINEARSIZE for compressed storage, PITCH for uncompressed (Tr2DdsHandler.cpp:684-692).
    let flags = 0x1007 | (compressed ? 0x80000 : 0x8);
    if (mips > 1) flags |= 0x20000;
    // Correction to Tr2DdsHandler.cpp:711: add DEPTH without replacing LINEARSIZE or PITCH, and MIPMAPCOUNT.
    if (volume) flags |= 0x800000;
    writer.u32(flags); writer.u32(height); writer.u32(width);
    // Mip 0's size for compressed storage, the row pitch for uncompressed (Tr2DdsHandler.cpp:727-736).
    writer.u32(compressed ? bd.GetMipSize(0) : Math.floor(descriptor.bitcount * width / 8));
    writer.u32(volume ? depth : 0); writer.u32(mips);
    for (let i = 0; i < 11; i++) writer.u32(0);
    writer.u32(32);
    if (compressed)
    {
        writer.u32(DDS_FOURCC);
        writer.u32(fourCC(dx10 ? "DX10" : LEGACY_FOURCC.get(format)));
        for (let i = 0; i < 5; i++) writer.u32(0);
    }
    else
    {
        // MakePixelFormat's uncompressed flags, bit count, masks and fourCC (Tr2DdsHandler.cpp:541-567); the DX10
        // header adds DDS_FOURCC and replaces the fourCC (:742-743).
        // Fix (Tr2DdsHandler.cpp:210, :549-559, :387-424; Carbon known defect CE-493). Carbon flags only L8 as luminance,
        // so its L16 row is written DDS_RGB; L16 takes DDS_LUMINANCE here, the standard L16 header.
        const pfFlags = descriptor.fourCC !== 0 ? DDS_FOURCC : descriptor.format === DDSFMT_L8 || descriptor.format === DDSFMT_L16 ? DDS_LUMINANCE
            : descriptor.amask !== 0 ? DDS_RGBA : DDS_RGB;
        writer.u32(dx10 ? pfFlags | DDS_FOURCC : pfFlags);
        writer.u32(dx10 ? fourCC("DX10") : descriptor.fourCC);
        writer.u32(descriptor.bitcount);
        writer.u32(descriptor.rmask); writer.u32(descriptor.gmask); writer.u32(descriptor.bmask); writer.u32(descriptor.amask);
    }
    let caps = 0x1000;
    if (mips > 1) caps |= 0x400000 | 0x8;
    // Correction to Tr2DdsHandler.cpp:721-725: single-mip cubes also need the complex flag.
    if (cube || volume || faces > 1) caps |= 0x8;
    writer.u32(caps);
    // Mark volume topology explicitly. Carbon only writes the volume depth (Tr2DdsHandler.cpp:709-713).
    writer.u32(cube ? 0xfe00 : volume ? 0x200000 : 0);
    writer.u32(0); writer.u32(0); writer.u32(0);
    if (dx10)
    {
        writer.u32(format);
        writer.u32(volume ? 4 : type === T.TEX_TYPE_1D ? 2 : 3);
        writer.u32(cube ? 4 : 0);
        writer.u32(cube ? faces / 6 : faces);
        writer.u32(0);
    }
    writer.bytes(packet.data);
    writer.bytes(metadataBytes);
    return writer.toBytes();
}
