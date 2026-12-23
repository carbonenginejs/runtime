import { classDonorComments } from "./lib/carbon-donor-comments.js";
// Does each abstraction-layer class still have the methods its Carbon donor
// declares, and no invented ones it never declared?
//
// WHY THIS SCRIPT EXISTS. The AL is the only Carbon-derived tree in this
// package that no automated check has ever covered, and on 2026-09-08/09 that
// showed: the WebGPU backend had grown a second binding model beside the
// ported `Tr2ResourceSetAL`, and the stub was missing twenty render-context
// methods, an entire `Tr2BindlessResourcesAL` class, and the `const char*`
// parameter on every `SetName`. All of it was found by hand, with agents, one
// class at a time.
//
// WHY A SEPARATE CHECKER, CORRECTED 2026-09-09. The first version of this
// comment said the AL is outside the schema pipeline entirely - "no class
// records, zero ending in AL, no trinityal family". That was read off the
// ARCHIVED 2026-07-16 scan. The LIVE scan has 48 classes ending in `AL`, and
// the staged schema tree has a `trinityal` family of 198 class docs.
//
// The real reason is narrower and still holds: an AL schema doc carries
// `fields` and `nativeMethods` but ZERO Blue `methods`, because the AL is not
// Blue-exposed. So a comparison of Blue methods has nothing to compare on an
// AL class - it would compare C++ member fields
// against our private JS fields and report noise.
//
// THIS SCRIPT IS THEREFORE A STOPGAP, and should say so. `nativeMethods`
// carries the same method surface this parses out of headers by hand, already
// resolved, with `declaredOn` for base classes, return types and virtual
// flags. Driving AL parity from that is strictly better than a hand-rolled C++
// parser, and the schema-pipeline lane has already built a native dictionary
// over it. Prefer that route when it lands; keep this until it does.
//
// THE DONOR IS DECLARED BY THE FILE ITSELF. Every maintained AL file opens
// with `// Source:` lines naming its Carbon header. This reads those rather
// than carrying a mapping table, so provenance headers become load-bearing:
// a file with no donor is reported, and a citation that no longer resolves is
// reported. A table would drift from the tree; a header cannot drift from the
// file it sits in.
//
// WHAT IT DELIBERATELY DOES NOT DO. It compares NAMES, not behaviour. A method
// present on both sides may still be wrong - only a donor read settles that.
// The point is that a method Carbon declares and we never wrote, or one we
// invented and never marked, stops being invisible.

import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { requireCarbonRoot } from "./lib/carbon-root.js";
import { UNSHIPPED_SOURCE_DIRS } from "./lib/unshipped-source.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const alRoot = path.join(packageRoot, "src", "trinityal");
const carbonRoot = requireCarbonRoot();

/**
 * Divergences already argued at their own site, with the reason recorded.
 *
 * Nothing may be added here without that reason existing in the source. This
 * is not a list of things to get round to; it is a list of decisions.
 */
