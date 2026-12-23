# Runtime SOF documentation

Status: Evolving
Scope: `@carbonenginejs/runtime/sof`
Audience: Users and maintainers building Space Object Factory values
Summary: Explains the package boundary for SOF catalogs, DNA selection, deterministic graph assembly, and plain model-values output.

## Purpose

SOF turns a decoded catalog and DNA selection into a deterministic, GPU-free
model-values graph. It owns data models, catalog lookups, DNA parsing and
validation, layout planning, and the selected object's declared values.

## Use this package when

Use `@carbonenginejs/runtime/sof` for JSON-compatible ship, station, mobile,
swarm, or extension values from SOF `data.black` bytes or decoded catalogs.
Asynchronous methods resolve selected child, controller, curve, and
resource-existence inputs through caller adapters; lazy catalogs likewise use
an injected source.

SOF does not own resource providers, GPU realization, audio backends, or renderer
selection. Callers may construct typed objects from its values after loading
the required class families.

## Where it fits

SOF uses the model/schema foundation and Black reader, and loads its catalogue
files and the documents a build inlines through `blue.resMan`, as Carbon's SOF
does through BeResMan. Its supported output is plain model values for headless graphs,
inspection tools, or later rendering/audio realization.

## Start here

```js
import { EveSOF } from "@carbonenginejs/runtime/sof";

const sof = await EveSOF.Create({
  data: await blue.resMan.LoadObject("res:/dx9/model/spaceobjectfactory/data.black")
});

const values = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
```

For a partial lazy catalog, enable `lazyData`; each record file loads through
`blue.resMan` when a DNA needs it:

```js
const sof = await new EveSOF().Register({ lazyData: true });

await sof.Initialize(blue); // generic.black and its referenced wreck materials
const values = await sof.BuildValuesFromDNA(
  "rifter:minmatar:minmatar"
); // named hull/faction/race and their dependency closure
```

All public factory methods return promises. Await configuration, builds, queries
and turret updates. Internal prepared
assembly stays synchronous. Data lookups such as `await sof.GetHullData(name)`
acquire their required records before returning a normalized projection.

With a whole catalog (`dataPath`), `sof.dataMgr.ListHullDataNames()` and its
siblings list its records. With a partial catalog (`lazyData`) they list the
installed records and every record file in the section's folder, listed through
the factory's paths service (`blue.paths` by default) without reading one. Each
file is named by its file name until it is read, then by the record it holds: a
few files hold a record of another name (`hulls/shoe01_t1.black` holds
`shoe_t1`), so before that file is read the lazy list names `shoe01_t1` and
not `shoe_t1`, and asking for `shoe01_t1` answers null. A paths service that
cannot list folders lists only the installed records.
`ListPatternDataNamesForHull` reads pattern records, so on a partial catalog
`await sof.ListPatternDataNamesForHull(hull)` fetches every listed pattern first.

Individual records can also be fetched, or read again with `{ force: true }`,
through `(await sof.GetSofLibraryBuilder()).FetchHull()`, `FetchFaction()`,
`FetchRace()`, `FetchMaterial()`, `FetchPattern()`, and `FetchLayout()`. Each
answers the record's values, a detached copy with `_type` on every object and
JavaScript member keys. It answers null for an unknown name, and for a name
the library holds no record for: one installed in the manager another way, such
as `LoadData` or the manager's own `Update*` methods. The same options take the
values options (`target`, `skipDefaults`, `mask`); session guids are left out
unless `skipGUIDs: false` is passed.

Sparse output is canonical. Offline consumers that need explicit class defaults
may import the graph class families they consume and opt into the final
plain-data overlay:

```js
import "@carbonenginejs/runtime/trinity";
import "@carbonenginejs/runtime/audio/trinity";

const expanded = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar", {
  populateDefaults: true
});
```

This does not hydrate or initialize the graph. An unknown `_type` fails instead
of being guessed, so resolver-provided extension classes must also be imported
before requesting expanded output.

## Incremental DNA updates

`CjsSOFUpdater` borrows the same configured `EveSOF` that built a live object:

```js
import { CjsSOFUpdater } from "@carbonenginejs/runtime/sof";

const updater = new CjsSOFUpdater(sof);
const changed = await updater.UpdateFromDNA(object, newDna, buildOptions, () => selected === object);
if (changed === null) {
  // The caller chooses how to replace the object with a full build.
}
```

