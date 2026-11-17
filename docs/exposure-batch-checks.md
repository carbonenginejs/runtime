# Exposure batch checks

Status: Experimental
Scope: Runtime development checks for Carbon exposure declarations
Audience: Maintainers converting exposure decorators or reviewing table changes
Summary: Checks explicit class coverage against qualified donor reports and preserves ordered runtime evidence.

## Prepare donor reports

The batch checker reuses the tools-core Carbon scanner and the runtime exposure-bag comparator. Supply the Carbon and tools-core checkouts explicitly. The report destination must be new or empty.

```sh
node scripts/graph/exposure-batch.mjs --refresh-reports <reports-directory> --carbon-root <carbon-checkout> --tools-root <tools-core-checkout>
```

This runs the default and Trinity-root scans with strict stall checking. It emits no schema or runtime code. The accompanying `provenance.json` pins both report hashes, scanner/configuration hashes, donor repository revisions, and the names and contents of all scanned inputs. Loading reports checks these again. Missing files, new inputs, changed bytes, unclassified macro drops and incomplete scans fail. Documented module-function drops remain listed in the evidence.

## Record an explicit batch

Create a JSON array naming every expected class and its source file. Each must have exactly one supported `be.define` decorator declaration and an exported constructor registered under that name. For an export alias, add `"export": "ExportName"`. Imperative or mixed declaration forms remain unresolved until separately supported.

```json
[
  { "name": "Example", "file": "src/example/Example.js" }
]
```

Use a coordinator-confirmed build. Hold the shared build lock whenever reading a shared distribution. `--dist` is relative to the runtime repository, defaults to `npm/dist`, and may be absolute. `--build` requires the full commit ID. The checker verifies each source against that commit and records each loaded class module's hash; it relies on the coordinator's build provenance for the distribution as a whole.

```sh
node scripts/graph/exposure-batch.mjs --batch <batch.json> --reports <reports-directory> --build <full-build-commit> --dist npm/dist --output <before.json>
```

Output files must not exist already. Every requested class is recorded as examined or unresolved. Do not equate complete coverage with donor parity. Existing differences stay visible; this command never changes the exposure lint baseline.

For a conversion, obtain a matching new build and repeat with the same batch and donor reports:

```sh
node scripts/graph/exposure-batch.mjs --batch <batch.json> --reports <reports-directory> --build <new-full-build-commit> --dist npm/dist --before <before.json> --output <after.json>
```

The delta names added, retained and resolved findings and every changed runtime table. Review the saved rows themselves, including order, flags, keys, aliases, index and chooser payloads. Expected donor-order corrections still require review and produce a nonzero result.

| Exit | Meaning |
|---|---|
| 0 | Complete coverage, no donor findings, and no unreviewed runtime-table changes against the supplied before-report |
| 1 | Complete coverage with differences requiring review |
| 2 | Missing, stale, unsupported or otherwise unresolved evidence |

## What the evidence proves

Legacy metadata has independent ordered member and method sequences. The checker reads the compiled member table, including its actual edit flags, and expands own declared methods and their aliases. It separately records effective method dispatch, interface membership, bases and exposure chaining. It never infers runtime order from source layout. Bags additionally receive the existing AST comparison, including their explicit cross-table interleaving.

Carbon's exposure-begin macro generates IRoot and self entries. Effective membership includes those; bag syntax separately checks explicit mappings. Runtime membership cannot recover whether a redundant IRoot/self mapping was authored in legacy source.

Index and chooser payloads are captured and compared before/after, but the donor comparator does not establish their semantic equivalence. `ICACHEABLE` runtime expansions currently remain unresolved. Optional-argument counts must resolve on both sides. Property row parity does not establish getter behavior. Review donor bodies and run focused class behavior tests and `scripts/graph/carbon-declarations.mjs` alongside this evidence.

The checker fixtures run without loading a distribution:

```sh
node --test --test-concurrency=1 test/scripts/exposure-batch.test.js test/scripts/exposure-report-provenance.test.js test/scripts/exposure-bags.test.js
```

Keep generated reports and local manifests outside tracked package inputs.
