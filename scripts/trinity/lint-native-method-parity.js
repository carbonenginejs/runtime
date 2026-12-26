// The nativeMethods parity ratchet.
//
// audit_public_method_parity.js compares BLUE-EXPOSED methods only
// (schemaClass.methods); the plain C++ surface lives in nativeMethods and
// nothing read it, which is why entirely unimplemented classes reported
// clean. This lint reads nativeMethods, compares every Carbon class WE HAVE
// PORTED (a JS class with the same name exists under src/) against Carbon's
// declared surface, and enforces a per-class baseline ratchet exactly like
// lint-optional-calls: a class's missing-method set may shrink, never grow.
//
// IT REPORTS. It never generates, because that can blitz hand-crafted classes
// that haven't been maintained properly. Carbon classes
// with no JS class at all are counted informationally and NOT gated - class
// existence is an ownership decision, not a lint's.
//
// JS method resolution credits own declarations and the actual extends chain.
// A bag's base list describes obligations, not installed methods.
// An overload variant `X__Variant`
// counts as X. @meta.renamed("X") counts as X, and
// so does meta.renamed("X") given at define time - in a
// `meta.define(Class, { methods: { Name: [ ... ] } })` map or a
// `meta.decorateMethod(Class, "Name", ...)` call - which is the only form
// src/blue may use (no decorator syntax there). Both forms are read from
// the AST: src cannot be imported under Node (decorator syntax), so the
// runtime metadata is reachable only through a build of npm/dist, which
// would tie this lint to the freshness of that build. Only string literals
// are read; a computed name or original is not credited.

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { isCarbonDecorator } from "./carbon-decorators.js";
import { UNSHIPPED_SOURCE_DIRS } from "../lib/unshipped-source.js";
import { GLUE_METHOD } from "../lint-exposure-bags.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const sourceRoot = path.join(root, "src");
const baselinePath = path.join(root, "scripts", "native-method-baseline.json");
const defaultSchemaRoot = path.resolve(root, "..", "tools-core", ".scratch", "schema-build");
const schemaRoot = path.resolve(process.env.CARBON_SCHEMA_ROOT ?? defaultSchemaRoot);
const write = process.argv.includes("--write");
const verbose = process.argv.includes("--verbose");

// Schema entries that are not portable method obligations: constructors,
// destructors, exposure macros, operators, and the scanner's own artifacts.
// `bool` is the scanner's artifact for C++ `operator bool` conversions;
// `void` is its artifact for template-heavy member declarations
// (std::map<uint32_t, std::function<void()>> parses as a method named
// "void" with returnType "std::map<uint32_t, std::function<").
// `throw` is its artifact for a C++ `throw()` exception specification: a declaration
// ending `uint32_t stride ) throw()` parses as a method named "throw".
// The C memory family, which is NOT a method of anything. These reach the
// schema because it lists names found in a class's inline bodies, and a header
// that memcpys into a member buffer - Tr2PerObjectData.h:52-64 is the first one
// ported - therefore looks like it declares `memcpy`. Reported as gaps they
// would be unportable by construction, and baselining them would record a
// nonsense debt that can never close.
const C_MEMORY = /^(memcpy|memset|memmove|memcmp|CCP_MALLOC|CCP_FREE|CCP_NEW)$/;

// Allocation and smart-pointer plumbing, for the same reason. `new`/`delete`
// are the placement-new and matching delete a frame struct declares so its
// payload sits in the same allocation (videoplayer/Metadata.h:164-221), and
// `reset` is std::unique_ptr::reset seen inside an inline body. None is a
// method a port can own.
const CPP_ALLOCATION = /^(new|delete|reset)$/;

// `__init__` is Python construction (Tr2GpuBuffer.h:74), which has no JavaScript method, as `Py__` covers Py__init__.
const NON_METHOD = /^(~|operator\b|EXPOSE_TO_BLUE$|TYPEDEF_|BLUE_|Py__|PyNew$|__init__$|bool$|void$|throw$)/;

// Python glue (PyX, XFromScript, XPython) is not a method a port owns: where Carbon maps glue, the exposed
// method takes the exposed name and the glue's body less its argument unpacking, and lint-exposure-bags checks that
// the row lands there.

