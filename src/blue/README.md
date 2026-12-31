# Blue service composition

`blue` is the process-wide `CjsBlue` holder, and the only one: a second `CjsBlue`
throws. Its constructor creates local defaults without registering ticks, starting
workers, fetching data or touching a device. Class declarations and enums use the
existing shared registries. The SOF, audio and characters are the library's
(`cjs.sof`, `cjs.audio`, `cjs.character`), not Blue's.

`cjs.Initialize` applies configuration and load policy to the existing Blue
owners, then awaits `blue.Initialize`. Blue initializes callbacks before resource
loading; each child registers its own ticks. The host calls `cjs.Tick()` each
frame, which calls `blue.Tick()`, which is `blue.os.PumpOS()`. The pump runs the scheduler's frame start
(`blue.os.scheduler`), the frame clock and the ticks, then the scheduler's walks and the destruction manager's
claims pass, then its pending deletes. None of these registers a tick.
Library shutdown ends Trinity, the backend and the audio, leaving Blue's services and
their ticks alive. There is no provider-swap or restoration API.

`blue.Initialize()` starts Blue's own children. Blue imports no domain implementation.

Blue has no `Fetch`, as Carbon's has none: `cjs.Fetch` routes DNA to the library's
SOF and other requests to ResMan. Dynamic resource constructors remain registered
with ResMan; they are not additional Blue slots.

## Copying objects

`Copier.CopyTo(source, destination)` writes into an existing object; omitting the
destination creates one through the source's registered ClassType factory.
`CloneTo` is the same operation. Native copies visit persisted rows in
exposure-chain order through `BlueMemberIterator` and each row's
`BlueVariable.Copy`; they do not use schema descriptors. The rows are Carbon's
and our imposter rows (`ClassInfo.valuesOrigins`), the same set Blue's readers
and writers accept. Repeated references share a copied destination within one
successful operation.

Native interfaces select notification, custom assignment and initialization.
An `IInitialize` destination suppresses per-member notifications and is always
initialized at the end, as Carbon's Copier has no switch for it. Native storage
comparisons are exact; they do not use the tolerance of `BlueVariable.AreEqual`.

Copies accept authored records' declared class/base identities; they do not
widen native interface queries. Packed structure-list records copy their layout
fields by value, without per-record initialization. Runtime-only resource rows
are left on the destination; a persisted base row remains independently visited.
A record is usually copied through its values door, `record.Clone()`.

Copying calls `Lock` and `Unlock` at the ported acquisition and release points.
Those methods are currently deferred no-ops; copying implements no destruction
or JavaScript liveness policy. A failure may leave partial destination state.
As in Carbon, failed copies retain their memo entries, and exceptions need not
restore recursion depth or pre-sized list storage. Reusing a failed Copier is
not a rollback or retry operation.

## Writing objects

`YamlWriter.WriteObjectToString` and `WriteObjectToStream` write persisted native
Blue rows through `IRootWriter` and `BlueMemberIterator`. Dispatch uses each
row's numeric type and storage, without schema descriptors. Defaults come from
the registered class factory without initialization; a supplied embedded default
is retained during its write. Comparison is enabled by default, against the
class's default instance, made once and kept (`ClassInfo.getDefaults`); with
comparison disabled none is made.

Repeated objects share YAML anchors. Structure lists emit their declared layout
and native data-type components, including unsigned promotion, half-float bits
and matrix groups. Wrapped math stored in typed arrays emits the native wrapper's
named fields. JavaScript numeric arrays, authored value containers and metadata
filtering retain their explicit adaptations. Values rows require
`writer.allowedOrigins = ClassInfo.valuesOrigins`.

The writer calls `Lock` and `Unlock` at native reference boundaries; they remain
deferred no-ops. Carbon's unsupported-type return writes `Error` and skips the
comparison instance's release. Exceptions also bypass that raw-pointer release,
and a failed comparison factory is unchecked. These are not recovery guarantees.
`WriteObjectToFile` hands the file to Blue's outputs (`blue.outputs`), and
`BlueResMan.SaveObjectW` writes a `.black` name with the Black writer and any
other with the YAML writer.

The obsolete `DictWriter` is removed. Authored values use the graph root's
`GetValues` door (`blue.classes.graph.GetValues`): defaults are included unless
`skipDefaults` is set, and `mask` chooses the kinds of row. Those options are
separate from native YAML output.

## Resource lifetime

Concrete resources inherit `BlueAsyncRes`. Their native load and prepare hooks
retain family data on the owner: bitmaps, mesh/Granny projections, animation
state, effect readers and audio backing bytes. Each resource also holds its own
load state: the request options, the current attempt and its promise, the last
failure, and purge with its revival count. The global `blue.resMan` drives that
state; `GetResourceStatus` reads it and derives `phase` from it. No resource
stores a manager attachment or a bundle of callbacks back into its manager.

