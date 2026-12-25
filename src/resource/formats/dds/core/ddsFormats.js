// Source: imageio/Tr2DdsHandler.cpp:56-64 (FOURCC_*), :104-115 (FormatDescriptor), :122-183 (DDSFMT_* codes),
// :190-222 (s_ddsFormats), :232-264 (CacheSupportedFormats), :355-404 (FindDdsFormat).
import { PixelFormat as P } from "../../../consts/pixelFormat.js";

/** D3DFORMAT codes the table names (Tr2DdsHandler.cpp:122-183). */
export const DDSFMT_R8G8B8 = 20;
export const DDSFMT_A8R8G8B8 = 21;
export const DDSFMT_X8R8G8B8 = 22;
export const DDSFMT_R5G6B5 = 23;
export const DDSFMT_X1R5G5B5 = 24;
export const DDSFMT_A1R5G5B5 = 25;
export const DDSFMT_A4R4G4B4 = 26;
export const DDSFMT_R3G3B2 = 27;
export const DDSFMT_A8 = 28;
export const DDSFMT_A8R3G3B2 = 29;
export const DDSFMT_X4R4G4B4 = 30;
export const DDSFMT_A2B10G10R10 = 31;
export const DDSFMT_A8B8G8R8 = 32;
export const DDSFMT_X8B8G8R8 = 33;
export const DDSFMT_G16R16 = 34;
export const DDSFMT_A2R10G10B10 = 35;
export const DDSFMT_A16B16G16R16 = 36;
export const DDSFMT_P8 = 41;
export const DDSFMT_L8 = 50;
export const DDSFMT_A8L8 = 51;
export const DDSFMT_L16 = 81;
export const DDSFMT_R16F = 111;
export const DDSFMT_A16B16G16R16F = 113;
export const DDSFMT_R32F = 114;
export const DDSFMT_A32B32G32R32F = 116;

/**
 * A four-character code packed as DDS stores it (DDS_MAKEFOURCC, Tr2DdsHandler.cpp:117-119).
 *
 * @param {string} text Four ASCII characters.
 * @returns {number} The packed value.
 */
function makeFourCC(text)
{
    return (text.charCodeAt(0) | (text.charCodeAt(1) << 8) | (text.charCodeAt(2) << 16) | (text.charCodeAt(3) << 24)) >>> 0;
}

/** The fourCC codes FindDdsFormat names (Tr2DdsHandler.cpp:56-64). */
export const FOURCC_DXT1 = makeFourCC("DXT1");
export const FOURCC_DXT2 = makeFourCC("DXT2");
export const FOURCC_DXT3 = makeFourCC("DXT3");
export const FOURCC_DXT4 = makeFourCC("DXT4");
export const FOURCC_DXT5 = makeFourCC("DXT5");
export const FOURCC_DX10 = makeFourCC("DX10");
export const FOURCC_ATI1 = makeFourCC("ATI1");
export const FOURCC_ATI2 = makeFourCC("ATI2");

// DDS_PIXELFORMAT flags FindDdsFormat tests (Tr2DdsHandler.cpp:15-16).
const DDS_FOURCC = 0x4;
const DDS_INDEXED = 0x20;

/**
 * One row of the uncompressed DDS table: the D3DFORMAT code, bits per pixel, channel masks, the numeric fourCC a
 * float format is stored under (0 for a mask format), and the PixelFormat it stands for.
 *
 * Carbon: FormatDescriptor (imageio/Tr2DdsHandler.cpp:104-115)
 *
 * @typedef {object} FormatDescriptor
 * @property {number} format D3DFORMAT code (`DDSFMT_*`).
 * @property {number} bitcount Bits per pixel.
 * @property {number} rmask Red mask.
 * @property {number} gmask Green mask.
 * @property {number} bmask Blue mask.
 * @property {number} amask Alpha mask.
 * @property {number} fourCC Numeric fourCC, or 0.
 * @property {number} pixelFormat The `PixelFormat` value.
 */

/**
 * @param {number} format D3DFORMAT code.
 * @param {number} bitcount Bits per pixel.
 * @param {number} rmask Red mask.
 * @param {number} gmask Green mask.
 * @param {number} bmask Blue mask.
 * @param {number} amask Alpha mask.
 * @param {number} fourCC Numeric fourCC, or 0.
 * @param {number} pixelFormat The `PixelFormat` value.
 * @returns {FormatDescriptor} The row.
 */
function row(format, bitcount, rmask, gmask, bmask, amask, fourCC, pixelFormat)
{
    return { format, bitcount, rmask, gmask, bmask, amask, fourCC, pixelFormat };
}

