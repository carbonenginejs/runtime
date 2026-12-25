/**
 * Bound-view formats of the typed buffers and typed UAV textures Carbon's
 * renderer creates and binds by effect parameter name.
 *
 * A DXBC typed resource or UAV declaration records only the component class a
 * load returns, never the DXGI format the C++ binds, and Carbon's container
 * keeps no more (`Tr2EffectResource`: name, type, array size, sRGB and
 * auto-register flags; shipped DXBC carries no RDEF). So the format comes from
 * where Carbon creates the resource. It is a fact about Carbon's resources, not
 * about a shading language, so both translators read it from here, as they read
 * the Detail-map family from `detailMapFamily.js`:
 *
 * - `Exposure` (and `ExposureBuffer` on the exposure-to-texture pass) is
 *   `Tr2PostProcessRenderer::GetExposureBuffer`, a `Tr2BufferDescriptionAL` of
 *   `PIXEL_FORMAT_R32_FLOAT` with 8 elements, SRV and UAV
 *   (trinity/PostProcess/Tr2PostProcessRenderer.cpp:1700-1705). It is bound
 *   under those names at :794 (tonemapping), :972 (bloom high-pass), :1028
 *   (bloom downsample), :1238 (measure exposure, as a UAV), :1262 (exposure
 *   debug), :1318 (exposure to texture), :1516 (TAA) and :1526 (TAA copy).
 * - `Histogram` is `RenderDynamicExposure`'s 65-element `PIXEL_FORMAT_R32_UINT`
 *   buffer (Tr2PostProcessRenderer.cpp:1242-1244), merged into at :1254 and
 *   read by tonemapping (:799), measure exposure (:1283) and the exposure debug
 *   view (:1309).
 * - `LocalHistograms` is its per-tile histograms, `PIXEL_FORMAT_R32G32B32A32_UINT`,
 *   16 elements a tile, SRV and UAV (Tr2PostProcessRenderer.cpp:1237-1239):
 *   createhistograms stores each tile's 64 bins as 16 uint4 (bound at :1250)
 *   and mergehistograms loads them (:1253).
 * - `FlareOcclusionBuffer` is `Tr2OcclusionBuffer`'s `PIXEL_FORMAT_R32_UINT`
 *   buffer, registered as a global variable under that name
 *   (Eve/EveOccluder.cpp:21, created at :110).
 * - `CooldownMap` is the "TAA Cooldown" texture, `PIXEL_FORMAT_R32_UINT` with
 *   UAV and SRV usage (Tr2PostProcessRenderer.cpp:1463-1469), bound to the TAA
 *   effect at :1514; the medium and high quality tiers read and write it from
 *   the pixel stage.
 * - `PackedOutputBuffer0`..`7` are the mips of CORTAO's "cortao_packed"
 *   texture, `PIXEL_FORMAT_R32_FLOAT` with UAV and SRV usage
 *   (trinity/Tr2SSAO.cpp:557-558), bound at :661-665. 8..15 are never
 *   bound: see `CARBON_UNBOUND_UAVS`.
 * - `OutputBuffer` (CORTAO's main pass) and `SSAOOutputBuffer` (its blur) are
 *   "cortao_output" and "cortao_blur", `PIXEL_FORMAT_R8G8B8A8_SNORM` with UAV
 *   and SRV usage while the bent normal is on, Carbon's default
 *   (Tr2SSAO.cpp:643-644, 686-687). With it off they are R8_UNORM, which this
 *   table cannot express: the format follows a shader option, not the name.
 * - `LightIndexCount` is `Tr2LightManager`'s index counter, a one-element
 *   `PIXEL_FORMAT_R32_SINT` buffer, GPU-writable (Tr2LightManager.cpp:665),
 *   bound to computelightlists at :670; the tiling kernel allocates index
 *   ranges from it with an atomic add.
 * - `ParticleCounters` is `Tr2GpuParticleSystem`'s two-element
 *   `PIXEL_FORMAT_R32_SINT` buffer, GPU-writable
 *   (Particle/Tr2GpuParticleSystem.cpp:236), registered as a variable under
 *   that name (:148) and cleared with ClearUav (:400). The particle clear,
 *   emit and update kernels count into it with atomic adds, and update's
 *   ClearCounters pass stores to it.
 *
 * - `LightMapRW` is the volume texture allocated as `PIXEL_FORMAT_R8G8_UNORM`
 *   with SRV and UAV usage (Eve/SpaceObject/Children/EveChildCloud2.cpp:315-327).
 * - `g_PrepareDepthsOut` is CACAO's "ssao_deinterleaved_depth",
 *   `PIXEL_FORMAT_R32_FLOAT` with UAV and SRV usage (trinity/Tr2SSAO.cpp:209-212),
 *   bound at :254; `g_PrepareNormals_NormalOut` is "ssao_deinterleaved_normal",
 *   `PIXEL_FORMAT_R8G8B8A8_SNORM` (:213-216), bound at :255.
 * - `g_SSAOOutput` and `g_EdgeSensitiveBlur_Output` are CACAO's
 *   "ssao_worker_a" and "ssao_worker_b", `PIXEL_FORMAT_R8G8_UNORM` with UAV and
 *   SRV usage (Tr2SSAO.cpp:217-224), bound at :372, :398 and :275. Its
 *   importance maps and output are `PIXEL_FORMAT_R8_UNORM` (:229-241), a
 *   format this table does not name.
 *
 * A name missing here leaves the format unknown, and each backend decides what
 * that means. A backend must also reject a declaration whose component class
 * disagrees with the format, so a different effect reusing a name cannot be
 * read with the wrong element type.
 */
