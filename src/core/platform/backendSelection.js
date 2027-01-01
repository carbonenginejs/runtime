// Browser selection is ours: native d3dinfo probes linked platforms, while the
// browser library must rank supplied APIs and keep probe and device lifetimes apart.
import { Backend } from "#exposure/meta";
import { CopyConfiguration, ValidateConfiguration } from "../configurationValues.js";
import { CjsBackendPreference, ValidateBackendChoice } from "./backendOptions.js";
import { ResolveBackendConfiguration } from "./backendConfiguration.js";
import { CjsLibraryBackendWebgpu } from "../CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackendWebgl } from "../CjsLibraryBackendWebgl.js";
export { Backend } from "#exposure/meta";

/** Why a graphics candidate could not be selected. */
export const CjsBackendRejection = Object.freeze({
    UNSUPPORTED: "unsupported", UNPROVEN: "unproven", REQUIREMENTS: "requirements", NOT_REACHED: "not-reached"
});

/**
 * Selects a built-in backend without acquiring a live renderer or publishing settings.
 * `backend` names the one backend to use; `preference` lists graphics backends tried in
 * that order; with neither, the built-in order. The backends section's skipEarlyExit,
 * decisionHandler and cacheProbe steer probing. The awaited handler receives detached report/configuration containers
 * and returns {backend, configuration?}; named entries replace, never deep-merge.
 * Required native features/extensions and maximum limits are checked separately
 * from probe failure, so a handler may relax requirements using existing evidence.
 * Device and settings patches are resolved against the same evidence before realization;
 * selection controls cannot change inside the handler.
 *
 * @param {object} [options] Configuration and host inputs.
 * @param {object} [options.configuration] Standard CjsLibrary configuration.
 * @param {object|null} [options.canvas=null] Presence allows graphics selection; never probed itself.
 * @param {string[]} [options.preference] Graphics backends in the order to try.
 * @param {string} [options.backend] The one backend to use, with no fallback; GPU_FREE forces GPU-free.
 * @param {"opaque"|"premultiplied"} [options.alphaMode="opaque"] Probe and live canvas compositing.
 * @param {Function} [options.probe] Per-backend detached evidence producer; defaults to disposable probes.
 * @param {Map|null} [options.cache=null] Caller-owned session cache; clear at shutdown or device loss.
 * @returns {Promise<{report: object, configuration: object}>} Selection and unpublished configuration.
 * @throws {Error} Selection failures carry report and per-candidate reasons. Handler errors propagate unchanged.
 */
