import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { ShaderType, CompareFunc, CONSTANT_BUFFER_FOR_EFFECT_PARAMETERS } from "#consts/render-context";
import { Failed } from "../../trinityal/ALResult.js";
import { RenderContextALOf } from "../../trinityal/renderContextAL.js";
import { Tr2ConstantUsageAL, Tr2SamplerStateAL } from "../../trinityal/index.js";
import { Tr2EffectParameterAnnotation } from "#resource/shader";
import { SAMPLER_LOD_UNBOUNDED } from "../../trinityal/Tr2HalHelperStructures/Tr2SamplerDescription.js";


/**
 * Carbon's `CreateSamplerDescription( const Tr2SamplerOverride& )`
 * (`Tr2Effect.cpp:595-612`), field for field: the override's one filter serves
 * min and mag, no comparison, a transparent black border, `maxMipLevel` as the
 * minimum LOD and an unbounded maximum.
 *
 * @param {object} override A `Tr2SamplerOverride`.
 * @returns {object} A `Tr2SamplerDescription`.
 */
function SamplerDescriptionFromOverride(override)
{
  return {
    minFilter: override.filter,
    magFilter: override.filter,
    mipFilter: override.mipFilter,
    comparison: false,
    addressU: override.addressU,
    addressV: override.addressV,
    addressW: override.addressW,
    mipLODBias: override.lodBias,
    maxAnisotropy: override.maxAnisotropy,
    comparisonFunc: CompareFunc.CMP_NEVER,
    borderColor: [ 0, 0, 0, 0 ],
    minLOD: override.maxMipLevel,
    maxLOD: SAMPLER_LOD_UNBOUNDED
  };
}

/**
 * Checks the first authored IsHeapView annotation for this name.
 * Carbon: IsHeapView (trinity/Shader/Tr2EffectDescription.cpp:732-747, 1bcd480b).
 * @implemented
 */
function IsHeapView(shader, name)
{
  if (!name) return false;
  const annotations = shader.GetParameterAnnotations(name);
  if (!annotations) return false;
  const annotation = annotations.find(entry => entry.name === "IsHeapView");
  return !!annotation && annotation.type === Tr2EffectParameterAnnotation.Type.BOOL && annotation.boolValue;
}

/** Orders one reflected map as Carbon's integer-keyed stage maps. */
function RegisterEntries(registers)
{
  return Array.from(registers).sort((left, right) => left[0] - right[0]);
}

/** Owns a resolved shader's material inputs, direct resource binding, and texture LOD forwarding. */
@be.define({
  name: "Tr2Material",
  // Tr2Material.h:198-199: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2Material_Blue.cpp:11-12, in Carbon's order.
  members: []
})

export class Tr2Material extends IRoot
{

  /**
   * m_shader (Tr2ShaderPtr)
   *
   * @carbon
   */
  @type.object.ref("Tr2Shader")
  shader = null;

  /**
   * m_parametersForPasses (Tr2EffectTechniqueParametersVector)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectTechniqueInputs")
  parametersForPasses = [];

  /**
   * m_parametersForLibraries (Tr2EffectTechniqueParametersVector)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectTechniqueInputs")
  parametersForLibraries = [];

  /**
   * m_lodTextureParameters (std::vector<ITriEffectTextureParameterPtr>)
   *
   * @carbon
   */
  @type.object.ref.array("ITriEffectTextureParameter")
  lodTextureParameters = [];

  /**
   * m_compatibleWithGdr (bool)
   *
   * @carbon
   */
  @type.boolean
  compatibleWithGdr = false;

  /**
   * The Tr2Shader supplying reflection and render state for this material, or
   * null before one is resolved.
   *
   * @returns {Tr2Shader|null} The shader, or null.
   * @carbon
   */
  GetShaderStateInterface()
  {
    return this.shader;
  }

