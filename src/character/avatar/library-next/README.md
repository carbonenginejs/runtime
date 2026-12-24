# Separate avatar catalogue

This temporary library remains separate from the live avatar catalogue. Each
of `library.female` and `library.male` owns its foundation configuration,
archetype set, supporting `parts` list and all other part sets. Palettes,
pattern definitions and generic rules are shared at the root. Both sex owners
use the same classes. Rules are class-owned and are not saved as content.

Lists expose asynchronous `Fetch(name)` and synchronous `Has(name)`,
`ListNames()`, `Create(name, values)`, `Set(name, item)` and `Remove(name)`.
Fetch returns a detached typed copy; Create and Set store copies. Items and
listing rows do not carry a sex. Select the owner before accessing its list.

`CjsAvatarNextDataMgr.LoadSources` builds unloaded listings or eagerly
materializes the source items. The manager alone requests files through
resMan and shares file requests until reset. `LoadFoundationData(owner, name)`
materializes the selected archetype's complete supporting dependency closure.
`CjsAvatarNextFoundation.fetch(library, owner, name)` derives the foundation's
selected-quality bindings, origins, models and dependencies from that content.
It does not consult the old catalogue or the source index.

The prebuilt document is authored graph values encoded as YAML: `_type`
identifies polymorphic classes and `_id`/`_ref` preserve shared references.
It is not a native Red or Black document. `LoadData` requests the document
through resMan's explicit `cjsavatar` object-builder route. The builder parses
YAML once using `CjsYamlFormat` and hydrates fresh objects without initialization.
The manager attaches itself to the loaded lists through `SetData`.

To export materialized content, call `CjsAvatarNextLibraryBuilder.getValues(library)`
and encode the result with `CjsYamlFormat.write`. Both emission and prebuilt
loading reject unresolved included rows; a rejected load preserves the installed
library. This check proves row population, not dependency closure. A lazy listing
is not a complete saved catalogue: required items and supporting records must
first be populated. Eager loading acquires foundation and body support for owners
with archetypes, and base/variation/dependency records for populated garment-map
items. Empty or item-only catalogues do not require unrelated body content.
Skipped source rows remain listed and retryable; emission rejects them while unresolved.
The bounded comparison document contains every archetype and its supporting
closure, with other unloaded listing rows explicitly omitted. This does not
claim a full wearable-catalogue export or a completed factory migration.

Shared patterns hold only texture, U/V projection and target-area definitions.
Pattern colours, transform and rotation belong to an item's colour record;
there is no placement fallback from an item to a shared pattern layer.

Its tests are in `test/character/library-next/`; the focused files are
`data-values.test.mjs`, `category-values.test.mjs`, `lists.test.mjs`,
`sources.test.mjs`, `prebuilt-values.test.mjs`, `foundation-maps.test.mjs` and
`foundation-content.test.mjs`. Real-content cases require the existing resource
service and report availability skips explicitly. `CJS_AVATAR_MAP_REPORT`
optionally writes the foundation comparison report and its sibling
`.cjsavatar` document for review.