// Decisions, not debt: Carbon methods a ported class deliberately lacks, each with its reason. A key is Class.Method.
const DX12 = "Dx12 barrier, descriptor or state machinery; neither ported backend follows Dx12.";
const METAL = "Metal-only machinery; the WebGPU backend keeps its own device and CjsWebgpuWorkQueue.";
const NO_CALLER = "Called only inside a platform branch our batch loop does not carry, or not at all; no caller in the port.";
const REMOVED = "Removed from Carbon in trinity eee9b12d (resource descriptor sets); the schema predates it.";
const STACKLESS = "Stackless only; the port follows Carbon's non-Stackless build.";
const ACCEPTED = new Map([
  ...[ "CreateDx12", "FlushAndSyncDx12", "FlushBarriersDx12", "FlushComputeBarriersDx12", "FlushGraphicsBarriersDx12",
    "IsBoundDx12", "PopDisableUAVBarriersDx12", "PushDisableUAVBarriersDx12", "ReApplyStateDx12", "ResetDx12",
    "ResourceBarrierDx12", "DirtyDescriptorCache", "ResetDescriptorCaches", "GetRenderTargetHandles", "SetAllState",
    "GetPipelineState" ].map(name => [ `Tr2RenderContextAL.${name}`, name === "SetAllState" || name === "GetPipelineState" || name === "GetRenderTargetHandles" ? `${DX12} ${NO_CALLER}` : DX12 ]),
  ...[ "GetMetalContext", "GetMetalWorkQueue", "BeginParallelEncoding", "EndParallelEncoding", "CheckDrawResources",
    "UseConstantBuffer", "BufferRewritten", "ForkContext" ].map(name => [ `Tr2RenderContextAL.${name}`,
    name === "CheckDrawResources" || name === "ForkContext" ? `${METAL} ${NO_CALLER}` : METAL ]),
  ...[ "ApplyBlendState", "ApplyDepthStencilState", "ApplyRasterizerState", "ApplyReadOnlyDepth", "ApplyShadowRenderStates",
    "IsBackBuffer", "ResetCapturePlayback", "SetRenderStatesImpl", "DestroyMainThreadRenderContext" ].map(name =>
    [ `Tr2RenderContextAL.${name}`, "Declared by Dx11 (and Dx12), not by Metal or the stub; WebGL2, which follows Dx11, ports it." ]),
  ...[ "ReleaseLater", "ResetRenderTargets", "UploadConstants", "SetAsPrimary" ].map(name =>
    [ `Tr2RenderContextAL.${name}`, "Declared by Metal (and Dx12), not by Dx11 or the stub; WebGPU, which follows Metal, ports it." ]),
  [ "Tr2RenderContextAL.SetResourceSet", "Not declared in any current Carbon header; the schema predates its removal." ],
  [ "Tr2GpuRegion.PushGpuMarker", "A call on m_renderContext in the inline constructor (Tr2RenderContextAL.h:13); Tr2GpuRegion declares no such method." ],
  [ "Tr2GpuRegion.PopGpuMarker", "A call on m_renderContext in the inline destructor (Tr2RenderContextAL.h:17); Tr2GpuRegion declares no such method." ],
  [ "Tr2PostProcessRenderer.RenderGenericEffect", "Renamed RenderGenericEffects in current Carbon (Tr2PostProcessRenderer.h:250), which is ported; the schema predates it." ],
  [ "TriPoolAllocator.GetMoreSystemMemory", "Not declared in current Carbon (TriPoolAllocator.h:51 adds chunks through AddChunk); the schema predates it." ],
  [ "Tr2RenderContextAL.SetRtDsToDevice", "Private in Dx11 (Tr2RenderContextDx11.cpp:1305); WebGL2 ports it as _SetRtDsToDevice." ],
  ...[ "ApplyShaderInputs", "GetPassDescription", "GetSortValue", "InvalidateResourceSets", "UpdateResourceSetDesc" ]
    .map(name => [ `Tr2Material.${name}`, REMOVED ]),
  [ "BlueResMan.ForgetAllResources", "Declared (BlueResMan.h:78-80) and defined nowhere in Carbon; nothing to port." ],
  [ "BlueResMan.RegisterFileExtension", "Declared (BlueResMan.h:37) and defined nowhere in Carbon; registration is the free function " +
    "BlueResManRegisterFileExtension (BlueResMan.cpp:60-67), which RegisterExtension ports." ],
  [ "BlueResMan.GetFileContentsWithYield", "Private (BlueResMan.cpp:1016-1045); LoadObject reads through CjsLoadingObject, whose one " +
    "identity per path does what m_filesInProgress does, and its bytes come through paths.GetStreamFromPath." ],
  [ "BlueOS.IsOnMainTasklet", "Its body is BeResMan->IsOnMainThread() (BlueOS.cpp:1057-1060), which BlueOS cannot reach: blue.js " +
    "constructs BlueOS while it evaluates (CjsBlue's os field), so a static import of the blue holder from BlueOS throws in the " +
    "temporal dead zone." ],
  [ "BlueOS.Sleep", `${STACKLESS} Its one call is under CCP_STACKLESS (BlueOS.cpp:687-693); a browser main thread cannot sleep.` ],
  [ "BlueOS.SendDilationEvent", `${STACKLESS} Its body (BlueOS.cpp:1717-1750) and its one caller (:1956) are under CCP_STACKLESS.` ],
  [ "BlueOS.SimClockPacketCallBack", `${STACKLESS} Its body (BlueOS.cpp:1774-1861) and its registration (:1877-1879) are under CCP_STACKLESS.` ],
  ...[ "ShowMessageBoxForVerificationFailure", "VerifyManifestAndGatherDirectives", "ProcessLibDirectives" ].map(name => [ `BlueOS.${name}`,
    "Called only by ConstructPathListFromManifest (BlueOS.cpp:2285-2297), which verifies a client install's manifest and gathers its " +
    "packaged lib: zips; the port reads no client install, and that method stays IBlueOS's abstract thrower." ]),
  [ "BlueWrapper.Hash", "Declared (BluePyWrap.h:91) and defined nowhere in Carbon; nothing to port." ],
  ...[ "ReturnWrapper", "FlushWrappers" ].map(name => [ `BlueWrapper.${name}`,
    "The wrapper cache's return and flush (BluePyWrap.cpp:115-129); the port keeps no cache, a released wrapper could still be held." ]),
  ...[ "StaticThreadProc", "ThreadProc" ].map(name => [ `BlueCallbackMan.${name}`,
    "The entry and loop of a thread of its own (CallbackMan.cpp:212-245), which block on the alarm and pause semaphores; the port " +
    "runs entries through Update and workers." ]),
  ...[ "Initialize", "InitializeHelper" ].map(name => [ `BluePaths.${name}`,
    "Carbon makes the paths singleton and its own disk file system (BluePaths.cpp:38-64); the blue holder makes the paths service " +
    "and the orchestrator registers a local file system, or none (SetLocalFileSystem)." ]),
  [ "BlueStatistics.OnTaskletSwitch", `${STACKLESS} Declared only under CCP_STACKLESS (BlueStatistics.h:196-199).` ],
  ...[ "begin", "end" ].map(name => [ `BlueStructureList.${name}`,
    "C++ iterators over the records (BlueStructureList.h:200-218); the list extends Array, whose own iterator walks them." ]),
  [ "BlueObjectMetadata.WeakRefNotify", "IWeakRef's notification (BlueObjectMetadata.cpp:151-154); the tables are keyed by a WeakMap, " +
    "whose entry goes with its owner." ],
  [ "BlueScriptCallback.RefIRoot", "Locks a Blue object a callback returned (BlueScriptCallback.h:118-133); JavaScript counts no references." ],
  [ "MotherLode.AssertAll", "Only CCP_ASSERTs on each value's link state (MotherLode.cpp:405-408, :724-731), compiled out of the release build." ],
  [ "Tr2GrannyStateRes.WaitForAndBindAnimResources", "Declared (Tr2GrannyStateRes.h:78) and defined nowhere in Carbon; nothing to port." ]
]);

