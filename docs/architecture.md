# Runtime architecture

Status: Experimental
Scope: `@carbonenginejs/runtime`
Audience: Runtime authors, engine authors, and maintainers
Summary: Defines the accepted dependency direction and ownership boundaries for the combined runtime.

## Purpose

The combined runtime keeps the donor packages' useful dependency barriers
inside one package. [`layers.json`](../layers.json) is the executable rule set:
every internal source layer has an exhaustive import allow-list, and aggregate
entry points have separately constrained surfaces.

## Layers

The package holds `global`, `resource`, `trinityal` (the abstraction layer and
its headless stub), `trinity`, `sof`, `audio`, `character`, `input`,
`trinityal/webgpu`, `core` and `tools`. `trinityal/webgpu` and `tools` are
subpaths outside the aggregate root; the demo suite is `@carbonenginejs/demos`.

## Dependency direction

```text
global  (utils, math, consts, imageio, logging, interfaces, audio, blueexposure, graph), and blue
   |
   +-- resource
   |      |
   |      +-- sof, audio
   |
   +-- trinityal (AL + stub)
   |      |
   |      +-- trinity  (global, resource, trinityal)
   |             |
   |             +-- character
   |             +-- trinityal/webgpu  (global, resource, trinity, trinityal)
   |
   +-- input
   |
   +-- core  (may import every layer above)

tools  (global/utils only)
```

`layers.json` is authoritative for each permitted edge; the diagram is a
guide. `sof` does not import `trinity`: its output names runtime identities
that a consumer resolves. `trinity` renders through `trinityal`, which runs
headless on the stub until a backend such as `trinityal/webgpu` is installed.

The `@carbonenginejs/runtime/graph` subpath exposes the existing graph foundation without importing Blue or
Trinity. SOF consumers can expand sparse values with `CjsGraph.from` followed by `CjsGraph.get`; consumers
register the class families they need first. This entry does not install services or load resources.

## Contracts and engines

`global/interfaces` owns dependency-floor base classes for organization-owned
execution interfaces. It imports only the declaration namespaces (`meta`) so a required root
method can carry `meta.abstract` and throw until a subclass overrides
it. Owned consumers call required methods directly; optional chaining and
structural method probes are not substitutes for a required organization-owned
method.

Renderer engines are sibling implementations, not subclasses of a shared
WebGL-shaped device or RHI. An engine may extend the canonical base classes and
import resource and Trinity identities. It never imports `core`, browser tools,
or a sibling engine, and live GPU objects remain engine-owned.

WebGPU is exposed through `@carbonenginejs/runtime/trinityal/webgpu`.
No WebGL export or placeholder is added before a maintained implementation exists.

`@carbonenginejs/runtime/core` owns application composition. `CjsLibrary`
construction and imports are inert. `Initialize` installs preconfigured Blue
providers, constructs a default SOF when none is supplied, and registers the
resource manager with the host-pumped Blue clock. It does not load a catalog,
initialize playback, create a device or start a host loop. Concurrent and repeated
initialization uses the first configuration until `Shutdown`; a second active
root is rejected. Shutdown restores the previous service references and tick
activation without destroying borrowed providers. `SetConfiguration` centralizes
explicit JS defaults and owner overrides; `GetConfiguration` distinguishes requests
from successful owner submissions. Resource owners retain loaders and registry
semantics, and shutdown does not undo their registrations. Backend configuration
is requested data, not evidence of an active device. See the core source README
for configuration shapes and partial-failure behavior.

`src/blue` exports the process-wide `blue` instance and its `CjsBlue` class.
The holder delegates `Fetch`: DNA to its installed SOF, other inputs to its
resource manager. `BlueResMan` and `BlueClasses` are the adapted service
identities. Class/enum declarations share their existing authoritative registries.
The SOF slot starts absent and throws when used before installation. Audio starts
with a silent `CjsWwiseSoundEngineStub`; the contract and stub live in the
dependency-light `global/audio` leaf, while real playback remains in `audio`.
Audio graph nodes reach that same slot. A silent fallback does not count as
successful acquisition of a playback context.

