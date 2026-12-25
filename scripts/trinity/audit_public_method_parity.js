import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { isCarbonDecorator, findCarbonMethod } from "./carbon-decorators.js";
import { headerTypes, memberDeclarations } from "../lib/carbon-header-shape.js";
import { requireCarbonRoot } from "../lib/carbon-root.js";
import { UNSHIPPED_SOURCE_DIRS } from "../lib/unshipped-source.js";
import { defineCallDefinition } from "../lib/define-call.js";


const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const sourceRoot = path.join(root, "src", "trinity");
const summaryPath = path.join(sourceRoot, "generated", "summary.json");
const options = ParseOptions(process.argv.slice(2));
const defaultSchemaRoot = path.resolve(root, "..", "tools-core", ".scratch", "schema-build");
const schemaRoot = path.resolve(options.schemaRoot ?? process.env.CARBON_SCHEMA_ROOT ?? defaultSchemaRoot);
// The donor checkout. Access specifiers, nested types and definitions are read
// from Carbon's own source, never inferred from our spelling.
const carbonRoot = path.resolve(requireCarbonRoot());

// Names the schema reports as methods that are C++ type keywords (IsPortableMember).
const CPP_TYPE_KEYWORDS = new Set([ "void", "bool", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "auto", "const" ]);

const summary = JSON.parse(await fs.readFile(summaryPath, "utf8"));
// Preserve the historical full audit cohort; ownership is the wider install guard.
const skipped = (options.allOwned ? summary.skipped : summary.paritySubjects ?? summary.skipped)
  .filter(entry => entry.reason === "hand-maintained source exists")
  .sort((a, b) => a.className.localeCompare(b.className));
const droppedClasses = await ReadJavaScriptClasses(path.join(sourceRoot, "dropped"), true);
const quarantined = skipped.filter(entry => droppedClasses.has(entry.className));
const promoted = skipped.filter(entry => !droppedClasses.has(entry.className));
const classes = await ReadJavaScriptClasses(sourceRoot);
// Blue owns the shared debug declarations; retain them as existing parity subjects.
const interfaceClasses = await ReadJavaScriptClasses(path.join(root, "src", "blue", "interfaces"));
// Trinity classes that moved to the character layer are parity subjects too.
const characterClasses = await ReadJavaScriptClasses(path.join(root, "src", "character"));
for (const entry of promoted)
{
  if (!classes.has(entry.className) && interfaceClasses.has(entry.className)) classes.set(entry.className, interfaceClasses.get(entry.className));
  if (!classes.has(entry.className) && characterClasses.has(entry.className)) classes.set(entry.className, characterClasses.get(entry.className));
}
// Promoted classes remain Trinity-owned; their actual extends bases may live in Blue.
// Shared abstract declarations establish ancestry, but do not supply implementations to derived classes.
const baseClasses = new Map([
  ...interfaceClasses,
  ...await ReadJavaScriptClasses(path.join(root, "src", "blue")),
  ...await ReadJavaScriptClasses(path.join(root, "src", "trinityal")),
  ...classes
]);
const schemaDeclarations = new Map();
// Carbon classes whose schema lists no method at all, exposed or native: plain data structs (SwarmVehicle,
// EveSwarm.h:91; Tr2Rect, include/Rect.h:7). There is no method to compare, so a promoted one is not a gap.
const methodless = new Set();
const schema = await ReadSchemaClasses(schemaRoot, schemaDeclarations, methodless);
const headerCache = new Map();
let carbonMentions = null;
const omissions = [];
const unexposed = [];
const underscoredPublic = [];
const declarationOnly = [];
const notInCarbon = [];
const nestedResolved = [];
const missingClasses = [];
const missingSchemas = [];
const methodlessSchemas = [];
const ambiguousSchemas = [];
const unresolvedBases = new Map();

