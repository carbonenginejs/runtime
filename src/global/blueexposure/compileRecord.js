// The compile of a class into its Blue type information (Blue plan step 6), at its define: ClassInfo with its
// VarEntry rows, and on first use the readers' table of persisted rows. A define builds its class's record from its
// bag and the declarations its decorators collected (graph plan step 5d C12b moved it here from blue/schema). The Blue
// facts are `ClassInfo.define`'s, each row `VarEntry.create__Member`'s.
//
// A class's declarations are collected while it is declared and kept on its record when it is defined
// (`ClassInfo._schemaDeclarations`). They are transient: read only by the CjsSchema view; removed at step 8b. Until
// then the compile reads them too, for a recompile and for a subclass's inherited rows.
//
// A late change to a registered class - a chain, an interface or a base declared at module bottom after define -
// recompiles it into the same ClassInfo object, so whatever holds it sees the change, and so do the classes that chain
// to it.
//
// Bridge: what the compile needs from above global/blueexposure (the graph's definition and member compile, the graph
// type table, compose's tables and the transport rule) is installed by CjsSchema at load (installClassInfoCompile),
// until graph plan step 10 moves _defineType, _record and cast onto ClassInfo.
import { BlueStructureDataType, EDITFLAGS } from "../consts/blue.js";
import { CJS_CLASS_NAME, getRegisteredClassName } from "./className.js";
import { ClassRegistrarNullFactory, getRegisteredConstructor, registerClass } from "./registry.js";
import { getSettings, mergeMemberMetadata } from "./meta.js";
import { isAbstractMethod } from "./abstract.js";
import { ClassInfo } from "./ClassInfo.js";
import { ClassInfoUI } from "./ClassInfoUI.js";
import { VarEntry } from "./VarEntry.js";

// The bridge's installed host (installClassInfoCompile), named as the modules above export them.

/** The graph (global/graph/CjsGraph.js): define, compileMember, defineLifetime, hasLifetime, checkCapabilities. */
let CjsGraph = null;
/** The graph's type table (global/graph/graphTypes.js). @type {object} */
let GRAPH_TYPES = null;
/** The graph's member flags (global/graph/graphTypes.js). @type {object} */
let GraphMemberFlags = null;
/** Compose's base list (blue/compose/interface.js). @type {(Constructor: Function) => Function[]} */
let baseList = null;
/** Compose's exposure parent (blue/compose/interface.js). @type {(Constructor: Function) => (Function|null)} */
let exposureChainTo = null;
/** Compose's interfaces, own and inherited (blue/compose/interface.js). @type {(Constructor: Function) => Set<Function>} */
let mappedInterfaces = null;
/** Compose's own interface table (blue/compose/interface.js). @type {(Constructor: Function) => Function[]} */
let ownMappedInterfaces = null;
/** Compose's graph type publication (blue/compose/interface.js). @type {(Constructor: Function) => void} */
let registerGraphType = null;
/** Whether values carry a declaration (blue/compose/fieldFlags.js). @type {(field: object) => boolean} */
let isTransportedDeclaration = null;

/** Ownership of the graph view on the existing record; explicit standalone definitions carry no mark. */
const SCHEMA_DEFINITION = Symbol("schema graph definition");

/** Every class compiled so far, for a late change to a base class to reach its subclasses. */
const COMPILED = new Set();

/**
 * The nearest superclass with a registered name, where a class's own rows end.
 *
 * @param {Function} Constructor The class.
 * @returns {Function|null} The parent class, or null.
 */
function registeredParent(Constructor)
{
  for (let type = Object.getPrototypeOf(Constructor); type && type !== Function.prototype; type = Object.getPrototypeOf(type))
  {
    if (getRegisteredClassName(type)) return type;
  }
  return null;
}

/**
 * The accessor descriptor for a key, wherever it is on the prototype chain.
 *
 * @param {object} prototype The class prototype.
 * @param {string} key The property key.
 * @returns {PropertyDescriptor|null} The descriptor, or null.
 */
function findDescriptor(prototype, key)
{
  for (let target = prototype; target; target = Object.getPrototypeOf(target))
  {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor) return descriptor;
  }
  return null;
}

/** The classes whose ClassInfo chains to each class's, so a recompile reaches them. */
const CHAINED_FROM = new WeakMap();

// ---------------------------------------------------------------------------------------------------------------
// A class's declarations: what its decorators, its definition and its bag declared, collected while it is declared
// and kept on its record once it is defined. CjsSchema's writers fill them; the compile and the CjsSchema view read
// them. Transient, removed at step 8b.
// ---------------------------------------------------------------------------------------------------------------

