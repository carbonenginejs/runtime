
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/SocketParameters/IEveSocketParameter.h
import { IInitialize } from "#exposure/interfaces/IInitialize";


/** Carbon socket-parameter contract with its interface defaults. */
@be.interface({
  name: "IEveSocketParameter",
  inherit: [ IInitialize ]
})
export class IEveSocketParameter extends IInitialize
{

  /**
   * Returns Carbon's default empty socket-parameter name.
   *
   * @implemented
   * @carbon
   */

  GetName()
  {
    return "";
  }

  /**
   * Applies an optional socket-parameter name.
   *
   * @implemented
   * @carbon
   * @param {string} _name The parameter name; unused by this empty hook.
   */

  SetName(_name)
  {
  }

  /**
   * Initializes the socket parameter and reports success.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */

  Initialize()
  {
    return true;
  }

  /**
   * Clears any bindings owned by the socket parameter.
   *
   * @implemented
   * @carbon
   */

  ClearBindings()
  {
  }

  /**
   * Binds an external parameter and reports success.
   *
   * @implemented
   * @carbon
   * @param {Tr2ExternalParameter} _externalParameter The external parameter; unused by this default.
   * @returns {boolean} Always true.
   */

  BindToExternalParameter(_externalParameter)
  {
    return true;
  }

  /**
   * Resets the socket parameter.
   *
   * @implemented
   * @carbon
   */

  Reset()
  {
  }

  /**
   * Restores the socket parameter's default value.
   *
   * @implemented
   * @carbon
   */

  SetValueToDefault()
  {
  }

  /**
   * Reports whether Carbon considers the socket parameter used.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */

  Used()
  {
    return true;
  }

  /**
   * Propagates the current value to owned bindings.
   *
   * @implemented
   * @carbon
   */

  Propagate()
  {
  }

}
