// Read-only equality check for step 4a, one cast (.agents step4a-cast-design.md § 4 step 1).
// Walks every registered class against every contract any class maps or inherits, and compares:
//   A. today's cast (interface.js, COMPOSED then instanceof) with the design's: instanceof, then the
//      declared base lists (BASES / baseList) walked transitively;
//   B. today's QueryThisInterface (mappedInterfaces) with the design's: ClassInfo.interfaceTable names
//      walked up parentClassInfo, an unregistered riid missing;
//   C. the answers in use against each other: cast, QueryThisInterface, CjsSchema.isInstanceOf,
//      CjsGraph.isType, and compileClassInfo's provides() flags for the four names it asks.
// Each class is probed with Object.create(C.prototype), so no constructor runs and nothing is changed.
//   node scripts/graph/cast-equality.mjs
// Reads the shared dist (CJS_GRAPH_DIST as in graph-corpus-proof.mjs), so hold BUILD.lock around a run.
// CJS_GRAPH_CHECK_CLOSURES=1 additionally checks published base/interface caches against declaration facts;
// any cache discrepancy sets a failing exit code. A/B/C remain the independent old-versus-design reports.
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, process.env.CJS_GRAPH_DIST ?? "../../npm", "dist");
const load = path => import(pathToFileURL(join(DIST, path)).href);

const log = console.log;
console.warn = console.error = console.info = console.debug = () => {};

await load("index.js");
for (const entry of [ "trinity/index.js", "sof/index.js", "audio/index.js", "character/index.js" ]) await load(entry);

const { blue } = await load("blue/index.js");
const { CjsSchema } = await load("blue/schema/index.js");
const { CjsBlueGraph } = await load("blue/formats/graph/index.js");
const { CjsGraph } = await load("global/graph/index.js");
const { ClassInfo } = await load("global/blueexposure/ClassInfo.js");
const { getClassRegistrations, getRegisteredConstructor } = await load("blue/exposure/classes/registry.js");
const { baseList, hasOwnInterfaceTable, mappedInterfaces } = await load("blue/compose/interface.js");

CjsBlueGraph.register(blue.classes);
console.log = () => {};

const COMPOSED = Symbol.for("carbonenginejs.compose.interfaces");
const SILENT = blue.classes.constructor.BLUEQIOPT.BEQI_SILENT;
const FLAGS = { IInitialize: "isInitialize", INotify: "isNotify", IBlueObjectProxy: "isProxy", ICustomPersist: "isCustomPersist" };
const checkClosures = process.env.CJS_GRAPH_CHECK_CLOSURES === "1";
const closureBases = [], closureInterfaces = [];

/** The independent declaration-based base closure: native ancestry and every level's own secondary bases. */
function declaredBaseClosure(Constructor, bases = new Set(), visiting = new Set())
{
  if (visiting.has(Constructor)) throw new Error(`Cyclic base declaration: ${label(Constructor)}`);
  visiting.add(Constructor);
  for (const level of lineage(Constructor))
  {
    if (level !== Constructor) bases.add(level);
    for (const Base of baseList(level))
    {
      if (visiting.has(Base)) throw new Error(`Cyclic base declaration: ${label(Base)}`);
      if (bases.has(Base)) continue;
      bases.add(Base);
      declaredBaseClosure(Base, bases, visiting);
    }
  }
  visiting.delete(Constructor);
  return bases;
}

/** Extra and missing entries; expected never reads the cache being checked. */
function closureDifference(actual, expected, describe)
{
  const present = new Set(actual);
  const missing = [ ...expected ].filter(item => !present.has(item)).map(describe);
  const extra = [ ...present ].filter(item => !expected.has(item)).map(describe);
  const duplicate = present.size !== (actual.size ?? actual.length);
  return missing.length || extra.length || duplicate ? { missing, extra, duplicate } : null;
}

/** The extends chain of a class, itself first, stopping before Function.prototype. */
function* lineage(C)
{
  for (let type = C; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type)) yield type;
}