const classes = await ReadJavaScriptClasses(sourceRoot);
const schema = await ReadSchemaClasses(schemaRoot);

const report = new Map();
let portedClassCount = 0;
let unportedCarbonClasses = 0;
let totalMissing = 0;

for (const [ className, records ] of schema)
{
  const jsClass = classes.get(className);
  const record = jsClass ? PairedRecord(jsClass, records) : null;
  if (!record)
  {
    if (jsClass && verbose) console.log(`unpaired (same name, another Carbon module): ${className} ${jsClass.file}`);
    unportedCarbonClasses += 1;
    continue;
  }
  portedClassCount += 1;

  const declared = new Set();
  for (const method of record.nativeMethods ?? [])
  {
    const name = method?.cppName ?? method?.target;
    if (typeof name !== "string" || !name) continue;
    if (NON_METHOD.test(name) || GLUE_METHOD.test(name) || C_MEMORY.test(name) || CPP_ALLOCATION.test(name) || name === className) continue;
    // Schema merges public value facades with same-named TrinityALImpl backends.
    // These methods are absent from the complete public include headers:
    // Tr2ResourceSetAL.h:129-146, Tr2BufferAL.h:42-102, Tr2TextureAL.h:25-87.
    // Keep the exception tied to that public source identity; any other missing
    // declaration (including future public methods) remains a parity obligation.
    const implementationOnly = {
      Tr2ReadbackAL: [ "Describe", "GetMemoryClass", "Destroy" ],
      Tr2ResourceSetAL: [ "Describe", "StageInput", "Destroy" ],
      Tr2BufferAL: [ "CreateStagingBuffer", "Describe", "GetDefaultState", "GetGpuResource", "GetGpuView", "GetMetalBuffer" ],
      Tr2TextureAL: [ "AssignFromSwapChainDx12", "AssignFromTexture", "Attach", "Describe", "GetMetalTexture", "GetRegionSize", "GetResourceDx11", "GetResourceDx12", "GetResourceState", "GetRtvDescriptorHandleDx12", "GetSRGBViewMetalTexture", "GetUAVMetalTexture", "SetSwapChainBufferIndexDx12" ]
    };
    // The public readback value is declared inside Tr2TextureAL.h:24-43;
    // Describe/GetMemoryClass belong only to TrinityALImpl's device resource.
    const publicHeader = className === "Tr2ReadbackAL" ? "Tr2TextureAL" : className;
    if (Object.values(record.sourceRefs ?? {}).includes(`trinity/trinityal/include/${publicHeader}.h`)
      && implementationOnly[className]?.includes(name)) continue;
    declared.add(name);
  }
  if (!declared.size) continue;

  const provided = ResolveProvidedMethods(className, classes);
  // A nested Carbon class's methods, which the schema files under this class (NestedCarbonOuter).
  for (const nested of classes.values())
  {
    if (nested.nestedIn !== className) continue;
    for (const name of nested.methods) provided.add(name);
  }
  const missing = [ ...declared ].filter(name => !provided.has(name) && !ACCEPTED.has(`${className}.${name}`)).sort();
  if (missing.length)
  {
    report.set(className, missing);
    totalMissing += missing.length;
  }
}