/**
 * One class's declarations.
 *
 * @typedef {object} ClassDeclarations
 * @property {string|null} className The name its definition registers.
 * @property {Array<{entry: object, legacy: boolean, isAlias?: boolean, aliasOf?: object}>} declarations Its member and
 *   property declarations, in the order they were declared: a decorated key (`legacy`), a row of its own (an alias or an
 *   indexed row) or a definition's table entry.
 * @property {Map<string, object>} legacyDeclarationsByKey The decorated declarations by JavaScript key.
 * @property {Map<string, object>} membersByIdentity The member declarations by key, name and index.
 * @property {Map<string, object>} propertiesByIdentity The property declarations by key, name and index.
 * @property {object[]} methods Its own method declarations, in the order they were declared.
 * @property {Map<string, object>} methodsByName Its own method declarations by name.
 * @property {boolean} [registered] Whether its define sealed them, with the tables below.
 */

/** Each class's declarations while it is declared, before its define keeps them on its record. */
const PENDING = new WeakMap();

/**
 * A class's declarations: on its record once it is defined, else the ones being collected, else null.
 *
 * @param {*} Constructor The class.
 * @returns {ClassDeclarations|null} Its declarations.
 */
export function declarationsOf(Constructor)
{
  if (typeof Constructor !== "function") return null;
  return ClassInfo._byType.get(Constructor)?._schemaDeclarations ?? PENDING.get(Constructor) ?? null;
}

/**
 * A class's declarations, begun empty when it has none yet.
 *
 * @param {Function} Constructor The class.
 * @returns {ClassDeclarations} Its declarations.
 */
export function declarationsFor(Constructor)
{
  let own = declarationsOf(Constructor);
  if (own === null)
  {
    own = {
      className: null,
      carbon: null,
      unused: null,
      declarations: [],
      legacyDeclarationsByKey: new Map(),
      membersByIdentity: new Map(),
      propertiesByIdentity: new Map(),
      methods: [],
      methodsByName: new Map()
    };
    PENDING.set(Constructor, own);
  }
  return own;
}

/**
 * Whether a class's define has sealed its declarations, which fixes its member table.
 *
 * @param {*} Constructor The class.
 * @returns {boolean} Whether it has.
 */
export function isRegisteredClass(Constructor)
{
  return declarationsOf(Constructor)?.registered === true;
}

/**
 * The class and each ancestor that has declarations, base first.
 *
 * @param {Function} Constructor The class.
 * @returns {Function[]} The classes.
 */
export function declarationLineage(Constructor)
{
  const lineage = [];
  for (let current = Constructor; typeof current === "function"; current = Object.getPrototypeOf(current))
  {
    if (declarationsOf(current) !== null) lineage.push(current);
  }
  return lineage.reverse();
}

/**
 * Whether a record only hosts the indexed rows of its array: its elements declare, it does not.
 *
 * @param {ClassDeclarations} own The class's declarations.
 * @param {object} record The record.
 * @returns {boolean} Whether it does.
 */
function isIndexHostOnly(own, record)
{
  return record.legacy && !record.entry.exposure && !record.entry.edit
    && own.declarations.some(other => other.isAlias && other.entry.index !== undefined && other.entry.key === record.entry.key);
}

/**
 * A class's compatibility fields: its decorated declarations by JavaScript key, each named by its key. Never read by
 * a native reader.
 *
 * @param {ClassDeclarations} own The class's declarations.
 * @returns {object[]} The fields.
 */
function legacyFields(own)
{
  return own.declarations.filter(record => record.legacy && !isIndexHostOnly(own, record)).map(({ entry }) =>
  {
    const field = { name: entry.key };
    for (const [ namespace, value ] of Object.entries(entry))
    {
      if ([ "name", "key", "role", "index", "declaringClass" ].includes(namespace)) continue;
      field[namespace] = value;
    }
    return field;
  });
}

/** Float vector types whose components are float32, for an indexed row on one of them. */
const FLOAT_VECTOR_TYPES = new Set([ "vec2", "vec3", "vec4", "quat", "color" ]);

/** The namespaces an indexed or second row keeps its own; it takes the rest from its member's declaration. */
const ROW_OWN_NAMESPACES = new Set([ "name", "key", "role", "index", "declaringClass", "edit", "carbon", "exposure", "property", "impl", "mapsInherited" ]);

/**
 * Every member or property declaration along `extends`, derived class first, without merging by name: the table the
 * class's define sealed, or for a class that never registered, its lineage's now. A record that only hosts indexed
 * rows is left out.
 *
 * @param {Function} Constructor The class.
 * @param {"member"|"property"} role Which declarations.
 * @returns {object[]} The declarations, resolved (`resolveInheritedDeclaration`).
 */