/** A contract's label: its registered name, marked when the name is not its own registration. */
function label(K)
{
  const name = CjsSchema.getClassName(K);
  if (name === null) return `${K.name || "<anonymous>"} (no name)`;
  return getRegisteredConstructor(name) === K ? name : `${K.name || "<anonymous>"} (named ${name}, unregistered)`;
}

// The classes: every registration, once per constructor.
const classes = new Map();
for (const { name, type } of getClassRegistrations())
{
  if (typeof type === "function" && !classes.has(type)) classes.set(type, name);
}

// The contracts: every registered class, and every class any of them maps, composes, names in a base
// list, or has on its extends chain (and, transitively, what those bases name).
const contracts = new Set();
const pending = [ ...classes.keys() ];
while (pending.length)
{
  const C = pending.pop();
  if (contracts.has(C)) continue;
  contracts.add(C);
  const more = [ ...mappedInterfaces(C), ...(C[COMPOSED] ?? []) ];
  for (const level of lineage(C)) more.push(level, ...baseList(level));
  for (const K of more) if (typeof K === "function" && K.prototype && !contracts.has(K)) pending.push(K);
}

// The design's cast: instanceof, then each level's own declared bases, each base reaching the contract by
// identity, its extends chain, or (transitively) the bases its own levels declare. Returns the path or null.
const reachMemo = new Map();
function reach(B, K, visiting = new Set())
{
  let row = reachMemo.get(B);
  if (!row) reachMemo.set(B, row = new Map());
  if (row.has(K)) return row.get(K);
  let path = null;
  if (B === K || B.prototype instanceof K) path = [ label(B) ];
  else if (!visiting.has(B))
  {
    visiting.add(B);
    search: for (const level of lineage(B))
    {
      for (const base of baseList(level))
      {
        const rest = reach(base, K, visiting);
        if (rest) { path = [ level === B ? label(B) : `${label(B)}<${label(level)}`, ...rest ]; break search; }
      }
    }
    visiting.delete(B);
  }
  row.set(K, path);
  return path;
}
function newCast(probe, K)
{
  if (probe instanceof K) return [ "extends" ];
  for (const level of lineage(probe.constructor))
  {
    for (const base of baseList(level))
    {
      const rest = reach(base, K);
      if (rest) return [ `${label(level)} inherits`, ...rest ];
    }
  }
  return null;
}

// The design's QueryThisInterface: the riid's registered name in each interfaceTable up parentClassInfo.
function newQI(C, K)
{
  const iid = CjsSchema.getClassName(K);
  if (iid === null || getRegisteredConstructor(iid) !== K) return false;
  for (let ci = ClassInfo.exposeToBlue(C); ci; ci = ci.parentClassInfo) if (ci.interfaceTable.includes(iid)) return true;
  return false;
}

const yn = value => value === null ? "-" : value ? "Y" : "N";
const groupsA = new Map(), groupsB = new Map(), groupsC = new Map();
const add = (groups, key, K, row) =>
{
  const byContract = groups.get(key) ?? groups.set(key, new Map()).get(key);
  (byContract.get(label(K)) ?? byContract.set(label(K), []).get(label(K))).push(row);
};
let pairs = 0, countA = 0, countB = 0, countC = 0;
const started = Date.now();