for (const entry of promoted)
{
  const actualClass = classes.get(entry.className);
  if (!actualClass)
  {
    missingClasses.push(entry);
    continue;
  }

  const candidates = schema.get(entry.className) ?? [];
  const schemaClass = SelectSchemaClass(candidates, entry.family);
  if (!schemaClass)
  {
    if (candidates.length > 1) ambiguousSchemas.push({ ...entry, candidates: candidates.map(item => item.file) });
    else if (methodless.has(entry.className)) methodlessSchemas.push(entry);
    else missingSchemas.push(entry);
    continue;
  }

  const actualMethods = CollectMethods(actualClass, baseClasses, unresolvedBases);
  const seen = new Set();
  for (const method of schemaClass.methods)
  {
    const methodName = method.blueName ?? method.target;
    if (!methodName || seen.has(methodName)) continue;
    if (!IsPortableMember(entry.className, methodName)) continue;
    seen.add(methodName);
    let actualMethod = findCarbonMethod(actualMethods, methodName, method.static === true);
    const declaredOn = method.declaredOn ?? schemaClass.cppClass;
    const cppName = method.target ?? methodName;
    const declarations = !actualMethod || actualMethod.privateSpelling ? await CarbonDeclarations(declaredOn, cppName) : null;

    // Carbon declares the method inside a nested type that the schema flattens
    // into the owner's list (Tr2Sprite2dDisplayList::Entry::SubmitGeometry,
    // Tr2Sprite2dDisplayList.h:42). Under the nested-type rule the owner carries
    // `static Entry = <our class>`, so the method is looked up on that class.
    let nestedOwner = null;
    if (!actualMethod && declarations?.length)
    {
      const nested = new Set(declarations.map(item => item.nested));
      const nestedName = nested.size === 1 ? [ ...nested ][0] : null;
      const nestedClass = nestedName ? ResolveNestedClass(actualClass, nestedName, baseClasses) : null;
      if (nestedClass)
      {
        actualMethod = findCarbonMethod(CollectMethods(nestedClass, baseClasses, unresolvedBases), methodName, method.static === true);
        if (actualMethod) nestedOwner = `${nestedName} = ${nestedClass.className}`;
      }
    }

    const record = {
      family: entry.family,
      className: entry.className,
      method: methodName,
      target: method.target ?? null,
      declaredOn: method.declaredOn ?? null,
      macro: method.macro ?? null,
      source: ResolveMethodSource(schemaClass, method),
      schemaFile: schemaClass.file,
      classFile: actualClass.file
    };

    // `_Name` is the spelling of a Carbon private or protected `Name`,
    // so it credits Name only where Carbon's header declares every overload so.
    if (actualMethod?.privateSpelling
      && (!declarations?.length || declarations.some(item => item.access === "public")))
    {
      underscoredPublic.push({ ...record, access: declarations?.map(item => item.access) ?? null });
      continue;
    }

    // Native obligations require a body; only Blue-mapped methods require exposure.
    // A Carbon method the class lists in define({ unused }) is deliberately absent.
    if (actualMethod && (method.native === true || actualMethod.hasCarbon || actualMethod.unused))
    {
      if (nestedOwner) nestedResolved.push({ ...record, nestedOwner });
      continue;
    }

    // Carbon declares it and defines it nowhere (Tr2SpriteObject::
    // ValidateAndSetTextures, Tr2SpriteObject.h:100): there is no body to port,
    // and a call would not link. Owed only when a body exists.
    if (!actualMethod && method.native === true && declarations?.length
      && declarations.every(item => item.nested === null && !item.inline && !item.pure)
      && !await IsMentionedInCarbon(declaredOn, cppName))
    {
      declarationOnly.push(record);
      continue;
    }

    // The schema can be older than Carbon's checkout, and its scanner can misread a statement as a declaration: a
    // method the class's header does not declare and no Carbon source names qualified has no body to port
    // (Tr2Material::UpdateResourceSetDesc, removed at trinity eee9b12dc; std::swap calls in Tr2EffectTechniqueInputs'
    // move constructor, Tr2Material.h:173-187).
    if (!actualMethod && declarations !== null && declarations.length === 0 && !await IsMentionedInCarbon(declaredOn, cppName))
    {
      notInCarbon.push(record);
      continue;
    }

    if (actualMethod)
    {
      unexposed.push(record);
      continue;
    }

    omissions.push(record);
  }
}

const parityGapClasses = new Set([...omissions, ...unexposed].map(item => item.className));
const result = {
  generatedAt: new Date().toISOString(),
  schemaRoot,
  summary: {
    skippedClasses: skipped.length,
    promotedClasses: promoted.length,
    quarantinedClasses: quarantined.length,
    classesWithParityGaps: parityGapClasses.size,
    omittedMethods: omissions.length,
    unexposedMethods: unexposed.length,
    underscoredPublicMethods: underscoredPublic.length,
    declarationOnlyMethods: declarationOnly.length,
    notInCarbonMethods: notInCarbon.length,
    nestedResolvedMethods: nestedResolved.length,
    missingClasses: missingClasses.length,
    missingSchemas: missingSchemas.length,
    methodlessSchemas: methodlessSchemas.length,
    ambiguousSchemas: ambiguousSchemas.length,
    unresolvedBases: unresolvedBases.size
  },
  quarantined,
  omissions,
  unexposed,
  underscoredPublic,
  declarationOnly,
  notInCarbon,
  nestedResolved,
  missingClasses,
  missingSchemas,
  methodlessSchemas,
  ambiguousSchemas,
  unresolvedBases: [...unresolvedBases.values()].sort((a, b) => a.className.localeCompare(b.className))
};

