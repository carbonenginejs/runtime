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
    [ be.ATTR, "usedByCurrentTechnique", be.READ ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ]
  ]
})
export class TriVariableParameter extends ITriEffectParameter
{

  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */


  @type.sharedString
  name = "";

  /** m_isUsedByEffect (bool) [READ], exposed as "usedByCurrentTechnique" (TriVariableParameter_Blue.cpp:34). */
  @type.boolean
  usedByCurrentTechnique = false;

  /** m_variableName (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */


  @type.sharedString
  variableName = "";

  /** @carbon */
  variable = null;

  /** Ours: the variable store Initialize binds against, kept for a later call that passes none. */
  variableStore = null;

  /** @carbon */
  cachedEffect = null;

  /**
   * Carbon's second name for m_isUsedByEffect, "usedByCurrentEffect" (TriVariableParameter_Blue.cpp:35): reads usedByCurrentTechnique.
   *
   * @implemented
   * @returns {boolean} Whether the current technique uses the parameter.
   */
  @type.boolean
  get usedByCurrentEffect()
  {
    return this.usedByCurrentTechnique;
  }

  /**
   * The shader constant or resource name the variable's value is uploaded to;
   * distinct from variableName, which names the store entry.
   *
   * @implemented
   * @returns {string} The parameter's name.
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: name only - the variable's value comes from the store.
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed. Added: startingHash
   *   defaults to the FNV-1 initial value, where Carbon's argument is required.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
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
   * @returns {boolean} True.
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
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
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
   * variable is a texture resource and as a shader constant otherwise; an
   * unbound variable always counts as unused (TriVariableParameter.cpp:102-131).
   *
   * @implemented
   * @param {object|null} effectRes The shader to resolve against; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    this.cachedEffect = effectRes;

    this.usedByCurrentTechnique = false;

    if (!this.name || !effectRes)
    {
      return;
    }

    if (this.variable !== null)
    {
      if (this.variable.GetType() === TriVariableContentType.TRIVARIABLE_TEXTURE_RES)
      {
        if (!effectRes.GetResource(this.name))
        {
          return;
        }
      }
      else
      {
        if (!effectRes.GetConstant(this.name))
        {
          return;
        }
      }
      this.usedByCurrentTechnique = true;
    }
  }

  /**
   * Delegates the write to the bound variable, so the store owns the value; does
   * nothing when no variable is bound.
   * Carbon declaration: TriVariableParameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/TriVariableParameter.h:48).
   *
   * @implemented
   * @param {number} inputType The shader stage, passed to the variable.
   * @param {*} dest The destination, passed to the variable.
   * @param {number} size The destination's size in bytes, passed to the variable.
   * @param {object} renderContext The render context, passed to the variable.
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
   * Delegates the shader-resource binding to the stored variable when present.
   * Carbon: SetSrv (trinity/Shader/Parameter/TriVariableParameter.cpp:59-70, 1bcd480b).
   * @implemented
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {number} flags ResourceFlags word.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetSrv(stage, registerIndex, flags, renderContext)
  {
    if (this.variable) this.variable.SetSrv(stage, registerIndex, flags, renderContext);
  }

  /**
   * Delegates the UAV binding to the stored variable, or clears the texture slot when absent.
   * Carbon: SetUav (trinity/Shader/Parameter/TriVariableParameter.cpp:73-84, 1bcd480b).
   * @adapted Null represents the native empty Tr2TextureAL handle.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetUav(stage, registerIndex, renderContext)
  {
    if (this.variable)
    {
      this.variable.SetUav(stage, registerIndex, renderContext);
    }
    else
    {
      renderContext.SetUav__TextureAL(stage, registerIndex, null);
    }
  }

  /**
   * The bound variable's type tag, which decides whether the name binds as a
   * resource or a constant; `invalid` when nothing is bound.
   *
   * @implemented
   * @returns {number|string} The variable's type, or "invalid" when no variable is bound.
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
   * @returns {number|string} The GetVariableType result.
   */
  @type.int32
  get variableType()
  {
    return this.GetVariableType();
  }

}

// Exact identities from TriVariableParameter_Blue.cpp; no exposure chain.
