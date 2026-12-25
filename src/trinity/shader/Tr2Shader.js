import { CjsCarbonEffectFormat } from "#resource/formats/carbonEffect";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Shader/Tr2Shader.h
// Source: trinity/trinity/Shader/Tr2Shader.cpp
import { type, meta } from "#schema";
import { Tr2EffectDescription } from "#resource/shader";
import { exposure as be } from "#be";
import { Tr2EffectStateManager } from "./Tr2EffectStateManager.js";
import { guid } from "#exposure/guid";

/** GPU-free selected shader and its complete source reflection graph. */
export class Tr2Shader extends IRoot
{

  /**
   * m_sortValue (unsigned int)
   *
   * @carbon
   */
  sortValue = 0;

  /** Stands in for Carbon's pointer order when batches sort by shader: a guid made at construction. */
  _orderId = guid();

  /**
   * m_effect (Tr2EffectDescription)
   *
   * @carbon
   */
  effect = new Tr2EffectDescription();

  /**
   * m_hasVertexBufferAccessInRtShadow (bool)
   *
   * @carbon
   */
  hasVertexBufferAccessInRtShadow = false;

  /**
   * Index of the named technique; 0 for Carbon's empty-string any-technique
   * sentinel and -1 when the shader has no techniques or the name is unknown.
   *
   * @adapted Carbon returns success through a bool plus output index; CarbonEngineJS returns
   *   the index directly or -1 while preserving exact name lookup.
   * @param {string} [name] The technique's name; "" matches the first technique.
   * @returns {number} The technique's index, or -1.
   * @carbon
   */
  GetTechniqueIndex(name = "Main")
  {
    const techniques = this.effect.techniques;
    if (!techniques.length)
    {
      return -1;
    }
    if (name === "")
    {
      return 0;
    }
    return techniques.findIndex(technique => technique.name === name);
  }

  /**
   * Number of passes in a technique; 0 when the shader has no techniques.
   *
   * @implemented
   * @param {number} [techniqueIndex] The technique's index.
   * @returns {number} The number of passes.
   * @carbon
   */
  GetPassCount(techniqueIndex = 0)
  {
    if (!this.effect.techniques.length) return 0;
    return this.effect.techniques[techniqueIndex].passes.length;
  }

  /**
   * The reflected constant of this name from any stage of any pass, or null;
   * the description is metadata, not a bound GPU slot.
   *
   * @implemented
   * @param {string} name The constant's name.
   * @returns {object|null} The reflected constant, or null.
   * @carbon
   */
  GetConstant(name)
  {
    for (const technique of this.effect.techniques)
    {
      for (const pass of technique.passes)
      {
        for (const stage of pass.stageInputs)
        {
          for (const constant of stage.constants) if (constant.name === name) return constant;
        }
      }
    }
    return null;
  }

  /**
   * The reflected resource of this name, searching stage resources before
   * UAVs; null when neither has it.
   *
   * @implemented
   * @param {string} name The resource's name.
   * @returns {object|null} The reflected resource or UAV, or null.
   * @carbon
   */
  GetResource(name)
  {
    for (const technique of this.effect.techniques)
    {
      for (const pass of technique.passes)
      {
        for (const stage of pass.stageInputs)
        {
          for (const resource of stage.resources.values()) if (resource.name === name) return resource;
          for (const uav of stage.uavs.values()) if (uav.name === name) return uav;
        }
      }
    }
    return null;
  }

  /**
   * The annotations authored for a parameter name, or null when the effect annotates nothing for it: the
   * description's array for the name (Tr2EffectDescription.annotations).
   *
   * Carbon: Tr2Shader::GetParameterAnnotations (trinity/trinity/Shader/Tr2Shader.cpp:148-152)
   *
   * @implemented
   * @param {string} parameterName The parameter's name.
   * @returns {import("#resource/shader/reflection/Tr2EffectParameterAnnotation").Tr2EffectParameterAnnotation[]|null}
   *   The annotations, or null.
   * @carbon
   */
  GetParameterAnnotations(parameterName)
  {
    return this.effect.annotations.get(parameterName) ?? null;
  }

  /**
   * The packed draw-sort key; 0 until ProcessEffect runs with registered stage handles.
   *
   * @implemented
   * @returns {number} The sort key.
   * @carbon
   */
  GetSortValue()
  {
    return this.sortValue;
  }

