import { normalizeResourcePath } from "#utils/path";

// Where an authored effect path resolves to, decided once, here.
//
// An engine must not care about effect paths. Carbon puts the substitution in
// Tr2Effect rather than in a backend, and the value it substitutes comes from
// Tr2PlatformInfo - the backend is never asked. Ours had drifted: the former
// `engine-webgpu` donor exported a rewriter carrying a hardcoded
// `/effect.webgpu/` default and its
// own quality table, which is the engine deciding its own configuration. It
// never called that rewriter itself; it only re-exported it. So this is the
// policy moving to the package that owns configuration, not a reimplementation.
//
// What an engine owes instead is the other half of the same rule: when it is
// handed something it cannot load, it fails LOUDLY rather than guessing or
// silently rendering nothing. Path policy in, hard failure out.
//
// STANDALONE. A caller composing without CjsLibrary passes `platformName` by
// hand and gets the same answer, and this module imports nothing but path
// normalization, so the cycle with Tr2PlatformInfo cannot form.
//
// It is a file of its own, not part of Tr2Effect where Carbon substitutes,
// because effect shorthand has to become a real file path OUTSIDE Trinity too:
// the tools, the resource layer and the host all resolve the same paths. This
// module is the one place that keeps that mapping, so every caller gets the
// same answer. The VALUES it substitutes - platform name and quality tier -
// are still configuration, still owned by core's `Tr2PlatformInfo`, and still
// passed in. An engine is handed a resolved path and is never asked which one
// it wants.


/**
 * Quality tokens to Carbon's compiled shader suffix.
 *
 * The tier names are the organization's shader-tier policy and are NOT
 * self-evident from the suffixes: `.sm_depth` is HIGH, `.sm_hi` is MEDIUM and
 * `.sm_lo` is LOW. `.sm_depth` does not mean a depth-only shader - it is the
 * top tier, and it is the variant that carries the local lights. Reading it as
 * "depth" is the mistake that makes a texture-budget measurement describe the
 * wrong thing.
 */
export const ShaderModelSuffixes = {
    low: "sm_lo",
    lo: "sm_lo",
    medium: "sm_hi",
    med: "sm_hi",
    hi: "sm_hi",
    high: "sm_depth",
    depth: "sm_depth",
    sm_lo: "sm_lo",
    sm_hi: "sm_hi",
    sm_depth: "sm_depth"
};


/**
 * Lowercases and slash-normalizes a resource path for routing.
 *
 * @param {string} path The resource path.
 * @returns {string} The normalized path.
 */
export function NormalizeResourcePath(path)
{
    return normalizeResourcePath(path);
}


/**
 * The compiled suffix for a quality token, throwing on one it cannot map.
 *
 * @param {string} [quality] The quality token.
 * @returns {string} The compiled suffix, such as sm_hi.
 */
export function ShaderModelSuffix(quality = "high")
{
    const normalized = NormalizeResourcePath(quality);
    const suffix = ShaderModelSuffixes[normalized];

    if (!suffix)
    {
        throw new RangeError(`runtime/core: unknown shader quality ${JSON.stringify(quality)}`);
    }

    return suffix;
}


/**
 * Effect trees whose containers carry a per-pass backend block.
 *
 * Ours are translated: the block records what translation decided - which
 * resources became data textures, which detail maps merged into which array
 * layer, whether local lights were packed - none of which is derivable from the
 * shader. Carbon's own trees (`dx11`, `dx12`, `metal`) carry stock bodies with
 * no block.
 */
export const TranslatedEffectPlatforms = [ "webgl", "webgl2", "webgpu" ];


/**
 * The platform tree a resolved effect path names, or null when it names none.
 *
 * This is the inverse of `ResolveEffectPath`: `Tr2EffectRes` reads it to decide
 * whether a container is translated into the committed backend or loads as
 * stored. Two layouts name a platform: Carbon's `effect.<platform>/`, and the
 * Incarna-era `shaders/compiled/<platform>/` that holds `.fxt` containers
 * (see `Tr2EffectRes.extensions and Tr2EffectRes.additionalExtensions`).
 *
 * @param {string} path Resource path.
 * @returns {string|null} Platform name such as `webgpu`, or null.
 */
