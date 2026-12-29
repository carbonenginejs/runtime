# Dropped classes — deliberately not ported, never exported

The files in this folder are Carbon Blue classes or scanner-emitted native C++
shapes that CarbonEngineJS has DECIDED NOT TO PORT as runtime models. They are
kept here, outside `src/trinity/generated/`, so the
generator skips them permanently and no one spends another pass trying to
"finish" their stubs. Nothing in this folder is exported from any package
index, imported by any runtime code, or registered in the schema registry
(the `@type.define` decorators only run on import, and nothing imports these
files).

## Why these classes are dropped

Every quarantined file has an explicit disposition:

| File | Why it is not a runtime model | Replacement |
|---|---|---|
| `AreaBoundsInfo.js` | Native Granny extended-data record nested inside `MeshBoundsInfo`; it is neither Blue-exposed nor independently persisted. | Plain `{ bounds, vertexCount }` data owned by the GR2/geometry reader boundary. |
| `BoundingBox.js` | Native `granny_real32[3]` min/max record used only while decoding Granny extended data; it is not a Blue graph class. | `@carbonenginejs/runtime/math/box3` or plain `{ min, max }` reader data. |
| `CASConstants.js` | Native AMD sharpening constant struct nested in the post-process renderer; it is not Blue-exposed or independently persisted. | Plain pair of four-lane numeric/bit-pattern arrays produced by the renderer's CAS parameter builder. |
| `ITriColor.js` | Pure interface for the retired Blue/Python color wrapper; it has no independent graph state. | `@carbonenginejs/runtime/vec4` and schema `color` fields. |
| `ITriQuaternion.js` | Pure interface for the retired Blue/Python quaternion wrapper. | `@carbonenginejs/runtime/math/quat` and schema `quat` fields. |
| `ITriVector.js` | Pure interface for the retired Blue/Python vector wrapper. | `@carbonenginejs/runtime/math/vec3` and schema vector fields. |
| `MeshBoundsInfo.js` | Packed native Granny extended-data layout containing pointers and counts; it is reader implementation data, not a persisted Trinity object. | A detached plain record produced by the GR2/geometry reader, with arrays replacing native pointers/counts. |
| `Point.js` | Native integer helper record, not a persisted Blue object. | Plain `{ x, y }` records at adapter boundaries. |
| `Tr2CurveRasterizeDestination.js` | Native method destination record, not a Blue graph class. | Plain destination records consumed by `Tr2CurveScalar.Rasterize`. |
| `Tr2CurveScalarDefinition.js` | Native method definition record, not a Blue graph class. | Plain definition records consumed by `Tr2CurveScalar.GetDefinition`/`SetDefinition`. |
| `Tr2ParticleStreamIterator.js` | Internal C++ template that advances typed pointers through particle buffers; the scanner exposed its stride local as model state. | Plain typed-array indexing inside maintained CPU particle simulation code. |
| `Tr2ActionPython.js` | Controller action that imports a Python module, instantiates a Python class and calls its hooks (Tr2ActionPython.cpp:147-181). Our port has no Python, so the class exists only to integrate something a browser cannot hold. No shipped `.red` or `.black` names it (TQ 3798390, all 19,456 files scanned). | `CjsActionJavascript`, a class of ours, built only when a consumer needs one. |
| `Tr2PyValueBinding.js` | Value binding whose two ends are Python objects (`PyObject*`, Tr2PyValueBinding.h:32-33). Our port has no Python, and no member may hold Carbon's PYOBJECTPTR type. Shipped jump-tunnel multi-effects name it, with both ends empty. Revive only if a Python-object member type returns. | `CjsJsValueBinding` in `core/binding/`, whose ends are any JavaScript objects; it is also registered as `Tr2PyValueBinding`, so those files build it. |
| `Tr2RaytracingMeshArea.js` | Native per-area BLAS/cache helper with device acceleration structures; it has no `BLUE_CLASS` declaration and the emitted `true` field is a method literal. | Raytracing engine backend area state associated with the maintained graph/resource owner. |
| `TriColor.js` | Blue/Python scripting wrapper around native color math. | `@carbonenginejs/runtime/math/vec4`. |
| `TriPerlinNoise.js` | Real native seeded-noise utility, but not a Blue/persisted model; the scanner emitted only private constants and omitted its gradient state and behavior. | Source-backed deterministic `createPerlinNoise1D` and `perlin1DCarbon` in `@carbonenginejs/runtime/math/noise`; legacy ccpwgl `perlin1`/`perlin1D` remain separate. |
| `TriQuaternion.js` | Blue/Python scripting wrapper around native quaternion math. | `@carbonenginejs/runtime/math/quat`. |
| `TriVector.js` | Blue/Python scripting wrapper around native vector math. | `@carbonenginejs/runtime/math/vec3`. |
| `Vector3d.js` | Native double-precision math value struct; scanner fields such as `d`, `dDiv`, and `norm` are constructor/operator locals, not instance state. | Three-element numeric/`Float64Array` values at double-precision boundaries; schema references remain structural `Vector3d` records. |
| `Vector4d.js` | Native double-precision math value struct; scanner fields such as `d`, `dDiv`, and `f` are constructor/operator locals, not instance state. | Four-element numeric/`Float64Array` values at double-precision boundaries. |