for (const [ C, name ] of classes)
{
  const probe = Object.create(C.prototype);
  const ci = ClassInfo.exposeToBlue(C);
  if (checkClosures)
  {
    const baseDifference = closureDifference(ci.bases, declaredBaseClosure(C), label);
    if (baseDifference) closureBases.push({ name, ...baseDifference });
    const interfaces = new Set();
    for (let owner = ci; owner; owner = owner.parentClassInfo)
      for (const iid of owner.interfaceTable) if (typeof iid === "string" && iid) interfaces.add(iid);
    const interfaceDifference = closureDifference(ci.interfaces, interfaces, name => name);
    if (interfaceDifference) closureInterfaces.push({ name, ...interfaceDifference });
  }
  for (const K of contracts)
  {
    pairs++;
    const kName = CjsSchema.getClassName(K);
    // isInstanceOf and isType take a name: asked only where the contract is that name's registration.
    const own = kName !== null && getRegisteredConstructor(kName) === K;

    const oldCast = CjsSchema.cast(probe, K) !== null;
    const castPath = newCast(probe, K);
    const oldQI = blue.classes.QueryThisInterface(probe, K, C, SILENT) !== null;
    const nextQI = newQI(C, K);
    const instanceOf = own ? CjsSchema.isInstanceOf(kName, probe) : null;
    const isType = own ? CjsGraph.isType(probe, kName) : null;
    const flag = own && FLAGS[kName] ? ci[FLAGS[kName]] : null;

    if (oldCast !== (castPath !== null))
    {
      countA++;
      const why = oldCast ? (C[COMPOSED]?.has(K) ? "COMPOSED only" : "instanceof only") : castPath.join(" > ");
      add(groupsA, oldCast ? "old Y, new N" : "old N, new Y (reached through a base's own base list)", K, `${name}  [${why}]`);
    }
    if (oldQI !== nextQI)
    {
      countB++;
      let why = "";
      if (oldQI && !own) why = "riid unregistered";
      else if (oldQI) why = "name not in any interfaceTable up parentClassInfo";
      else why = "name in an interfaceTable, constructor not mapped";
      add(groupsB, `old ${yn(oldQI)}, new ${yn(nextQI)}: ${why}`, K, name);
    }

    const inUse = { cast: oldCast, QI: oldQI, isInstanceOf: instanceOf, isType, provides: flag };
    const answered = Object.values(inUse).filter(value => value !== null);
    if (answered.some(value => value !== answered[0]))
    {
      countC++;
      const signature = Object.entries(inUse).map(([ key, value ]) => `${key}=${yn(value)}`).join(" ") + (C === K ? "  [class against itself]" : "");
      const table = hasOwnInterfaceTable(C) ? "" : ", no own table";
      add(groupsC, signature, K, `${name}  (new cast ${yn(castPath !== null)}, new QI ${yn(nextQI)}${table})`);
    }
  }
}

function print(title, groups)
{
  log(`\n## ${title}`);
  for (const [ key, byContract ] of [ ...groups ].sort(([ a ], [ b ]) => a.localeCompare(b)))
  {
    const total = [ ...byContract.values() ].reduce((sum, rows) => sum + rows.length, 0);
    log(`\n### ${key}  (${total} pairs, ${byContract.size} contracts)`);
    for (const [ contract, rows ] of [ ...byContract ].sort(([ a ], [ b ]) => a.localeCompare(b)))
    {
      log(`- ${contract} (${rows.length}): ${rows.sort().join("; ")}`);
    }
  }
}

log(`classes ${classes.size}, contracts ${contracts.size}, pairs ${pairs}, ${((Date.now() - started) / 1000).toFixed(1)} s`);
const unregistered = [ ...contracts ].filter(K => getRegisteredConstructor(CjsSchema.getClassName(K)) !== K);
log(`contracts not registered under their own name (isInstanceOf, isType not asked): ${unregistered.length}: ${unregistered.map(label).sort().join("; ")}`);
log(`A old cast vs new cast: ${countA}`);
log(`B old QueryThisInterface vs new: ${countB}`);
log(`C answers in use disagreeing: ${countC}`);
if (checkClosures)
{
  log(`D flat base closure mismatches: ${closureBases.length} classes`);
  log(`E flat interface closure mismatches: ${closureInterfaces.length} classes`);
  for (const row of closureBases) log(`D ${JSON.stringify(row)}`);
  for (const row of closureInterfaces) log(`E ${JSON.stringify(row)}`);
  if (closureBases.length || closureInterfaces.length) process.exitCode = 1;
}
print("A. cast: old vs new", groupsA);
print("B. QueryThisInterface: old vs new", groupsB);
print("C. answers in use: cast, QI, isInstanceOf, isType, provides (- = not asked)", groupsC);