`GetResource(path, { ex })` selects by extension plus Carbon's suffix, initializes
the handle and then inserts it into MotherLode. `Ready(resource)` waits for the
current attempt. Reload and purge revival refill that same handle. Failed loads
are prepared but not good; `IsGood()` and `KeepAlive()` do not retry them. Only an
explicit reload retries failure. A policy purge can revive on use within the
manager's retry cap. `GetResourceStatus` inspects flags without renewing use.

`KeepAlive()` takes no argument: something needs this resource, nothing more.
`IsGood(owner)` renews use (`KeepAlive()`) and that owner's link, then returns the
native good flag. It throws when the owner has no link: the owner never registered,
or kept the resource after `RemoveCachedData`. Omit the owner to renew only the
resource.
Check every dependency independently so a bad first dependency does not prevent
later dependencies from renewing. This timestamp renewal stands in for Carbon's
reference lifetime; it does not imply success. The former `EnsureGood()` alias
is removed; callers use `IsGood()`.

`resMan.notify` provides `Add(owner, resource)` and `Remove(owner, resource)`.
A link is an owner and a resource; where the owner holds it is the owner's
business. Registration immediately rebuilds prepared resources; a repeated `Add`
renews the link. Load/reload dispatches `RebuildCachedData(resource)`; reload and failure
dispatch `ReleaseCachedData(resource)`. Unrenewed links expire in `PurgeInactive`:
remove the link, then call the owner's `RemoveCachedData(resource)`, trusting it to
release derived data and clear every slot holding the resource. Expiry drops
resources, never paths: a Map slot keeps its key, and the owner reloads at use.
Registered-owner contract tests verify slot clearing. Callback errors propagate immediately, so later callbacks
wait for another invocation. Explicit teardown must still remove links.
`GetByOwner` and `GetByResource` return diagnostic snapshots. Resource owners now
have link-only `OnDestruct` hooks; the full destructor port and generic caller are
separate work, so these hooks are not yet the complete teardown entry point.
`linkExpirySeconds` sets how long an unrenewed link lives, and otherwise it follows
the inactivity policy. This manager ownership is provisional until destruction can
reliably unregister targets.

`Tr2Effect` registers through its resource property setter, removes links on
replacement/destruction, and checks readiness before rendering. Expired internal
acquisitions are reacquired on use. `Tr2Mesh` and `Tr2SkinnedModel` likewise register
for their geometry, receive completion callbacks, and reacquire cleared
path-owned resources on use. Destroyed owners do not reacquire. `Tr2GrannyAnimation`
registers for its primary and secondary resources.
Its release callback cleans layer sampling references and pose data while
retaining resource slots for reload; expiry then removes those slots. Layer
configuration survives cleanup. After secondary release, explicit initialization
rebuilds the rig; secondary completion alone does not rebuild it, matching the
native callback's early return. `EveTrailsSet`, `EveTurretSet` and
`Tr2GrannyPrimitiveSet` also register geometry properties, renew on use and
reacquire expired path-owned resources unless destroyed. Granny primitive
rebinding retains cached geometry until replacement completion; release callbacks
clear it. The obsolete `ensureDependency` helper and resource/atlas revision
counters have been removed; manager notifications drive owner updates. Resource-local
`AddNotifyTarget` and `RemoveNotifyTarget` have been removed from resources;
use the manager-owned methods above.

The internal `CjsLoadingObject` retains decoded plain data or a cached builder
through the manager. `LoadObject` constructs a fresh graph per caller and does
not expose that handler. `GetResourcePayload`, `HasResourcePayload` and
`ReleaseResourcePayload` apply only to plain/object data. Family data is read
through its native owner, such as `GetBitmap` or `GetCMFData`. Releasing plain
data preserves handle identity; the next explicit `Ready` reconstructs it.

Full MotherLode cleanup cancels an attempt, expires registered owner links, and
calls the resource's cleanup hook, which destroys its adapter allocations and
releases its payload. Legacy pull-based owners release their derived data at
their next use. Device-only release and plain-data expiry have narrower scopes
than full resource cleanup.

The public `@carbonenginejs/runtime/schema` entry contains only the shared
declaration vocabulary (`be`, `meta`, `type`, settings and the class-name stamp).
Its implementation lives in `blue/exposure`. The old `schema/types`
descriptor and coercion exports are removed; consumers read `VarEntry` facts
and use the registered reader, writer or values operation for conversions.