export const CARBON_TYPED_VIEWS = {
    LightMapRW: "R8G8_UNORM",
    Exposure: "R32_FLOAT",
    ExposureBuffer: "R32_FLOAT",
    Histogram: "R32_UINT",
    FlareOcclusionBuffer: "R32_UINT",
    CooldownMap: "R32_UINT",
    ...Object.fromEntries(Array.from({ length: 8 }, (_unused, mip) => [ `PackedOutputBuffer${mip}`, "R32_FLOAT" ])),
    OutputBuffer: "R8G8B8A8_SNORM",
    SSAOOutputBuffer: "R8G8B8A8_SNORM",
    LocalHistograms: "R32G32B32A32_UINT",
    LightIndexCount: "R32_SINT",
    ParticleCounters: "R32_SINT",
    g_PrepareDepthsOut: "R32_FLOAT",
    g_PrepareNormals_NormalOut: "R8G8B8A8_SNORM",
    g_SSAOOutput: "R8G8_UNORM",
    g_EdgeSensitiveBlur_Output: "R8G8_UNORM"
};

/**
 * UAVs a shipped effect declares and Carbon's renderer never binds, so on
 * D3D11 the slot is empty: a write to it is dropped.
 *
 * - `PackedOutputBuffer8`..`15`: CORTAO's Pack kernel declares sixteen packed
 *   mips, and Tr2SSAO binds eight (Tr2SSAO.cpp:659-665) because it makes at
 *   most eight (:547-555). The kernel writes a mip only below the mip count,
 *   so the unbound eight are never written either. Declared, they would need
 *   sixteen storage textures in one stage, twice WebGPU's common limit.
 *
 * A backend may leave these out of its binding layout, with their writes.
 */
export const CARBON_UNBOUND_UAVS = new Set(
    Array.from({ length: 8 }, (_unused, index) => `PackedOutputBuffer${index + 8}`)
);

/**
 * The parameter a binding stands for.
 *
 * @param {object} binding An effect-description binding.
 * @returns {string|null|undefined} Its metadata name, else its Carbon name.
 */
function parameterNameOf(binding)
{
    return binding.metadataName ?? (binding.carbon ? binding.carbon.name : null);
}