if (options.json)
{
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
else
{
  PrintReport(result, options.list === true);
}

// The ratchet. 790 omissions existed the day the audit was corrected, and a red
// gate nobody can turn green gets disabled rather than fixed - so they are
// frozen here and only NEW ones fail.
//
// `--update` is the ONLY path that writes anything, it writes ONLY this one
// JSON file, and it deletes nothing. It exists to bank a fix, and must never be
// run to silence a fresh finding.
const baselineFile = path.join(root, "scripts", "trinity-parity-baseline.json");
const findings = [
  ...omissions.map(item => `omitted ${item.className}.${item.method}`),
  ...unexposed.map(item => `unexposed ${item.className}.${item.method}`),
  ...underscoredPublic.map(item => `underscored-public ${item.className}.${item.method}`),
  ...missingClasses.map(item => `missing-class ${item.className}`),
  ...missingSchemas.map(item => `missing-schema ${item.className}`),
  ...ambiguousSchemas.map(item => `ambiguous-schema ${item.className}`),
  ...[ ...unresolvedBases.values() ].map(item => `unresolved-base ${item.className}`)
].sort();

if (process.argv.includes("--update"))
{
  await fs.writeFile(
    baselineFile,
    `${JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), findings }, null, 2)}
`
  );
  console.log(`
Recorded ${findings.length} baselined parity finding(s).`);
  process.exit(0);
}

let baseline = new Set();
try { baseline = new Set(JSON.parse(await fs.readFile(baselineFile, "utf8")).findings); }
catch { baseline = new Set(); }

const fresh = findings.filter(finding => !baseline.has(finding));
const closed = [ ...baseline ].filter(finding => !findings.includes(finding));

if (fresh.length > 0)
{
  console.error("");
  for (const finding of fresh) console.error(`  ${finding}`);
  console.error(`
${fresh.length} NEW Trinity parity finding(s). Port the member, or record the`);
  console.error("divergence at its own site with the reason it must differ.");
  process.exitCode = 1;
}
else
{
  console.log(`
Parity ratchet OK: ${findings.length} known finding(s) held at the baseline.`);
  if (closed.length > 0)
  {
    console.log(`${closed.length} baselined finding(s) are now closed. Bank them:`);
    console.log("  node scripts/trinity/audit_public_method_parity.js --update");
  }
}

/** @param {string[]} args */
function ParseOptions(args)
{
  const parsed = { json: false, schemaRoot: null };
  for (let i = 0; i < args.length; i++)
  {
    const arg = args[i];
    if (arg === "--json") parsed.json = true;
    else if (arg === "--all-owned") parsed.allOwned = true;
    else if (arg === "--update") parsed.update = true;
    else if (arg === "--list") parsed.list = true;
    else if (arg === "--schema-root")
    {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new Error("--schema-root requires a directory");
      parsed.schemaRoot = value;
    }
    else throw new Error(`Unknown option ${arg}`);
  }
  return parsed;
}

/** @param {string} directory */
async function ReadJavaScriptClasses(directory, includeDropped = false)
{
  const records = new Map();
  for (const file of await GetFiles(directory, ".js"))
  {
    const relativeFile = RelativePath(file);
    if (!includeDropped && relativeFile.startsWith("src/trinity/dropped/")) continue;
    const source = await fs.readFile(file, "utf8");
    const ast = parse(source, {
      sourceType: "module",
      plugins: [
        "classProperties",
        "classStaticBlock",
        "decoratorAutoAccessors",
        "decorators",
        "importAttributes"
      ]
    });
    const imports = ReadImports(ast);

    for (const statement of ast.program.body)
    {
      const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (declaration?.type !== "ClassDeclaration" || !declaration.id?.name) continue;
      const className = declaration.id.name;
      const methods = new Map();
      // Carbon's method rows in the class's define bag: the JS keys they land on.
      const bagMethodRows = ReadBagMethodRows(declaration, ast);
      const bagMethodKeys = new Set(bagMethodRows.map(row => row.key));
      // `static Entry = Tr2Sprite2dDisplayListEntry`: the nested-type rule's
      // alias from Carbon's nested name to our class.
      const nested = new Map();
      for (const member of declaration.body.body)
      {
        if (member.type === "ClassProperty" && member.static && member.value?.type === "Identifier")
        {
          const key = GetMemberName(member);
          if (key) nested.set(key, imports.get(member.value.name) ?? member.value.name);
          continue;
        }
        if (member.type !== "ClassMethod" || member.kind === "constructor") continue;
        const name = GetMemberName(member);
        if (!name) continue;
        // `blue.abstract` stamps a Carbon pure virtual as Carbon's, as `blue.method` does.
        const metadata = { hasCarbon: HasCarbonDecorator(member, "method") || HasCarbonDecorator(member, "abstract") || HasMethodMacro(member) || (!member.static && bagMethodKeys.has(name)), isStatic: member.static === true, isAbstract: HasCarbonDecorator(member, "abstract") || (member.leadingComments ?? []).some(comment => /@abstract\b/.test(comment.value)) };
        methods.set(name, metadata);
        // An overload variant `Name__Variant` credits Carbon's `Name`: C++
        // reserves `__`, so everything before it is the donor's name. Like a
        // renamed twin, it must not erase the exposure of the exact-name method.
        // `_Name` is the library's private spelling of Carbon's private or
        // protected `Name`, as the native-method lint already credits it.
        // The main loop checks Carbon's access specifier before it accepts that credit.
        const privateOf = name.startsWith("_") && !name.startsWith("__") ? name.slice(1) : null;
        for (const original of [ OverloadDonor(name), privateOf ])
        {
          if (!original) continue;
          const credit = name.startsWith("_") ? { ...metadata, privateSpelling: true } : metadata;
          const existing = methods.get(original);
          methods.set(original, existing
            ? { ...existing, hasCarbon: existing.hasCarbon || metadata.hasCarbon, privateSpelling: existing.privateSpelling === true && credit.privateSpelling === true }
            : credit);
        }
        // A browser wrapper can keep its Blue name while declaring its C++
        // original, just as the native-method audit already resolves aliases.
        // A private body (`_Name`) is not such a wrapper: its spelling already
        // names what it ports, and crediting its @renamed original would hide
        // the public door it sits behind (the graph root's OnModified, which
        // calls each class's _OnNotifyMember).
        const renamed = [];
        if (!privateOf) for (const decorator of member.decorators ?? [])
        {
          const call = decorator.expression;
          if (call?.type !== "CallExpression" || !isCarbonDecorator(call, "renamed")) continue;
          const original = call.arguments[0];
          if (original?.type === "StringLiteral") renamed.push(original.value);
        }
        if (!privateOf) for (const comment of member.leadingComments ?? [])
        {
          for (const tag of comment.value.matchAll(/@renamed\s+(\w+)/gu)) renamed.push(tag[1]);
        }
        for (const original of renamed)
        {
          // A twin JS splits off by name (a Be::Time ...Ticks overload) must not erase the exposure of the
          // exact-name method it sits beside.
          const existing = methods.get(original);
          methods.set(original, existing ? { ...existing, hasCarbon: existing.hasCarbon || metadata.hasCarbon } : metadata);
        }
      }
      // A `be.mapMethod*("Name")` on a member exposes Carbon's `Name`, whatever the member is called here.
      for (const member of declaration.body.body)
        for (const decorator of member.decorators ?? [])
        {
          const call = decorator.expression;
          const original = call?.type === "CallExpression" && IsMethodMacro(call) ? call.arguments[0] : null;
          if (original?.type !== "StringLiteral") continue;
          const existing = methods.get(original.value);
          methods.set(original.value, existing ? { ...existing, hasCarbon: true } : { hasCarbon: true, isStatic: member.static === true });
        }
      // Exposure identifies an existing method; a row does not create one.
      const methodRows = [ ...ReadClassLevelMethodRows(declaration).map(name => ({ name, key: name })), ...bagMethodRows ];
      const localBase = GetSuperClassName(declaration.superClass);
      const baseClass = localBase ? imports.get(localBase) ?? localBase : null;
      const record = { className, baseClass, methodRows, methods, nested, file: relativeFile };
      // A decorator bag's unused list, as a define written after the class (below).
      for (const decorator of declaration.decorators ?? [])
      {
        const call = decorator.expression;
        const callee = call?.type === "CallExpression" ? call.callee : null;
        if (callee?.type !== "MemberExpression" || callee.computed || callee.property?.name !== "define") continue;
        if (![ "be", "meta" ].includes(callee.object?.name) || call.arguments[0]?.type !== "ObjectExpression") continue;
        CreditUnused(record, call.arguments[0]);
      }
      const existing = records.get(className);
      if (!existing || existing.file.startsWith("src/trinity/generated/")) records.set(className, record);
    }
    for (const statement of ast.program.body)
    {
      const define = defineCallDefinition(statement.type === "ExpressionStatement" ? statement.expression : null);
      if (!define) continue;
      const record = records.get(define.target);
      const definition = define.definition;
      if (record?.file !== relativeFile) continue;
      CreditUnused(record, definition);
    }
  }
  return records;
}

/**
 * Credits the Carbon methods a define lists as unused (`unused: [ "Name" ]`) to the class, as deliberately absent.
 *
 * @param {object} record The class record.
 * @param {object} definition The define's object.
 * @returns {void}
 */
function CreditUnused(record, definition)
{
  const unused = definition.properties.find(property => property.key?.name === "unused");
  for (const element of unused?.value?.type === "ArrayExpression" ? unused.value.elements : [])
  {
    if (element?.type === "StringLiteral" && !record.methods.has(element.value))
      record.methods.set(element.value, { hasCarbon: false, isStatic: false, unused: true });
  }
}

/**
 * Resolves an ordinary superclass declaration; a call expression proves no methods.
 *
 * @param {object|null} expression
 * @returns {string|null}
 */
function GetSuperClassName(expression)
{
  if (expression?.type === "Identifier") return expression.name;
  if (expression?.type === "MemberExpression" && !expression.computed)
  {
    return expression.property?.name ?? null;
  }
  return null;
}

/** @param {object} ast */
function ReadImports(ast)
{
  const imports = new Map();
  for (const statement of ast.program.body)
  {
    if (statement.type !== "ImportDeclaration") continue;
    for (const specifier of statement.specifiers)
    {
      if (specifier.type === "ImportSpecifier")
      {
        imports.set(specifier.local.name, specifier.imported.name ?? specifier.imported.value);
      }
      else if (specifier.type === "ImportDefaultSpecifier")
      {
        imports.set(specifier.local.name, specifier.local.name);
      }
    }
  }
  return imports;
}

/**
 * @param {string} directory
 * @param {Map<string,{source:string,line:number}>} declarations Filled with each
 *   C++ class's header declaration, including classes with no methods.
 */
async function ReadSchemaClasses(directory, declarations, methodless)
{
  const records = new Map();
  for (const file of await GetFiles(directory, ".json"))
  {
    const name = path.basename(file);
    if (name === "index.json" || name === "enums.json") continue;
    const doc = JSON.parse(await fs.readFile(file, "utf8"));
    if (!doc.blueClass) continue;
    const declared = Array.isArray(doc.declarations) ? doc.declarations.find(item => /\.h(?:pp)?$/u.test(item.source ?? "")) : null;
    if (doc.cppClass && declared && !declarations.has(doc.cppClass)) declarations.set(doc.cppClass, declared);
    // Carbon's `methods` is the BLUE-EXPOSED surface, and for a class Blue never
    // exposed it is empty - Tr2Renderer has 90 members and `methods: []`.
    // Comparing against that reports parity for anything native, which is how
    // six frame statics went missing unnoticed. `nativeMethods` is the C++
    // surface and is what a port is judged against.
    // `methods` also lists the pure virtuals the class must implement, with no exposure macro: they need a body, as
    // a native method does, and no exposure.
    const mapped = (Array.isArray(doc.methods) ? doc.methods : []).map(method => method.macro ? method : { ...method, native: true });
    // A C++ method an exposure row maps is that row's body, judged under the exposed name: PyAppendVertices, mapped
    // as "AppendVertices" (Tr2Sprite2dPolygon_Blue.cpp:468-469), is not owed again under its own name. A row the
    // schema does not hold leaves its target owed.
    const mappedTargets = new Set(mapped.filter(method => method.macro).map(method => method.target));
    const native = Array.isArray(doc.nativeMethods)
      ? doc.nativeMethods
        .filter(entry => !mappedTargets.has(entry.cppName))
        .map(entry => ({ target: entry.cppName, blueName: null, declaredOn: entry.declaredOn, static: entry.static === true, native: true }))
      : [];
    const merged = [ ...mapped, ...native ];
    if (!merged.length)
    {
      methodless.add(doc.blueClass);
      continue;
    }
    const record = {
      family: doc.family ?? null,
      cppClass: doc.cppClass ?? doc.blueClass,
      file: path.relative(directory, file).replaceAll(path.sep, "/"),
      methods: merged,
      sourceRefs: doc.sourceRefs ?? {}
    };
    const entries = records.get(doc.blueClass) ?? [];
    entries.push(record);
    records.set(doc.blueClass, entries);
  }
  return records;
}

/** @param {object[]} candidates @param {string} runtimeFamily */
function SelectSchemaClass(candidates, runtimeFamily)
{
  if (candidates.length === 1) return candidates[0];
  const schemaFamily = runtimeFamily.split("/")[0];
  const matching = candidates.filter(item => item.family === schemaFamily);
  return matching.length === 1 ? matching[0] : null;
}

/**
 * Our class for Carbon's nested type `nestedName` under `record`: the owner's
 * `static <nestedName> = <class>` alias, searched up the JS base chain.
 *
 * @param {object} record The owner's class record.
 * @param {string} nestedName Carbon's nested type name.
 * @param {Map} classes All class records.
 * @returns {object|null}
 */
function ResolveNestedClass(record, nestedName, classes)
{
  const visited = new Set();
  for (let current = record; current && !visited.has(current.className); current = classes.get(current.baseClass))
  {
    visited.add(current.className);
    const target = current.nested?.get(nestedName);
    if (target) return classes.get(target) ?? null;
  }
  return null;
}

/**
 * Carbon's declarations of `name` in `cppClass`, read from the header the
 * schema cites for the class, or null when that header cannot be read.
 *
 * @param {string} cppClass The declaring C++ class.
 * @param {string} name The C++ member function name.
 * @returns {Promise<object[]|null>} memberDeclarations records.
 */
async function CarbonDeclarations(cppClass, name)
{
  const declared = cppClass ? schemaDeclarations.get(cppClass) : null;
  if (!declared) return null;
  if (!headerCache.has(declared.source))
  {
    let types = null;
    try { types = headerTypes(await fs.readFile(path.join(carbonRoot, declared.source), "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    headerCache.set(declared.source, types);
  }
  const types = headerCache.get(declared.source);
  const bare = cppClass.split("::").pop();
  const type = types?.find(item => item.name === bare && item.line === declared.line)
    ?? types?.find(item => item.name === bare);
  return type ? memberDeclarations(type, name) : null;
}

/**
 * Whether any Carbon source mentions `Class::name`: an out-of-line definition,
 * a qualified call, or a member pointer. Deliberately broad, so a method is
 * judged declaration-only only when nothing in Carbon names it qualified.
 *
 * @param {string} cppClass The declaring C++ class.
 * @param {string} name The C++ member function name.
 * @returns {Promise<boolean>}
 */
async function IsMentionedInCarbon(cppClass, name)
{
  if (!carbonMentions)
  {
    carbonMentions = new Set();
    for (const file of await GetCarbonSources(carbonRoot))
    {
      // Unmasked: a mention inside a comment or string only makes this more conservative.
      const source = await fs.readFile(file, "utf8");
      for (const match of source.matchAll(/\b(\w+)\s*(?:<[^<>;{}()]*>)?\s*::\s*~?(\w+)\b/gu)) carbonMentions.add(`${match[1]}::${match[2]}`);
    }
  }
  return carbonMentions.has(`${cppClass.split("::").pop()}::${name}`);
}

/** @param {string} directory */
async function GetCarbonSources(directory)
{
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true }))
  {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory() && !UNSHIPPED_SOURCE_DIRS.has(entry.name)) files.push(...await GetCarbonSources(entryPath));
    else if (entry.isFile() && /\.(?:c|cc|cpp|cxx|h|hpp|inl)$/iu.test(entry.name)) files.push(entryPath);
  }
  return files;
}

