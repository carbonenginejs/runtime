import { CjsFormat } from "../../format/CjsFormat.js";
import { readShp } from "./core/readShp.js";

/**
 * Reads an Incarna interior cell's `.shp` SH probe file into its probe sets (`readShp`), as Carbon's
 * Tr2SHProbeRes::DoLoad parses it; Tr2SHProbeRes reads its file with it.
 */
export class CjsShpFormat extends CjsFormat
{
    /**
     * Reads bytes using this instance's defaults and per-call overrides.
     *
     * @param {ArrayBuffer|ArrayBufferView} input The file's bytes.
     * @param {object} [options={}] Read options, over the instance options.
     * @returns {import("./core/readShp.js").CjsShpFile|null} The probe sets, or null for a file Carbon refuses.
     */
    Read(input, options = {})
    {
        return this.constructor.read(input, { ...this.options, ...options });
    }

    /**
     * Reads a `.shp` file's probe sets.
     *
     * @param {ArrayBuffer|ArrayBufferView} input The file's bytes.
     * @param {object} [_options={}] Read options; none apply.
     * @returns {import("./core/readShp.js").CjsShpFile|null} The probe sets, or null for a file Carbon refuses: shorter
     *   than its header, or of another version.
     */
    static read(input, _options = {})
    {
        return readShp(input);
    }

    static
    {
      CjsFormat.register(this, "CjsShpFormat");
    }

    static extensions = [ ".shp" ];

    static outputs = CjsFormat.defineOutputs({
        payload: { default: true, decoded: true }
    });
}