export function canonicalDeclarations(Constructor, role)
{
  const own = declarationsOf(Constructor);
  if (own?.registered) return role === "member" ? own.effectiveMembers : own.effectiveProperties;
  const declarations = [];
  for (const current of declarationLineage(Constructor).reverse())
  {
    const declared = declarationsOf(current);
    for (const record of declared.declarations)
    {
      const { entry } = record;
      if (entry.role !== role || isIndexHostOnly(declared, record)) continue;
      declarations.push(resolveInheritedDeclaration(current, record));
    }
  }
  return declarations;
}

/**
 * A declaration as the class holds it. A decorated redeclaration of an inherited member starts from the inherited
 * record: each namespace merges key by key (`mergeMemberMetadata`), so a subclass restating only
 * a `meta.ui` bag keeps the parent's Blue flags, type and UI. Identity (name, key, role, index, declaring
 * class) stays the subclass's. A definition's table entries are complete and never merge, and the walk takes only the
 * nearest inherited declaration, itself resolved. A second or indexed row takes its member's type and facts (an indexed
 * row's type is its array's item type, or float32 for a float vector's component).
 *
 * @param {Function} Owner The class that declared the record.
 * @param {object} record The record.
 * @returns {object} The declaration.
 */
function resolveInheritedDeclaration(Owner, record)
{
  const { entry } = record;
  if (record.isAlias)
  {
    const host = record.aliasOf ?? declarationsOf(Owner).legacyDeclarationsByKey.get(entry.key);
    const base = host ? resolveInheritedDeclaration(Owner, host) : {};
    const shared = Object.fromEntries(Object.entries(base).filter(([ namespace ]) => !ROW_OWN_NAMESPACES.has(namespace)));
    if (entry.index !== undefined && shared.type?.itemType !== undefined) shared.type = shared.type.itemType;
    else if (entry.index !== undefined && FLOAT_VECTOR_TYPES.has(shared.type?.kind)) shared.type = { kind: "float32" };
    return { ...shared, ...entry };
  }
  if (!record.legacy || (entry.exposure && !entry.mapsInherited)) return entry;
  for (const Parent of declarationLineage(Object.getPrototypeOf(Owner)).reverse())
  {
    const inherited = declarationsOf(Parent).declarations.find(({ entry: candidate }) =>
      candidate.key === entry.key && candidate.role === entry.role && candidate.index === entry.index);
    if (!inherited) continue;
    const merged = mergeMemberMetadata({ ...resolveInheritedDeclaration(Parent, inherited) }, entry);
    merged.name = entry.name;
    return merged;
  }
  return entry;
}

/**
 * A class's compatibility fields merged by JavaScript key along `extends`, base first: the table
 * its define sealed, or for a class that never registered, its lineage merged now.
 *
 * @param {Function} Constructor The class.
 * @returns {object[]} The fields.
 */
export function effectiveFields(Constructor)
{
  const own = declarationsOf(Constructor);
  return own?.registered ? own.effectiveFields : computeEffectiveFields(Constructor);
}

/**
 * The lineage walk and merge a class's define does once.
 *
 * @param {Function} Constructor The class.
 * @returns {object[]} The fields.
 */
function computeEffectiveFields(Constructor)
{
  const ordered = [];
  const byName = new Map();
  for (const current of declarationLineage(Constructor))
  {
    const own = declarationsOf(current);
    for (const field of legacyFields(own))
    {
      const existing = byName.get(field.name);
      if (existing) mergeMemberMetadata(existing, field);
      else
      {
        const merged = mergeMemberMetadata({ name: field.name }, field);
        ordered.push(merged);
        byName.set(field.name, merged);
      }
    }
  }
  return ordered;
}

/**
 * A class's method declarations by name, its own merged over its ancestors': an inherited method reports the
 * declaration of the class that declares it. An inherited `abstract` status describes the base's generated thrower;
 * where the function this class reaches is a real body, the class implements it, as a C++ override of a pure virtual
 * does, so the status is not carried.
 *
 * @param {Function} Constructor The class.
 * @returns {Map<string, object>} The methods.
 */
function computeEffectiveMethods(Constructor)
{
  const byName = new Map();
  for (const current of declarationLineage(Constructor))
  {
    for (const method of declarationsOf(current).methods)
    {
      const existing = byName.get(method.name);
      byName.set(method.name, mergeMemberMetadata(existing ? { ...existing } : { name: method.name }, method));
    }
  }
  for (const [ name, method ] of byName)
  {
    if (method.impl?.status !== "abstract") continue;
    const value = findDescriptor(Constructor.prototype, name)?.value ?? Object.getOwnPropertyDescriptor(Constructor, name)?.value;
    if (typeof value !== "function" || isAbstractMethod(value)) continue;
    const { abstract, status, ...impl } = method.impl;
    void abstract; void status;
    if (Object.keys(impl).length) method.impl = impl;
    else delete method.impl;
  }
  return byName;
}

