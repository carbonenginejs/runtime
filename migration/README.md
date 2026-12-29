# History-preserving runtime migration

Source consolidation completed on 2026-08-23 from the clean donor revisions
recorded in [`sources.json`](sources.json). Each donor was imported with its
complete Git history under the manifest's temporary prefix, then the files
were moved to their final layer paths with ordinary commits.

The completed migration used these constraints, which remain mandatory for any
future donor import:

- never copy a donor tree into the destination without its Git history;
- never squash a donor subtree import;
- import in the manifest order so dependency-floor identities settle first;
- keep one person responsible for moves and import rewrites in the shared
  worktree;
- run the layer check after every source move;
- keep the package private and consumers unchanged until consumers switch to the combined package;
- retain browser-safe tools only, with Node.js and native builders remaining in
  `@carbonenginejs/tools-core`.

Temporary import prefixes are migration evidence, not package contents. The
package allow-list excludes them from npm artifacts.

## Later additions

- 2026-10-08: tools-shader (the shader compiler port) was copied in without its
  Git history: it was days old, never pushed, and its history was not worth
  importing. Its last revision before the copy was tools-shader `8e4e524`.
- 2026-12-29: `src/resource`, the shader compiler with it, left for the
  `@carbonenginejs/resources` repository with its Git history. The runtime
  depends on that package.
