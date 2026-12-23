import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/RenderJob/TriStepSetVariableStore.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { TriVariable } from "../../core/variable/TriVariable.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { ITr2TextureProvider } from "../../core/ITr2TextureProvider.js";
import { ITr2GpuBuffer } from "../../core/ITr2GpuBuffer.js";
import { TriTextureRes } from "#trinity/resources/texture";

/** A render step that writes one named value into the variable store shaders read. */
@be.define({
  name: "TriStepSetVariableStore",
  // TriStepSetVariableStore.h:23-24: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "value", be.READWRITE ],
    [ be.ATTR, "variableName", be.READWRITE | be.PERSIST ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetVariableStore extends TriRenderStep
{

  /** m_variableName (std::string) [READWRITE, PERSIST] */
  @type.string
  variableName = "";

  /** Carbon's "value" property (GetValue/SetValue, _Blue.cpp:136), held here as one TriVariableValue. */
  @type.rawStruct("TriVariableValue")
  value = null;

  /**
   * Sets the name of the variable this step writes.
   *
   * @implemented
   * @param {string} name The variable's name.
   * @carbon
   */
  SetName(name)
  {
    this.variableName = String(name ?? "");
  }

  /**
   * The value this step writes into the variable store, when it is a texture or a GPU buffer
   * (TriStepSetVariableStore_Blue.cpp:29-52).
   *
   * Quirk (TriStepSetVariableStore_Blue.cpp:47-51; Carbon known defect CE-422) every value type (int, float,
   * vectors, matrix, colour) reads back as None; the branch is marked TODO.
   *
   * @adapted no PyObject: SetValue stores the plain value, so the type is derived from it here where Carbon switches on m_type.
   * @returns {*} The stored texture or GPU buffer, otherwise null.
   * @carbon
   */
  GetValue()
  {
    const type = TriStepSetVariableStore._ExtractVariableType(this.value);
    if (type === TriVariableContentType.TRIVARIABLE_TEXTURE_RES)
    {
      return this.value;
    }
    else if (type === TriVariableContentType.TRIVARIABLE_GPUBUFFER)
    {
      return this.value;
    }
    else
    {
      return null;
    }
  }

  /**
   * Sets the value this step writes, copying array and typed-array values so a
   * later mutation by the caller cannot change what the step publishes.
   *
   * @adapted no PyObject argument extraction: stores the JavaScript value, copying arrays, when it extracts to one of
   *   Carbon's nine types; Execute derives the type again.
   * @param {*} value The value; an array or typed array is copied.
   * @carbon
   */
  SetValue(value)
  {
    // TriStepSetVariableStore_Blue.cpp:68-112: a value of none of the nine types leaves the earlier type and data.
    if (TriStepSetVariableStore._ExtractVariableType(value) === TriVariableContentType.TRIVARIABLE_INVALID) return;
    this.value = ArrayBuffer.isView(value) || Array.isArray(value) ? value.slice() : value;
  }

  /**
   * Registers the named value on the global variable store, so shaders reading
   * that variable see it from this point in the job order onward.
   *
   * @adapted no typed union storage: derives the content type from the stored value where Carbon switches on m_type,
   *   and registers through RegisterVariableInternal with it.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    if (this.value !== null)
    {
      const contentType = TriStepSetVariableStore._ExtractVariableType(this.value);
      if (contentType !== TriVariableContentType.TRIVARIABLE_INVALID)
        Tr2VariableStore.globalStore().RegisterVariableInternal(this.variableName, contentType, this.value);
    }
    return TriRenderStep.Result.RS_OK;
  }

  /**
   * Carbon SetValue's argument extraction (TriStepSetVariableStore_Blue.cpp:53-110):
   * the first of texture provider, GPU buffer, int, float, Vector2, Vector3,
   * Vector4, Matrix and Color the value converts to fixes m_type, through the
   * matching GetVariableType overload; nothing converting leaves INVALID.
   *
   * Adapted: Carbon runs this in SetValue against a Python object; this step
   * stores the JavaScript value as given and extracts at Execute. A JS number
   * has no int/float split, so an integral number extracts as int, as a Python
   * int does. TriTextureRes is cast for separately because it does not yet
   * inherit ITr2TextureProvider, as Carbon's does (TriTextureRes.h).
   *
   * @param {*} value The stored value.
   * @returns {number} A TriVariableContentType.
   */
  static _ExtractVariableType(value)
  {
    if (BeClasses.DynamicCast(value, ITr2TextureProvider) || BeClasses.DynamicCast(value, TriTextureRes))
    {
      return TriVariable.getVariableType__ITr2TextureProvider();
    }
    if (BeClasses.DynamicCast(value, ITr2GpuBuffer)) return TriVariable.getVariableType__ITr2GpuBuffer();
    if (typeof value === "boolean") return TriVariable.getVariableType__int();
    if (typeof value === "number")
    {
      return Number.isInteger(value) ? TriVariable.getVariableType__int() : TriVariable.getVariableType__float();
    }
    if (Array.isArray(value) || ArrayBuffer.isView(value))
    {
      switch (value.length)
      {
        case 2: return TriVariable.getVariableType__Vector2();
        case 3: return TriVariable.getVariableType__Vector3();
        // A four-component value converts to Vector4 before Color is tried.
        case 4: return TriVariable.getVariableType__Vector4();
        case 16: return TriVariable.getVariableType__Matrix();
      }
    }
    return TriVariableContentType.TRIVARIABLE_INVALID;
  }

}