/**
 * Collects actual own/extends methods, then applies exposure rows whose target exists.
 * Declared secondary bases add obligations, never implementation credit.
 * @param {object} record The parsed class.
 * @param {Map} classes Class records by name.
 * @param {Map} unresolvedBases Unresolved superclass diagnostics.
 * @param {Set<string>} visiting The current prototype path.
 * @returns {Map} Implemented method names and their exposure metadata.
 */
function CollectMethods(record, classes, unresolvedBases, visiting = new Set())
{
  const methods = new Map(record.methods);
  if (visiting.has(record.className)) return methods;
  visiting.add(record.className);
  if (record.baseClass)
  {
    const base = classes.get(record.baseClass);
    if (!base)
    {
      unresolvedBases.set(`${record.className}:${record.baseClass}`, {
        className: record.className, baseClass: record.baseClass, classFile: record.file
      });
    }
    else
    {
      for (const [method, metadata] of CollectMethods(base, classes, unresolvedBases, visiting))
        if (!methods.has(method) && !metadata.isAbstract) methods.set(method, metadata);
    }
  }
  for (const row of record.methodRows)
  {
    const target = methods.get(row.key);
    if (target) methods.set(row.name, { ...target, hasCarbon: true });
  }
  visiting.delete(record.className);
  return methods;
}

