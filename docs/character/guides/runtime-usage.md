# Runtime character usage

Status: Evolving
Reviewed: 2026-11-17
Scope: `@carbonenginejs/runtime/character`
Audience: Runtime and application integrators
Summary: Reads character files into typed records, keeps them by kind, and hands every caller its own copy.

This page describes the character API in use today. It is being replaced by the avatar in `src/character/avatar/`
(`CjsAvatar`, `CjsAvatarController`, `CjsAvatarFactory` and the catalogue in `avatar/data/`), built from catalogue
data the way the SOF builds ships. The library, paper doll, compositor and part-builder calls below go once the
avatar loads and edits a character.

## The shared library

`CjsLibrary` installs one `CjsCharacterLibraryManager` at `blue.characterLibrary`. With nothing installed, its first
query indexes the character sources through Blue's paths and reads each file through Blue's resMan when first needed.

```js
const option = (await blue.characterLibrary.FetchOptions("female", "makeup/blush"))[0];
const palettes = await blue.characterLibrary.FetchPalettes(option);
const type = await blue.characterLibrary.FetchType(option.typePath);
```

Every answer is the caller's own copy (`CjsCharacterLibraryManager.copy`). Changing it never changes the library;
that is an explicit library call. Each record carries `_pdpID`, its opaque library ID (today its path; never parse
it), and `_pdpType`, the file shape its reader read (`CjsCharacterPdpType`). Both are read-only and travel through
the record's values.

## Records