const baseline = await ReadBaseline();
const regressions = [];
for (const [ className, missing ] of report)
{
  const allowed = new Set(baseline[className] ?? []);
  const grown = missing.filter(name => !allowed.has(name));
  if (grown.length) regressions.push({ className, grown });
}

if (write)
{
  const next = {};
  for (const className of [ ...report.keys() ].sort()) next[className] = report.get(className);
  await fs.writeFile(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`native-method baseline written: ${report.size} classes, ${totalMissing} missing methods.`);
  process.exit(0);
}

console.log(`Carbon native-method parity: ${portedClassCount} ported classes checked, ${report.size} with gaps, ${totalMissing} missing methods; ${unportedCarbonClasses} Carbon classes have no JS class (not gated).`);

if (verbose)
{
  for (const className of [ ...report.keys() ].sort())
  {
    console.log(`  ${className}: ${report.get(className).join(", ")}`);
  }
}

if (regressions.length)
{
  console.error("\nnative-method parity regressions (missing methods not in the baseline):");
  for (const { className, grown } of regressions)
  {
    console.error(`  ${className}: ${grown.join(", ")}`);
  }
  console.error("\nPort the method or, if the growth is a deliberate schema refresh, re-record with --write.");
  process.exit(1);
}

const shrunk = Object.keys(baseline).filter(className => (report.get(className)?.length ?? 0) < (baseline[className]?.length ?? 0));
if (shrunk.length)
{
  console.log(`${shrunk.length} class(es) are below baseline - re-record with --write to lock the gain in.`);
}

/**
 * The outer Carbon class of a nested-class port, read from its
 * `meta.define({ carbon: "Outer::Inner" })`; null for any other class. The
 * schema files a nested class's methods under the outer class
 * (EveInstancedMeshManager::InstanceBuffer's Allocate, TrimRegions, ...), while
 * the port keeps them on the nested class's own JS class, so the outer class is
 * credited with them.
 */