The 2026-07-19 generated-source placement audit added four groups that the
scanner had incorrectly promoted to constructible `CjsModel` classes:

- The pure interfaces `ITriEffectTextureParameter` and `ITriDevice`, both now
  live: the emitted shells were wrong, but the interfaces are used.
  `ITriEffectTextureParameter`: `TriTextureParameter_Blue.cpp:17`
  maps it, so Carbon casts to it; `Tr2Material` declares a list of it; and
  `TriTextureParameter` implements all three of its methods. It now lives at
  `src/trinity/shader/parameter/ITriEffectTextureParameter.js`. `ITriDevice`:
  TriDevice's first base, mapped by `TriDevice_Blue.cpp:210`; its
  emitted `adapter` member came from a nested declaration. It now lives at
  `src/trinity/core/device/ITriDevice.js`. Both are hand-written against the
  donor rather than emitted. The disposition had judged the emitted shell, not
  the interface - worth remembering for the rest of this file.
- Generic C++ templates `Tr2CurveBase` and `Tr2Key`, both now live:
  `Tr2Key` as the second base of Tr2MatrixKey and
  Tr2ScalarExprKey, at `src/trinity/curves/key/Tr2Key.js`; `Tr2CurveBase`,
  with `Tr2Curve`, as Tr2BoneMatrixCurve's first base, at
  `src/trinity/curves/curve/`. The template's KeyValue is a constructor
  argument, and the instantiating class declares its typed members.
- Native method records `Tr2CurveScalarDefinition` and
  `Tr2CurveRasterizeDestination`. `Tr2CurveScalar` consumes their shapes as
  ordinary JavaScript records rather than registered constructors.
- Native utility records `Point` and `TriPerlinNoise`. They are not persisted Blue
  model classes and their generated static/member shapes are misleading.
  `Tr2Rect` was grouped here too and is now live as TriRect's
  second base, at `src/trinity/core/view/Tr2Rect.js`.
- Native Granny extended-data records `BoundingBox`, `AreaBoundsInfo`, and
  `MeshBoundsInfo`, plus the native double-precision value structs `Vector3d`
  and `Vector4d`. Readers and math buffers own these shapes; registering them
  as `CjsModel` constructors would turn array members, pointer/count pairs, and
  operator locals into false serialized state.

`ITr2InteriorLight` is deliberately not in this list: its field-free nominal Carbon
interface contract is owned by `src/character/trinity/interior`.

The browser platform/input classes are also deliberately not dropped.
`Tr2DisplayMode`, `Tr2PlatformInfo`, `Tr2VideoAdapter`, `Tr2VideoAdapters`, and
`Tr2VideoDriver` are maintained by `src/core`, which reports the
capabilities and privacy-filtered adapter/display information actually exposed
by a browser. `Tr2MainWindow`, `Tr2MainWindowState`, `Tr2MouseCursor`, and
`UIScancode` are maintained by `src/input`, where native handles and
message pumps are adapted to DOM input, CSS cursors, Pointer Lock, Fullscreen,
and injected browser host objects.

`TriVector`, `TriQuaternion`, `TriColor` (and their Blue interfaces
`ITriVector`, `ITriMatrix`, `ITriQuaternion`, `ITriColor`) were
investigated on 2026-07-17 during the trinity CPU-completion pass:

- They are Blue/Python SCRIPTING WRAPPERS (`IPythonMethods`, `Py*` thunks)
  around Carbon's native math, fully redundant with `@carbonenginejs/runtime/global`
  (gl-matrix based), which every runtime class already uses.
- Carbon composes row vectors while core-math/gl-matrix composes column
  vectors; delegating these wrappers to core-math without reversing composed
  operands would be wrong. The CPU graph keeps logical gl-matrix values.
  Trinity's `RawData.SetAndTranspose*` methods encode matrix fields into the
  canonical stored representation; an engine uploads those lanes unchanged.
- The concrete `TriMatrix` wrapper is referenced only by the character layer's
  interior/skinned-object schemas. Its quarantine and full disposition moved
  to `src/character/dropped`.
- The full TQ 3430261 `data.black` corpus (2,551 hulls) builds and hydrates
  with zero reports without any of these classes registered.

## Superseded per-object-data payloads (RawData migration, 2026-07-24)