/** @param {object} schemaClass @param {object} method */
function ResolveMethodSource(schemaClass, method)
{
  const source = method.source;
  if (!source?.file) return null;
  return {
    file: schemaClass.sourceRefs[source.file] ?? source.file,
    line: source.line ?? null
  };
}

/** @param {object} member */
function GetMemberName(member)
{
  if (member.key?.type === "Identifier") return member.key.name;
  if (member.key?.type === "StringLiteral" || member.key?.type === "NumericLiteral") return String(member.key.value);
  return null;
}

/**
 * The Carbon name an overload variant `Name__Variant` (or private
 * `_Name__Variant`) splits, or null. C++ reserves `__`, so a double underscore
 * can never be part of a Carbon name.
 *
 * @param {string} name
 * @returns {string|null}
 */
function OverloadDonor(name)
{
  if (name.startsWith("__")) return null;
  const split = name.indexOf("__", 1);
  if (split < 0) return null;
  return name.slice(name.startsWith("_") ? 1 : 0, split);
}

/**
 * Names a class-level `be.mapMethod*` decorator maps: one string or an array of strings.
 * @param {object} declaration The class declaration.
 * @returns {string[]} The inherited method names.
 */
function ReadClassLevelMethodRows(declaration)
{
  const names = [];
  for (const decorator of declaration.decorators ?? [])
  {
    const call = decorator.expression;
    if (call?.type !== "CallExpression" || call.callee?.type !== "MemberExpression" || call.callee.computed) continue;
    if (["be", "exposure"].includes(call.callee.object?.name) && call.callee.property?.name === "mapICacheableMethods") names.push("IsMemoryUsageKnown", "GetMemoryUsage");
    if (!["be", "exposure"].includes(call.callee.object?.name) || !String(call.callee.property?.name).startsWith("mapMethod")) continue;
    const argument = call.arguments[0];
    for (const element of argument?.type === "ArrayExpression" ? argument.elements : [ argument ])
      if (element?.type === "StringLiteral") names.push(element.value);
  }
  return names;
}