  /**
   * Applies static bindings, then each declared stage's constants and resources.
   * Carbon: ApplyMaterialDataForPass (trinity/Shader/Tr2Material.cpp:206-227, 1bcd480b).
   * @adapted Device-free reflection leaves sampler realization to the applying AL context, which the browser may replace on the same facade.
   * @param {number} techniqueIndex Technique index.
   * @param {number} passIndex Pass index within the technique.
   * @param {Tr2RenderContext} renderContext Context with the pass pipeline already bound.
   * @returns {void}
   * @carbon
   */
  ApplyMaterialDataForPass(techniqueIndex, passIndex, renderContext)
  {
    if (!this.shader) return;

    let mask = this.shader.GetShaderTypeMask(techniqueIndex);
    const pass = this.parametersForPasses[techniqueIndex].passes[passIndex];
    const al = RenderContextALOf(renderContext);
    if (pass.staticBindingsContext !== al)
    {
      pass.staticBindings.Clear();
      this._SeedStaticBindings(techniqueIndex, passIndex, pass, renderContext);
      pass.staticBindingsContext = al;
    }
    pass.staticBindings.Apply(renderContext);

    for (let stage = 0; stage < ShaderType.SHADER_TYPE_COUNT && mask; stage++)
    {
      if (!(mask & (1 << stage))) continue;
      const input = pass.stageInput[stage];
      this.ApplyConstants(stage, input, pass.reroutedParameters.length > 0, renderContext);
      this.SetResources(stage, input, renderContext);
      mask &= ~(1 << stage);
    }
  }

  /**
   * Binds one stage's mapped SRVs and UAVs by register.
   * Carbon: SetResources (trinity/Shader/Tr2Material.cpp:304-314, 1bcd480b).
   * @implemented
   * @param {number} shaderType A ShaderType.
   * @param {Tr2MaterialStageInput} input Mapped stage inputs.
   * @param {Tr2RenderContext} renderContext The binding context.
   * @returns {void}
   * @carbon
   */
  SetResources(shaderType, input, renderContext)
  {
    const textures = input.textures;
    for (let i = 0; i < textures.length; i++)
    {
      const texture = textures[i];
      texture.sourceValue.SetSrv(shaderType, texture.registerIndex, texture.registerCount, renderContext);
    }

    const uavs = input.uavs;
    for (let i = 0; i < uavs.length; i++)
    {
      const uav = uavs[i];
      uav.sourceValue.SetUav(shaderType, uav.registerIndex, renderContext);
    }
  }

  /**
   * Refreshes one stage's constant mirror and binds its buffer.
   *
   * Carbon `Tr2Material::ApplyConstants`. A stage with no constant buffer does
   * nothing at all - not an empty bind.
   *
   * @param {number} shaderType A `ShaderType`.
   * @param {object} input A `Tr2MaterialStageInput`.
   * @param {boolean} hasReroutables Whether the pass has rerouted parameters.
   * @param {object} renderContext The context to bind against.
   * @returns {boolean} Whether a buffer was bound.
   * @carbon
   */
  ApplyConstants(shaderType, input, hasReroutables, renderContext)
  {
    const mirror = input.constantMirror;

    // Carbon's test is `cb.GetSize()` (`Tr2Material.cpp:261`): a stage with no
    // constants binds nothing.
    if (mirror.length === 0) return false;

    // CREATED ON FIRST APPLY, NOT AT ALLOCATION. Carbon's
    // `AllocateConstants` creates the buffer through a process-wide
    // main-thread context (`USE_MAIN_THREAD_RENDER_CONTEXT`, `:170-176`);
    // ours has no global context, so the buffer is made by the context that
    // first applies it, of that backend's kind. The mirror's bytes seed it so
    // a fully static stage - Carbon's shared immutable buffer - is correct
    // without ever being locked. Until 2026-09-10 nothing created this buffer
    // at all, so b0 never reached any backend from this path.
    if (!input.constantBuffer.IsValid())
    {
      if (Failed(input.constantBuffer.Create(mirror.byteLength, Tr2ConstantUsageAL.ONE_SHOT, mirror, renderContext))) return false;
    }

    this.UpdateConstants(shaderType, input, hasReroutables, renderContext);

    return !Failed(renderContext.SetConstants(input.constantBuffer, shaderType, CONSTANT_BUFFER_FOR_EFFECT_PARAMETERS));
  }

  /**
   * One parameter's copy into the constant mirror, shared by UpdateConstants'
   * two loops.
   *
   * The register index is a BYTE OFFSET into the mirror, and the count a byte
   * size. Carbon indexes the raw pointer with both and memcpys FLOAT bytes into
   * it; the parameters here write components with `dest[i] =`, so they must be
   * handed a FLOAT view of those bytes. Handed the byte mirror itself, each
   * float landed as one truncated byte over the container default - every
   * dynamic parameter on every effect ran at its default (film grain:
   * intensity 0.05 and modifier +3 for 0.0008 and -3).
   *
   * The view is made once per parameter and mirror and kept on the parameter
   * (`Tr2EffectParam._constantView`), not made on every apply of every draw.
   *
   * @param {object} parameter The mapped parameter, a Tr2EffectParam with its register offset and byte count.
   * @param {number} shaderType The ShaderType the copy is for.
   * @param {Uint8Array} mirror The stage's constant mirror.
   * @param {object} renderContext The render context, passed to the parameter.
   */
  static _CopyParameter(parameter, shaderType, mirror, renderContext)
  {
    if (parameter._constantViewMirror !== mirror)
    {
      parameter._constantView = new Float32Array(mirror.buffer, mirror.byteOffset + parameter.registerIndex, parameter.registerCount >> 2);
      parameter._constantViewMirror = mirror;
    }

    parameter.sourceValue.CopyValueToEffect(shaderType, parameter._constantView, parameter.registerCount, renderContext);
  }