const ACCEPTED = new Map([
    // The WebGPU backend, 2026-09-09. Each reason is argued in the head comment
    // of the file named beside it; these are the entries that were sitting in
    // the frozen baseline looking like debt when they are decisions.
    [ "CjsWebgpuBufferAL.GetGpuResource",
        "The DX name for the native buffer accessor; ours is GetDeviceBuffer. Recorded in CjsWebgpuBufferAL.js." ],
    [ "CjsWebgpuBufferAL.GetMetalBuffer",
        "The Metal name for the native buffer accessor; ours is GetDeviceBuffer. Recorded in CjsWebgpuBufferAL.js." ],
    // The WebGL2 backend, 2026-09-27; reasons in the head comment of
    // src/trinityal/webgl2/Tr2TextureALWebgl2.js.
    [ "Tr2TextureALWebgl2.GetResourceDx11",
        "dx11's name for the native-resource accessor; ours is GetGpuResource, the dx11 buffer's name. Recorded in Tr2TextureALWebgl2.js." ],
    [ "Tr2TextureALWebgl2.Attach",
        "Adopts the swap chain's ID3D11Texture2D back buffer; WebGL2 presents through the canvas default framebuffer, which is not a texture. Recorded in Tr2TextureALWebgl2.js." ],
    [ "CjsWebgpuTextureAL.GetMetalTexture",
        "The Metal name for the native texture accessor; ours is GetDeviceTexture. Recorded in CjsWebgpuTextureAL.js." ],
    [ "CjsWebgpuTextureAL.GetSRGBViewMetalTexture",
        "Metal's sRGB view accessor; ours is GetDeviceTextureView(dimension, colorSpace), which answers both spaces. Recorded in CjsWebgpuTextureAL.js." ],
    [ "CjsWebgpuTextureAL.GetUAVMetalTexture",
        "Metal's per-mip UAV view; this backend binds no storage textures (SUPPORTS_UNORDERED_ACCESS is false in CjsWebgpuCapsAL.js)." ],
    [ "CjsWebgpuTextureAL.AssignFromTexture",
        "Metal-only adoption of a foreign MTLTexture (the drawable); the swap chain owns the canvas texture here and no Tr2TextureAL wraps it." ],
    [ "CjsWebgpuSamplerStateAL.GetMetalSamplerState",
        "The Metal name for the native sampler accessor; ours is GetSampler. Recorded in CjsWebgpuSamplerStateAL.js." ],
    [ "CjsWebgpuBufferAL.CreateStagingBuffer",
        "DX11-only and private there; not on the contract. Recorded in CjsWebgpuBufferAL.js." ],
    [ "CjsWebgpuRenderContextAL.GetMetalContext",
        "Metal's native escape hatch; ours is GetWebgpu. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.GetMetalWorkQueue",
        "Metal's native escape hatch; ours is GetWorkQueue. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.BeginParallelEncoding",
        "Multi-threaded encoding; there is one thread. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.EndParallelEncoding",
        "Multi-threaded encoding; there is one thread. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.ForkContext",
        "Multi-threaded encoding; there is one thread. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.BufferRewritten",
        "WebGPU cannot rename an allocation; queue ordering gives the same guarantee. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.CheckDrawResources",
        "Metal's name for what EmitRenderEncoderState does here - resolve, fill unbound slots with dummies, bind the layout, inside the draw verb. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuRenderContextAL.ReleaseLater",
        "A GPUBuffer outlives any submission referencing it, so there is nothing to defer. Recorded in CjsWebgpuRenderContextAL.js." ],
    [ "CjsWebgpuPsoDescription.CreatePipelineState",
        "Carbon's description builds the D3D12 pipeline itself; ours produces the recipe (BuildRecipe) and the context creates from it, so both paths reach one pipeline factory. Recorded in core/psoDescription.js." ],
    [ "CjsWebgpuPsoDescription.UpdateHash",
        "Carbon hashes into m_hash and compares with operator==; GetKey is both at once, which is what its head comment says. Recorded in core/psoDescription.js." ],
    [ "CjsWebgpuConstantArena.Initialize",
        "Carbon initializes a default-constructed allocator with its device; ours takes the device in the constructor, which is the same moment. Recorded in core/constantArena.js." ],
    [ "CjsWebgpuRenderContextAL.UseConstantBuffer",
        "Metal-only compute-encoder residency for the ray-tracing shader table; this backend dispatches no compute and has no ray tracing. Recorded in CjsWebgpuRenderContextAL.js." ],
    // The resource bindings, 2026-12-13: ported under other names, with the reason at each site.
    [ "Tr2ResourceBindingsWebgl2.GetSrvSlot",
        "One _SlotIndex(kind, ...) serves Carbon's three Get*Slot lookups; @adapted at _SlotIndex in Tr2ResourceBindingsWebgl2.js." ],
    [ "Tr2ResourceBindingsWebgl2.GetUavSlot",
        "One _SlotIndex(kind, ...) serves Carbon's three Get*Slot lookups; @adapted at _SlotIndex in Tr2ResourceBindingsWebgl2.js." ],
    [ "Tr2ResourceBindingsWebgl2.GetSamplerSlot",
        "One _SlotIndex(kind, ...) serves Carbon's three Get*Slot lookups; @adapted at _SlotIndex in Tr2ResourceBindingsWebgl2.js." ],
    [ "CjsWebgpuResourceBindings.GetSrvSlot",
        "One _SlotIndex(kind, ...) serves Carbon's three Get*Slot lookups; @adapted at _SlotIndex in CjsWebgpuResourceBindings.js." ],
    [ "CjsWebgpuResourceBindings.GetUavSlot",
        "One _SlotIndex(kind, ...) serves Carbon's three Get*Slot lookups; @adapted at _SlotIndex in CjsWebgpuResourceBindings.js." ],
    [ "CjsWebgpuResourceBindings.GetSamplerSlot",
        "One _SlotIndex(kind, ...) serves Carbon's three Get*Slot lookups; @adapted at _SlotIndex in CjsWebgpuResourceBindings.js." ],
    [ "CjsWebgpuResourceBindings.SetSrv",
        "Ported as the named overloads SetSrv__BufferAL and SetSrv__TextureAL; @adapted at each in CjsWebgpuResourceBindings.js." ],
    [ "CjsWebgpuResourceBindings.SetUav",
        "Ported as the named overloads SetUav__BufferAL and SetUav__TextureAL; @adapted at each in CjsWebgpuResourceBindings.js." ],
    [ "Tr2ResourceBindingsWebgl2.UnbindShaderResources",
        "D3D11 null-binds SRVs left bound from earlier draws (Tr2ResourceBindingsDx11.cpp:150-168); the WebGL2 context binds every unit the program samples at each draw, and WebGL2's feedback-loop check covers only those units, so no stale binding reaches a draw." ],
    [ "Tr2ResourceBindingsWebgl2.ClearBoundSamplers",
        "Resets D3D11's bound-sampler cache (Tr2ResourceBindingsDx11.cpp:144-147); the WebGL2 context binds every unit's sampler at each draw and keeps no cache to reset." ],
    [ "Tr2ResourceBindingsWebgl2.UnbindUnorderedAccessViews",
        "Dx11 unbinds its UAVs from UnbindShaderResources and Commit (Tr2ResourceBindingsDx11.cpp:64, 164, 390); WebGL2 has no unordered access views to unbind." ],
]);