  /**
   * The reflected effect description, by reference rather than copy.
   *
   * @implemented
   * @returns {Tr2EffectDescription} The effect description.
   * @carbon
   */
  GetEffectDescription()
  {
    return this.effect;
  }

  /**
   * The same object GetEffectDescription returns.
   *
   * @implemented
   * @returns {Tr2EffectDescription} The effect description.
   * @carbon
   */
  GetEffect()
  {
    return this.effect;
  }

  /**
   * The technique's bitmask of shader stages; 0 when the shader has no techniques.
   *
   * @implemented
   * @param {number} [techniqueIndex] The technique's index.
   * @returns {number} The stage bitmask.
   * @carbon
   */
  GetShaderTypeMask(techniqueIndex = 0)
  {
    if (!this.effect.techniques.length) return 0;
    return this.effect.techniques[techniqueIndex].shaderTypeMask;
  }

  /**
   * Binds one pass's shader program and render states.
   *
   * Carbon `Tr2Shader::ApplyAllStateForPass` (`Shader/Tr2Shader.cpp`), which is
   * these same two state-manager calls and nothing else.
   *
   * THIS DOES NOT MAKE THE CLASS GPU-BOUND, and that is worth stating because
   * the rule it looks like it breaks is a real one
   * (Tr2Shader is GPU-free; device objects belong to engine prepare). Both arguments handed over are
   * INTEGER HANDLES the reflected effect already carries, the context arrives
   * as a parameter rather than an import, and no device object is created,
   * held or touched here.
   *
   * A dead second copy of this method used to sit on `HlslShader` reaching
   * `renderContext?.m_esm?.ApplyShaderProgram?.()`. There is no `m_esm`
   * property - the manager is private behind `GetEffectStateManager()` - so
   * every call short-circuited to nothing while the method still returned
   * true. The optional chain is what hid it.
   *
   * @implemented
   * @param {number} techniqueIndex Technique index.
   * @param {number} passIndex Pass index within the technique.
   * @param {object} renderContext The context whose state manager to bind on.
   * @returns {void}
   * @carbon
   */
  ApplyAllStateForPass(techniqueIndex, passIndex, renderContext)
  {
    const pass = this.effect.techniques[techniqueIndex].passes[passIndex];
    const esm = renderContext.GetEffectStateManager();

    esm.ApplyShaderProgram(pass.shaderProgram);
    esm.ApplyRenderStates(pass.renderStates);
  }

  /**
   * Binds one pass's render states.
   *
   * Carbon: Tr2Shader::ApplyRenderStates (Shader/Tr2Shader.cpp:184-190; Tr2Shader.h:27):
   * one `renderContext.m_esm.ApplyRenderStates( pass.renderStates )`. The same
   * integer-handle reasoning as `ApplyAllStateForPass` applies: no device object is
   * created or held here.
   *
   * @implemented
   * @param {number} techniqueIndex Technique index.
   * @param {number} passIndex Pass index within the technique.
   * @param {object} renderContext The context whose state manager to bind on.
   * @returns {void}
   * @carbon
   */
  ApplyRenderStates(techniqueIndex, passIndex, renderContext)
  {
    const technique = this.effect.techniques[techniqueIndex];
    const pass = technique.passes[passIndex];

    renderContext.GetEffectStateManager().ApplyRenderStates(pass.renderStates);
  }

  /**
   * Binds this pass's shader program combined with another shader's pass program.
   *
   * Carbon: Tr2Shader::ApplyShaderOverride (Shader/Tr2Shader.cpp:173-182; Tr2Shader.h:28).
   * Takes this shader's program for `techniqueIndex`/`passIndex` and the override
   * shader's technique-0 program for `overridePassIndex`, registers the pair with
   * `Tr2EffectStateManager::RegisterShaderProgramOverride` and applies the combined
   * program, returning its handle.
   *
   * @implemented
   * @param {number} techniqueIndex Technique index.
   * @param {number} passIndex Pass index within the technique.
   * @param {Tr2Shader} overrideShader The shader whose program overrides.
   * @param {number} overridePassIndex Pass index within the override shader's technique 0.
   * @param {object} renderContext The context whose state manager to bind on.
   * @returns {number} The combined program's handle.
   * @carbon
   */
  ApplyShaderOverride(techniqueIndex, passIndex, overrideShader, overridePassIndex, renderContext)
  {
    const program = this.effect.techniques[techniqueIndex].passes[passIndex].shaderProgram;
    const overrideProgram = overrideShader.effect.techniques[0].passes[overridePassIndex].shaderProgram;

    const combined = Tr2EffectStateManager.registerShaderProgramOverride(program, overrideProgram);
    renderContext.GetEffectStateManager().ApplyShaderProgram(combined);
    return combined;
  }

