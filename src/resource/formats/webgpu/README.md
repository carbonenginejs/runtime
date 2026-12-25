# WebGPU format

Reads and builds Carbon effect containers whose program slots carry WGSL, and
lowers supported DXBC stages to WGSL. `CjsWebgpuFormat` is the only export.

## What it owns

- Reading, inspecting and building `.carbonwebgpu` containers: a stock Carbon
  version-15 compiled-effect container (layout in the package guide
  `docs/resource/formats/carbon-effect-container.md`). Translated stages carry
  UTF-8 WGSL in `shaderData`; an untranslated or unsupported stage keeps its
  reflection with a zero-length program. Each translated pass may carry one
  optional trailing block (backend engine ID 2) with bind-group layouts and
  resource transforms.
- Resolving one compiled-effect permutation and complete pass, and preserving
  every source permutation row and representable non-program description
  field (including non-dynamic sampler names and authored stage order).
- Effect/stage/binding analysis, DXBC-to-IR lowering with structured control
  flow, WGSL emission, one pass-global binding plan with explicit stage scope,
  and the derived `CJS_WGSL_SET` (see `core/wgsl/buildWgslSet.js` and the
  package page `docs/resource/formats/webgpu/formats/carbon-webgpu.md`).

There is no WebGPU-specific magic, envelope or version. A stored file's backend
identity comes from its resource path (`effect.webgpu/`), as Carbon selects
`effect.dx11/`; a shipped container translated in memory keeps its source path,
and the translation says what it holds (`Tr2EffectRes.CommitBackend`);
`isCarbonWebgpu` is only a version-15 shape check. Every lowerer emits entry
point `main`, so it is not stored. Reads validate the shared Carbon records,
then reject any program-bearing stage other than vertex, pixel or compute.

## Elsewhere

- `formats/hlsl`: compiled-effect parsing, permutation resolution, unique
  bodies, binding manifests.
- `formats/dxbc`: DXBC container and instruction decoding.
- `trinityal/webgpu`: `GPUDevice`, shader modules, bind groups, pipelines,
  resource realization, device loss, draws, and assembly of transformed
  texture arrays.
- The resource layer: effect-resource lifecycle, permutation selection,
  `Tr2Shader` hydration, shader caching. Trinity: effect/material facades.
- Node tooling: file acquisition, caching, reports. This module takes bytes,
  never reads files or processes, and runs in browsers.

## Translation target and boundaries

The target is DX11 SM5.0 vertex and fragment bytecode. SM5.1 input is admitted
where its ranges are finite and canonical; DX12 bindless ranges are
comparison-only. Compute programs go first to the exact profiles routed by
`core/wgsl/lowerComputeProgram.js`; a compute program no profile claims lowers
through the fragment lowerer's general instruction set
(`lowerGeneralComputeProgram`), including structured group-shared memory, and
fails closed on anything outside it. `system/crash` is refused by path before
any translation (`rejectRefusedEffect` in `core/packageEffect.js`), so a wider
general path can never let it through.

Unsupported semantics fail with an explicit diagnostic rather than a partially
translated pass. Rejected inputs:

- globally non-refactorable shaders (`dcl_global_flags` without
  `REFACTORING_ALLOWED`); per-op `precise` is adapted instead
  (`core/wgsl/precisionControls.js`);
- DX12 bindless or unbounded resource ranges, and any non-singleton range;
- `imul`/`umul` high-half results;
- dynamic selection of the constant buffer itself (only the vector index may
  be dynamic);
- non-immediate `resinfo` mips; texture dimensions other than 2D, cube, 3D and
  2D array (for example cube arrays and MSAA) in sampled layouts;
- render-stage typed `Buffer` SRVs, non-uint typed buffer UAVs, and
  pixel-stage or read-write UAV textures, whose bound format is not known. The
  format comes from where Carbon creates the resource, by effect parameter
  name (`../hlsl/core/carbonTypedViews.js`, backend-neutral; the WGSL mapping is `core/wgsl/wgslTypedViews.js`), and travels in the binding plan;
  anything not listed there stays rejected (`typedBufferLayout` and
  `storageTextureLayout` in `core/wgsl/lowerBindingLayout.js`);
- immediate offsets anywhere but `sample`/`sample_b`/`sample_d`/`sample_l`
  on 2D, 2D array and 3D textures and `gather4` on 2D and 2D array textures
  (vertex: `sample_d`/`sample_l` on 2D only), so offset `ld` and offset cube
  sampling refuse;