The implementation supports respathinsert, mesh-material edits (`material?`
and its `mesh?` spelling), compatible `pattern?` / pattern-material edits,
race-only edits on ordinary ships, and compatible SOF6 faction changes on an
unchanged ordinary hull.

The dispatcher resolves both DNA strings once and creates one update request
with `CreateUpdateRequest(before, after)`. Its `dna` member is the complete
prepared `EveSOFDNA` resolver, not a partial override object. Boolean flags
`hull`, `faction`, `race`, `materials`, `pattern`, `patternMaterials` and
`respathinsert` describe changes independently of the target values. An absent
insert command (`GetDnaCommandArgs` returns `null`), an explicit `"none"`, and
a named insert remain distinct even when `respathinsert` is false. Race context
and all other commands remain available to stages that need them.

Race and mesh stages return unapplied plans. Texture-path acquisition is separate
from final mesh planning, which runs synchronously with application so a replaced
target cannot receive a stale update between those steps. The dispatcher applies a successful
targeted plan through one common path after checking the request's lifetime;
root DNA publication belongs to that path. Mesh-stage
requirements are derived from the change flags rather than positional boolean
arguments. Equal selections use `refresh` to preserve current-catalog resolution.
This is a reusable internal stage contract, not a new serialized request format
or permission to bypass compatibility checks. A different hull always requires a
full rebuild, including when faction or other DNA parts change at the same time.
This is an intentional boundary, not pending incremental hull reconciliation.
Shared definition-edit propagation remains separate work.

Ordinary hull material and insert changes use targeted calculations: material
edits resolve shader constants through `EveSOFDNA.GetMeshAreaParameter`, while
insert edits resolve only authored mesh textures and inherited decal textures.
An unchanged pattern's material slots use the same constant path without querying
projections. These operations do not build a desired object graph, hydrate objects,
or traverse unrelated controllers, boosters and attachments. Target areas and
parameters are validated before writes; async texture queries revalidate them
after acquisition. Existing objects, lists and unrelated live state are retained.

Ordinary pattern-name changes calculate only mesh constants, pattern-owned
textures/samplers, the PPT shader option and mask projections. The prepared mask
stage emits at most two values records; no complete graph or mesh is built.
Unrelated live texture paths are retained without existence probes or reloads.
Shared effects and texture targets must agree across all their owning areas.

Simultaneous pattern-name/respathinsert changes also use targeted calculations.
One batch resolves authored hull and inherited decal paths before pattern bindings
are planned. Shared texture requests must agree on their final path, including
requests whose values remain unchanged, and each changed texture is written once.
Targets are revalidated after acquisition and before applying any edits.

Pattern and pattern-material edits do not inspect or update generated depth
areas: those belong to mesh construction. A simultaneous insert edit can still
update an inherited depth texture path, without changing depth pattern bindings.

Race-only changes update booster appearance, trail effect constants, armour and
shield effect bindings, and primary/reactor mesh heat colours. They reuse the
factory's small booster/damage values stages without building or hydrating a
ship. Hull-owned booster and trail records and locators, their positions, trail history,
active damage/repair state, and unrelated mesh constants are retained. Booster
appearance emission is shared with full construction but never emits placements.
All effect bindings pass preflight before any changes are applied. Changed light
offsets currently require replacement because their runtime cache has no
non-destructive refresh; this is separate from hull locator positions. Combined
race/command changes, layouts, instanced attachments, non-ship roots and differing
effect binding topology also request replacement.

SOF6 faction changes reuse mesh, insert and pattern planning in complete target
DNA context. Faction defaults are resolved even when the pattern/insert commands
did not change; explicit DNA overrides retain their normal precedence. A bounded
attachment stage supplies colours for sprite, spotlight, plane, sprite-line and
haze sets, their nested lights and root lights. Changed sets call their existing
Rebuild method once; unchanged sets do not rebuild. Decal glow and logo resources
are updated by name, while the existing inherited-colour owner propagates the
new palette to effect children. No complete desired ship is built or hydrated.

This first faction path requires unchanged source membership. Visibility changes
that add/remove/swap source sets, actual hull/race changes, layouts and instanced
attachments request replacement. Decals are matched in build order, which unchanged
decal membership keeps; ambiguous co-located attachments and placements edited away from the source also
request replacement until persistent source associations are available. Shared
resource requests must agree, including unchanged paths; shared decal effects
request replacement. The planner's checks finish before writes; values it does not check itself (a structure
record's fields, keys a class lacks) are refused by `SetValues` while the changes are applied, which can leave
earlier targets written. Banner images and their
content-derived lights, root transforms, damage, boosters and locators remain live.