/**
 * The uncompressed DDS formats, in Carbon's order; a search takes the first match. Carbon ends the table with a
 * DDSFMT_UNKNOWN row that stops its loops; here the array's length does.
 *
 * Carbon: s_ddsFormats (imageio/Tr2DdsHandler.cpp:190-222)
 *
 * @type {FormatDescriptor[]}
 */
export const s_ddsFormats = [
    row(DDSFMT_R8G8B8, 24, 0xFF0000, 0xFF00, 0xFF, 0, 0, P.PIXEL_FORMAT_B8G8R8X8_UNORM),
    row(DDSFMT_A8R8G8B8, 32, 0xFF0000, 0xFF00, 0xFF, 0xFF000000, 0, P.PIXEL_FORMAT_B8G8R8A8_UNORM),
    row(DDSFMT_X8R8G8B8, 32, 0xFF0000, 0xFF00, 0xFF, 0, 0, P.PIXEL_FORMAT_B8G8R8X8_UNORM),
    row(DDSFMT_R5G6B5, 16, 0xF800, 0x7E0, 0x1F, 0, 0, P.PIXEL_FORMAT_B5G6R5_UNORM),
    row(DDSFMT_X1R5G5B5, 16, 0x7C00, 0x3E0, 0x1F, 0, 0, P.PIXEL_FORMAT_B5G5R5A1_UNORM),
    row(DDSFMT_A1R5G5B5, 16, 0x7C00, 0x3E0, 0x1F, 0x8000, 0, P.PIXEL_FORMAT_B5G5R5A1_UNORM),
    row(DDSFMT_A4R4G4B4, 16, 0xF00, 0xF0, 0xF, 0xF000, 0, P.PIXEL_FORMAT_UNKNOWN),
    row(DDSFMT_R3G3B2, 8, 0xE0, 0x1C, 0x3, 0, 0, P.PIXEL_FORMAT_UNKNOWN),
    row(DDSFMT_A8, 8, 0, 0, 0, 0xff, 0, P.PIXEL_FORMAT_A8_UNORM),
    row(DDSFMT_A8R3G3B2, 16, 0xE0, 0x1C, 0x3, 0xFF00, 0, P.PIXEL_FORMAT_UNKNOWN),
    row(DDSFMT_X4R4G4B4, 16, 0xF00, 0xF0, 0xF, 0, 0, P.PIXEL_FORMAT_UNKNOWN),
    row(DDSFMT_A2B10G10R10, 32, 0x3FF, 0xFFC00, 0x3FF00000, 0xC0000000, 0, P.PIXEL_FORMAT_R10G10B10A2_UNORM),
    row(DDSFMT_A8B8G8R8, 32, 0xFF, 0xFF00, 0xFF0000, 0xFF000000, 0, P.PIXEL_FORMAT_R8G8B8A8_UNORM),
    row(DDSFMT_X8B8G8R8, 32, 0xFF, 0xFF00, 0xFF0000, 0, 0, P.PIXEL_FORMAT_R8G8B8A8_UNORM),
    row(DDSFMT_G16R16, 32, 0xFFFF, 0xFFFF0000, 0, 0, 0, P.PIXEL_FORMAT_R16G16_UNORM),
    row(DDSFMT_A2R10G10B10, 32, 0x3FF00000, 0xFFC00, 0x3FF, 0xC0000000, 0, P.PIXEL_FORMAT_UNKNOWN),

    row(DDSFMT_L8, 8, 0xff, 0, 0, 0, 0, P.PIXEL_FORMAT_R8_UNORM),
    // Fix (Tr2DdsHandler.cpp:210, :549-559, :387-424; Carbon known defect CE-493). Carbon writes R16_UNORM as its L16 row
    // with red mask 0xff and its reader refuses L16. We write red mask 0xffff, the standard L16 header.
    row(DDSFMT_L16, 16, 0xffff, 0, 0, 0, 0, P.PIXEL_FORMAT_R16_UNORM),

    row(DDSFMT_P8, 8, 0, 0, 0, 0, 0, P.PIXEL_FORMAT_UNKNOWN),
    row(DDSFMT_A8L8, 16, 0xff, 0, 0, 0xff00, 0, P.PIXEL_FORMAT_R8G8_UNORM),

    row(DDSFMT_R32F, 32, 0, 0, 0, 0, 114, P.PIXEL_FORMAT_R32_FLOAT),
    row(DDSFMT_R16F, 16, 0, 0, 0, 0, 111, P.PIXEL_FORMAT_R16_FLOAT),
    row(DDSFMT_A16B16G16R16, 64, 0, 0, 0, 0, 36, P.PIXEL_FORMAT_R16G16B16A16_UNORM),
    row(DDSFMT_A16B16G16R16F, 64, 0, 0, 0, 0, 113, P.PIXEL_FORMAT_R16G16B16A16_FLOAT),
    row(DDSFMT_A32B32G32R32F, 128, 0, 0, 0, 0, 116, P.PIXEL_FORMAT_R32G32B32A32_FLOAT)
];