/**
 * Carbon's method rows in a class's define bag (`be.define({ members: [ [ be.METHOD, name, mode?, ...] ] })`), on the class
 * decorator or in a `be.define({ ... })(Class)` statement: each row's exposed name and the JS method it lands on.
 * `ICACHEABLE_METHODS` stands for its two rows. Our rows (`meta.METHOD`) are not Carbon's exposure.
 *
 * @param {object} declaration The class declaration.
 * @param {object} ast The module, for a define written after the class.
 * @returns {{name: string, key: string}[]} The rows.
 */
function ReadBagMethodRows(declaration, ast)
{
  const className = declaration.id?.name;
  const calls = (declaration.decorators ?? []).map(decorator => decorator.expression);
  for (const statement of ast.program.body)
  {
    const call = statement.type === "ExpressionStatement" ? statement.expression : null;
    if (call?.type === "CallExpression" && call.callee?.type === "CallExpression" && call.arguments[0]?.name === className) calls.push(call.callee);
  }
  const rows = [];
  for (const call of calls)
  {
    if (call?.type !== "CallExpression" || call.callee?.type !== "MemberExpression" || call.callee.computed) continue;
    if (![ "be", "exposure" ].includes(call.callee.object?.name) || ![ "define", "interface" ].includes(call.callee.property?.name)) continue;
    const bag = call.arguments[0];
    const members = bag?.type === "ObjectExpression" ? bag.properties.find(property => property.key?.name === "members")?.value : null;
    for (const row of members?.type === "ArrayExpression" ? members.elements : [])
    {
      if (row?.type !== "ArrayExpression") continue;
      const [ kind, name, mode ] = row.elements;
      const kindName = kind?.type === "MemberExpression" && [ "be", "exposure" ].includes(kind.object?.name) ? kind.property?.name : null;
      if (kindName === "ICACHEABLE_METHODS")
      {
        rows.push({ name: "IsMemoryUsageKnown", key: "IsMemoryUsageKnown" }, { name: "GetMemoryUsage", key: "GetMemoryUsage" });
        continue;
      }
      if (kindName !== "METHOD" || name?.type !== "StringLiteral") continue;
      // [METHOD, name, WRAP_OPTIONAL_ARGS, count, key?] carries its count before the key; the others [METHOD, name, mode?, key?].
      const optional = mode?.type === "MemberExpression" && mode.property?.name === "WRAP_OPTIONAL_ARGS";
      const keyNode = row.elements[optional ? 4 : 3];
      rows.push({ name: name.value, key: keyNode?.type === "StringLiteral" ? keyNode.value : name.value });
    }
  }
  return rows;
}