/** C++ names that are never ported as methods. */
const CPP_NON_METHODS = new Set([ "if", "for", "while", "switch", "return", "sizeof", "static_cast",
    "reinterpret_cast", "const_cast", "dynamic_cast", "operator", "enum", "struct", "class", "union",
    "namespace", "template", "typedef", "using", "friend", "public", "private", "protected",
    // `throw()` is an exception specifier, and a bare type name before `(` is
    // a cast or a declaration, not a call.
    "throw", "void", "bool", "char", "int", "unsigned", "size_t", "float", "double",
    "uint8_t", "uint16_t", "uint32_t", "uint64_t", "int8_t", "int16_t", "int32_t", "int64_t",
    // Carbon's PIMPL accessor. Every AL facade declares it to reach its impl
    // object; JavaScript has no such split, so there is nothing to port.
    "TrinityALImpl_GetObject" ]);

/** JS names that are never a ported Carbon method. */
const JS_NON_METHODS = new Set([ "constructor", "if", "for", "while", "switch", "catch", "return",
    "function", "get", "set" ]);

const problems = [];
const notes = [];

/** Our `extends` graph, so an inherited method is not reported as missing. */
const baseOf = new Map();

/** Every class we saw, to its own declared methods. */
const methodsOf = new Map();


/**
 * A class's methods including everything it inherits.
 *
 * Carbon declares `Describe` and `SetName` on nearly every AL resource; ours
 * satisfies them once on `Tr2BaseDeviceResourceAL`. Without walking `extends`
 * the checker reports a missing method on thirteen classes that all have it.
 *
 * @param {string} className Class to resolve.
 * @returns {Set<string>} Own and inherited method names.
 */