The core also carries browser platform and adapter snapshots at `/core/platform`;
importing it probes no browser globals. See the Blue source README for the
installation transaction and its failure behavior.

## Native interface exposure

A class's exposure is one bag: `be.define({ name, inherit, interfaces, members, chainTo })`
for Carbon's classes, `meta.define` with the same shape for ours.

- `inherit` lists Carbon's C++ bases in order (`extends` is the first); casts read it.
- `interfaces` is `MAP_INTERFACE`. The class itself is always the first entry, as
  `EXPOSURE_BEGIN` adds it, so it is never listed.
- `chainTo` is `EXPOSURE_CHAINTO`: after the class's own entries, the table continues
  into that class's table. Without it, the table ends, as `EXPOSURE_END` does.

Listing a concrete class as an interface adds its identity; it does not
traverse that class's table. A class with no table of its own answers with its
nearest JavaScript ancestor's.

`blue.classes.QueryThisInterface(object, X, options)` answers the exposure
question: the object when its table maps `X`, otherwise null. A miss is logged
unless `BlueClasses.BLUEQIOPT.BEQI_SILENT` is passed. Copier and declared
readers use the same table to choose between initialization and member
notifications. Declaring a table does not initialize objects, change JavaScript
inheritance, or change stored-member and property inheritance.

## Values editing notifications

How the values doors compare, write and notify is in the graph README
(`src/global/graph/README.md`): `OnModified` once per changed NOTIFY member, or
`Initialize` for a class with it, as Carbon's readers do.

## Trinity to WebGPU draw path

Trinity renders through an abstraction-layer (AL) context installed with
`Tr2RenderContext.SetRenderContextAL`; without one it uses the headless stub.
The WebGPU implementation, `CjsWebgpuRenderContextAL`, is internal and reached
through the private build entry, not the package root. The public
`trinityal/webgpu` descriptor API is a separate surface, not a way to install
the AL.

1. Trinity's `RenderBatchesInOrder` walks the finalized accumulator, applies
   standard states, per-object constants, shader pass state and material data,
   then calls `SubmitGeometry`. The AL receives binding and draw calls, not
   batches to resolve later. A mesh batch's geometry descriptor is realized
   into suballocated buffers at its first submit through that context.
2. AL setters retain the bound program, render state, declaration, streams and
   resources. Each draw's `EmitRenderPipelineState` resolves the accumulated
   description and reuses a cached pipeline or creates one synchronously. A
   draw whose state cannot be honoured is refused, so this path does not by
   itself show that every Carbon rendering feature is implemented.
3. `CjsWebgpuResourceSetAL` resolves stage/register bindings for the linked
   program at draw time. Constant buffers keep CPU shadows; the frame's
   constant arena supplies upload regions and dynamic offsets. Texture views
   are made on first bind; a slot with no created texture binds a dummy.
4. `BeginScene` opens the command encoder, resets the constant arena and the
   bound render targets. The work queue opens passes lazily and applies
   render-pass hints; the canvas view is acquired at the first pass and shared
   by the frame's later passes.
5. `EndScene` closes the last pass, clears the bound program, resource set and
   vertex layout, then finishes and submits the command encoder. It is
   synchronous; the browser presents the canvas after that submission.

Source owners: `src/trinity/core/context/Tr2RenderContext.js`,
`src/trinityal/webgpu/CjsWebgpuRenderContextAL.js`,
`src/trinityal/webgpu/CjsWebgpuResourceSetAL.js` and
`src/trinityal/webgpu/core/CjsWebgpuWorkQueue.js`.

