# Independent graph foundation

This subtree uses shared constants and the Carbon records in `../blueexposure`. Blue may use it; it does not load Blue,
CjsSchema, formats, Trinity or the legacy model barrel.

CjsGraph.define(Constructor, definition) registers a stable name and the class's own
member declarations. Each member compiles once to one flat object: a `GRAPH_TYPES` entry's data,
then name, flags, edge and a slot for anything rare. Every walk, reader and writer reads that one
shape. The class's `ClassInfo` retains the compiled members and the class's facts in `declared`, among them
`bases`, its C++ base list, and `chainTo`, the class its exposure table continues into; `compiled` holds the
rows the chain flattens to, and the table each kind of operation reads (its rows and those rows by name), built
when first asked. A fact is stored once, and a lookup only where a measured benefit shows: those tables make
get, set and diff about twice as fast, and a map of every chain row by name, beside those tables, made none faster.
Member lookup walks `chainTo`, as Carbon's walks `mParentClassInfo`; the prototype chain is the bases. Default values are not cloned or instantiated, and must not later be assigned as shared
mutable instance storage.

A compiled member is a `VarEntry` row, listed in every table and never copied. The graph sets `name`,
`key` (a field), `index` (-1 for none), `role`, `type` (the VARTYPE; the row has no type-name field), `iid`,
`variable` (its BlueVariable), `direct`, `length`, `bits`, `signed`, `ctor`, `item`, `flags`, `options`,
`edgeKind`, `edgeType`, `collection` and `owner`; the schema's compile writes `edgeType` and `collection` too. `flags` is one integer: Carbon's `EDITFLAGS` from
`global/consts`, and above `EDMASK` our `GraphMemberFlags.BINARY` and `RUNTIMEONLY`, which no value
operation reads, and `NULLABLE`, a value member that may hold null. A member takes a value through WRITE, PERSIST or RPERSIST, or when it has no
access flags; READ alone refuses one.
`edgeType` is always a list, the declared class first; empty is dynamic. A definition's member may name
`row`, a row the record already holds (Blue's own, from its member table): the graph fills its fields on
that row and leaves `name`, `key`, `index`, `type`, `iid`, `signed` and `owner` as its maker set them.

A class with `ownValues` holds values that are not members, through `GetOwnValues`, `SetOwnValues`
and `IsOwnValues`: its bags carry those names beside its members.

A member with no type uses CjsGraphTypeInvalid. Registration and traversal can describe it;
any value operation throws. Give it a type by replacing the definition through CjsGraph.define.

A class's record is compiled on first use (`ClassInfo.ready`). A define bumps a global revision; a record compiled
at an older revision recompiles when next asked, so a retained `compiled` can be out of date, and a later class
changes no other record. A base given by a name must be defined first. Neither
snapshot may be mutated; nothing but enums is frozen. Replacing a definition retains class-info identity.

Compiled members preserve derived-first order, including same-name alternatives.
Filtering by flags must precede choosing one: Carbon's HIDDEN derived member can leave a base member visible.
No Blue flags are interpreted by the compiler itself.

Registration snapshots member containers and validates names before
publication. Nested metadata/default values
are borrowed declaration data and must not be mutated behind registration; replace
the definition to change them. Compilation never constructs instances or reads their
properties.

`CjsGraph.get`, `set` and `from` are one engine, options last. `copy` and `clone`
use Copier rules; clone creates its target. Set returns a values bag of what
changed, or false: a nested object read in place is a nested bag, a replaced reference
is the live object, and a changed list is its whole new plain array, so the record can
be replayed through set. The graph validates each value (`CjsGraph.valueIsValid`: the row's BlueVariable, or a handler) and tracks
changes; handlers do neither. One options record runs through a whole operation, and
nothing is allocated per member.

There is no policy class or option: Blue's rules are the graph's own behaviour, and variations
are plain options (`persistOnly`, `roundTrip`, `skipEquality`, `skipEvents`, `validate`, `idMap`,
`initialize`, `copyOverride`, `allowedOrigins`). The graph imports nothing from Blue: `Initialize`, `OnModified`
and `OnListModified` are methods on objects, and flags are data: a member carries `flags`, and a
definition says `initialize`, `notify` and `listNotify`.
Member tables are cached per class, flags and allowed row origins on the compiled record.
`allowedOrigins` applies through nested get/set/from/diff/copy/clone operations; omitted, it selects
`ClassInfo.valuesOrigins`: Carbon's rows (BLUE) and our exposed rows (BLUE_IMPOSTER). Values never read or set a
typed member with no row (CJS); `ClassInfo.typedOrigins` is for walks only (Destruct, `GetResources`). Blue's
readers and writers allow BLUE only. Metadata and own-values hooks have their separate contracts. Defaults
are compared by canonical row, not exposed name, so a filtered shadow cannot hide a changed base member.

- **Set on a live object:** IsEqual, then commitValues(changedNames), children first and once
  references resolve. It never calls Initialize.
- **from:** writes every value with no comparison and no change tracking, then Initialize once
  if the class has it, otherwise OnModified per NOTIFY member. Never both. References resolve first;
  dependencies complete before their users, including through borrowed objects. Only objects populated
  by this creation complete; cycles complete once and unread properties are not invoked.
- **copy:** Carbon's Copier. Every member is written and a change reported by AreEqual, a reference gets a new object, and a
  list is rebuilt. Initialize at the end if the target has it, even an existing one, with no
  OnModified; otherwise OnModified per changed member.
- **Lists:** a mapped list goes through its ReplaceItems on a fresh load, because ReadList
  sends LOADFINISHED (`DictReader.cpp:473-476`). A set on a live object edits it with Remove(-1)
  and Append, so it sends UNLOADSTART and INSERTED per item; an ordinary array on a live
  list-notified owner gets the same from the owner, with the old items still in place. Structure lists
  are silent. `skipEvents` writes everything raw.
`get` writes PERSIST members by default; `persistOnly: false` includes other readable members.
It leaves out what a new instance holds, by Carbon's `AreEqual` tolerance; `full: true` includes defaults among
those members. Defaults come from the first object a door creates, straight after its constructor,
or from one spare instance. `diff(object, values)` returns what `set` would change and writes
nothing; a list is one whole value. Object metadata travels as `__bluemetadata__` through the store
given to `setMetadataStore`, and `copy` leaves it. A class's presentation is on its records (`ClassInfo.ui`,
each row's `VarEntry.ui`), read and written through `ClassInfoUI`; no value operation reads it.

`_id` marks an object's first occurrence and `{ _ref }` a later one; with `_type` these are the only reserved
keys. `_type` names resolve through the shared named class registry. Each name or alias selects its own
registered factory; refusal and factory errors do not fall back to construction. A standalone graph
definition without a named registration uses its record factory or ordinary constructor. A failed
operation completes nothing and rolls nothing back.

A definition lists its class's own members; the rest come along `chainTo`. It may name
`interfaces`, the classes an instance also counts as without inheriting from them.

`CjsGraph.commitValues(object, names, options)` commits changes to its own object. It is ours: the one method
that carries what follows a change, OnModified per NOTIFY member in member-table order (those named, or with no
names all) and any event handling or similar work added later. It is what a caller uses after mutating an object
by hand. Set calls it only when it is not initializing and something changed, with exactly the names it changed
(they are its return). An OnModified or event that writes back through set or commitValues must not loop. Unknown
names throw unless `skipValidation`. It keeps no baseline and compares nothing.

ICjsGraphRoot is the optional base class: thin forwards and `__cjs`, which is null until
`CjsGraph.getState(object)` creates its CjsGraphState (`state`, `prepared`, `guid`). The state
is never a member, so no value operation reads or copies it. `IsDestructed()` is true once
`state` is above ALIVE, and false for an object with no state. Its Destruct
forwards to `CjsGraph.destruct(object, options)`, which runs once and returns whether it ran.
An object already being destructed, or destructed, answers false. Otherwise its `OnDestruct(options)`
runs, one method found by ordinary dispatch, while the object still reads as alive; an answer of
false refuses, and nothing else happens. Then the state is DESTRUCTING, `finalDelete` runs, and
the state is DESTRUCTED. It does not traverse members or clear references. An `OnDestruct` ends
with `return super.OnDestruct(options)`, or `return true` in a class with no parent that has one.

`CjsGraph.finalDelete(object)` runs an object's C++ destruction: each level's own
`destructor` (the class's `_Destructor`, the body of its Carbon destructor), derived first,
including bases, once per owning level. A `_Destructor` never calls super or another
level's. It reads and sets no state, checks no capability and enters no member; an object
whose class has no lifetime record has nothing to run.

A class declares what its instances can do in its definition: `capabilities`, a list of
`CjsGraph.Capability` names; the one name is `destruct`. `CjsGraph.destruct` throws, naming
the class, unless the class or one in its base list declares `destruct`; the exposure chain
passes none. The root declares `destruct`.

`defineLifetime(ctor, { name, bases, destructor, capabilities })` registers constructor-based ancestry
on the same class record without claiming a value definition. `isDefined` remains
false until `define` supplies the member definition; later value registration
preserves the separately registered lifetime facts. Blue supplies these facts at
class registration, without importing object readers into the graph.
Blue's declarations publish graph definitions during their shared class compile.

Manual registration through `CjsSchema.setConstructor` or `BlueClasses.RegisterClasses` registers
named factories; it does not declare graph values, before or after importing Blue. Every alias
still selects its registered factory, and an existing standalone graph definition remains unchanged.
Declare members through a `be.define({ ... })` or `meta.define({ ... })` bag (above the class, or
`be.define({ ... })(Class)` without decorator syntax) or `CjsGraph.define`. Importing Blue installs
Blue's metadata store; otherwise call `CjsGraph.setMetadataStore(store)`.

## Traversal

The graph owns traversal: one iterative depth-first walk over declared object edges, in member and list order, each
object once. A member's `edge` gives its `kind` (`embed`, `ref`, `refWeak`, `weak`), an optional child `type`
(constructor or registered name) and a `collection`. A member with no edge is a leaf and is not read. A missing or
undefined edge, a bad slot and an object that is not assignable to its declared class throw; null is absent. A plain
struct takes its declared class, and one shared plain struct must have one declared class; a class instance takes its
own. A collection is an array, or a Map or Set whose values are walked. Callbacks must not change topology or
declarations; a define during a walk throws. Each call depth keeps its own stack and marks between walks: a mark is the
walk's pass number in a WeakMap, overwritten in place, so a repeat walk allocates nothing and keeps nothing alive. Only
a plain struct also records its declared class. A finished or failed walk holds no graph object.

`CjsGraph.traverse(root, visit, options)` is the ad hoc walk. `options.edges` defaults to embed and ref, what an
object holds strongly; weak and refWeak are added by asking (refWeak keeps its target alive without owning it).
`options.acceptMember(member, classInfo)` filters members before inherited names resolve, per class, and must answer
the same for a class for as long as it is passed: a depth keeps the member lists of its last edges and acceptMember.
`visit(object, classInfo, parent, member, index)` is told where the object was found, as Carbon's EnumerateChildren
callbacks are (`Find.h`): `parent` and `member` are null for the root, and `index` is the position in the member's
collection, -1 for a direct member. It may return false to skip the object's children. `options.revisit`, with the
same arguments, is told of every later sighting of an object the walk already visited. A walk that wants a table from
object to where it was first found keeps its own Map and clears it when it ends. It returns the number of objects
visited.

`CjsGraph.select(root, plan, visit)` is the targeted walk, with a plan from
`CjsGraph.compileSelection({ matchClass, edges?, acceptMember? }, diagnostics?)`. The plan is compiled once per class,
without reading instances: which classes match, and which members can reach a match, through registered subclasses,
interfaces and class cycles; a dynamic or unregistered target counts as reachable, and `diagnostics` lists those. A
define recompiles it before the next walk. The walk enters only those members and calls `visit` for a matching object
only; false skips below that object, as Find's `prune` does. It does not read the branches it skips, so it does not
check them; `traverse` does. Its visitor gets where a match was found; later sightings are not reported.
`GetResources` is `select` with the resource plan. Carbon walks its member tables every time and has no compiled plan.

`CjsGraph.enumerateChildren(obj, onAttribute, onListItem, onDictItem, filter, allowedOrigins?)` is Carbon's
`EnumerateChildren` (`Find.h`): one object's children, each with its member and index, by Carbon's rows along the
exposure chain, or with `ClassInfo.typedOrigins` every typed member along the JavaScript `extends` chain. Blue's Find
ports (`Find`, `FindRoute`, `FindFirstRoute`, `FindAllReferences`, `FindInterface`, `FindReference`) and
`blue.EnumerateChildren` run on it with Carbon's own stacks and seen sets, so their results keep Carbon's order. It
reads storage as Carbon reads a member at its offset, never through an accessor, where `traverse` reads by key.

`test/resource/graph-selection-production.test.js` checks selection on the registered classes and real content
through tools-core: SOF ships, explosions, missiles, interiors, hangars, a scene holding six ships, and a doll.
`GetResources` and two other plans must equal what a full traversal over the same edges matches, in order.

graphTypes.js exports the sole Carbon VARTYPE enum with unchanged names and values.
A leaf value goes through its row's BlueVariable (`CjsGraph.value*`); objects and containers of values through the handlers
under types/, found by the row's type (`CjsGraph._handlerOf`). ICjsGraphRoot provides operation forwards.