  /**
   * Refills one stage's CPU constant mirror from its parameters.
   *
   * Carbon `Tr2Material::UpdateConstants`. The three-way condition is Carbon's:
   * a dirty buffer must be refilled, a rerouted parameter may have been
   * written behind the material's back, and a stage with live parameters is
   * refilled every time because a parameter's value can change without
   * anything marking the buffer.
   *
   * @param {number} shaderType A `ShaderType`.
   * @param {object} input A `Tr2MaterialStageInput`.
   * @param {boolean} hasReroutables Whether the pass has rerouted parameters.
   * @param {object} renderContext The context to copy against.
   * @returns {boolean} Whether the mirror was refilled.
   * @carbon
   */
  UpdateConstants(shaderType, input, hasReroutables, renderContext)
  {
    // Carbon's test is `cb.GetSize()` (cpp:318).
    if (!input.constantBuffer.GetSize()) return false;
    if (!input.constantBufferDirty && !hasReroutables && !input.shaderParameters.length) return false;

    // Carbon reads the mirror's get(), null while it is empty (cpp:275).
    const mirror = input.constantMirror;

    if (mirror.length === 0) return false;

    // Two loops, as Carbon's (cpp:326-337), rather than spreading both lists
    // into a new array on every apply of every material.
    for (let i = 0; i < input.shaderParameters.length; i++)
    {
      const parameter = input.shaderParameters[i];
      Tr2Material._CopyParameter(parameter, shaderType, mirror, renderContext);
    }

    for (let i = 0; i < input.shaderParametersWithNotification.length; i++)
    {
      const parameter = input.shaderParametersWithNotification[i];
      Tr2Material._CopyParameter(parameter, shaderType, mirror, renderContext);
    }

    // Carbon (`cpp:341-346`): lock, copy the mirror, unlock. The upload itself
    // is the backend's business and happens when the buffer is bound.
    const { result, data } = input.constantBuffer.Lock(renderContext);

    if (!Failed(result) && data)
    {
      // The mirror is the buffer's size, so it is copied whole; a view is taken only of one longer than the mapping.
      if (mirror.length <= data.length) data.set(mirror);
      else data.set(mirror.subarray(0, data.length));
      input.constantBuffer.Unlock(renderContext);
    }

    input.constantBufferDirty = false;

    return true;
  }