function NestedCarbonOuter(declaration)
{
  for (const decorator of declaration.decorators ?? [])
  {
    const argument = decorator.expression?.arguments?.[0];
    if (argument?.type !== "ObjectExpression") continue;
    for (const property of argument.properties)
    {
      const key = property.key?.name ?? property.key?.value;
      const value = property.value?.value;
      if (key === "carbon" && typeof value === "string" && value.includes("::")) return value.slice(0, value.indexOf("::"));
    }
  }
  return null;
}

/** Resolves actual method declarations through the JavaScript extends chain. */
function ResolveProvidedMethods(className, records, seen = new Set())
{
  const provided = new Set();
  let current = className;
  while (current && !seen.has(current))
  {
    seen.add(current);
    const record = records.get(current);
    if (!record) break;
    for (const name of record.methods) provided.add(name);
    current = record.baseClass;
  }
  return provided;
}

async function ReadBaseline()
{
  try
  {
    return JSON.parse(await fs.readFile(baselinePath, "utf8"));
  }
  catch
  {
    return {};
  }
}

/**
 * The Carbon modules (the first path segment: `trinity`, `mesh`, `blue`) a JS
 * file's `// Source: path[:lines]` comments name.
 *
 * @param {object} ast The parsed file, with its comments.
 * @returns {string[]} The cited modules.
 */
function SourceHeaders(ast)
{
  const sources = [];
  for (const comment of ast.comments ?? [])
  {
    // Some headers name the checkout folder first: `carbonengine/trinity/...`.
    const match = /^\s*Source:\s*(?:carbonengine\/)?([\w.-]+)\//u.exec(comment.value);
    if (match) sources.push(match[1].toLowerCase());
  }
  return sources;
}

/**
 * The schema record a JS class ports. Classes are matched by name, and Carbon
 * uses some names in more than one module: shadercompiler's EffectData
 * `Texture` record (trinity) and the mesh viewer's Vulkan `Texture` (mesh).
 * When the JS file has `// Source:` headers, a record pairs only if one of its
 * sourceRefs is in a module the headers name. The match is by module, not by
 * file: many ports cite a neighbouring file (an interface, a .cpp) rather than
 * the header the schema records, and a file match would drop them from the
 * ratchet. `blue/include` declares interfaces that other modules implement and
 * expose (ITriObserverLocal is recorded from trinity's TriObserverLocal_Blue),
 * so a `blue` header pairs with any module. A JS file without headers pairs
 * with the first record, as before.
 *
 * @param {{ sources: string[] }} jsClass The JS class.
 * @param {object[]} records Schema records of that name.
 * @returns {object|null} The record, or null when none is the one ported.
 */
function PairedRecord(jsClass, records)
{
  if (!jsClass.sources.length || jsClass.sources.includes("blue")) return records[0];
  const wanted = new Set(jsClass.sources);
  return records.find(record => Object.values(record.sourceRefs ?? {})
    .some(ref => wanted.has(String(ref).split("/")[0].toLowerCase()))) ?? null;
}