The scene background pass draws the seeded `EveStarfield` after the nebula with
additive states. The starfield owns its packed sprite buffer and uses the shared
quad index allocation. Notified generation settings mark it dirty; the scene
update recreates its buffer and retries failed creation. Seeded integer random
draws match Carbon; JavaScript trigonometry is rounded to float32 for positions.
The final owner calls `Destruct` to release storage and device registration.

Editable cloud volumes snapshot their control balls and curve samples before
rasterization. Portable CPU work yields in short event-loop slices; it is not
parallel worker execution. `Update` publishes completed snapshots into the owned
host bitmap and texture, retaining Carbon's repeated DataReady publication.
Explicit `Rasterize` drains the current job synchronously and returns that result;
a dirty successor is scheduled separately. Debug geometry remains unimplemented.

Curve-line sets own an AL vertex buffer and submit non-indexed triangles through
the same batch walk. Width-factor notifications refill their tessellated stream;
the context caches the inverse-projected frustum corner radius for depth sorting.
Device recreation rebuilds the buffer from retained line records. Final owners
call `Destruct` to unregister and release storage. The headless AL exercises the
same upload and submission path; it does not establish shader pixel parity.
Circle and Bézier paths also provide packed instance transforms. Their buffer
contract advances a shared byte cursor through nested path containers; hidden
paths keep their record slots and write zero-scale transforms. Instance records
contain the local transform, with the owning child's world transform supplied
separately. Billboards read camera state from the supplied render context.
The owning `EveChildLineSet` coordinates path updates, visibility and edit
notifications with line tessellation and object instancing. It supplies persistent
VS/PS constants, realizes shared geometry before binding its instance stream,
and emits current/previous transform aliases at TEXCOORD8..13. Both render modes
use the same native update gate. Its final `Destruct` releases its instance buffer
and created default line sets; an explicitly assigned line set remains borrowed.
Replaced defaults are retained until that final ownership decision so sharing
cannot turn a later reinitialization into premature destruction.

Sphere pins share a CPU triangle index per decoded geometry resource. The
geometry resource supplies positions and indices; Trinity selects the subset and
combines its own AL index buffer with the shared vertex allocation. The ordinary
batch path uploads one pin payload to the distinct vertex and pixel registers.
Scene retirement accounts for pin buffers and effects, including replaced
constructor defaults and effects retained by another live graph. Headless tests
exercise selection, edits, draw submission and lifetime; shader pixels remain
outside that evidence.

## Tools, demos, and generated source

`src/tools` holds the browser-safe file-index readers, off the default
surface. Engine-specific GPU harnesses stay with their engine layer.

`@carbonenginejs/tools-core` owns source generators, acquisition-aware artifact
builders, schemas, catalogs, caches, and Node.js/native dependencies.
Browser-safe deterministic value builders may stay with their runtime format
or domain, as audio's optional library builder does. Reviewed runtime-generated
source lives under its owning `src/**/generated`; build inputs are not runtime dependencies.

## Instanced geometry and final ownership

`Tr2InstancedMesh` accepts particle, runtime-row and `TriGeometryRes` instance
providers. An authored instance resource path takes precedence over the assigned
provider. SOF CPU attachments set only the base geometry path and bind their
`Tr2RuntimeInstanceData` directly.

Runtime instance rows retain their CPU bytes and publish them to the existing
shared geometry allocator. The provider returns a registered vertex declaration
and an AL buffer with its physical byte offset. Its transform layout uses
TEXCOORD0..6; the instanced mesh adds eight when merging stream 1, so the shader
receives TEXCOORD8..14. CPU publication before device creation does not imply
render readiness; device preparation allocates and uploads the retained rows.

Carbon prepares geometry at resource load; here the instanced mesh prepares loaded
and assigned geometry providers through the existing LOD allocation helper at
first use. The selected instance
LOD supplies its buffer, byte offset, aligned stride and vertex count. An already
prepared declaration does not require allocating an unrelated full-detail LOD.