/**
 * Seals a class's declarations at its define, once: Carbon's `BlueRttiType` is built from the class's `ClassInfo` and
 * cached on it (BlueClasses.cpp:586-593). The flattened tables are built, and the declarations are kept on the class's
 * record. Any later change to the class's members is an error; a later method reaches only its own table.
 *
 * @param {Function} Constructor The class being defined.
 * @param {(own: ClassDeclarations) => void} reject Checks the sealed tables; it throws to refuse the class.
 * @returns {ClassDeclarations} The declarations.
 */
export function sealDeclarations(Constructor, reject)
{
  const own = declarationsFor(Constructor);
  const fields = computeEffectiveFields(Constructor);
  own.effectiveMembers = canonicalDeclarations(Constructor, "member");
  own.effectiveProperties = canonicalDeclarations(Constructor, "property");
  own.effectiveFields = fields;
  own.effectiveFieldsByName = new Map(fields.map(field => [ field.name, field ]));
  own.effectiveMethodsByName = computeEffectiveMethods(Constructor);
  reject(own);
  own.registered = true;
  const ci = ClassInfo.getData(Constructor);
  if (ci !== null)
  {
    ci._schemaDeclarations = own;
    PENDING.delete(Constructor);
  }
  return own;
}

/**
 * Declarations in Carbon's member order where a class declares an exposure bag (decorator-upgrade.md § 000a): derived
 * class first, then each parent along `extends`, as `BlueMemberIterator` walks (BlueMemberIterator.cpp:59-118), each
 * class's in its bag's row order; declarations its bag does not list follow its rows in their given order. Unchanged
 * when no class on the chain has a bag with rows.
 *
 * @param {Function} Constructor The class.
 * @param {object[]} fields Its declarations.
 * @returns {object[]} The same declarations, in that order.
 */
export function orderByRows(Constructor, fields)
{
  let any = false;
  for (let owner = Constructor; typeof owner === "function" && !any; owner = Object.getPrototypeOf(owner))
    any = declarationsOf(owner)?.exposureRows !== undefined;
  if (!any) return fields;
  const result = [], placed = new Set();
  for (let owner = Constructor; typeof owner === "function"; owner = Object.getPrototypeOf(owner))
  {
    const own = fields.filter(field => field.declaringClass === owner);
    const rows = declarationsOf(owner)?.exposureRows;
    if (rows)
    {
      const rank = new Map(rows.map((row, index) => [ row.name, index ]));
      own.sort((a, b) => (rank.get(a.name) ?? rows.length) - (rank.get(b.name) ?? rows.length));
    }
    for (const field of own)
    {
      result.push(field);
      placed.add(field);
    }
  }
  // Declarations owned outside the prototype chain (none today) keep their place at the end.
  for (const field of fields) if (!placed.has(field)) result.push(field);
  return result;
}

/**
 * A declaration copied for the compile, its identity first.
 *
 * @param {object} entry The declaration.
 * @returns {object} The copy.
 */
function copyDeclaration(entry)
{
  const result = { name: entry.name, key: entry.key, role: entry.role, declaringClass: entry.declaringClass };
  if (Object.hasOwn(entry, "index")) result.index = entry.index;
  for (const [ namespace, value ] of Object.entries(entry))
  {
    if (namespace === "name" || namespace === "key" || namespace === "role" || namespace === "index" || namespace === "declaringClass") continue;
    result[namespace] = value;
  }
  return result;
}

/**
 * A class's declarations as the compile reads them: its members and properties along `extends`, derived class first,
 * its own methods, its layout and its class facts, with each enum and chooser left as the name it declares (a class's
 * own enum may register after its define; the row resolves it on first read).
 *
 * @param {Function} type The class.
 * @returns {{className: (string|null), members: object[], properties: object[], methods: object[], structureDefinition: (object|undefined), interface: (boolean|undefined), unused: (string[]|undefined)}} The declarations.
 */
function declaredSchema(type)
{
  const own = declarationsOf(type);
  const result = {
    className: getRegisteredClassName(type),
    members: canonicalDeclarations(type, "member").map(copyDeclaration),
    properties: canonicalDeclarations(type, "property").map(copyDeclaration),
    methods: (own?.methods ?? []).map(method => ({ ...method }))
  };
  if (own?.structureDefinition) result.structureDefinition = own.structureDefinition;
  if (own?.interface) result.interface = true;
  if (own?.unused?.length) result.unused = [ ...own.unused ];
  return result;
}

/** What a class that declares no capability has. */
const NO_CAPABILITIES = [];

/**
 * The capabilities a class's own definition declares (CjsGraph.Capability names), not its bases'.
 *
 * @param {Function} Constructor The class.
 * @returns {string[]} The declared list, empty when the class declares none.
 */
export function declaredCapabilities(Constructor)
{
  return declarationsOf(Constructor)?.capabilities ?? NO_CAPABILITIES;
}