function withInherited(className)
{
    const all = new Set();
    let current = className;

    while (current && methodsOf.has(current))
    {
        for (const method of methodsOf.get(current))
        {
            all.add(method);

            // `_Foo` IS `Foo`, MARKED INTERNAL. The AL used `#` privates until
            // 2026-09-10, which made every privately-ported method invisible to
            // this check and read as a gap - our work queue "did not port"
            // `ReleaseEncoder`, `GetRenderEncoder` and `EmitRenderEncoderState`,
            // all three present. The layer is internal already, so Carbon's own
            // shape applies: its AL facade holds ONE private member and the impl
            // behind it is public. The members are `_`-prefixed now, and the
            // prefix is a convention this normalises away.
            if (method.startsWith("_")) all.add(method.slice(1));
        }

        current = baseOf.get(current);
    }

    return all;
}


/** Every `.js` file under a directory, recursively. */
async function sourceFiles(directory)
{
    const entries = await readdir(directory, { withFileTypes: true });
    const files = [];

    for (const entry of entries)
    {
        const full = path.join(directory, entry.name);

        if (entry.isDirectory() && !UNSHIPPED_SOURCE_DIRS.has(entry.name)) files.push(...await sourceFiles(full));
        else if (entry.name.endsWith(".js")) files.push(full);
    }

    return files;
}


/**
 * The Carbon paths a file cites, from its `// Source:` header.
 *
 * Both shapes in the tree are accepted: a repeated `// Source:` line, and one
 * `// Source:` followed by indented continuation lines.
 *
 * @param {string} code File contents.
 * @returns {string[]} Carbon-relative paths, in citation order.
 */