A reader reads a file and creates its record class; there is no second, raw-shape record. The indexing is generic data
(the generic's `source*` members, shipped in `factory/defaults/generic.js`), which `CjsCharacterLibraryConfiguration`
reads: its `kinds` name each kind's class and file shape, and its `sourceLists` translate a file's tuples into named fields (a palette's `colors` into `color1`–`color3`). A `.type` reads into
`CjsCharacterType.partPath`, `variation`, `colorVariant`, `bloodlineIDs`; a camera or post is read in either of its
two layouts, kept in `_pdpType`. Black, texture, clip, rig, state and static resources are stored as paths.

Recipes (`.prs`) are DNA, read by the character factory: `CjsCharacterFactory.fetchRecipe(path)` answers a fresh
`CjsCharacterRecipe` (`sex`, `modifiers`) per call, and `readRecipe(path)` turns it into a DNA.

## Build, save and install a library

```js
import { CjsCharacterLibrary, CjsCharacterLibraryBuilder, CjsCharacterLibraryManager } from "@carbonenginejs/runtime/character";

const builder = new CjsCharacterLibraryBuilder({ paths, resMan });
const library = await builder.Build({ lazy: false });  // every record; { lazy: true } indexes only
const data = library.GetData();                           // the format: every item's values, by kind
const manager = new CjsCharacterLibraryManager(new CjsCharacterLibrary().SetData(data));
```

The builder reads through the `paths` (`Filter`, `FileExists`) and `resMan` (`LoadObject`, with the character object
builders registered by the manager's `Initialize`) it is given: Blue's in a browser, an exact build's file access in
tools-core. The data format is version 2 (2026-11-16: keyed collections are lists of named records, as values
hold no maps); earlier formats are not read. Each item carries its library ID, the name it was stored under;
change a kind's items with `AddKind`/`RemoveKind`.

## Application inputs and publication

`CjsPaperDollCompositor(context, signal)` and `CjsPaperDollComposition(context, signal)` require the caller's
`AbortSignal`. Give each character replacement its own cancellation lifetime. A host may combine that signal with
its mode's signal; stopping one character must not cancel shared resMan requests or another character's work.

`CjsPaperDoll.Update(exclusiveGroups)` and `CjsPaperDollManager.Update(exclusiveGroups)` require the current exclusive
part groups. Obtain them from `blue.characterLibrary.GetExclusiveParts()` at the host update boundary so installing
a replacement library takes effect on the next update. An explicit empty list applies no exclusion groups.

The doll owns aggregate material publication: `doll.PublishMaterials(effects, signal, changed)`. Calls share one
in-flight promise. Live composed outputs stay bound during readback; all prepared outputs are adopted together.
A failed live operation restores the last completed bindings and retains its captured outputs for a retry with
`changed = false`. Cancellation or destruction discards late results without rebinding disposed materials.
The host checks `doll.publication` and `doll.publicationNeeded` when scheduling composition and retries.

## Supported colour slots

`FetchColorAreas(option)` supplies final availability. `ResolveColors(option, provided)` applies palette values,
category defaults and overrides only to those areas. An unsupported whole colour or specular vector is `null`;
components within a supplied vector are numbers. Supported areas with no supplied value may also remain `null`.
Consumers must preserve this absence rather than infer availability from palette contents or raw metadata.

Runtime preparation carries the library's facts into skin, eyes and colourised options. Their paint preparation
and later parameter writes use that option's supported slots, while raw editing buffers may retain values for a
future selection. A retained carrier uses its own prepared option's support.

## Resource and graphics boundary

The library owns content facts. Mask-backed colour availability uses its existing texture-resource and CPU-bitmap
queries through resMan; obtaining final colour values may therefore wait for those inputs. Composition, drawing
and resource lifetime remain with the existing Trinity and resMan owners. See `src/character/trinity/README.md`.

## Construct one skinned wardrobe part

`CjsCharacterLibraryManager.FetchPartBuildInput(option, provided)` resolves the existing option's model and area
setup, sex skeleton (or `provided.skeleton`), supported colours, occlusions, utility shapes and dependant metadata.
Model selection and category rules remain library decisions. This asynchronous resolution may read files and
mask-backed colour facts through resMan. Missing dependant metadata is retained as `{ path, facts: null }`.

```js
import { CjsCharacterPartBuilder } from "@carbonenginejs/runtime/character";

const input = await blue.characterLibrary.FetchPartBuildInput(option, { colors });
const part = CjsCharacterPartBuilder.Build(input);        // independent, inert Tr2SkinnedModel
const values = CjsCharacterPartBuilder.BuildValues(input); // independent graph values
// The application chooses when to initialize, prepare and attach the part.
```

Both builder methods consume final facts without resource reads, pixel decoding, initialization or a character
host. They preserve unsupported whole colour vectors as `null` and authored model/area fields, applying only the
library's resolved area changes. A part with no model keeps `model: null`; a non-skinned model is rejected by this
builder. This is a single skinned-part boundary, not the catalogue-building `CjsCharacterLibraryBuilder`.

The application still owns readiness, failure policy, composed material binding, morph fitting and host attachment.
Initialization begins resource work; it does not establish readiness or successful preparation.

## Prepare and apply an ordinary garment

`instance.CreateGarment(name, source, component, options)` owns the ordinary garment's preparation and native mesh
attachment. Supply its host model, skeleton, support bindings, composed surface/diffuse consumers, character signal,
report callbacks and `retireMaterials: effects => doll.RetireMaterials(effects)`. The material source supplies the
library's binding and failure rules. The returned slot exposes `prepare`, `pending`, `ready`, `status`, `show` and
explicit `retry`; a failure is never reported as ready.

Before a direct update and publication, await `instance.PrepareGarments(definition, exclusiveGroups)`. Regular
`Update` also holds target capture until required garment steps settle. Optional failures keep the requested
selection while contributing no fitting, coverage or occlusion. The displayed predecessor stays attached until
the update applies its replacement or skip. Retry renews failed shared handles through their existing resource
owners; it does not cancel another character's requests.

Register morph consumers with `RegisterMorphEntry(model, entry)` and obtain current entries with `GetMorphEntries()`.
Retiring a garment unregisters its entries, waits for captured material publication, then releases its native
owners. `DisposeGarments()` ends the instance's garment work. Hair, accessories and foundation fallback remain
outside this ordinary-garment application boundary.