Unlike the rest of this folder (native shapes never ported), these three were
FULLY-PORTED `CjsModel` per-object-data payload classes that the RawData
per-object-data system replaced. Payloads now flow through Trinity's
`TriPoolAllocator` (`src/trinity/core/rawData/`): a renderable's
`GetPerObjectData` allocates a catalogued record and writes fields with `Set`,
`SetIndex`, or `SetAndTranspose*`. Trinity resolves the offsets and encodes the
canonical stored lanes; an engine later allocates, uploads, and binds those
bytes. The CjsModel payload class is therefore no longer the vehicle. These
files are quarantined here (not deleted) as shape reference in case the
contract must be re-derived.

| File | Was | Replaced by |
|---|---|---|
| `EveBasicPerObjectData.js` | EveTransform world/worldLast/worldInverse record | `Alloc("EveBasicPerObjectData")` in `EveTransform.GetPerObjectData` |
| `EveMissileWarheadPerObjectData.js` | Warhead world + missileSize record | `Alloc("EveMissileWarheadPerObjectData")` in `EveMissileWarhead.GetPerObjectData` |
| `EveSceneStaticParticlesPerObjectData.js` | Static-particles world/lastWorld record (generator-emitted) | `Alloc("EveSceneStaticParticlesPerObjectData")` in `EveSceneStaticParticles.GetPerObjectData` |

The maintained struct definitions (names, sizes, encodings, stages, and
offsets) live in Trinity's `CjsPerObjectLayouts.js`, keyed by the same struct
names. `test/trinity/helpers/perObjectStore.js` supplies additional test-only
definitions for records not yet in that production catalog. These three keep
their `export class` text like every other file in this folder, which is also
what makes the generator skip re-emitting the one generated basename
(`EveSceneStaticParticlesPerObjectData`).

## Superseded per-object-data payloads, wave 2 (producer port, 2026-07-29)

The 2026-07-24 note above described three payload classes replaced by RawData.
The remaining eighteen followed on 2026-07-29, when the last producers were
ported and every per-object fill in the package became a `RawData` write. They
live in `perObjectData/`.

The decision behind them: Carbon has ONE struct per payload that is both the CPU
record and the uploaded bytes. Keeping a `CjsModel` mirror of each meant every
field existed twice, with nothing enforcing that the two agreed - so the mirrors
are quarantined and `RawData` + `CjsPerObjectLayouts` is the single
representation.

**Why this package owns the identity:** these are Carbon per-object constant
structs declared in the Trinity/Eve headers, so the Trinity layer is their
canonical home and no other package may declare them.

**Why they are not supported runtime models:** a per-object record is GPU-form,
write-mostly staging - transposed matrices, bit-cast integers, positional
packing. `CjsModel` gives persistence, notification and reactivity, none of
which apply, and its per-field JS objects cannot express the byte layout the
shader binding depends on.

**Replacement:** `RawData` (`src/trinity/core/rawData/RawData.js`) over a layout
from `CjsPerObjectLayouts`, keyed by the SAME struct names these classes carried.
Transient payloads come from `accumulator.Alloc("<StructName>")`; persistent ones
from `RawData.create("<StructName>")`.

**Condition for revival:** a proven need for a per-object payload to be
serialized, notified, or hydrated as graph state - which would mean it is not
per-object staging data any more, and the layout question should be revisited
before any class here is restored.