// ---------------------------------------------------------------------------------------------------------------
// The compile.
// ---------------------------------------------------------------------------------------------------------------

/**
 * Builds a defined class's record from its bag and its declarations: its registration (Carbon's `ClassRegistration`,
 * whose `mType` is the record, BlueTypes.h:409-419), then every field the compile assigns. The record itself was made
 * first, by the define (`new ClassInfo(Class, bag)`), and the declarations were sealed.
 *
 * @param {Function} Constructor The class, defined.
 * @returns {ClassInfo} Its record.
 */
export function defineClassInfo(Constructor)
{
  const own = declarationsOf(Constructor);
  // BLUE_REGISTER_ABSTRACT_CLASS gives a callable refusal factory and DISABLE_PYTHON_CONSTRUCTION (1); an interface
  // identity has no factory either.
  const refuses = own.abstract === true || own.interface === true;
  registerClassInfo({
    name: own.className, type: Constructor, createFn: refuses ? ClassRegistrarNullFactory : undefined,
    flags: refuses ? 1 : 0, classInfo: classInfoOf(Constructor)
  });

  const ci = compileRecord(Constructor);

  ClassInfoUI.setData(Constructor, { members: declaredMemberUI(Constructor, ci) });
  return ci;
}

/**
 * The `meta.ui` bags of a class's own declarations, by the exposed name of the row each declaration compiled to,
 * for `ClassInfoUI.setData`. A redeclared inherited member's bag holds what it inherits beside what it restates
 * (`resolveInheritedDeclaration`).
 *
 * @param {Function} Constructor The class, compiled.
 * @param {ClassInfo} ci Its record.
 * @returns {Object<string, object>} The bags by exposed name.
 * @throws {TypeError} For a bag on a field of the class, or of a helper class it takes rows from, with no row.
 */
function declaredMemberUI(Constructor, ci)
{
  const members = {}, keys = new Set();
  for (const row of ci.memberTable)
  {
    const declaration = ci.declarationOf(row);
    keys.add(declaration.key ?? declaration.name);
    if (declaration.ui !== undefined) members[row.name] = declaration.ui;
  }

  // The classes whose declarations are this class's own rows, as compileRecord takes them: the class and the
  // unregistered helpers between it and its registered parent, which have no define of their own.
  const Parent = registeredParent(Constructor), own = new Set();
  for (let type = Constructor; type && type !== Parent; type = Object.getPrototypeOf(type)) own.add(type);

  const schema = declaredSchema(Constructor);
  for (const declaration of [ ...schema.members, ...schema.properties ])
  {
    if (declaration.ui === undefined || !own.has(declaration.declaringClass) || keys.has(declaration.key ?? declaration.name)) continue;
    throw new TypeError(`${getRegisteredClassName(Constructor)}.${declaration.key ?? declaration.name}: meta.ui on a field with no row; expose it, or drop the bag.`);
  }
  return members;
}

/**
 * Compiles a class into its ClassInfo, or recompiles it into the one it already has: its Blue facts through
 * `ClassInfo.define`, from its declarations, then the graph's definition.
 *
 * The class's own rows are what it declares, and what unregistered helper classes
 * between it and its nearest registered JS ancestor declare. `parentClassInfo`
 * follows `EXPOSURE_CHAINTO`, never `extends`, as Carbon's does.
 *
 * @param {Function} Constructor The class.
 * @returns {ClassInfo} Its information, stored for `ClassInfo.exposeToBlue`.
 */