/**
 * The registers of one stage's never-bound UAVs (`CARBON_UNBOUND_UAVS`), in
 * register space 0, ascending.
 *
 * @param {object[]} semanticBindings The stage's effect-description bindings.
 * @returns {number[]} The UAV registers.
 */
export function unboundUavRegistersFor(semanticBindings)
{
    return (semanticBindings || [])
        .filter((binding) => binding.kind === "uav" && (binding.registerSpace ?? 0) === 0
            && CARBON_UNBOUND_UAVS.has(parameterNameOf(binding)))
        .map((binding) => binding.registerIndex)
        .sort((left, right) => left - right);
}

/**
 * The formats named above, in backend-neutral terms: the DXBC component class
 * a declaration of them must carry, the channel count and the element size.
 * D3D11 returns missing channels as 0 and a missing alpha as 1.
 */
export const CARBON_VIEW_FORMATS = {
    R8G8_UNORM: { componentClass: "float", channels: 2, bytesPerElement: 2 },
    R32_FLOAT: { componentClass: "float", channels: 1, bytesPerElement: 4 },
    R32_UINT: { componentClass: "uint", channels: 1, bytesPerElement: 4 },
    R32_SINT: { componentClass: "sint", channels: 1, bytesPerElement: 4 },
    R8G8B8A8_SNORM: { componentClass: "float", channels: 4, bytesPerElement: 4 },
    R32G32B32A32_UINT: { componentClass: "uint", channels: 4, bytesPerElement: 16 }
};

/**
 * The effect-parameter annotation our containers carry the format in: a
 * string annotation such as `CjsViewFormat = "R32_FLOAT"` on the parameter.
 * Carbon's container already stores per-parameter annotations, so this adds a
 * name, not a field, and any Carbon reader still parses the file. It is ours,
 * hence the `Cjs` prefix; CCP's shipped effects never carry it, so for them
 * the table above is the source.
 */
export const CARBON_VIEW_FORMAT_ANNOTATION = "CjsViewFormat";

const STRING_ANNOTATION = 3;

/**
 * The view format a parameter's own annotation names, or null.
 *
 * @param {object[]} annotations The parameter's annotations (records or models).
 * @returns {string|null} A known format, or null.
 */
export function annotatedViewFormat(annotations)
{
    const entry = (annotations || []).find((annotation) =>
        annotation.name === CARBON_VIEW_FORMAT_ANNOTATION && annotation.type === STRING_ANNOTATION);
    return entry && CARBON_VIEW_FORMATS[entry.stringValue] ? entry.stringValue : null;
}

/**
 * One parameter's view format: its own annotation, else the table.
 *
 * @param {string} name The Carbon parameter name.
 * @param {object[]} [annotations] The parameter's annotations.
 * @returns {string|null} The format, or null when unknown.
 */
export function viewFormatForParameter(name, annotations)
{
    return annotatedViewFormat(annotations) ?? CARBON_TYPED_VIEWS[name] ?? null;
}

const SEMANTIC_KIND = Object.freeze({
    resource: "sampled-resource",
    uav: "storage-resource"
});

/**
 * The typed-view formats for one stage: D3D identity to view format. A
 * parameter's `CjsViewFormat` annotation wins; otherwise its Carbon name is
 * looked up in the table.
 *
 * @param {object[]} semanticBindings The stage's effect-description bindings.
 * @returns {Object<string, string>} `{ "sampled-resource:0:9": "R32_FLOAT" }`
 */
export function typedViewsFor(semanticBindings)
{
    const views = {};
    for (const binding of semanticBindings || [])
    {
        const kind = SEMANTIC_KIND[binding.kind];
        const name = parameterNameOf(binding);
        const format = kind && typeof name === "string"
            ? viewFormatForParameter(name, binding.annotations)
            : null;
        if (!format) continue;
        views[`${kind}:${binding.registerSpace ?? 0}:${binding.registerIndex}`] = format;
    }
    return views;
}