`Tr2ParticleSystem`, `Tr2InstancedMesh` and runtime/direct instance providers
register with `TriDevice`. Device
`ReleaseResources` retains their owned lifetime; the final owner explicitly calls
`Destruct` to release CPU storage or mesh subscriptions and unregister. Mesh
destruction detaches its provider without destroying that shared object.

A host ends what it owns with `Destruct()`; references are released, never ended,
and resources are freed by disuse (graph README).

The optional `ELECTRICITY_CORPUS_DIR` regression in
`test/trinity/instanced-particle-mesh.test.js` separates warp, kill-counter and
baseline scenarios for the authored angde1 and angbc2 Crisis child graphs. All
six electricity owners on each hull emit and submit instanced stub draws across
15 repeated warp cycles; kill-counter lightning uses a separate controller state.
This tests CPU simulation and submission, not rendered pixel visibility.

## Secondary lighting frame updates

When a displayed scene has an SH lighting manager, the frame driver refreshes
its directional light and registered source data before publishing data textures.
It supplies the CPU sun direction and unit white, matching Carbon. After batch
collection, it dispatches SH updates to registered receiver interfaces among the
scene objects and camera attachment parent. Planets and flattened renderables
are not additional receivers in this pass.

Effect roots, hulls and planets register a getter for their source radius. Each
source refresh observes the current radius after animation or scale changes;
registration order does not freeze the initial value. A missing manager and a
hidden scene perform no SH refresh. This wiring does not create a manager for
scenes that have none.


## Abstraction-layer resource ownership

Texture and buffer factories return public Tr2TextureAL and Tr2BufferAL values.
Each value owns a share of one backend implementation. Plain JavaScript
assignment aliases the same value; explicit copy construction retains another
share. Destroy resets only that value. The final share destroys the backend
and unregisters it. There are no GC finalizers governing this lifetime.

Pool-handle Get and provider getters borrow their stored value. Retain a value
past handle Free or provider replacement with new Tr2TextureAL({ copy: value })
or new Tr2BufferAL({ copy: value }), and call Destroy when that copy is no longer
needed. Resource-set descriptions, bound resource sets, target stacks and managed
geometry bindings retain their own values. Backend-only operations use the
borrowed TrinityALImpl_GetObject implementation.

TriTextureRes.SetTexture borrows its caller's value; deferred realization owns
its separate value. Tr2TextureReference.SetTexture and
Tr2RuntimeGpuBuffer.SetGpuBuffer retain copies. Effects release adapters they
create internally while preserving providers supplied by the caller.

After rendering stops, scene-driver Destruct releases its local pool and values.
Device final shutdown releases global pools and static publishers. Context
shutdown releases only its backend's shared geometry allocator. WebGPU defers
platform storage destruction until the open command encoder has been submitted,
or until it has been abandoned during final teardown.

Tr2RenderTarget.Destroy and Detach retain their native operational semantics,
including the attached texture value. Its final owner calls Dispose to release
both owned and attached values. GPU buffer owners and effects expose explicit
Destruct methods for final release. Every device tick retires pool membership
aged three recording frames across temporary and persistent textures and buffers.
Outstanding handles and explicit value copies survive retirement. Every debug-mode
setter call clears membership, and device release clears it only for the exact
all-storage flag. Pool destruction unregisters its device and sweep membership.

## Resource-address declarations

Resource addresses use `type.path`; graph member lookups and relative
soundbank fragments remain strings. The class generator selects reviewed
owner/member pairs rather than guessing from a field's name. This metadata
preserves authored defaults, Blue exposure and native string storage. Black
routes path declarations through its shared configured path handler; without a
handler the authored string is retained. Resource resolution and failed-read
repair policy remain the resource manager's responsibility.

A path declaration can also say what the path may name, so that tools offer
only files the field can use. The type descriptor is
`{ kind: "path", accepts: [...] }`; a path is accepted when any one entry
accepts it:

- `@type.path()`, or bare `@type.path`: any file (`accepts: []`).
- A registered class name, for example `@type.path("TriTextureRes")`: a path
  the resource manager turns into that class, in any format registered for it.
  A tool can ask the resource manager which extensions those are.