function compileRecord(Constructor)
{
  registerGraphType(Constructor);
  registerGraphLifetime(Constructor);
  const schema = declaredSchema(Constructor);
  const ci = ClassInfo.getData(Constructor);
  COMPILED.add(Constructor);
  const previousParent = ci.parentClassInfo?.ctor ?? null;

  // The class's own facts beside its rows.
  ci.interface = schema.interface === true;
  ci.unused = schema.unused ? [ ...schema.unused ] : [];
  // A setting registers when its static initialises, which may follow the define; meta's setting adds a later one.
  ci.settings = getSettings().filter(entry => entry.owner === Constructor);

  const Parent = registeredParent(Constructor);
  const own = new Set();
  for (let type = Constructor; type && type !== Parent; type = Object.getPrototypeOf(type)) own.add(type);
  // Carbon's member-table order where the class declares an exposure bag (orderByRows).
  // Only exposed members enter the table, as only Carbon's MAP_* macros fill mMemberTable (BlueExposureMacros.h:149-155):
  // Carbon's exposure (`be`) and ours (`meta.mapAttribute`). A typed or edit-flagged field without exposure is private and
  // stays out.
  const declared = [ ...schema.members, ...schema.properties ];

  // Edit flags are what an exposure macro writes; on a stored member with no exposure they would be dropped silently. A
  // property's flags are read from its accessors (CjsSchema), not declared, so only members are checked.
  for (const member of schema.members)
  {
    if (!member.exposure && own.has(member.declaringClass) && (VarEntry.getDeclaredEditFlags(member) & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK)) !== 0)
    {
      throw new Error(`${getRegisteredClassName(Constructor)}.${member.name}: edit flags without exposure: use be.mapAttribute or meta.mapAttribute`);
    }
  }

  // The own MAP_INTERFACE table as compose holds it; the define puts IRoot first when compose, defined before IRoot
  // registers, has not.
  const interfaces = [];
  for (const Interface of ownMappedInterfaces(Constructor)) interfaces.push(getRegisteredClassName(Interface));
  const Chained = exposureChainTo(Constructor);
  ClassInfo.define(Constructor, {
    interfaces,
    chainTo: Chained,
    members: orderByRows(Constructor, declared.filter(member => member.exposure)).filter(member => own.has(member.declaringClass)),
    methods: schema.methods
  });
  if (previousParent && previousParent !== Chained) CHAINED_FROM.get(previousParent)?.delete(Constructor);
  if (Chained) (CHAINED_FROM.get(Chained) ?? CHAINED_FROM.set(Chained, new Set()).get(Chained)).add(Constructor);

  const graphRows = new Map();
  for (const row of ci.memberTable) graphRows.set(ci.declarationOf(row), row);

  // The class is declared: the graph holds its definition from here, and again after each recompile.
  if (getRegisteredConstructor(schema.className) === Constructor
    && (ci.declared === null || ci.declared[SCHEMA_DEFINITION] === true))
    publishGraphDefinition(Constructor, schema.className, schema, ci, graphRows);

  // The classes chaining to this one see its new rows through parentClassInfo; their own derived state
  // (method tables, persisted members) is rebuilt.
  for (const Child of CHAINED_FROM.get(Constructor) ?? []) if (ClassInfo._byType.get(Child)?.exposed) compileRecord(Child);
  return ci;
}

/**
 * Publishes the graph's view of this compile's declarations and actual rows.
 *
 * Temporary selection and row associations are discarded; ClassInfo owns the resulting rows.
 *
 * @param {Function} Constructor The class.
 * @param {string} name Its graph name.
 * @param {object} schema The declarations already read by this compile.
 * @param {ClassInfo} ci The shared record.
 * @param {Map<object, VarEntry>} rows This compile's declaration-to-row associations.
 * @returns {ClassInfo} The shared record.
 */
function publishGraphDefinition(Constructor, name, schema, ci, rows)
{
  const own = new Set(), Parent = registeredParent(Constructor);
  for (let type = Constructor; type && type !== Parent; type = Object.getPrototypeOf(type)) own.add(type);
  const fields = [], names = new Set();
  for (const declarations of [ schema.members, schema.properties ])
  {
    for (const field of declarations)
    {
      if (!own.has(field.declaringClass) || names.has(field.name) || !isTransportedDeclaration(field)) continue;
      names.add(field.name);
      fields.push(field);
    }
  }
  const ordered = orderByRows(Constructor, fields);
  const carried = new Set(ordered.map(field => rows.get(field)));
  for (const row of ci.memberTable)
  {
    if (!carried.has(row)) CjsGraph.compileMember({ ...graphMember(ci.declarationOf(row)), row });
  }

  const mapped = mappedInterfaces(Constructor), parent = Object.getPrototypeOf(Constructor);
  const chained = exposureChainTo(Constructor), definition = schema.structureDefinition;
  let layout = null;
  if (definition)
  {
    const keys = new Map(schema.members.map(member => [ member.name, member.key ]));
    layout = {
      size: definition.size, boundaries: definition.boundaries ?? [],
      // Each field as BlueStructureDefinition holds it (IBlueStructureList.h:116-122): m_name, m_dataType as its
      // Be::BlueStructureDataType code, m_offset. typeName is the schema type name the YAML item write reads;
      // type, signed and length are the field's type as a row holds it, as structureLayout reads it.
      fields: definition.members.map(({ name: field, offset, dataType, type }) =>
      {
        const code = Object.hasOwn(BlueStructureDataType, dataType) ? BlueStructureDataType[dataType] : undefined;
        if (code === undefined) throw new TypeError(`${name}.${field}: ${dataType} is not a Be::BlueStructureDataType`);
        const declared = VarEntry.declaredMemberType({ kind: type });
        return { name: field, key: keys.get(field), offset, dataType: code, typeName: type, type: declared.type, signed: declared.signed, length: declared.length };
      })
    };
  }
  return CjsGraph.define(Constructor, {
    [SCHEMA_DEFINITION]: true,
    name,
    customPersist: mapped.has(getRegisteredConstructor("ICustomPersist")),
    list: mapped.has(getRegisteredConstructor("IList")),
    proxy: mapped.has(getRegisteredConstructor("IBlueObjectProxy")),
    layout,
    ownValues: Constructor.ownValues === true,
    // The own table as registerGraphType published it; names resolve when the record compiles.
    interfaces: ci._typeDeclaration?.interfaces?.slice() ?? [],
    bases: parent === Function.prototype ? baseList(Constructor).slice() : [ parent, ...baseList(Constructor) ],
    chainTo: chained === null ? null : getRegisteredClassName(chained),
    members: ordered.map(field =>
    {
      const member = graphMember(field), row = rows.get(field);
      if (row !== undefined) member.row = row;
      return member;
    })
  });
}