export function EffectPlatformFromPath(path)
{
    const normalized = NormalizeResourcePath(path);

    if (!normalized) return null;

    const match = /\/effect\.([a-z0-9_]+)\//iu.exec(normalized)
        ?? /\/shaders\/compiled\/([a-z0-9_]+)\//iu.exec(normalized);

    return match ? match[1].toLowerCase() : null;
}


/**
 * Whether the container at this path carries a per-pass backend block.
 *
 * Null when the path names no effect tree, which is the reader's cue to detect
 * for itself: tooling, caches and inspection legitimately arrive without a
 * path, and guessing on their behalf would be worse than probing.
 *
 * @param {string} path Resource path.
 * @returns {boolean|null} Whether to expect the block, or null when unknown.
 */
export function EffectCarriesBackendBlock(path)
{
    const platform = EffectPlatformFromPath(path);

    return platform === null ? null : TranslatedEffectPlatforms.includes(platform);
}


/**
 * Resolves an authored `/effect/*.fx` path to the compiled path a backend
 * loads, substituting the platform name exactly as Carbon does.
 *
 * Substitution touches `/effect/` alone, so a path that already names a tree -
 * `/effect.webgpu/`, or one of CCP's own trees while testing - passes through
 * untouched. That is what lets a qualified path override the configured
 * default without a second mechanism.
 *
 * Always resolves, as Carbon's does: its platform name is a compile-time
 * constant in every build (`TRINITY_PLATFORM_NAME`), so an authored path never
 * lacks one. With no `options.platformName` the installed name is used, which
 * is Carbon's stub build's name until a backend is configured.
 *
 * @param {string} path Authored or compiled effect path.
 * @param {{ platformName?: string, shaderModel?: string }} [options] Overrides for the installed defaults.
 * @returns {string} The compiled path.
 */
export function ResolveEffectPath(path, options = {})
{
    const normalized = NormalizeResourcePath(path);

    if (!normalized) return normalized;
    if (!normalized.endsWith(".fx")) return normalized;

    const base = normalized.slice(0, -3);
    const suffix = ShaderModelSuffix(options.shaderModel ?? "high");

    if (!base.includes("/effect/")) return `${base}.${suffix}`;

    const platformName = options.platformName || defaults.platformName;

    return `${base.replace("/effect/", `/effect.${platformName}/`)}.${suffix}`;
}

// The values Carbon reads from globals when it substitutes: the platform name
// (`TRINITY_PLATFORM_NAME`) and the quality tier (`Tr2Renderer::GetShaderModel`).
// `Tr2Effect` needs them at the moment it converts a path, and it cannot reach
// core to ask, so they are installed here by whoever owns configuration and
// read at call time. Same shape as the global variable store, and the same
// reason: an installer that swaps them must be seen by effects already built.
//
// Until configuration installs one, the platform name is Carbon's stub build's,
// "dx11" (trinityal/include/TrinityALForward.h:64-68, "to use the dx11 platform
// specific res files as our own"), so an authored path always resolves, headless
// included. The quality default is ours: "high" is sm_depth, where Carbon's
// renderer starts at TR2SM_3_0_HI, sm_hi (Tr2Renderer.cpp:34).
const CARBON_STUB_PLATFORM_NAME = "dx11";
let defaults = { platformName: CARBON_STUB_PLATFORM_NAME, shaderModel: "high" };


/**
 * Installs the platform name and quality tier path conversion substitutes.
 *
 * Configuration owns these. Passing null, or no platform name, returns to
 * Carbon's stub build's name.
 *
 * @param {object|null} values `{ platformName, shaderModel }`.
 * @returns {void}
 */
export function SetEffectPathDefaults(values = null)
{
    const { platformName, shaderModel } = values === null ? {} : values;
    defaults = {
        platformName: platformName || CARBON_STUB_PLATFORM_NAME,
        shaderModel: shaderModel ?? "high"
    };
}


/**
 * The installed platform name and quality tier.
 *
 * @returns {object} `{ platformName, shaderModel }`.
 */
export function GetEffectPathDefaults()
{
    return { ...defaults };
}
