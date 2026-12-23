// Source: trinity/shadercompiler/EffectData.h:366-458

import { Vector4 } from "./Vector4.js";

const ORDER = [
    "comparison", "minFilter", "magFilter", "mipFilter", "addressU", "addressV", "addressW", "mipLODBias", "maxAnisotropy",
    "comparisonFunc"
];

/**
 * A stage's sampler state: Carbon's `Sampler`. Its register is its key in
 * `StageData.samplers`. Filters are D3D9-style (`D3DTEXF_*`), addresses and
 * comparisons D3D11 values; `filter` and `srgbTexture` are not saved.
 */
export class Sampler
{
    /** Stable name independent of minification; no registry is required. */
    static className = "Sampler";

    /** name (StringReference) */
    name = "";

    /** filter (uint8_t), which Carbon does not save */
    filter = 0;

    /** comparison (uint8_t) */
    comparison = 0;

    /** minFilter (uint8_t) */
    minFilter = 0;

    /** magFilter (uint8_t) */
    magFilter = 0;

    /** mipFilter (uint8_t) */
    mipFilter = 0;

    /** addressU (uint8_t) */
    addressU = 0;

    /** addressV (uint8_t) */
    addressV = 0;

    /** addressW (uint8_t) */
    addressW = 0;

    /** mipLODBias (float) */
    mipLODBias = 0;

    /** maxAnisotropy (uint8_t) */
    maxAnisotropy = 0;

    /** comparisonFunc (uint8_t) */
    comparisonFunc = 0;

    /** borderColor (Vector4) */
    borderColor = new Vector4();

    /** minLOD (float) */
    minLOD = 0;

    /** maxLOD (float) */
    maxLOD = 0;

    /** srgbTexture (uint8_t), which Carbon does not save */
    srgbTexture = 0;

    /** isDynamic (uint8_t) */
    isDynamic = 0;

    /**
     * Carbon's `operator==`, which ignores `name`, `filter` and `srgbTexture`.
     *
     * @param {Sampler} sampler The sampler to compare with.
     * @returns {boolean} Whether the saved state matches.
     * @renamed operator==
     */
    Equals(sampler)
    {
        return ORDER.every(field => this[field] === sampler[field]) &&
            this.borderColor.x === sampler.borderColor.x && this.borderColor.y === sampler.borderColor.y &&
            this.borderColor.z === sampler.borderColor.z && this.borderColor.w === sampler.borderColor.w &&
            this.minLOD === sampler.minLOD && this.maxLOD === sampler.maxLOD && this.isDynamic === sampler.isDynamic;
    }

    /**
     * Carbon's `operator<`: field by field in declaration order.
     *
     * @param {Sampler} sampler The sampler to compare with.
     * @returns {boolean} Whether this sampler orders first.
     * @renamed operator<
     */
    Less(sampler)
    {
        const values = s => [...ORDER.map(field => s[field]), s.borderColor.x, s.borderColor.y, s.borderColor.z, s.borderColor.w, s.minLOD, s.maxLOD, s.isDynamic];
        const mine = values(this);
        const theirs = values(sampler);
        for (let i = 0; i < mine.length; ++i)
        {
            if (mine[i] < theirs[i])
            {
                return true;
            }
            if (mine[i] > theirs[i])
            {
                return false;
            }
        }
        return false;
    }
}
