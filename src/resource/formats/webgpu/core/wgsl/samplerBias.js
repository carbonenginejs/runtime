/**
 * A sampler's MipLODBias, carried into the WGSL sample.
 *
 * D3D adds the sampler's MipLODBias to every level it computes or is given,
 * before the MinLOD/MaxLOD clamp: `biasedLOD = output.LOD + MipLODBias`, then
 * sample_b's own bias (D3D11.3 functional spec, section 7.18.11). Carbon
 * authors it in the sampler state it stores with the effect
 * (`Tr2SamplerDescription::mipLODBias`). A `GPUSamplerDescriptor` has no LOD
 * bias, so the sampler alone drops it: shipped decals (-0.75), armor impacts
 * (+2.25) and warp tunnels (+3) then sample the wrong mips. The emitter adds
 * it at the sample instead: `sample` becomes `textureSampleBias`, sample_b
 * and sample_l add it to their bias and level, and sample_d scales both
 * gradients by 2^bias, which moves the computed level by the bias.
 *
 * The bias is the authored one, written into the shader as a constant. Only a
 * dynamic sampler can be overridden (`Tr2Effect::RebuildSamplerOverrides`,
 * Tr2Effect.cpp:626-629), and no dynamic sampler in the shipped .sm_depth
 * effects authors one, so an override's lodBias is not carried. A comparison
 * or depth-read sample with a bias is refused, as WGSL's comparison samples
 * take level 0 only.
 */

/**
 * The program with its samplers' non-zero authored biases, keyed by sampler
 * register as `withEmulatedAddressing` keys its modes; the program itself when
 * no sampler has one.
 *
 * @param {object} program CJS shader IR.
 * @param {object[]} semanticBindings The stage's effect-description bindings.
 * @returns {object} The program, or a copy with `samplerBias`.
 */
export function withSamplerBias(program, semanticBindings)
{
    const samplerBias = {};
    let biased = false;

    for (const binding of semanticBindings || [])
    {
        if (binding.kind !== "sampler" || !binding.carbon || (binding.registerSpace ?? 0) !== 0) continue;
        const bias = binding.carbon.sampler.mipLODBias;
        if (bias === 0) continue;
        samplerBias[binding.registerIndex] = bias;
        biased = true;
    }

    return biased ? { ...program, samplerBias } : program;
}

/**
 * The authored MipLODBias of the sampler at a register, 0 for none.
 *
 * @param {object} program CJS shader IR, after `withSamplerBias`.
 * @param {number} registerIndex The sampler register.
 * @returns {number} The bias.
 */
export function SamplerBias(program, registerIndex)
{
    const biases = program.samplerBias ?? null;
    return biases === null ? 0 : biases[registerIndex] ?? 0;
}

/**
 * A bias as a WGSL float literal.
 *
 * @param {number} bias The bias.
 * @returns {string} The literal, `-0.75` or `3.0`.
 */
export function BiasLiteral(bias)
{
    return Number.isInteger(bias) ? bias.toFixed(1) : String(bias);
}

/**
 * A level or bias expression with the sampler's bias added.
 *
 * @param {string} expression The instruction's level or bias.
 * @param {number} bias The sampler's bias.
 * @returns {string} The expression, unchanged for 0.
 */
export function AddBias(expression, bias)
{
    return bias === 0 ? expression : `(${expression} + ${BiasLiteral(bias)})`;
}

/**
 * A gradient scaled by 2^bias, which raises the level it gives by the bias.
 *
 * @param {string} gradient The instruction's gradient.
 * @param {number} bias The sampler's bias.
 * @returns {string} The expression, unchanged for 0.
 */
export function ScaleGradient(gradient, bias)
{
    return bias === 0 ? gradient : `(${gradient} * exp2(${BiasLiteral(bias)}))`;
}
