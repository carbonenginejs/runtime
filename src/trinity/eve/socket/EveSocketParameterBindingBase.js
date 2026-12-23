// Source: trinity/trinity/Eve/SpaceObject/Children/SocketParameters/EveSocketParameter.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { IEveSocketParameter } from "./IEveSocketParameter.js";
import { BlueList } from "#blue";
import { ITr2ValueBinding } from "../../curves/ITr2ValueBinding.js";

/**
 * Provides named typed socket parameters with external-value binding, default capture, and propagation hooks.
 *
 * @abstract
 */
@be.define({
  name: "EveSocketParameterBindingBase",
  abstract: true,
  // EveSocketParameter.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ IEveSocketParameter ],
  // EveSocketParameter_Blue.cpp:12-12, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSocketParameterBindingBase extends IEveSocketParameter
{

  /** name (m_name =) */
  @type.string
  name = "";

  /**
   * m_bindings (PITr2ValueBindingVector)
   *
   * @carbon
   */
  @type.list("ITr2ValueBinding")
  bindings = new BlueList();

  /**
   * Returns the name an external parameter has to match before it can bind here.
   *
   * @carbon
   * @returns {string} The parameter name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the name external parameters must match to bind, coercing null to an
   * empty string.
   *
   * @carbon
   * @param {string|null} name The new name; null or undefined becomes empty.
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Drops every value binding, leaving the current value in place.
   *
   * @implemented
   * @carbon
   */
  ClearBindings()
  {
    this.bindings.Clear();
  }

  /**
   * Creates a binding that reads this parameter's `value` field and writes it to the external parameter, keeping it only when the names match, the binding initializes and a default could be captured.
   *
   * Carbon takes the parameter by reference and uses the created binding
   * unchecked (EveSocketParameter.cpp:29-52).
   *
   * @implemented
   * @param {Tr2ExternalParameter} externalParameter The external parameter to bind.
   * @returns {boolean} True when the binding was created and stored.
   * @carbon
   */
  BindToExternalParameter(externalParameter)
  {
    if (!externalParameter.IsValid() || externalParameter.GetName() !== this.name) return false;
    const binding = externalParameter.CreateBinding();
    binding.SetSource("value", this);
    binding.Initialize();
    if (!binding.IsValid() || !this.ExtractDefault(externalParameter)) return false;
    this.bindings.push(binding);
    return true;
  }

  /**
   * Required hook where a typed subclass records the external parameter's current value as a restore default.
   *
   * @abstract
   * @carbon
   * @param {Tr2ExternalParameter} _externalParameter The external parameter; unused by this abstract declaration.
   */
  @meta.abstract
  ExtractDefault(_externalParameter)
  {
  }

  /**
   * Reports whether anything is bound to this parameter.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when at least one binding exists.
   */
  Used()
  {
    return this.bindings.length !== 0;
  }

  /**
   * Pushes the current value out through every binding.
   *
   * @implemented
   * @carbon
   */
  Propagate()
  {
    for (const binding of this.bindings) binding.CopyValue();
  }

}
