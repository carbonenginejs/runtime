// Source: trinity/trinityal/Tr2DeviceResourceAL.h
import { meta } from "#schema";
import { Tr2BaseDeviceResourceAL } from "./Tr2BaseDeviceResourceAL.js";

/**
 * Forwards the resource registry interface to concrete backend resource methods.
 *
 * Carbon's CRTP cast selects the derived resource; JavaScript dispatches the
 * same IsValid and GetMemoryClass calls through this without a template.
 *
 * @carbon
 */
export class Tr2DeviceResourceAL extends Tr2BaseDeviceResourceAL
{
  /** Registered name; `constructor.name` does not survive minification. */
  static className = "Tr2DeviceResourceAL";

  /**
   * @implemented
   * @returns {boolean} Whether the concrete resource is valid.
   * @carbon
   */
  IsResourceValid()
  {
    return this.IsValid();
  }

  /**
   * @implemented
   * @returns {number} The concrete resource's Tr2ALMemoryType.
   * @carbon
   */
  GetResourceMemoryClass()
  {
    return this.GetMemoryClass();
  }
}

// States: Tr2DeviceResourceAL.h:40-48, which forward to the concrete class's IsValid and GetMemoryClass.
meta.define({
  name: "Tr2DeviceResourceAL",
  inherit: [ Tr2BaseDeviceResourceAL ],
  chainTo: Tr2BaseDeviceResourceAL
})(Tr2DeviceResourceAL);
// Carbon gives Tr2DeviceResourceAL no ClassInfo, so this chain is ours.