export async function SelectBackend({ configuration = {}, canvas = null, probe = ProbeBackend, cache = null, alphaMode = "opaque", preference, backend } = {})
{
    ValidateConfiguration(configuration);
    ValidateBackendChoice(preference, backend);
    let staged = CopyConfiguration(configuration);
    const options = staged.backends ?? {};
    if (!["opaque", "premultiplied"].includes(alphaMode)) throw new TypeError("Invalid canvas alphaMode.");
    const handler = options.decisionHandler ?? null;
    const gpuFree = canvas === null || backend === Backend.GPU_FREE;
    const ranked = backend === undefined ? preference ?? CjsBackendPreference
        : backend === Backend.GPU_FREE ? CjsBackendPreference : [ backend ];
    const report = { requested: backend ?? null, suggested: gpuFree ? Backend.GPU_FREE : null,
        effective: null, committed: false, candidates: [] };
    if (gpuFree) report.candidates.push({ name: Backend.GPU_FREE, probeStatus: "available", rejected: null, error: null, evidence: null });
    for (const name of ranked)
    {
        const entry = { name, probeStatus: "not-reached", rejected: CjsBackendRejection.NOT_REACHED, error: null, evidence: null };
        report.candidates.push(entry);
        if (gpuFree || (report.suggested !== null && options.skipEarlyExit !== true)) continue;
        try
        {
            let evidence = null;
            const known = options.cacheProbe !== false && cache !== null ? cache.get(probe) : undefined;
            const cached = known === undefined ? undefined : known.get(`${name}:${alphaMode}`);
            if (cached) evidence = structuredClone(cached);
            else
            {
                evidence = await probe(name, { alphaMode });
                if (options.cacheProbe !== false && cache !== null)
                {
                    if (!cache.has(probe)) cache.set(probe, new Map());
                    cache.get(probe).set(`${name}:${alphaMode}`, structuredClone(evidence));
                }
            }
            entry.evidence = structuredClone(evidence);
            entry.probeStatus = "available";
        }
        catch (error)
        {
            entry.probeStatus = error.code === "CJS_BACKEND_UNSUPPORTED" ? "unsupported" : "failed";
            entry.rejected = entry.probeStatus === "unsupported" ? CjsBackendRejection.UNSUPPORTED : CjsBackendRejection.UNPROVEN;
            entry.error = String(error.message ?? error);
            continue;
        }
        CheckRequirements(entry, staged);
        if (entry.rejected === null && report.suggested === null) report.suggested = name;
    }

    let selected = report.suggested;
    if (handler !== null)
    {
        const decision = await handler({ report: structuredClone(report), configuration: CopyConfiguration(staged) });
        if (!decision || typeof decision !== "object" || !Object.values(Backend).includes(decision.backend))
            throw DecisionError("Backend handler must return { backend, configuration? }.", report);
        selected = decision.backend;
        if (Object.hasOwn(decision, "configuration"))
        {
            const patch = decision.configuration;
            ValidateConfiguration(patch);
            if (Object.keys(patch.backends ?? {}).some(key => !["require", Backend.WEBGPU, Backend.WEBGL2].includes(key)))
                throw DecisionError("Handler cannot change selection controls after probing.", report);
            const copy = CopyConfiguration(patch);
            for (const [section, entries] of Object.entries(copy)) staged[section] = { ...staged[section], ...entries };
        }
    }

    // The handler cannot revive a failed/missing probe by relaxing requirements.
    for (const entry of report.candidates)
        if (entry.name !== Backend.GPU_FREE && entry.probeStatus === "available") CheckRequirements(entry, staged);
    if (selected === Backend.GPU_FREE)
    {
        if (!gpuFree) report.candidates.push({ name: Backend.GPU_FREE, probeStatus: "available", rejected: null, error: null, evidence: null });
    }
    else
    {
        const entry = report.candidates.find(candidate => candidate.name === selected);
        if (gpuFree || !entry || entry.probeStatus !== "available" || entry.rejected !== null)
            throw DecisionError("CjsLibrary found no backend it could select for the requested configuration.", report);
    }
    report.effective = selected;
    return { report, configuration: staged };
}

/** Re-evaluates requirements without changing the retained probe evidence. */
function CheckRequirements(entry, configuration)
{
    const { require: requirement = {} } = configuration.backends ?? {};
    const evidence = entry.evidence;
    const enabled = entry.name === Backend.WEBGPU ? evidence.enabledFeatures : evidence.enabledExtensions;
    const unavailableFeatures = (requirement.features ?? []).filter(name => !enabled.includes(name));
    const unsatisfiedLimits = Object.entries(requirement.limits ?? {}).filter(([name, value]) =>
        !Object.hasOwn(evidence.limits, name) || evidence.limits[name] < value).map(([name, requested]) => ({ name, requested, supported: evidence.limits[name] ?? null }));
    const resolved = ResolveBackendConfiguration(entry.name, evidence, configuration);
    unavailableFeatures.push(...resolved.unavailableFeatures);
    unsatisfiedLimits.push(...resolved.unsatisfiedLimits);
    entry.configuration = resolved.configuration;
    entry.requirements = { unavailableFeatures: [...new Set(unavailableFeatures)], unsatisfiedLimits };
    entry.rejected = unavailableFeatures.length || unsatisfiedLimits.length ? CjsBackendRejection.REQUIREMENTS : null;
    entry.error = entry.rejected === null ? null : "Required support is absent from the probe evidence.";
}

/** Creates an exhaustion/decision failure without throwing away candidate reasons. */
function DecisionError(message, report)
{
    const error = new Error(message);
    error.code = "CJS_LIBRARY_BACKEND_UNAVAILABLE";
    error.report = structuredClone(report);
    error.candidates = error.report.candidates;
    return error;
}

/**
 * Routes the stable default probe to the graphics owner without changing cache identity.
 * @adapted Browser APIs supply detached evidence through their own disposable probes.
 * @param {string} name Graphics backend name.
 * @param {object} options Probe inputs.
 * @param {string} options.alphaMode Canvas compositing mode.
 * @returns {Promise<object>} Detached support evidence.
 */
async function ProbeBackend(name, { alphaMode })
{
    return name === Backend.WEBGPU
        ? CjsLibraryBackendWebgpu.probe()
        : CjsLibraryBackendWebgl.probe({ alphaMode });
}