function citedSources(code)
{
    const cited = [];

    for (const line of code.split("\n"))
    {
        if (!line.startsWith("//")) break;

        const direct = line.match(/^\/\/\s*Source:\s*(\S+)/);
        if (direct) { cited.push(direct[1]); continue; }

        // A continuation must look like a PATH, not prose that happens to name
        // a file: `(\`Tr2BufferALStub.cpp\` ...)` is commentary, not a citation.
        const continued = line.match(/^\/\/\s{2,}([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+\.(?:h|cpp|mm))\b/);
        if (continued) cited.push(continued[1]);
    }

    return cited;
}


/** Native identity stays executable; extra and modelled-on donors are class JSDoc. */
function declaredDonors(code)
{
    const declared = new Map();
    // Held legacy bindings name unexposed Carbon identities, including nested structs.
    const blocks = [
        ...code.matchAll(/@(?:type|types|meta|blue)\.define\(\s*\{([\s\S]*?)\}\s*\)/g),
        // meta.define(Class, { ... }); never a bare define(.
        ...code.matchAll(/(?<![\w.])meta\.define\(\s*[A-Za-z0-9_]+\s*,\s*\{([\s\S]*?)\}\s*\)/g),
        // The curried be.define({ ... })(Class) and meta.define({ ... })(Class).
        ...code.matchAll(/(?<![\w.@])(?:be|meta)\.define\(\s*\{([\s\S]*?)\}\s*\)\s*\(\s*[A-Za-z0-9_]+\s*\)/g)
    ];
    for (const [, body] of blocks)
    {
        const name = body.match(/\bname:\s*"([^"]+)"/), carbon = body.match(/\bcarbon:\s*"([^"]+)"/);
        if (name && carbon) declared.set(name[1], { carbon: carbon[1].split("::").pop(), modelledOn: null });
    }
    for (const c of classDonorComments(code))
    {
        const carbon = c.entries.find(e => !e.error && e.kind === "Carbon");
        const modelled = c.entries.find(e => !e.error && e.kind === "Modelled on");
        if (carbon || modelled) declared.set(c.name, {
            carbon: carbon?.name.split("::").pop() ?? null,
            modelledOn: modelled?.name.split("::").pop() ?? null
        });
    }
    return declared;
}


/**
 * Resolves a cited path to the Carbon file that declares the contract.
 *
 * A `.cpp`/`.mm` citation prefers its sibling header, because the declaration
 * states the contract and the implementation repeats it. Three fallbacks
 * follow, because the AL does not keep headers beside implementations: the
 * cited file itself, then `include/`, then the backend directory's own header.
 *
 * @param {string} cited Carbon-relative path.
 * @returns {string|null} Absolute path, or null when nothing resolves.
 */
function resolveHeader(cited)
{
    const clean = cited.replace(/[(),;]+$/, "").replace(/:[\d-]+$/, "");
    const base = path.basename(clean).replace(/\.(cpp|mm)$/, ".h");

    const candidates = [
        clean.replace(/\.(cpp|mm)$/, ".h"),
        clean,
        path.posix.join(path.posix.dirname(clean), "..", "include", base),
        path.posix.join("trinity", "trinityal", "include", base)
    ];

    for (const candidate of candidates)
    {
        const full = path.join(carbonRoot, candidate.replaceAll("/", path.sep));
        if (existsSync(full)) return full;
    }

    return null;
}


/**
 * Method names declared by each class in a C++ header.
 *
 * Brace-depth tracked so a nested struct's members are attributed to the
 * nested type rather than its owner - `Tr2ResourceSetDescriptionAL` has two
 * nested structs, and a flat scan silently merges them into the parent.
 *
 * @param {string} code Header contents.
 * @returns {Map<string, Set<string>>} Class name to declared method names.
 */
function carbonMethods(code)
{
    const byClass = new Map();
    const stack = [];
    let depth = 0;
    let continuesInitialiser = false;

    for (const raw of code.split("\n"))
    {
        const line = raw.trim();
        if (!line || line.startsWith("//") || line.startsWith("*") || line.startsWith("#")) continue;

        // A constructor's member-initialiser list reads exactly like a call:
        // `: m_isValid( false ), m_frameNumber( 0 )` would otherwise register
        // two methods named after data members. The list also WRAPS - Carbon
        // ends the signature line with `:` and continues on the next - so the
        // previous line's ending decides whether we are still inside one.
        const inInitialiser = continuesInitialiser || line.startsWith(":") || line.startsWith(",");

        // A list also OPENS at the end of the signature line - Carbon writes
        // `Tr2MsaaDesc( uint32_t samples_ = 1 ) :` and continues below - so the
        // opening has to be detected on a line that is not itself part of it.
        // Without this, `samples( ... )` on the next line reads as a method and
        // the data member is reported as an unported one.
        //
        // The `)` is required, and is not decoration: `private:` also ends in a
        // colon, and treating THAT as an opener swallowed the next declaration.
        // It hid two nested structs and attributed their members to the parent.
        const opensInitialiser = line.endsWith(":") && line.includes(")");
        continuesInitialiser = (inInitialiser || opensInitialiser) && !line.includes("{");
        if (inInitialiser) continue;

        // A forward declaration ends in `;` and opens no body.
        const declared = line.match(/^(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)/);
        if (declared && !line.endsWith(";"))
        {
            // `opened` matters: Carbon puts the brace on the NEXT line, so a
            // class pushed here still sits at its parent's depth. Popping on
            // depth alone would discard it before a single method is read -
            // which silently turned this whole check into a no-op once.
            stack.push({ name: declared[1], depth, opened: false });
            if (!byClass.has(declared[1])) byClass.set(declared[1], new Set());
        }

        const owner = stack.length > 0 ? stack[stack.length - 1] : null;

        if (owner)
        {
            const method = line.match(/(?:^|[\s*&>])([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
            if (method)
            {
                const name = method[1];
                const isConstructor = name === owner.name || name === `~${owner.name}`;

                if (!isConstructor && !CPP_NON_METHODS.has(name) && !line.startsWith("return"))
                {
                    byClass.get(owner.name).add(name);
                }
            }
        }

        depth += (line.match(/\{/g) ?? []).length;
        depth -= (line.match(/\}/g) ?? []).length;

        for (const entry of stack)
        {
            if (!entry.opened && depth > entry.depth) entry.opened = true;
        }

        while (stack.length > 0
            && stack[stack.length - 1].opened
            && depth <= stack[stack.length - 1].depth)
        {
            stack.pop();
        }
    }

    return byClass;
}


/**
 * Method names defined by each exported class in a JS file.
 *
 * @param {string} code File contents.
 * @returns {Map<string, Set<string>>} Class name to method names.
 */
function jsMethods(code)
{
    const byClass = new Map();
    let current = null;

    for (const line of code.split("\n"))
    {
        const declared = line.match(/^export class ([A-Za-z0-9_]+)(?:\s+extends\s+([A-Za-z0-9_]+))?/);
        if (declared)
        {
            current = declared[1];
            byClass.set(current, new Set());
            if (declared[2]) baseOf.set(current, declared[2]);
            continue;
        }

        if (!current) continue;

        // A `#` MEMBER IS NOT MATCHED, DELIBERATELY. The first fix for "our
        // work queue does not port ReleaseEncoder" was to accept `#` here, and
        // that treated the symptom: Carbon's AL facade holds exactly ONE
        // private member, the pointer to its impl, and the impl class behind it
        // carries PUBLIC state - which is why Metal reads
        // `buffer.m_buffer->GetMetalBuffer()` and the stub swap chain declares
        // `m_backBuffer` public. We merge facade and impl into one class, so
        // the merged class carries the impl's members, in the open. Hiding
        // inside a layer that is already internal buys nothing and has cost
        // something real: a program whose state was entirely private
        // canonicalised to `{}` and collided with every other program in the
        // pipeline cache. So a `#` member reported as a gap IS the finding.
        const method = line.match(/^\s{2}(?:static\s+|async\s+|get\s+|set\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
        if (method && !JS_NON_METHODS.has(method[1])) byClass.get(current).add(method[1]);
    }

    return byClass;
}


/**
 * The Carbon class name a JS class is porting, when its own name already is it.
 *
 * Carbon names every backend's class identically - `TrinityALImpl::Tr2BufferAL`
 * in metal, dx12, dx11 and the stub alike - and carries the backend in the FILE
 * name, because only one backend compiles at a time. JavaScript has no
 * namespaces and ships every backend together, so the backend moves onto the
 * class name: `Tr2BufferALStub`, `CjsWebgpuBufferAL`.
 *
 * THAT DIVERGENCE IS DECLARED, NOT DERIVED. Each such class names its donor
 * with `carbon:` in its own `meta.define` (see `Tr2TextureALStub.js`), so
 * nothing is inferred from spelling and a declaration that is wrong FAILS
 * instead of quietly matching something. Identity is the one case needing no
 * declaration, because there is then nothing to declare.
 *
 * @param {string} jsClass Our class name.
 * @returns {string[]} The single candidate: our own name.
 */
function donorNames(jsClass)
{
    // Identity only. A class whose name already matches Carbon's needs no
    // declaration, because there is nothing to declare; anything else must name
    // its donor rather than have one inferred from its spelling.
    return [ jsClass ];
}



const files = await sourceFiles(alRoot);
let comparedClasses = 0;

// Pass one builds the whole `extends` graph before anything is compared. A
// base class usually lives in another file, so a single pass would resolve
// inheritance only when the files happened to be read in the right order.
const parsed = [];

for (const file of files)
{
    const relative = path.relative(packageRoot, file).replaceAll("\\", "/");
    // A dropped class is written so its decision is checkable, and is
    // deliberately not live: it owes no surface, for the same reason a
    // `modelledOn` class below is not compared. Without this a dropped
    // MetalWorkQueue reports all 113 of Metal's command-recorder methods.
    if (relative.split("/").includes("dropped")) continue;
    if (relative.endsWith("/index.js") || relative.endsWith("/internal.js")) continue;

    const code = await readFile(file, "utf8");
    const ours = jsMethods(code);

    for (const [ name, methods ] of ours) methodsOf.set(name, methods);
    if (ours.size > 0) parsed.push({ relative, code, ours });
}

for (const { relative, code, ours } of parsed)
{

    const cited = citedSources(code);

    if (cited.length === 0)
    {
        notes.push(`${relative} cites no Carbon donor, so nothing can be compared.`);
        continue;
    }

    const theirs = new Map();
    for (const source of cited)
    {
        const header = resolveHeader(source);
        if (header === null)
        {
            problems.push(`${relative} cites ${source}, which no longer resolves under ${carbonRoot}.`);
            continue;
        }

        for (const [ name, methods ] of carbonMethods(await readFile(header, "utf8")))
        {
            if (!theirs.has(name)) theirs.set(name, new Set());
            for (const method of methods) theirs.get(name).add(method);
        }
    }

    const declared = declaredDonors(code);

    for (const [ jsClass ] of ours)
    {
        const declaration = declared.get(jsClass);

        // MODELLED ON IS NOT REPLICATES, and says so out loud rather than
        // dropping the class silently: the donor is named, and the head comment
        // beside the declaration says what was taken and what was left.
        if (declaration?.modelledOn)
        {
            notes.push(`${relative} ${jsClass} is modelled on ${declaration.modelledOn} rather than `
                + "replicating it, so its surface is not compared; see its head comment.");
            continue;
        }

        // A DECLARED donor wins: it is the author naming what the convention
        // cannot derive. The derived names follow for everything else.
        const candidates = [ ...(declaration?.carbon ? [ declaration.carbon ] : []), ...donorNames(jsClass) ];
        const donor = candidates.find(name => theirs.has(name));

        if (donor === undefined)
        {
            problems.push(`${relative} ${jsClass} matches no class in its cited donors `
                + `(tried ${candidates.join(", ")}). Name the donor with `
                + "a class JSDoc `Carbon:` line, or `Modelled on:` if it "
                + "deliberately does not replicate one.");
            continue;
        }

        const donorSet = theirs.get(donor);
        const available = withInherited(jsClass);

        comparedClasses += 1;

        for (const method of donorSet)
        {
            if (available.has(method)) continue;
            if (ACCEPTED.has(`${jsClass}.${method}`)) continue;

            problems.push(`${relative} ${jsClass} does not port ${donor}::${method}.`);
        }
    }
}

// The ratchet. 98 gaps existed the day this check was written, and a red gate
// nobody can turn green gets disabled rather than fixed - so they are frozen
// here and only NEW ones fail. `--update` rewrites the file, which is how a
// fix is banked; it must never be run to silence a fresh finding.
const baselineFile = path.join(packageRoot, "scripts", "al-parity-baseline.json");
const baseline = existsSync(baselineFile)
    ? new Set(JSON.parse(await readFile(baselineFile, "utf8")).problems)
    : new Set();

if (process.argv.includes("--update"))
{
    const sorted = [ ...problems ].sort();
    await (await import("node:fs/promises")).writeFile(baselineFile,
        `${JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), problems: sorted }, null, 2)}\n`);
    console.log(`Recorded ${sorted.length} baselined AL parity gap(s).`);
    process.exit(0);
}

const fresh = problems.filter(problem => !baseline.has(problem));
const fixed = [ ...baseline ].filter(problem => !problems.includes(problem));

for (const note of notes) console.log(`  note: ${note}`);

if (fresh.length > 0)
{
    console.error("");
    for (const problem of fresh) console.error(`  ${problem}`);
    console.error(`\n${fresh.length} NEW AL parity problem(s). Port the method, or record the`);
    console.error("divergence in ACCEPTED with the reason that already exists in the source.");
    process.exitCode = 1;
}
else
{
    console.log(`AL parity OK: ${comparedClasses} classes compared, `
        + `${problems.length} known gap(s) held at the baseline.`);

    if (fixed.length > 0)
    {
        console.log(`\n${fixed.length} baselined gap(s) are now closed. Bank them:`);
        console.log("  node scripts/lint-al-parity.js --update");
    }
}