/**
 * The graph fields of one declaration; Carbon's row fields remain on the supplied VarEntry.
 *
 * Uses the same type translation as the native member table.
 *
 * @param {object} field The declaration.
 * @returns {object} Graph member input.
 */
function graphMember(field)
{
  const declared = VarEntry.declaredMemberType(field.type, field.key);
  return {
    name: field.name, key: field.key, index: field.index, role: field.role,
    // The IID a row the graph makes holds; a row the compile made has it already.
    iid: VarEntry.rowIid(field.type, declared),
    // The enum a row the graph makes keeps; a row the compile made has it already.
    enumType: field.enum?.enumType ?? null,
    flags: VarEntry.getDeclaredEditFlags(field)
      | (field.type?.binary === true ? GraphMemberFlags.BINARY : 0)
      | (field.type?.runtimeOnly === true ? GraphMemberFlags.RUNTIMEONLY : 0)
      | (field.type?.nullable === true ? GraphMemberFlags.NULLABLE : 0),
    ...declared.graph
  };
}

/**
 * Supplies own teardown facts at class registration, independently of graph value registration:
 * the base list, the class's own _Destructor and its declared capabilities. OnDestruct is found by
 * ordinary dispatch. A class with nothing to end gets no record here (its definition gives the graph one
 * that ends nothing): one that declares no capability,
 * has no _Destructor of its own, and has no base with a record. A class Blue knows only by its
 * JavaScript parent (no definition, no declared base list) keeps the record it gave the graph itself.
 *
 * Constructor identities carry native base lists without loading readers or compiling values.
 *
 * @param {Function} Constructor The class being compiled.
 * @param {Set<Function>} [visited] Current ancestry, including repeated/multiple bases.
 * @returns {void}
 */
function registerGraphLifetime(Constructor, visited = new Set())
{
  if (visited.has(Constructor)) return;
  visited.add(Constructor);
  const parent = Object.getPrototypeOf(Constructor);
  const bases = parent === Function.prototype || parent === Object || parent === null
    ? baseList(Constructor) : [ parent, ...baseList(Constructor) ];
  for (const base of bases) registerGraphLifetime(base, visited);
  // Only the class's own name: an inherited one names its parent. An unnamed class registers when it is defined.
  if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !Object.hasOwn(Constructor, "className")) return;
  const name = getRegisteredClassName(Constructor);
  if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !baseList(Constructor).length && CjsGraph.hasLifetime(Constructor)) return;
  const destructor = Object.getOwnPropertyDescriptor(Constructor.prototype, "_Destructor");
  const capabilities = CjsGraph.checkCapabilities(declaredCapabilities(Constructor), name);
  if (!destructor && !capabilities.length && !CjsGraph.hasLifetime(Constructor) && !bases.some(base => CjsGraph.hasLifetime(base))) return;
  CjsGraph.defineLifetime(Constructor, { name, bases, destructor: destructor ? destructor.value : null, capabilities });
}

/**
 * A structure list's layout: the item class's `meta.struct` record, each field as
 * an entry the handlers read as a member.
 *
 * @param {string|Function} itemClass The item class, or its registered name.
 * @returns {{size: number, boundaries: number[], Item: Function, fields: object[], definition: object}} The layout.
 * @throws {TypeError} When the item class is unregistered or declares no structure.
 */
export function structureLayout(itemClass)
{
  const Item = typeof itemClass === "function" ? itemClass : getRegisteredConstructor(itemClass);
  if (!Item) throw new TypeError(`Black struct item class ${itemClass} is not registered (import its package)`);
  const definition = declarationsOf(Item)?.structureDefinition;
  if (!definition) throw new TypeError(`Black struct ${getRegisteredClassName(Item)} has no structureDefinition`);
  const declarations = new Map();
  for (const member of canonicalDeclarations(Item, "member"))
  {
    if (member.role === "member" && !declarations.has(member.name)) declarations.set(member.name, member);
  }
  const fields = definition.members.map(field =>
  {
    const declaration = declarations.get(field.name);
    const type = VarEntry.declaredMemberType({ kind: field.type });
    return {
      name: field.name, key: declaration.key, index: declaration.index ?? -1, type: type.type, notify: false, isProperty: false,
      signed: type.signed, length: type.length, iids: [], iid: type.iid, collection: type.collection, keepsNulls: false,
      structure: null, offset: field.offset
    };
  });
  return { size: definition.size, boundaries: definition.boundaries ?? [], Item, fields, definition };
}