/**
 * The DDS formats the reader accepts; any other is HEADER_NOT_SUPPORTED. R8G8B8 is converted to 32 bits as it loads.
 *
 * Carbon: s_supportedFormats, filled by CacheSupportedFormats (imageio/Tr2DdsHandler.cpp:232-264)
 *
 * Fix (Tr2DdsHandler.cpp:210, :549-559, :387-424; Carbon known defect CE-493). Carbon's set lacks L16, so its reader
 * refuses the R16_UNORM file its writer makes; L16 is accepted here, read as R16_UNORM.
 *
 * @type {Set<number>}
 */
export const s_supportedFormats = new Set([
    FOURCC_DXT1, FOURCC_DXT2, FOURCC_DXT3, FOURCC_DXT4, FOURCC_DXT5, FOURCC_DX10, FOURCC_ATI1, FOURCC_ATI2,
    DDSFMT_X8R8G8B8, DDSFMT_A8R8G8B8, DDSFMT_A8B8G8R8, DDSFMT_R5G6B5, DDSFMT_X1R5G5B5, DDSFMT_A1R5G5B5, DDSFMT_A4R4G4B4,
    DDSFMT_A8, DDSFMT_A8L8, DDSFMT_L8, DDSFMT_G16R16, DDSFMT_A16B16G16R16, DDSFMT_A16B16G16R16F, DDSFMT_A32B32G32R32F,
    DDSFMT_R32F, DDSFMT_R16F,
    DDSFMT_R8G8B8,
    DDSFMT_L16
]);

/**
 * A legacy DDS pixel format's code and PixelFormat: the block-compressed fourCCs and DX10 by name, an indexed format
 * as P8, otherwise the first `s_ddsFormats` row whose fourCC matches, or, without a fourCC, whose bit count and four
 * masks match; 0 and PIXEL_FORMAT_UNKNOWN when none does.
 *
 * Carbon: FindDdsFormat (imageio/Tr2DdsHandler.cpp:355-404)
 *
 * @param {number} flags DDS_PIXELFORMAT dwFlags.
 * @param {number} fourCC DDS_PIXELFORMAT dwFourCC.
 * @param {number} bitcount DDS_PIXELFORMAT dwRGBBitCount.
 * @param {number} rmask Red mask.
 * @param {number} gmask Green mask.
 * @param {number} bmask Blue mask.
 * @param {number} amask Alpha mask.
 * @param {number} dx10PixelFormat The DX10 header's format, for a DX10 fourCC.
 * @returns {{format: number, pixelFormat: number}} The DDS format code and its PixelFormat.
 */
export function findDdsFormat(flags, fourCC, bitcount, rmask, gmask, bmask, amask, dx10PixelFormat)
{
    if (flags & DDS_FOURCC)
    {
        if (fourCC === FOURCC_DXT1) return { format: fourCC, pixelFormat: P.PIXEL_FORMAT_BC1_UNORM };
        if (fourCC === FOURCC_DXT2 || fourCC === FOURCC_DXT3) return { format: fourCC, pixelFormat: P.PIXEL_FORMAT_BC2_UNORM };
        if (fourCC === FOURCC_DXT4 || fourCC === FOURCC_DXT5) return { format: fourCC, pixelFormat: P.PIXEL_FORMAT_BC3_UNORM };
        if (fourCC === FOURCC_ATI1) return { format: fourCC, pixelFormat: P.PIXEL_FORMAT_BC4_UNORM };
        if (fourCC === FOURCC_ATI2) return { format: fourCC, pixelFormat: P.PIXEL_FORMAT_BC5_UNORM };
        if (fourCC === FOURCC_DX10) return { format: fourCC, pixelFormat: dx10PixelFormat };
    }
    else if (flags & DDS_INDEXED) return { format: DDSFMT_P8, pixelFormat: P.PIXEL_FORMAT_UNKNOWN };

    for (let i = 0; i < s_ddsFormats.length; i++)
    {
        const row = s_ddsFormats[i];
        if ((fourCC && row.fourCC === fourCC) || (!fourCC && row.bitcount === bitcount && row.rmask === rmask
            && row.gmask === gmask && row.bmask === bmask && row.amask === amask)) return { format: row.format, pixelFormat: row.pixelFormat };
    }
    return { format: 0, pixelFormat: P.PIXEL_FORMAT_UNKNOWN };
}
