import { asUint8Array } from "../../../format/bytes.js";

/** The only `.shp` version Carbon reads (Tr2SHProbeRes::s_versionNumber, Tr2SHProbeRes.cpp:6 at trinity 848a0e725~1). */
export const SHP_VERSION = 2;

/**
 * One probe set of a `.shp` file.
 *
 * @typedef {object} CjsShpProbeSet
 * @property {number} resolutionX Probes along x.
 * @property {number} resolutionY Probes along y.
 * @property {number} resolutionZ Probes along z.
 * @property {Float32Array} transform The 16 floats of the matrix that maps a point into the unit cube about the origin
 *   the set covers, as Carbon's row-major Matrix holds them.
 * @property {Float32Array} shData The set's SH matrices, 16 floats each, from its first to the end of the file: three per
 *   probe (red, green, blue), x fastest, then y, then z.
 */

/**
 * A `.shp` file's probe sets.
 *
 * @typedef {object} CjsShpFile
 * @property {number} version The file's version, always `SHP_VERSION`.
 * @property {number} byteLength The file's size in bytes.
 * @property {CjsShpProbeSet[]} sets The probe sets.
 */

/**
 * Reads an Incarna interior cell's `.shp` SH probe file, as Carbon's Tr2SHProbeRes::DoLoad parses it
 * (Tr2SHProbeRes.cpp:22-53 at trinity 848a0e725~1): the version, the set count, then each set's x, y and z
 * resolutions, its transform and its SH matrices. The sets' arrays are views into a copy of the file, as Carbon copies
 * it and points into the copy (Tr2SHProbeRes.cpp:39-46).
 *
 * @param {ArrayBuffer|ArrayBufferView} input The file's bytes.
 * @returns {CjsShpFile|null} The file, or null for one Carbon refuses: shorter than its header, or of another version.
 */
export function readShp(input)
{
    const source = asUint8Array(input);
    if (source.byteLength < 8) return null;
    const header = new DataView(source.buffer, source.byteOffset, source.byteLength);

    // Quirk (Tr2SHProbeRes.cpp:34-37 at trinity 848a0e725~1; Carbon known defect CE-390): only version 2 is read, so
    // the two shipped _defaultcell files, version 20110118, are refused. That version is the earlier Enlighten layout,
    // whose reader (Enlighten::ReadRadProbeSetCore, a middleware library) Carbon removed in trinity 95425f5f8.
    const version = header.getUint32(0, true);
    if (version !== SHP_VERSION) return null;

    const bytes = source.slice(); // alloc: the copy the sets' views point into, as Carbon copies the file
    const view = new DataView(bytes.buffer);
    const count = view.getUint32(4, true);
    const sets = [];
    let offset = 8;
    for (let i = 0; i < count; ++i)
    {
        const resolutionX = view.getUint32(offset, true), resolutionY = view.getUint32(offset + 4, true), resolutionZ = view.getUint32(offset + 8, true);
        sets.push({
            resolutionX,
            resolutionY,
            resolutionZ,
            transform: new Float32Array(bytes.buffer, offset + 12, 16), // alloc: a view of the decoded set the reader returns
            shData: new Float32Array(bytes.buffer, offset + 76, (bytes.byteLength - offset - 76) >> 2) // alloc: a view of the decoded set the reader returns
        });
        // Fix (Tr2SHProbeRes.cpp:48 at trinity 848a0e725~1; Carbon known defect CE-389): Carbon, which has since removed
        // the class, looks for the next set one matrix per probe on, where each probe holds three
        // (Tr2InteriorCell::GetSHProbe), so it reads a second set from inside the first. The step here is three matrices.
        offset += 76 + resolutionX * resolutionY * resolutionZ * 3 * 64;
    }
    return { version, byteLength: bytes.byteLength, sets };
}
