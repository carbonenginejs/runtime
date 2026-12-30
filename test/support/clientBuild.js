import builds from "@carbonenginejs/runtime/client-builds.json" with { type: "json" };

/**
 * Returns the runtime's target client build for a test.
 * @param {string} [target="eve"] Game target.
 * @returns {string|null} Exact client build, or null for an untargeted client.
 */
export function clientBuild(target = "eve")
{
    if (!Object.hasOwn(builds, target)) throw new RangeError("No pinned client build for " + target);
    return builds[target];
}