- relative writes to an `indexable_temp` register; relative reads of a
  mutable one narrower than four components; relative reads of one written
  only by straight-line immediate `mov`s (a constant table) unless every
  write precedes every read, all writes share one mask inside the declared
  slots and components, every slot lane is written exactly once, and no read
  selects a lane the table never writes; subroutine control flow (`call`,
  `callc`, `label`, `interface_call`);
- a merge that could carry a temp still unwritten to a read. D3D11.3 section
  7.3 makes such a read undefined, so the one exception is a register first
  written inside a loop, which enters the loop as zero (`buildLoopPlan` in
  `core/wgsl/selectionPlans.js`);
- geometry, hull and domain programs (their reflection stays, with empty
  program slots);
- a comparison or depth-read sample through a sampler with a `MipLODBias`
  (every other sample takes the bias in the shader: `core/wgsl/samplerBias.js`);
- sampler modes other than `default`; fragment interpolation other than
  `linear` and `linear_noperspective`; minimum-precision kinds other than
  `float_16` (promoted to f32); vertex system values other than
  `SV_Position`, `SV_VertexID`, `SV_InstanceID`, fragment system inputs other
  than `SV_Position`, `SV_IsFrontFace`, and outputs other than `SV_Target`.

Each accepted input whose WGSL semantics deliberately differ from D3D is
documented at its lowering site: `expressionFor` and `applyModifier` in
`core/wgsl/lowerFragmentProgram.js` (numeric, modifier, load, sample and
`resinfo` rules), `precisionControls.js`, `uniformity.js` with the
derivative-uniformity directive in `emitWgsl.js`, `hoistEscapingValues.js`,
`selectionPlans.js` (merges), `core/ir/inferValueTypes.js` (typeless
registers) and `core/ir/indexableTemps.js`. Unless a site says otherwise,
WGSL float operations keep WGSL's rounding, denormal, zero-sign and
finite-math latitude.

## Exact compute profiles are closed

The exact profiles (`setdrawparameters`, `setsortargs` and particle `emit`)
are the audited exact set; the particle `clear`, `sort`, `sortinner` and
`sortstep` shaders, `createhistograms` and `mergehistograms` (atomics on
structured group-shared memory) and structured skinning lower through the
general typed IR path. Particle `clear`'s signed `ParticleCounters` comes from
the typed-view table (`../hlsl/core/carbonTypedViews.js`), as
`computelightlists`' `LightIndexCount` and the histograms' uint4
`LocalHistograms` do, so nothing pins them to their bytecode. Do not add more
package-specific exact profiles: new compute coverage (for example
`particles/gpu/update` or `computelightlists`) belongs in the general typed IR
path with reusable thread-group memory, barrier, atomic and loop lowering.
Each exact profile is pinned to its audited bytecode, so a game-build shader
recompile demotes that package to unsupported until it is re-audited; a
corpus rebuild after a build bump is the re-qualification gate.

## Completeness

`BuildEffect` reports `qualification.packageValid` for structural validity
only; `backendComplete` and `runtimeComplete` stay false. Browser validation
proves emitted WGSL is valid and runs, not that it is semantically equivalent
to D3D; semantic choices follow the Direct3D 11 functional specification.

## 3D storage writes

General `store_uav_typed` lowering supports 3D storage textures. The binding
selects the storage format and scalar type; all three unsigned coordinates are
checked against `textureDimensions` before every write. Negative DXBC coordinates
reinterpret as large unsigned values and fail the same check. The write therefore
preserves D3D's out-of-range discard.

A Carbon `R8G8_UNORM` view uses physical `rgba8unorm` storage because core WebGPU
has no `rg8unorm` storage format. The translator writes `vec4(r, g, 0, 1)` and the
AL retains the original Carbon description. This is independent of effect name;
other storage formats retain their own bindings and values. No optional feature
is required.

The CPU regression comparison captures complete emitted WGSL records and layouts
before a translator edit, then compares exact strings afterward:

```sh
node scripts/resource/formats/webgpu/compare-effect-translations.js capture <dx11-root> <baseline-directory>
node scripts/resource/formats/webgpu/compare-effect-translations.js compare <dx11-root> <candidate-directory> <baseline-directory>
```

It covers every unique effect body and each complete pass, records unsupported
passes separately, and keeps `system/crash` refused. The output directories
contain translated game assets and must stay outside the repository. A successful
comparison proves unchanged emission for previously translated inputs in that
corpus; it does not establish GPU compilation or image parity.