For material and pattern edits, layouts, hull-authored instanced meshes and
extension roots still use the earlier
full-values comparison path. That fallback builds fresh
values and validates types, names, list lengths and shared references throughout
the supplied structure before applying leaf changes. Targeted layout matching
requires additional source associations and is not implemented yet.
Texture paths exposed through the root's external parameters remain host-owned;
updates preserve those paths without clearing or reloading banner images.

`EveSOF.ModifyTextureResPaths(dnaString, authoredPaths, options)` exposes the
factory's existing insertion rules as an async batch query. It returns paths in
input order, using the configured synchronous or asynchronous existence service,
without acquiring child objects or building a graph. Invalid DNA returns null.
Ordinary, instanced and shared layout children are traversed; named instance
rows are compared in their stored layout order without repacking them.
Booster-owned glow sprites are generated by initialization; their empty authored
list does not constrain the live sprite count. Ordinary sprite lists still do.

Material constants go to the effect as its whole `constParameters` list through
`SetValues`: each named record's value is replaced and the rest are kept, in their
live order even when a fresh build emits defaults and explicit materials in a
different order. A changed effect then rebuilds its cached data once. `SetValues`
compares against float32 storage, so equal replay changes nothing. Changed names,
duplicate names or list lengths request a full rebuild.

Compatible pattern edits update changed texture paths, sampler wrapping, shader
options, mask projections/targets and pattern material constants. Packed sampler
and option lists are given whole through `SetValues`; added and removed texture
bindings are applied inside the effect's `StartUpdate`/`EndUpdate`, for one cache
refresh. A caller's open batch remains open. Mask
fields use schema-normalized values while retaining their vector buffers.
For ordinary root hulls, pattern changes can add/remove mask slots, pattern
textures and sampler overrides. Retained masks keep their vector storage; slots
follow the builder's compacted projection order. Removed textures detach through
their effect owner, and same-name hull/default texture fallbacks remain intact.
Named bindings retain their live order. The planner checks every target in the selected path before any
object is changed; field values inside packed records are checked by `SetValues` as it writes them.

Layouts, instanced attachments, unrelated list changes and newly shared texture
bindings still require replacement. New shared bindings are rejected rather than
split into distinct parameters. Existing shared bindings retain identity.
Duplicate packed record names request replacement.

The opt-in CPU test `test/sof/runtime-sof/updater-live.test.js` reads real data
through tools HTTP when `CJS_SOF_UPDATER_RESOURCE_BASE` names an exact EVE build.
It checks graph identity, texture notifications and fresh-build equivalence.
Its resource manager loads no GPU data. Booster randomness is fixed for comparison;
process-allocated audio emitter IDs are compared separately from authored values.
Declared structure lists are compared per packed slot, allowing referenced
records to occupy distinct by-value slots. Ordinary object references still
require shared identity. The real-data suite also checks the Deathless hangar's
authored identities, requested texture paths, shader options and notifications
using a bounded traversal that does not follow renderer/resource caches.

`UpdateFromDNA` returns `true` when a member changed, `false` for no changes or
superseded work, or `null` for an unsupported edit or structural mismatch. A
caller that wants the changes compares the root's values (`GetValues`) from
before and after. Each requested component resolves current catalog values. Equal DNA on
the targeted path rechecks mesh constants and inserts; it does not propagate
edits to unrelated SOF definitions. Equal live values cause no
notifications or resource acquisition; a different DNA spelling may update only
provenance. The caller must preserve the factory configuration and original build
options (including layout seed and build time).

Each target receives its values through `SetValues`, which stores only differing
members and tells the target of them once. Resource reload notifications belong to
the receiving parameter. Validation and acquisition
finish before writes; acquisition errors reject without mutation. Exceptions
from application or consumer notification callbacks propagate and cannot undo
arbitrary side effects already performed. Use one updater per factory/consumer
scope so overlapping requests for the same root supersede older requests.
The optional fourth argument checks the host's current selection/lifetime before
acquisition and after asynchronous work, before any live writes. Returning false
cancels the update; throwing (for example, from an abort signal) rejects it.

Notifications from source catalog edits and general list reconciliation remain
later work. The updater does not import a
renderer or start resource services; the host owns live parameter resource loading.

## Documentation map

- [Package README](../../README.md)

## Authored definition edits

See [Authored SOF editing](editing.md) for CjsSOFEditManager, the shared direct
receiver used by editor widgets and structural actions. Definition propagation
is separate from the single-object DNA updater above.