async function ReadJavaScriptClasses(directory)
{
  const records = new Map();
  for (const file of await GetFiles(directory, ".js"))
  {
    const relativeFile = path.relative(root, file).split(path.sep).join("/");
    // EVERY dropped tree, not only trinity's. A dropped class is written so the
    // decision is checkable, and is deliberately not live - so it owes no method
    // parity. The old literal "src/trinity/dropped/" path let resource/dropped
    // classes into the baseline as method debt, and made a dropped MetalWorkQueue
    // report 101 Metal encoder methods to port. carbon-source-index treats all
    // dropped trees alike; this matches it.
    if (relativeFile.split("/").includes("dropped")) continue;
    // ONLY THE BACKEND IS UNGATED. CjsWebgpu* are ours - a WebGPU backend has
    // no Carbon counterpart to be measured against. The AL types beside it do:
    // src/trinityal/*.js and src/trinityal/stub/** are ports of Carbon's Tr2*AL
    // family and were gated at their old paths under src/trinity/core/al.
    //
    // The 2026-09-06 rename briefly widened this from "src/engine/" to all of
    // src/trinityal, which silently dropped ~20 ported classes out of the
    // ratchet. That was a mechanical path rewrite, not a decision.
    if (relativeFile.startsWith("src/trinityal/webgpu/")) continue;
    const source = await fs.readFile(file, "utf8");
    let ast;
    try
    {
      ast = parse(source, {
        sourceType: "module",
        plugins: [ "classProperties", "classStaticBlock", "decoratorAutoAccessors", "decorators", "importAttributes" ]
      });
    }
    catch
    {
      continue;
    }

    const defineRenamed = DefineTimeRenamed(ast.program.body);
    for (const statement of ast.program.body)
    {
      const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (declaration?.type !== "ClassDeclaration" || !declaration.id?.name) continue;
      const className = declaration.id.name;
      const methods = new Set();
      for (const member of declaration.body.body)
      {
        // A `#Method` credits its Carbon name: Carbon's counterparts are
        // `private:` in C++ too (Tr2ShadowMap.SetStaticShadowSplits and the
        // EveSmartLightAttributeModifierCameraDependency amplitudes were
        // ported as private and misreported as gaps).
        if (member.type === "ClassPrivateMethod" && member.kind !== "constructor")
        {
          const privateName = member.key?.id?.name;
          if (privateName)
          {
            methods.add(privateName);
            // Carbon itself sometimes declares a private camelCase (Formation::
            // calculateFormationInertia) while the library casing rule makes
            // the port PascalCase (#CalculateFormationInertia); credit the
            // first-char-lowered spelling too.
            methods.add(privateName.charAt(0).toLowerCase() + privateName.slice(1));
          }
          continue;
        }
        if (member.type !== "ClassMethod" || member.kind === "constructor") continue;
        const name = MemberName(member);
        if (!name) continue;
        if (member.static)
        {
          // Statics are camelCase by the library casing rule; credit them
          // against Carbon's PascalCase static declaration.
          methods.add(name);
          methods.add(name.charAt(0).toUpperCase() + name.slice(1));
          // A private static spelled `_Method` (the `#` to `_` pass) credits
          // Carbon's `Method` as `static #Method` did, including Carbon's
          // occasional private camelCase. A camelCase private static
          // (`_staticSave`) credits Carbon's PascalCase `StaticSave`.
          if (name.startsWith("_"))
          {
            const privateName = name.slice(1);
            methods.add(privateName);
            methods.add(privateName.charAt(0).toLowerCase() + privateName.slice(1));
            methods.add(privateName.charAt(0).toUpperCase() + privateName.slice(1));
          }
          continue;
        }
        methods.add(name);
        // An overload variant `Name__Variant` credits Carbon's `Name`: C++
        // reserves `__`, so everything before it is the donor's name.
        const variantOf = OverloadDonor(name);
        if (variantOf) methods.add(variantOf);
        // `_Method` is the library's private spelling (underscore, not `#`),
        // so it credits Carbon's private `Method` the same way `#Method` does.
        if (name.startsWith("_"))
        {
          const privateName = variantOf ?? name.slice(1);
          methods.add(privateName);
          methods.add(privateName.charAt(0).toLowerCase() + privateName.slice(1));
        }
        const renamed = RenamedOriginal(member);
        if (renamed) methods.add(renamed);
      }
      const baseClass = SuperClassName(declaration.superClass);
      for (const original of defineRenamed.get(className) ?? []) methods.add(original);
      const record = { className, baseClass, methods, file: relativeFile, sources: SourceHeaders(ast), nestedIn: NestedCarbonOuter(declaration) };
      const existing = records.get(className);
      if (!existing || existing.file.includes("/generated/")) records.set(className, record);
    }
  }
  return records;
}

/**
 * Carbon originals from define-time `meta.renamed("X")`, and the Carbon names a
 * class lists in `define({ unused: [...] })` (deliberately not used), keyed by the class
 * binding the call names: `meta.define(Class, { methods: { Name: [...] } })`,
 * the curried `be.define({ ... })(Class)` / `meta.define({ ... })(Class)`
 * and `meta.decorateMethod(Class, "Name", ...)` at module top level.
 */
