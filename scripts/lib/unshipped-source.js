// Directories under src that are never built or shipped, and that the source lints do not walk.
//
// src/character/carbon-donor holds Carbon classes ported side by side with ours, for comparison. It is
// git-ignored, nothing imports it, and it follows Carbon's source rather than this package's rules, so the
// lints and the build skip any directory of that name.
//
// `library-next` is a parked character-library replacement, compiled separately for its own checks.
// It is not part of the package until its explicit promotion. Shared source walkers leave it alone.
//
// A `dropped` directory is quarantine: a class kept with the reason it was dropped, never imported, exported or
// registered (port-carbon-to-js, Dropped). Every lint, audit, proof and build skips it. The one exception is the
// generator guard (carbon-source-index.js, trinity/generated-ownership.js), which reads dropped identities so a
// generator never recreates a class that was dropped on purpose; it walks with DONOR_SOURCE_DIRS.
//
// A `references` directory holds faithful Carbon ports the library deliberately does not call: the authority our own
// single mechanism is checked against (for example Carbon's member iterators against ClassInfo.GetEntries). It is
// never built or shipped, and nothing in the library imports it; only tests do, as parity oracles. Unlike `dropped`,
// it is live code: the tests that import it run it.
//
// src/character/incarna is a local reference archive of Incarna classes and their old tests. It is git-ignored,
// nothing imports it, and it is never built or shipped, so the source walkers skip any directory of that name.

/** Directory names the generator guard does not enter: it must still see dropped identities. */
export const DONOR_SOURCE_DIRS = new Set([ "carbon-donor" ]);

// "library-next" is an untracked tree; remove it here when it is promoted into tracked source.
/** Directory names the source walkers do not enter. */
export const UNSHIPPED_SOURCE_DIRS = new Set([ ...DONOR_SOURCE_DIRS, "dropped", "incarna", "library-next", "references" ]);

/**
 * Whether a source path lies inside an unshipped directory.
 *
 * @param {string} file A path, with either separator.
 * @returns {boolean} True when any directory on the path is unshipped.
 */
export function isUnshippedSource(file)
{
    return file.split(/[\\/]/u).some(part => UNSHIPPED_SOURCE_DIRS.has(part));
}
