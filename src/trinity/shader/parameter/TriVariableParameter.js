// Source: trinity/trinity/Shader/Parameter/TriVariableParameter.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { IsMatch, IInitialize } from "#blue";
import { INotify } from "#blue";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { type } from "#schema";
import { FNV1_INITIAL, hashFnv1String } from "#utils/hash";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";

/** Forwards a named variable-store entry into a named effect constant or resource. */
@be.define({
  name: "TriVariableParameter",
  // TriVariableParameter.h:15-17: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectParameter, INotify, IInitialize ],
  // TriVariableParameter_Blue.cpp:10-35, in Carbon's order.
  interfaces: [ ITriEffectParameter, INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "variableName", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.PROP_RO, "variableType" ],
    [ be.ATTR, "usedByCurrentTechnique", be.READ, "usedByCurrentEffect" ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ]
  ]
})
export class TriVariableParameter extends ITriEffectParameter
{

  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */


  @type.string
  name = "";

  /** m_isUsedByEffect (bool) [READ]; also the "usedByCurrentTechnique" row (TriVariableParameter_Blue.cpp:34-35). */
  @type.boolean
  usedByCurrentEffect = false;

  /** m_variableName (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */


  @type.string
  variableName = "";

  /** @carbon */
  variable = null;

  variableStore = null;

  /** @carbon */
  cachedEffect = null;

  /**
   * The shader constant or resource name the variable's value is uploaded to;
   * distinct from variableName, which names the store entry.
   *
   * @implemented
   * @carbon
   */

  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: name only - the variable's value comes from the store.
   *
   * @adapted
   * @carbon
   */

  GetHashValue(startingHash = FNV1_INITIAL)
  {
    return hashFnv1String(this.name, startingHash);
  }

  /**
   * Resolves variableName against a store and caches the variable object; an empty variableName clears the binding. Always returns true.
   *
   * @adapted
   * @param variableStore store to bind against; null keeps the store supplied by an earlier call
   * @carbon
   */

  Initialize(variableStore = null)
  {
    this.variableStore = variableStore ?? this.variableStore;
    if (!this.variableName)
    {
      this.variable = null;
      return true;
    }
    // Carbon: m_variable = GlobalStore().GetVariable( name ) (TriVariableParameter.cpp:49), which never misses - an unknown
    // name is reserved. Without a store the previous binding is kept.
    if (this.variableStore)
    {
      this.variable = this.variableStore.GetVariable(this.variableName);
    }
    return true;
  }

  /**
   * Consumes the two dirty flags: `variable` re-resolves the store binding,
   * `effectHandles` re-resolves usage against the cached shader.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (IsMatch(propertyName, "name"))
    {
      this.RebuildEffectHandles(this.cachedEffect);
    }
    if (propertyName !== "name")
    {
      this.Initialize();
    }
    return true;
  }

  /**
   * Records usage by looking the name up as a shader resource when the bound
   * variable is a texture or buffer type and as a shader constant otherwise; an
   * unbound variable always counts as unused.
   *
   * @adapted
   * @carbon
   */

  RebuildEffectHandles(effectRes)
  {
    this.cachedEffect = effectRes;
    this.usedByCurrentEffect = false;
    if (!this.name || !effectRes || !this.variable)
    {
      return;
    }
    const type = this.GetVariableType();
    const isResource = type === TriVariableContentType.TRIVARIABLE_TEXTURE_RES
      || type === TriVariableContentType.TRIVARIABLE_GPUBUFFER
      || type === "texture" || type === "textureRes" || type === "gpuBuffer";
    const used = isResource ? !!effectRes.GetResource(this.name) : !!effectRes.GetConstant(this.name);
    this.usedByCurrentEffect = used;
  }

  /**
   * Delegates the write to the bound variable, so the store owns the value; does
   * nothing when no variable is bound.
   * Carbon declaration: TriVariableParameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/TriVariableParameter.h:48).
   *
   * @adapted
   * @carbon
   */
  CopyValueToEffect(inputType, dest, size, renderContext)
  {
    if (this.variable)
    {
      this.variable.CopyValueToEffect(inputType, dest, size, renderContext);
    }
  }

  /**
   * Delegates to the bound variable, so the store owns the binding
   * (TriVariableParameter.cpp:58-69). A present variable's result is returned directly.
   *
   * Carbon's `TriVariableParameter` forwards to `TriVariable::CopyToResourceSet`
   * (`TriVariable.cpp:25-67`) for the same reason `CopyValueToEffect` above
   * forwards: the parameter names a variable, and the variable holds the
   * value. An unbound parameter binds nothing, which is the one case Carbon's
   * switch answers false for too.
   *
   * @adapted
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @param {number} [flags] A `ResourceFlags` word; bit 0 is sRGB.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: TriVariableParameter::CopyToResourceSet (trinity/trinity/Shader/Parameter/TriVariableParameter.h:39).
   */
  CopyToResourceSet(resourceDesc, stage, registerIndex, flags = 0, renderContext = null)
  {
    return this.variable ? this.variable.CopyToResourceSet(resourceDesc, stage, registerIndex, flags, renderContext) : false;
  }

  /**
   * Delegates the unordered-access binding to the bound variable, or writes an
   * empty texture binding when absent (TriVariableParameter.cpp:72-83).
   *
   * @adapted null represents the native empty Tr2TextureAL in JS AL records.
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: TriVariableParameter::ApplyUav (trinity/trinity/Shader/Parameter/TriVariableParameter.h:44).
   */
  ApplyUav(resourceDesc, stage, registerIndex)
  {
    return this.variable
      ? this.variable.ApplyUav(resourceDesc, stage, registerIndex)
      : resourceDesc.SetUav__TextureAL(stage, registerIndex, null);
  }

  /**
   * The bound variable's type tag, which decides whether the name binds as a
   * resource or a constant; `invalid` when nothing is bound.
   *
   * @implemented
   * @carbon
   */

  GetVariableType()
  {
    return this.variable ? this.variable.GetType() : "invalid";
  }

  /**
   * variableType (MAP_PROPERTY_READONLY): Carbon's property over GetVariableType, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Shader/Parameter/TriVariableParameter_Blue.cpp:29).
   *
   * @implemented
   */
  @type.int32
  get variableType()
  {
    return this.GetVariableType();
  }

}

// Exact identities from TriVariableParameter_Blue.cpp; no exposure chain.