function DefineTimeRenamed(body)
{
  const byClass = new Map();
  const add = (className, original) =>
  {
    if (!byClass.has(className)) byClass.set(className, new Set());
    byClass.get(className).add(original);
  };
  for (const statement of body)
  {
    const call = statement.type === "ExpressionStatement" ? statement.expression : null;
    if (call?.type !== "CallExpression") continue;
    let callee = call.callee;
    let target = call.arguments[0];
    let definition = call.arguments[1];
    // The curried form: be.define({ ... })(Class).
    if (callee?.type === "CallExpression" && callee.callee?.type === "MemberExpression"
      && [ "be", "meta" ].includes(callee.callee.object?.name) && callee.callee.property?.name === "define")
    {
      definition = callee.arguments[0];
      callee = callee.callee;
    }
    // The writers' owner: `meta`.
    else if (callee?.type !== "MemberExpression" || callee.object?.name !== "meta") continue;
    if (target?.type !== "Identifier") continue;
    if (callee.property?.name === "decorateMethod")
    {
      for (const argument of call.arguments.slice(2))
      {
        const original = RenamedCallOriginal(argument);
        if (original) add(target.name, original);
      }
    }
    else if (callee.property?.name === "define")
    {
      if (definition?.type !== "ObjectExpression") continue;
      const unused = definition.properties.find(property => MemberName(property) === "unused");
      for (const element of unused?.value?.type === "ArrayExpression" ? unused.value.elements : [])
      {
        if (element?.type === "StringLiteral") add(target.name, element.value);
      }
      const methods = definition.properties.find(property => MemberName(property) === "methods");
      if (methods?.value?.type !== "ObjectExpression") continue;
      for (const method of methods.value.properties)
      {
        if (method.value?.type !== "ArrayExpression") continue;
        for (const element of method.value.elements)
        {
          const original = RenamedCallOriginal(element);
          if (original) add(target.name, original);
        }
      }
    }
  }
  return byClass;
}

/** The string literal passed to legacy or canonical Carbon renamed, or null. */
function RenamedCallOriginal(expression)
{
  if (expression?.type !== "CallExpression") return null;
  if (!isCarbonDecorator(expression, "renamed")) return null;
  const argument = expression.arguments?.[0];
  return argument?.type === "StringLiteral" ? argument.value : null;
}

/** Returns an ordinary declared superclass name; a call expression proves no methods. */
function SuperClassName(expression)
{
  if (expression?.type === "Identifier") return expression.name;
  if (expression?.type === "MemberExpression" && !expression.computed) return expression.property?.name ?? null;
  return null;
}

function MemberName(member)
{
  if (member.key?.type === "Identifier") return member.key.name;
  if (member.key?.type === "StringLiteral") return member.key.value;
  return null;
}

/**
 * The Carbon name an overload variant `Name__Variant` (or private
 * `_Name__Variant`) splits, or null. C++ reserves `__`, so a double underscore
 * can never be part of a Carbon name.
 */
function OverloadDonor(name)
{
  if (name.startsWith("__")) return null;
  const split = name.indexOf("__", 1);
  if (split < 0) return null;
  return name.slice(name.startsWith("_") ? 1 : 0, split);
}

function RenamedOriginal(member)
{
  for (const decorator of member.decorators ?? [])
  {
    const original = RenamedCallOriginal(decorator.expression);
    if (original) return original;
  }
  // The JSDoc tag form: `@renamed Original reason`.
  // A JSDoc above a decorated member may be attached to its first decorator.
  for (const comment of [ ...(member.leadingComments ?? []), ...(member.decorators?.[0]?.leadingComments ?? []) ])
  {
    const match = /^\s*\*?\s*@renamed\s+([A-Za-z_$][\w$]*)/m.exec(comment.value);
    if (match) return match[1];
  }
  return null;
}

async function ReadSchemaClasses(directory)
{
  const records = new Map();
  let files;
  try
  {
    files = await GetFiles(directory, ".json");
  }
  catch
  {
    console.log("native-method parity: schema root not found; skipping (set CARBON_SCHEMA_ROOT).");
    process.exit(0);
  }
  for (const file of files)
  {
    let record;
    try
    {
      record = JSON.parse(await fs.readFile(file, "utf8"));
    }
    catch
    {
      continue;
    }
    const className = record?.blueClass ?? record?.cppClass ?? path.basename(file, ".json");
    if (!className || !Array.isArray(record?.nativeMethods)) continue;
    const existing = records.get(className) ?? [];
    existing.push(record);
    records.set(className, existing);
  }
  return records;
}

async function GetFiles(directory, extension)
{
  const found = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true }))
  {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && !UNSHIPPED_SOURCE_DIRS.has(entry.name)) found.push(...await GetFiles(file, extension));
    else if (entry.name.endsWith(extension)) found.push(file);
  }
  return found;
}