/** @param {object} member @param {string} name */
function HasCarbonDecorator(member, name)
{
  return (member.decorators ?? []).some(decorator => isCarbonDecorator(decorator.expression, name));
}

/**
 * Whether a member carries a `be.mapMethod*` macro, which exposes the method as Carbon does.
 * @param {object} member
 */
function HasMethodMacro(member)
{
  return (member.decorators ?? []).some(decorator =>
  {
    let callee = decorator.expression;
    if (callee?.type === "CallExpression") callee = callee.callee;
    if (callee?.type !== "MemberExpression" || callee.computed || callee.property?.type !== "Identifier") return false;
    const owner = callee.object?.type === "MemberExpression" ? callee.object.property?.name : callee.object?.name;
    const name = callee.property.name;
    return owner === "be" && name.startsWith("mapMethod");
  });
}

/**
 * Whether a call is a `be.mapMethod*` macro, whose first argument names the Carbon method it exposes.
 * @param {object} call
 */
function IsMethodMacro(call)
{
  const callee = call.callee;
  return callee?.type === "MemberExpression" && !callee.computed && callee.property?.type === "Identifier"
    && callee.property.name.startsWith("mapMethod") && callee.object?.type === "Identifier" && callee.object.name === "be";
}

/** @param {string} directory @param {string} extension */
async function GetFiles(directory, extension)
{
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name)))
  {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory() && !UNSHIPPED_SOURCE_DIRS.has(entry.name)) files.push(...await GetFiles(entryPath, extension));
    else if (entry.isFile() && entry.name.endsWith(extension)) files.push(entryPath);
  }
  return files;
}

