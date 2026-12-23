// Source: trinity/trinity/Tr2GStateParameter.h
import { exposure as be } from "#be";
import { type } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";

/**
 * One parameter of a Tr2GStateAnimation's graph: its parameters node's name, its name and its value. One exists per
 * graph parameter so that a curve set can drive it: a binding writes `value`, and Tr2GStateAnimation pushes it
 * into the graph each frame (Tr2GStateParameter.h:9-18).
 *
 * Carbon: Tr2GStateParameter (trinity/trinity/Tr2GStateParameter.h:19-44)
 */
@be.define({
  name: "Tr2GStateParameter",
  // Tr2GStateParameter.h:19-20: the C++ base list, in Carbon's order.
  inherit: [ IInitialize ],
  // Tr2GStateParameter_Blue.cpp:13-38, in Carbon's order.
  interfaces: [ IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "nodename", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "SetName", be.WRAP ],
    [ be.METHOD, "SetValue", be.WRAP ],
    [ be.METHOD, "GetName", be.WRAP ],
    [ be.METHOD, "GetValue", be.WRAP ],
    [ be.METHOD, "SetNodeName", be.WRAP ],
    [ be.METHOD, "GetNodeName", be.WRAP ]
  ]
})
export class Tr2GStateParameter extends IInitialize
{

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_value (float) [READWRITE, PERSIST] */
  @type.float32
  value = 0;

  /** m_nodeName (std::string) [READWRITE, PERSIST] */
  @type.string
  nodename = "";

  /**
   * Carbon GetName (Tr2GStateParameter.cpp:45-48).
   *
   * @implemented
   * @returns {string}
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon GetNodeName (Tr2GStateParameter.cpp:56-59).
   *
   * @implemented
   * @returns {string}
   */
  GetNodeName()
  {
    return this.nodename;
  }

  /**
   * Carbon GetValue (Tr2GStateParameter.cpp:34-37).
   *
   * @implemented
   * @returns {number}
   */
  GetValue()
  {
    return this.value;
  }

  /**
   * Carbon SetName (Tr2GStateParameter.cpp:82-85).
   *
   * @implemented
   * @param {string} name The parameter's name.
   * @returns {void}
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon SetNodeName (Tr2GStateParameter.cpp:95-98).
   *
   * @implemented
   * @param {string} name The parameters node's name.
   * @returns {void}
   */
  SetNodeName(name)
  {
    this.nodename = String(name ?? "");
  }

  /**
   * Carbon SetValue (Tr2GStateParameter.cpp:69-72): typically between -1 and 1, but it may be outside (cpp:65).
   *
   * @implemented
   * @param {number} value The value.
   * @returns {void}
   */
  SetValue(value)
  {
    this.value = Number(value);
  }

  /**
   * Reports successful portable initialization for the persisted parameter
   * record.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    return true;
  }

}