| File | Was | Replaced by |
|---|---|---|
| `perObjectData/EveSpaceObjectVSData.js` | Hull VS record (116 floats) | Persistent `RawData` on `EveSpaceObject2`, the child owners and `EveSwarmRenderable` |
| `perObjectData/EveSpaceObjectPSData.js` | Hull PS record (116 floats) | As above |
| `perObjectData/EveSpacePerObjectData.js` | Flattened instance record (164 floats) | Persistent `RawData` on `EveChildInstancedMeshes` |
| `perObjectData/EveTurretSetVSData.js` | Turret VS record (236 floats) | `Alloc("EveTurretSetVSData")` in `EveTurretSet.GetPerObjectData` |
| `perObjectData/EveTurretSetPSData.js` | Turret PS record (40 floats) | `Alloc("EveTurretSetPSData")` in the same fill |
| `perObjectData/EveTurretSetPerObjectData.js` | VS+PS composite wrapper | The `{ vs, ps }` record the fill returns |
| `perObjectData/DecalVSPerObjectData.js` | Decal VS record | `Alloc("DecalVSPerObjectData")` in `EveSpaceObjectDecal.GetPerObjectData` |
| `perObjectData/DecalPSPerObjectData.js` | Decal PS record | `Alloc("DecalPSPerObjectData")` in the same fill |
| `perObjectData/EveDecalPerObjectData.js` | Decal VS+PS composite wrapper | The `{ vs, ps }` record the fill returns |
| `perObjectData/EveBoosterSetVSData.js` | Booster VS record | `Alloc("EveBoosterSetVSData")` in `EveBoosterSet2Renderable.GetPerObjectData` |
| `perObjectData/EveBoosterSetPSData.js` | Booster PS record | `Alloc("EveBoosterSetPSData")` in the same fill |
| `perObjectData/EveBoosterSetPerObjectData.js` | Booster VS+PS composite wrapper | The `{ vs, ps }` record the fill returns |
| `perObjectData/EvePerObjectVSData.js` | Generic `Tr2PerObjectDataStandard` VS half | `Alloc("EvePerObjectVSData")` in `EveLineSet.GetPerObjectData` |
| `perObjectData/EvePerObjectPSData.js` | Generic PS half | `Alloc("EvePerObjectPSData")` in the same fill |
| `perObjectData/EveSpherePinPerObjectData.js` | Sphere-pin record | `Alloc("EveSpherePinPerObjectData")` in `EveSpherePin.GetPerObjectData` |
| `perObjectData/EveChildSpherePinPerObjectData.js` | Child sphere-pin record | `Alloc("EveChildSpherePinPerObjectData")` in `EveChildSpherePin.GetPerObjectData` |
| `perObjectData/EveChildBulletStormPerObjectData.js` | Bullet-storm record | `Alloc("EveChildBulletStormPerObjectData")` in `EveChildBulletStorm.GetPerObjectData` |
| `perObjectData/MergeMorphsConstantBuffer.js` | Morph-merge compute constants | Catalogued layout; the compute pass that consumes it is engine-owned and unported |

Their struct sizes are still guarded: `test/trinity/per-object-layouts.test.js` pins every
stride against its Carbon header cite, which is what the retired
`test/trinity/per-object-classes.test.js` used to do.

## Mechanics

- `tools-core` owns schema and class emission. Its output is checked before
  being copied into this package; the copy must exclude every file
  listed in this document BY PATH, and preserve its maintained or dropped owner.
- **Match the path, not the basename** (2026-09-13). A retired name can be
  reused: nine of the fifty listed here are now LIVE classes under
  `core/rawData/perObjectData/` - `EveBasicPerObjectData`,
  `EveMissileWarheadPerObjectData`, `EveSceneStaticParticlesPerObjectData`,
  `EveTurretSetPerObjectData`, `EveDecalPerObjectData`,
  `EveBoosterSetPerObjectData`, `EveSpherePinPerObjectData`,
  `EveChildSpherePinPerObjectData` and `EveChildBulletStormPerObjectData`.
  Basename matching excludes those from the copy, which is the opposite of what
  this file is for.
- The Trinity layer deliberately has no generator dependency on `tools-core`
  and does not read a sibling workspace or scratch schema directory.
- The files are kept verbatim as the generator last emitted them (provenance
  headers, Blue method mapping breadcrumbs, throwing `@impl.notImplemented`
  stubs) so that IF a future decision revives one, it starts from the exact
  generated surface: delete the file here, remove it from this README, and
  include it during the next tools-core output copy.

## Resource helpers (moved from `src/resource/dropped`)

`Tr2AsyncSave` was here too and is now live as Tr2HostBitmap's
third base, at `src/trinity/resources/Tr2AsyncSave.js`.

### Tr2LoadPrepareFence

Carbon's helper inserts callbacks into separate load and prepare queues. The
general resource-layer prepare graph was removed. `BlueResMan.Wait()` waits
as Carbon's does without Stackless, until both resMan queues are empty, so the
Carbon helper must not be exported as a second fence model. Replacement:
`src/blue/resman/BlueResMan.js` (`Wait`, and the `_threadQueues` it counts).

### Tr2CmfContents and CmfVertexReader

These native helpers own CMF section lifetime/decompression and vertex-element
pointer lookup. The JavaScript CMF format already parses, bounds section access,
decompresses meshoptimizer data, decodes channels and writes with plain
typed-array data; separate pointer-shaped classes would duplicate it and expose
native lifetime concepts that do not apply in JavaScript. Replacement:
`@carbonenginejs/resources/src/formats/cmf` (`CjsCmfFormat.js`, `core/schema.js`,
`core/buffers.js`, `core/writer.js`).

## Do not

- Do not export anything from this folder or add an `index.js`.
- Do not implement the stubs here. If you think one of these classes is
  needed, that is a scope decision for the requester first; the rationale
  above (from the 2026-07-17 trinity CPU-completion investigation) is the
  standing record of why they were dropped.

### Historical material tests

`test/trinity/dropped/material-stores.replay.js` retains the former material assertions for explicit historical source replay. Its name keeps it out of the test globs, and it needs a decorator transform for these unbuilt sources. Its old Map, root-door and generated-ownership expectations describe the retained checkpoint, not current runtime acceptance. No active code imports these classes.