/**
 * A class's ClassInfo object, marked exposed. The define made it; the compile fills it.
 *
 * @param {Function} Constructor The class.
 * @returns {ClassInfo} Its one ClassInfo.
 */
export function classInfoOf(Constructor)
{
  const ci = ClassInfo.getData(Constructor);
  ci.exposed = true;
  return ci;
}

/**
 * Registers one class, Carbon's `ClassRegistration`, whose `mType` is the
 * class's ClassInfo (BlueTypes.h:409-419). The schema's define, `setConstructor`
 * and `BlueClasses._RegisterSingleClass` all register through here.
 *
 * @param {{name: string, type: Function, createFn?: Function, flags?: number, classInfo?: ClassInfo}} registration The entry.
 *   Without `classInfo`, the class's own record is used, or made under the registration's name. The record holds the
 *   factory and flags too, since ours has one record per class where Carbon has a registration beside its ClassInfo.
 * @returns {boolean} True when registered; a duplicate logs and returns false.
 */
export function registerClassInfo(registration)
{
  // registerClass rejects a non-constructor; compiling one first would fail on its missing prototype instead.
  const isConstructor = typeof registration.type === "function";
  let classInfo = registration.classInfo ?? (isConstructor ? ClassInfo.getData(registration.type) : null);
  // A registration names its class: the first registration of a class with no record makes it under that name.
  if (classInfo === null && isConstructor)
    classInfo = new ClassInfo(registration.type, { name: registration.name });
  // The registry's own default, made here so the record and the registration hold one function.
  const createFn = registration.createFn ?? (isConstructor ? () => new registration.type() : undefined);
  if (!registerClass({ ...registration, createFn, classInfo })) return false;
  // The first registration's, as the registry keeps the first of a name; unregisterClass moves it on.
  if (classInfo.createFn === null)
  {
    classInfo.createFn = createFn;
    classInfo.flags = registration.flags ?? 0;
  }
  return true;
}

/**
 * Recompiles a class whose ClassInfo has been compiled, into the same object, from its declarations read again (a
 * method row mapped after its define); nothing for one that has not.
 *
 * @param {Function} Constructor The class.
 * @returns {void}
 */
export function recompileClassInfo(Constructor)
{
  if (!COMPILED.has(Constructor)) return;
  compileRecord(Constructor);
}

/**
 * A decorator changed a class's bases, interfaces or chain: recompile it and
 * every compiled subclass, which may read its tables. Lifetime bases register
 * even for unexposed infrastructure; value ClassInfo still waits for define.
 *
 * @param {Function} Changed The class.
 */
function onExposureChanged(Changed)
{
  // Unexposed infrastructure can compose native bases without ever defining a Blue class.
  registerGraphLifetime(Changed);
  for (const Constructor of COMPILED)
  {
    for (let type = Constructor; type && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      if (type !== Changed) continue;
      compileRecord(Constructor);
      break;
    }
  }
}

/**
 * What the compile needs from above global/blueexposure, which CjsSchema installs (the bridge in this file's header,
 * until graph plan step 10 moves _defineType, _record and cast onto ClassInfo).
 *
 * @typedef {object} CompileHost
 * @property {object} graph CjsGraph: define, compileMember, defineLifetime, hasLifetime and checkCapabilities.
 * @property {object} graphTypes The graph's type table, GRAPH_TYPES.
 * @property {object} graphMemberFlags The graph's member flags, GraphMemberFlags.
 * @property {object} compose blue/compose/interface.js: baseList, exposureChainTo, mappedInterfaces,
 *   ownMappedInterfaces, registerGraphType and setExposureChangeListener.
 * @property {(field: object) => boolean} isTransportedDeclaration blue/compose/fieldFlags.js's transport rule.
 */

/**
 * Connects the compile to its host and the rows to their resolvers. CjsSchema calls it once, at load, before it
 * defines any class.
 *
 * @param {CompileHost} host What the compile needs from above this layer.
 * @returns {void}
 */
export function installClassInfoCompile(host)
{
  CjsGraph = host.graph;
  GRAPH_TYPES = host.graphTypes;
  GraphMemberFlags = host.graphMemberFlags;
  ({ baseList, exposureChainTo, mappedInterfaces, ownMappedInterfaces, registerGraphType } = host.compose);
  isTransportedDeclaration = host.isTransportedDeclaration;
  host.compose.setExposureChangeListener(onExposureChanged);
  VarEntry.structureResolver = structureLayout;
  VarEntry.typeNames = GRAPH_TYPES;
}
