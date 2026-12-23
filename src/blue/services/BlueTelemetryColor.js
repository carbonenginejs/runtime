// Source: blue/include/BlueStatistics.h:76-106
// Source: blue/src/BlueStatistics.cpp:493-528
// Source: blue/src/BlueStatistics_Blue.cpp:144-366
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { CcpColor, CcpColorToString } from "../../global/consts/ccpColor.js";

/**
 * One colour of the `CcpColor` palette, as scripts name a telemetry category's colour. Colours are interned: the same
 * colour is always the same object, whether it comes from a constant on the type, such as
 * `BlueTelemetryColor.SteelBlue`, or from a registered category, so they compare.
 *
 * Carbon: BlueTelemetryColor (blue/include/BlueStatistics.h:76-106)
 */
@be.define({
  name: "BlueTelemetryColor",
  // BlueStatistics.h:77: the C++ base list.
  inherit: [ IRoot ],
  // BlueStatistics_Blue.cpp:342-366, in Carbon's order.
  members: [
    [ be.PROP_RO, "value" ],
    [ be.PROP_RO, "name" ],
    [ be.METHOD, "__str__", be.WRAP, "GetName" ]
  ]
})
export class BlueTelemetryColor extends IRoot
{
  /** @type {Map<number, BlueTelemetryColor>} s_colors (cpp:497): the interned instances by colour. */
  static _colors = new Map();

  /** @type {number} m_color (h:103): a `CcpColor`. */
  _color = CcpColor.White;

  /**
   * The shared instance of a colour (cpp:493-507).
   * @param {number} color A `CcpColor`.
   * @returns {BlueTelemetryColor} Its instance.
   * @carbon
   */
  static get(color)
  {
    let instance = BlueTelemetryColor._colors.get(color);
    if (instance === undefined)
    {
      instance = new BlueTelemetryColor();
      instance.SetColor(color);
      BlueTelemetryColor._colors.set(color, instance);
    }
    return instance;
  }

  /**
   * Puts every `CcpColor` on the type as a constant, `BlueTelemetryColor.SteelBlue` and the rest (_Blue.cpp:307-336).
   *
   * @adapted the constants are static properties of the class, where Carbon writes them into the Python type's
   *   dictionary; it runs once, when this module loads.
   * @returns {boolean} True.
   * @carbon
   */
  static registerConstants()
  {
    for (const [ name, color ] of Object.entries(CcpColor)) BlueTelemetryColor[name] = BlueTelemetryColor.get(color);
    return true;
  }

  /**
   * Carbon: BlueTelemetryColor::SetColor (cpp:509-512)
   * @param {number} color A `CcpColor`.
   * @returns {void}
   * @carbon
   */
  SetColor(color)
  {
    this._color = color;
  }

  /**
   * Carbon: BlueTelemetryColor::GetColor (cpp:514-517)
   * @returns {number} The `CcpColor`.
   * @carbon
   */
  GetColor()
  {
    return this._color;
  }

  /**
   * The colour as 0xRRGGBB (cpp:519-522).
   * @returns {number} The value.
   * @carbon
   */
  GetValue()
  {
    return this._color;
  }

  /**
   * The name the colour is known by, such as "SteelBlue" (cpp:524-528).
   * @returns {string} The name.
   * @implemented
   */
  GetName()
  {
    return CcpColorToString(this._color);
  }

  /**
   * value (MAP_PROPERTY_READONLY, _Blue.cpp:344-349): over GetValue.
   *
   * @implemented
   * @returns {number} The value of `GetValue`, as 0xRRGGBB.
   */
  @type.uint32
  get value()
  {
    return this.GetValue();
  }

  /**
   * name (MAP_PROPERTY_READONLY, _Blue.cpp:351-356): over GetName.
   *
   * @implemented
   * @returns {string} The value of `GetName`.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }
}

BlueTelemetryColor.registerConstants();
