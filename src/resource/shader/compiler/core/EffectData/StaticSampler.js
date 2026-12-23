// Source: trinity/shadercompiler/EffectData.h:510-568

const FIELDS = [
    "registerIndex", "registerSpace", "comparison", "minFilter", "magFilter", "mipFilter", "addressU", "addressV", "addressW",
    "mipLODBias", "maxAnisotropy", "comparisonFunc", "borderColor", "minLOD", "maxLOD"
];

/**
 * A sampler baked into the root signature: Carbon's `StaticSampler`.
 * `borderColor` is a code: 0 transparent black, 1 opaque black, 2 opaque
 * white (see `ConvertToStaticSampler`).
 */
export class StaticSampler
{
    /** Stable name independent of minification; no registry is required. */
    static className = "StaticSampler";

    /** registerIndex (uint32_t) */
    registerIndex = 0;

    /** registerSpace (uint8_t) */
    registerSpace = 0;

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

    /** borderColor (uint8_t) */
    borderColor = 0;

    /** minLOD (float) */
    minLOD = 0;

    /** maxLOD (float) */
    maxLOD = 0;

    /**
     * Carbon's `operator==`.
     *
     * @param {StaticSampler} sampler The sampler to compare with.
     * @returns {boolean} Whether every field matches.
     * @renamed operator==
     */
    Equals(sampler)
    {
        return FIELDS.every(field => this[field] === sampler[field]);
    }
}
