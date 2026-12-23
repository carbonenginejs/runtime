/**
 * Optional browser obstruction/occlusion response, selected by
 * `wwiseObstructionOcclusion: "approximate-web-audio"`.
 *
 * CarbonEngineJS extension; Carbon has no equivalent. Carbon delegates the
 * audible law to Wwise and ships no portable curve, so this fixed law is not
 * authored or Wwise-equivalent. Obstruction and occlusion combine as
 * `1 - (1 - obstruction) * (1 - occlusion)`; the combined blockage drives a
 * logarithmic low-pass from min(20 kHz, Nyquist) down to 600 Hz and a
 * 0 to -18 dB attenuation, smoothed with a 5 ms time constant. The stage
 * applies to every emitter route.
 */

const OBSTRUCTION_OCCLUSION_MODES = new Set([
    "strict",
    "approximate-web-audio",
]);
const MINIMUM_CUTOFF_HZ = 600;
const CLEAR_CUTOFF_HZ = 20000;
const MAXIMUM_ATTENUATION_DB = -18;
const PARAMETER_TIME_CONSTANT_SECONDS = 0.005;

/**
 * Validates the host-selected obstruction/occlusion realization policy.
 *
 * @param {string|null} [value="strict"] `strict` or `approximate-web-audio`; null means `strict`, anything else throws a TypeError.
 * @returns {string} The mode.
 */
export function normalizeWwiseObstructionOcclusionMode(value = "strict")
{
    const mode = String(value ?? "strict");

    if (!OBSTRUCTION_OCCLUSION_MODES.has(mode))
    {
        throw new TypeError(
            `Unsupported Wwise obstruction/occlusion realization mode: ${mode}`,
        );
    }
    return mode;
}

/**
 * Creates one optional browser approximation stage before a destination.
 *
 * The stage is a low-pass filter at the clear cutoff into a unity gain,
 * connected to `destination`.
 *
 * @param {BaseAudioContext} context Audio context that creates the nodes.
 * @param {AudioNode} destination Node the stage output feeds.
 * @param {string} mode Realization mode; only `approximate-web-audio` builds a stage.
 * @returns {{input: BiquadFilterNode, output: GainNode, nodes: Array<AudioNode>}|null} The stage, or null in any other mode.
 */
export function createWwiseObstructionOcclusionStage(
    context,
    destination,
    mode,
)
{
    if (mode !== "approximate-web-audio")
    {
        return null;
    }
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    filter.type = "lowpass";
    SetParam(filter.frequency, GetClearCutoffHz(context));
    SetParam(filter.Q, 0.707);
    SetParam(gain.gain, 1);
    filter.connect(gain);
    gain.connect(destination);
    return {
        input: filter,
        output: gain,
        nodes: [ filter, gain ],
    };
}

/**
 * Applies the explicit monotonic browser approximation to one stage.
 *
 * Smooths the stage's cutoff and gain toward the values for the combined
 * blockage.
 *
 * @param {{input: BiquadFilterNode, output: GainNode}|null} stage Stage to drive; nothing is done without one.
 * @param {number} obstruction Obstruction, clamped to 0..1.
 * @param {number} occlusion Occlusion, clamped to 0..1.
 * @param {BaseAudioContext} context Audio context whose current time starts the ramps.
 */
export function applyWwiseObstructionOcclusionStage(
    stage,
    obstruction,
    occlusion,
    context,
)
{
    if (!stage) return;
    const direct = ClampUnit(obstruction);
    const environmental = ClampUnit(occlusion);
    const blockage = 1 - (1 - direct) * (1 - environmental);
    const clearCutoffHz = GetClearCutoffHz(context);
    const cutoffHz = clearCutoffHz
        * (MINIMUM_CUTOFF_HZ / clearCutoffHz) ** blockage;
    const gain = 10 ** (MAXIMUM_ATTENUATION_DB * blockage / 20);

    SmoothParam(stage.input.frequency, cutoffHz, context);
    SmoothParam(stage.output.gain, gain, context);
}

/**
 * Disconnects every node owned by one optional approximation stage.
 *
 * @param {{nodes: Array<AudioNode>}|null} stage Stage to disconnect; null does nothing.
 */
export function disconnectWwiseObstructionOcclusionStage(stage)
{
    if (stage === null) return;
    for (const node of stage.nodes)
    {
        node.disconnect();
    }
}

function ClampUnit(value)
{
    const number = Number(value);

    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 0;
}

function GetClearCutoffHz(context)
{
    const nyquistHz = Number(context.sampleRate) / 2;

    return Number.isFinite(nyquistHz) && nyquistHz > MINIMUM_CUTOFF_HZ
        ? Math.min(CLEAR_CUTOFF_HZ, nyquistHz)
        : CLEAR_CUTOFF_HZ;
}

function SetParam(parameter, value)
{
    if (parameter) parameter.value = value;
}

function SmoothParam(parameter, value, context)
{
    if (!parameter) return;
    parameter.setTargetAtTime(
        value,
        context.currentTime,
        PARAMETER_TIME_CONSTANT_SECONDS,
    );
}