- `"object"`: a graph `LoadObject` builds (`.black`, `.red`).
- A file type, for example `@type.path(".vta")`: a file of that type,
  read as a raw stream, as `Tr2TextureAnimation` reads volume animations.

Several entries are written as a list, for example
`@type.path([ "TriGeometryRes", "object" ])`. Entries are validated when
the class is defined. The runtime does not enforce them on assignment.

`string` and `wstring` are plain strings, narrow and wide; `path` and `wpath`
are paths, narrow and wide, with the same entries. The wide kinds are Carbon's
`std::wstring` members: Black keeps a narrow and a wide string table, and a
member's declaration alone decides which table its index reads, so a
`std::wstring` path is `@type.wpath("TriTextureRes")`.

## Declared types and Black binary blocks

`be` is Carbon's exposure and `meta` ours; `type` is storage, `meta.ui` presentation
and `meta.struct` binary layout. Exposure is rows in the define bag's `members`,
Carbon's first, in Carbon's order, then ours: `[ be.ATTR, name, flags, key? ]`
(`MAP_ATTRIBUTE`; `key` is the JS member when it differs), `[ be.ATTR_CHOOSER, name,
flags, chooser, key? ]`, `[ be.ATTR_INDEX, name, flags, index, key ]`, `[ be.PROP |
be.PROP_RO | be.PROP_PERSISTED, name, key? ]` and `[ be.METHOD, name, mode? ]`; ours
use the same constants under `meta`. A typed member with no row is ours, and values
never carry it.
Meaning types resolve to ordinary storage: rgb and translation use vector3;
rgba, linear and mixed use vector4; rotation uses quaternion; local and world
use matrix4. Scale uses vector3 with a unit default. Components supplies labels
for packed channels. Formats dispatch the resolved data type, not these meanings.
Flags stores uint32 and carries enum/FLAGS metadata.
`type.enum` sets the ENUM bit and reports its registered enum's chooser.
An `ATTR_CHOOSER` row is Carbon's `MAP_ATTRIBUTE_WITH_CHOOSER` chooser table
without that bit: the member reports
the registered enum's chooser and its flags stay as declared, as on the lights'
`flags`.
A `PROP`, `PROP_RO` or `PROP_PERSISTED` row is Carbon's `MAP_PROPERTY`,
`MAP_PROPERTY_READONLY` or `MAP_PROPERTY_PERSISTED`: its key names a getter, with its setter, whose
bodies call the class's Get/Set methods, and the type is declared with `type.*`.
The macro fixes the flags: READWRITE, READ, and READWRITE with PERSIST. Readers, writers
and the values interface reach a property through its accessors, and only a
persisted property is read or written. An `ATTR` row whose key is an accessor,
with no property row, is instead a `MAP_ATTRIBUTE` whose storage is the
accessor's path (`Tr2SkinnedObject`'s `m_lod` members): it keeps its flags,
NOTIFY included, and is read, written and copied like a stored member.
`meta.abstract` (ours) and `be.abstract` (a Carbon pure virtual) record status
abstract and install a generated throwing body that names the receiver, the
declaring class and the declared parameters.

type.binary is Carbon's BINARYBLOCK, a custom binary block: how a member is
stored, beside the type of the value it holds (`@type.binary` with
`@type.uint32Array`). It requires a row with `be.PERSISTONLY`, and a class that
maps ICustomPersist; define refuses it otherwise. Readers only move the bytes:
Black reads a signed byte length and the raw bytes, Red a base64 `!!binary`
scalar, and both hand them to the instance's AllocateReadBuffer and
SetBufferAndSize, which decode them. A payload read carries the value the
owner's class decodes; a document read keeps the raw `black.binaryBlock` record.
As in Carbon, DictReader refuses a binary block and the Copier never copies one,
so values bags carry none.