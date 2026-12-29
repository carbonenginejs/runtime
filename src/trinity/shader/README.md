# Shader facade notes

This folder owns Trinity's effect and material facade and the compiled-effect
resource. It is GPU-free; the reflection records and the effect container
format belong to the resource layer.

## Ownership

`@carbonenginejs/runtime/trinity` owns:

- `Tr2Effect` and `Tr2Material`;
- effect parameters, authored `Tr2ShaderOption` values, and sampler overrides;
- `Tr2EffectRes`, the compiled-effect resource, with its permutation cache, and
  `Tr2Shader`, the effect each permutation holds;
- dirty/rebuild state and "used by current effect/technique" bookkeeping;
- `Tr2ShaderBuffer` as device-free authored byte data.

`@carbonenginejs/resources` owns:

- the reflection records a `Tr2Shader` holds: effect description, technique,
  pass, stage input, constant, resource, annotation, library, define, and
  sampler setup (`@carbonenginejs/resources/shader`);
- `CjsCarbonEffectFormat` (`@carbonenginejs/resources/formats/carbonEffect`), which reads a
  compiled effect container, and the reflection helpers it shares with the
  translators (`@carbonenginejs/resources/formats/hlsl`);
- the WebGPU and WebGL translators (`@carbonenginejs/resources/formats/webgpu`,
  `@carbonenginejs/resources/formats/webgl`), which turn a shipped container into its backend's.

The TrinityAL WebGPU and WebGL2 backends own program and module creation,
layouts, bindings, uploads, pipelines, draws, and device recovery.

The `@carbonenginejs/runtime/trinity/shader` barrel reexports the
resource-owned reflection records, so consumers keep one constructor and
schema identity. Trinity imports the shared resource layer; resource never
imports Trinity.

```text
.sm_* container (the shipped tree, or the backend's own)
    |
    v
Tr2EffectRes: the committed translator makes the backend's container,
CjsCarbonEffectFormat reads it, Tr2Shader.fromCarbonBinary builds each permutation
    |
    v
Tr2Effect / Tr2Material / options / parameters
    |
    v
TrinityAL WebGPU or WebGL2 backend: GPU realization
```

## Construction boundary

Model instances use the inherited `Class.from(object)` for JS/JSON
construction. A compiled effect enters through `Tr2EffectRes`, which reads the
container with `CjsCarbonEffectFormat` and builds a permutation's `Tr2Shader`
with `Tr2Shader.fromCarbonBinary(reader, index, backend)`.

## Mutable Trinity behavior

`Tr2Effect` maps reflected constants and resources into mutable effect
parameters, applies authored options and sampler overrides, and tracks rebuild
state. It does not load package bytes or create a GPU program.

`Tr2Material` keeps graph-side pass/library containers and dirty flags.
Resource-set construction and binding remain engine work.

`Tr2VariableStore` (`../core/variable`) holds the named values the shader
system binds from, in a parent chain rooted at the global store.

`Tr2ShaderBuffer` stores copied bytes. Upload and binding remain engine work.

## Constraints

- No shader code in this package may create or retain backend handles.
- Do not duplicate the resource-owned shader/reflection classes locally.
- Keep compatibility reexports identity-preserving; do not wrap or subclass
  them.
- Do not call backend binding APIs such as `SetSrv`, `SetUav`,
  `SetShaderBuffer`, `SetConstants`, `ApplyShaderProgram`, or
  `SetResourceSet`.