/** @param {string} file */
function RelativePath(file)
{
  return path.relative(root, file).replaceAll(path.sep, "/");
}


// A C++ declaration list carries members that are not methods anyone ports:
// the constructor and destructor, Python construction, the EXPOSE_TO_BLUE
// macro, and operators. They are excluded so the ratchet counts work rather
// than noise.
function IsPortableMember(className, methodName)
{
  if (!methodName) return false;
  if (methodName === className) return false;
  if (methodName.startsWith("~")) return false;
  // Python construction (Tr2GpuBuffer.h:74) has no JavaScript method.
  if (methodName === "__init__" || methodName === "Py__init__" || methodName === "py__init__") return false;
  if (methodName.startsWith("operator")) return false;
  // A type keyword is the schema misreading a declaration, not a method:
  // `operator bool()` arrives as "bool" (ITr2DebugRenderer2.h:121) and
  // `std::function<void()>` as "void" (EveBoxVolume.h:31).
  if (CPP_TYPE_KEYWORDS.has(methodName)) return false;
  if (methodName === methodName.toUpperCase() && /[A-Z]/u.test(methodName)) return false;
  return true;
}

/** @param {object} audit @param {boolean} listItems */
function PrintReport(audit, listItems)
{
  const summary = audit.summary;
  console.log("# runtime-trinity public-method parity audit");
  console.log();
  console.log(`- Generated classes skipped by ownership: ${summary.skippedClasses}.`);
  console.log(`- Promoted classes checked: ${summary.promotedClasses}.`);
  console.log(`- Deliberately quarantined classes excluded: ${summary.quarantinedClasses}.`);
  console.log(`- Classes with parity gaps: ${summary.classesWithParityGaps}.`);
  console.log(`- Omitted Carbon methods: ${summary.omittedMethods}.`);
  console.log(`- Present but unexposed Carbon methods: ${summary.unexposedMethods}.`);
  console.log(`- Carbon-public methods spelled private (_Name): ${summary.underscoredPublicMethods}.`);
  console.log(`- Declared but never defined in Carbon (nothing to port): ${summary.declarationOnlyMethods}.`);
  console.log(`- Not in Carbon's current source (nothing to port): ${summary.notInCarbonMethods}.`);
  console.log(`- Resolved through a nested-type alias: ${summary.nestedResolvedMethods}.`);
  console.log(`- Missing JavaScript classes: ${summary.missingClasses}.`);
  console.log(`- Missing or ambiguous schemas: ${summary.missingSchemas + summary.ambiguousSchemas}.`);
  console.log(`- Carbon classes with no methods (nothing to compare): ${summary.methodlessSchemas}.`);
  console.log(`- Unresolved base classes: ${summary.unresolvedBases}.`);
  if (!listItems) return;
  if (audit.omissions.length)
  {
    console.log();
    console.log("## Omissions");
    for (const item of audit.omissions)
    {
      const declaration = item.declaredOn ? ` declared on ${item.declaredOn}` : "";
      const source = item.source ? ` (${item.source.file}:${item.source.line ?? "?"})` : "";
      console.log(`- ${item.className}.${item.method}${declaration}${source}`);
    }
  }
  if (audit.unexposed.length)
  {
    console.log();
    console.log("## Present but unexposed methods");
    for (const item of audit.unexposed)
    {
      const declaration = item.declaredOn ? ` declared on ${item.declaredOn}` : "";
      const source = item.source ? ` (${item.source.file}:${item.source.line ?? "?"})` : "";
      console.log(`- ${item.className}.${item.method}${declaration}${source}`);
    }
  }
  for (const [ heading, records ] of [
    [ "Carbon-public methods spelled private", audit.underscoredPublic ],
    [ "Declared but never defined in Carbon", audit.declarationOnly ],
    [ "Not in Carbon's current source", audit.notInCarbon ],
    [ "Resolved through a nested-type alias", audit.nestedResolved ]
  ])
  {
    if (!records.length) continue;
    console.log();
    console.log(`## ${heading}`);
    for (const item of records) console.log(`- ${item.className}.${item.method}${item.nestedOwner ? ` (${item.nestedOwner})` : ""}`);
  }
  for (const [heading, records] of [
    ["Missing JavaScript classes", audit.missingClasses],
    ["Missing schemas", audit.missingSchemas],
    ["Carbon classes with no methods", audit.methodlessSchemas],
    ["Ambiguous schemas", audit.ambiguousSchemas],
    ["Unresolved bases", audit.unresolvedBases]
  ])
  {
    if (!records.length) continue;
    console.log();
    console.log(`## ${heading}`);
    for (const item of records) console.log(`- ${item.className}`);
  }
}