  /**
   * Realizes authored samplers, records reflected heap views, then applies named overrides.
   * Carbon: Tr2EffectDescription::Read (trinity/Shader/Tr2EffectDescription.cpp:436-438,633-642,778-804, 1bcd480b)
   * and Tr2Effect::RebuildSamplerOverrides (trinity/Shader/Tr2Effect.cpp:614-655, 1bcd480b).
   * @adapted Reflection remains device-free. Each applying AL context supplies its backend sampler handles on first use.
   * @adapted Sampler overrides run lazily at first ApplyMaterialDataForPass instead of before collection (Carbon Tr2Effect.cpp:614-655,794); the first collection can misclassify GDR compatibility.
   * @param {number} techniqueIndex Technique index.
   * @param {number} passIndex Pass index within the technique.
   * @param {object} pass The pass's mapped parameters, whose static bindings are filled.
   * @param {object} renderContext The render context the samplers are created for.
   */
  _SeedStaticBindings(techniqueIndex, passIndex, pass, renderContext)
  {
    const stages = this.shader.GetEffect().techniques[techniqueIndex].passes[passIndex].stageInputs;
    const bindings = pass.staticBindings;
    const overrides = this.samplerOverrides ?? [];
    const samplersByStage = new Array(stages.length);

    for (let stageType = 0; stageType < stages.length; stageType++)
    {
      const stage = stages[stageType];
      if (!stage.exists) continue;

      const samplers = RegisterEntries(stage.samplers);
      samplersByStage[stageType] = samplers;
      for (const [ registerIndex, setup ] of samplers)
      {
        const state = new Tr2SamplerStateAL();
        if (!Failed(state.Create(setup.sampler, renderContext))) bindings.SetSampler(stageType, registerIndex, state);
      }
    }

    for (let stageType = 0; stageType < stages.length; stageType++)
    {
      const stage = stages[stageType];
      if (!stage.exists) continue;

      for (const [ registerIndex, resource ] of RegisterEntries(stage.resources))
      {
        if (IsHeapView(this.shader, resource.name)) bindings.SetSrvHeapView(stageType, registerIndex);
      }
      for (const [ registerIndex, uav ] of RegisterEntries(stage.uavs))
      {
        if (IsHeapView(this.shader, uav.name)) bindings.SetUavHeapView(stageType, registerIndex);
      }
      for (const [ registerIndex, setup ] of samplersByStage[stageType])
      {
        if (setup.isDynamic && IsHeapView(this.shader, setup.name)) bindings.SetSamplerHeapView(stageType, registerIndex);
      }
    }

    for (let stageType = 0; stageType < stages.length; stageType++)
    {
      const stage = stages[stageType];
      if (!stage.exists) continue;

      for (const override of overrides)
      {
        for (const [ registerIndex, setup ] of samplersByStage[stageType])
        {
          if (!setup.isDynamic || setup.name !== override.name) continue;

          const state = new Tr2SamplerStateAL();
          if (!Failed(state.Create(SamplerDescriptionFromOverride(override), renderContext))
            && bindings.SetSampler(stageType, registerIndex, state))
          {
            pass.compatibleWithGdr = false;
            this.compatibleWithGdr = false;
          }
          break;
        }
      }
    }
  }

  /**
   * Marks the used textures of every pass and library stale.
   * Carbon: ResourceChanged (trinity/Shader/Tr2Material.cpp:321-334, 1bcd480b).
   * @implemented
   * @carbon
   */
  ResourceChanged()
  {
    for (const technique of this.parametersForPasses)
    {
      for (const pass of technique.passes) pass.usedTexturesDirty = true;
      for (const library of technique.libraries) library.usedTexturesDirty = true;
    }
  }

  /**
   * Marks constant buffers dirty in stages with notification-registered parameters.
   * Carbon: MarkConstantBuffersDirty (trinity/Shader/Tr2Material.cpp:336-362, 1bcd480b).
   * @implemented
   * @carbon
   */
  MarkConstantBuffersDirty()
  {
    for (const technique of this.parametersForPasses)
    {
      for (const pass of technique.passes)
      {
        for (const stage of pass.stageInput)
        {
          if (stage.shaderParametersWithNotification.length) stage.constantBufferDirty = true;
        }
      }
      for (const library of technique.libraries)
      {
        if (library.globalInput.shaderParametersWithNotification.length) library.globalInput.constantBufferDirty = true;
        if (library.localInput.shaderParametersWithNotification.length) library.localInput.constantBufferDirty = true;
      }
    }
  }

  /**
   * Forwards a screen-size/world-radius LOD query to every texture parameter
   * registered as LOD-driven during the last cached-data rebuild.
   *
   * @param {number} screenSize The object's size on screen.
   * @param {number} worldRadius The object's world radius.
   * @param {number[]} [uvDensities] The density of each UV set.
   * @carbon
   */
  UsedWithScreenSize(screenSize, worldRadius, uvDensities = [])
  {
    for (let i = 0; i < this.lodTextureParameters.length; i++)
    {
      const value = this.lodTextureParameters[i];
      value.UsedWithScreenSize(screenSize, worldRadius, uvDensities);
    }
  }

  /**
   * Carbon's CompatibleWithGdr(): the cached material-wide flag (Tr2Material.cpp:493).
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   */
  CompatibleWithGdr()
  {
    return this.compatibleWithGdr;
  }

  /**
   * Carbon's CompatibleWithGdr( techniqueName ): whether every pass of that
   * technique is compatible; false without a shader or for an unknown name
   * (Tr2Material.cpp:498).
   *
   * @implemented
   * @param {string} techniqueName Technique name.
   * @returns {boolean}
   * @carbon
   */
  CompatibleWithGdr__TechniqueName(techniqueName)
  {
    const techniqueIndex = this.shader === null ? -1 : this.shader.GetTechniqueIndex(techniqueName);
    if (techniqueIndex < 0)
    {
      return false;
    }
    return this.parametersForPasses[techniqueIndex].passes.every(pass => pass.compatibleWithGdr);
  }

}