  /**
   * Packs the first technique's pass count and its first pass's handles into Carbon's sort key
   * (Tr2Shader.cpp:218-244); 0 without a technique or a pass. A stage the pass does not have packs
   * its unset handle, 0xffffffff, as 0x3ff.
   *
   * @adapted Carbon's handles are assigned while reading; ours at prepare, which calls this again.
   * @carbon
   */
  ProcessEffect()
  {
    this.sortValue = 0;
    const techniques = this.effect.techniques;

    if (!techniques.length || !techniques[0].passes.length)
    {
      return;
    }
    const passes = techniques[0].passes;
    const pass = passes[0];
    const stages = pass.stageInputs;
    const pixelShader = stages[1].shader & 0x3ff;
    const vertexShader = stages[0].shader & 0x3ff;
    const renderStates = pass.renderStates & 0x3ff;
    const passCount = passes.length & 0x3;
    this.sortValue = (
      (passCount << 30)
      | (pixelShader << 20)
      | (vertexShader << 10)
      | renderStates
    ) >>> 0;
  }

  /**
   * Whether this shader accesses vertex buffers in RT shadow mode.
   *
   * @implemented
   * @returns {boolean} The hasVertexBufferAccessInRtShadow flag.
   * @carbon
   */
  HasVertexBufferAccessInRtShadow()
  {
    return this.hasVertexBufferAccessInRtShadow;
  }

  /**
   * Build one GPU-free shader from one body of a Carbon effect container.
   *
   * `reader` is the container reader the resource opened and retains; this method
   * never opens anything of its own. A body is not independently readable — its
   * strings are offsets into the container's shared arena, and its layout depends
   * on the container's version — so handing each body its own reader would mean
   * re-parsing the header per permutation and losing the arena.
   *
   * Carbon passes exactly that bundle, as loose arguments
   * (`Tr2EffectRes.cpp:126-134`):
   *
   * ```cpp
   * auto offset = m_offsets[index];
   * auto buffer = ...m_data.get() + offset.offset;
   * shader->GetEffect().Read( buffer, offset.size, m_version,
   *                           m_stringTable, m_stringTableSize, path );
   * shader->ProcessEffect();
   * ```
   *
   * The resource owns `m_data`, `m_offsets`, `m_version` and the string table,
   * and hands the body a pointer plus the version and arena. Here that same state
   * is held by the reader the resource retains, so passing the reader passes the
   * whole bundle and the resource itself adds nothing a body needs.
   *
   * Reading is backend-agnostic. A dx11 body reads exactly as a webgl one does;
   * they differ only in what the optional per-pass block carries, and this method
   * retains that block without interpreting it. What can be *realized* from the
   * result is the engine's question, not the reader's.
   *
   * `backend` says whether the body carries a per-pass backend block. The
   * resource knows, because backend selection is by resource path and the path
   * names the tree the bytes came from. Without it the reader parses every body
   * twice - plain Carbon first, then again assuming a block - which is the
   * fallback it documents for bytes that arrive with no context at all:
   * tooling, caches, inspection. A loader is not one of those.
   *
   * @param {object} reader Container reader owned by the resource.
   * @param {number} index Permutation index within the container.
   * @param {boolean|null} [backend] Whether to expect a per-pass backend block.
   * @returns {Tr2Shader} Canonical selected shader.
   */
  static fromCarbonBinary(reader, index, backend = null)
  {
    const shader = new this();
    shader.effect = CjsCarbonEffectFormat.readDescription(reader, index, backend === null ? {} : { backend });
    shader.ProcessEffect();
    return shader;
  }
}

// Declared as data rather than with decorators, so this module stays plain ESM
// that loads from source without a transform. The decorator vocabulary is used
// verbatim as values, so the registered metadata is identical to the decorated
// form. Field order is key order, and it drives GetValues() export order.
// Statics belong in `methods`: the prototype is what carries instance fields.


meta.decorateField(Tr2Shader, "sortValue", type.uint32);
meta.decorateField(Tr2Shader, "effect", type.rawStruct("Tr2EffectDescription"));
meta.decorateField(Tr2Shader, "hasVertexBufferAccessInRtShadow", type.boolean);
be.define({
  name: "Tr2Shader",
  // Tr2Shader.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
})(Tr2Shader);
