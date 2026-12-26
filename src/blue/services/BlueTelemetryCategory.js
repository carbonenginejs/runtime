// Source: blue/include/BlueStatistics.h:109-137
// Source: blue/src/BlueStatistics.cpp:530-559
// Source: blue/src/BlueStatistics_Blue.cpp:370-391
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { CcpTelemetry } from "../../global/statistics/CcpTelemetry.js";
import { BlueTelemetryColor } from "./BlueTelemetryColor.js";

/**
 * @typedef {import("../../global/statistics/CcpTelemetry.js").CcpTelemetryCategory} CcpTelemetryCategory
 */

/**
 * A registered telemetry category as scripts hold it, used to group zones: a wrapper attached to a category the
 * registry owns.
 *
 * Carbon: BlueTelemetryCategory (blue/include/BlueStatistics.h:109-137)
 *
 * @adapted Carbon gives the Python type an equality and a hash by name (`RegisterComparison`, _Blue.cpp:396-469);
 *   JavaScript has no operator overloading, so two wrappers of one category are the same when their categories
 *   are (`CcpTelemetry.equals`).
 */
@be.define({
  name: "BlueTelemetryCategory",
  // BlueStatistics.h:110: the C++ base list.
  inherit: [ IRoot ],
  // BlueStatistics_Blue.cpp:374-391, in Carbon's order.
  members: [
    [ be.PROP_RO, "name" ],
    [ be.PROP_RO, "color" ]
  ]
})
export class BlueTelemetryCategory extends IRoot
{
  /** @type {?CcpTelemetryCategory} m_category (h:134): the registry's category, once attached. */
  _category = null;

  /**
   * Attaches the wrapper to a category the registry owns (cpp:530-533).
   * @param {CcpTelemetryCategory} category The category.
   * @returns {void}
   * @carbon
   */
  AttachCategory(category)
  {
    this._category = category;
  }

  /**
   * The category, or null when never attached (cpp:535-538).
   * @returns {?CcpTelemetryCategory} The category.
   * @carbon
   */
  GetCategory()
  {
    return this._category;
  }

  /**
   * The name the category was registered with; empty when unattached (cpp:540-549).
   * @returns {string} The name.
   * @carbon
   */
  GetName()
  {
    if (this._category === null) return "";

    return CcpTelemetry.ccpTelemetryCategoryGetName(this._category);
  }

  /**
   * The colour the category's zones are drawn in; null when unattached (cpp:551-559).
   * @returns {?BlueTelemetryColor} The colour.
   * @carbon
   */
  GetColor()
  {
    if (this._category === null) return null;

    return BlueTelemetryColor.get(CcpTelemetry.ccpTelemetryCategoryGetColor(this._category));
  }

  /**
   * `RegisterComparison` (BlueStatistics.h:120; BlueStatistics_Blue.cpp:447-466): gives the Python type an equality
   * and a hash by name, before the type is finalized.
   *
   * @notSupported JavaScript has no Python type object; two wrappers compare through their categories (see the class)
   * @returns {never}
   */
  static registerComparison()
  {
    throw new TypeError("BlueTelemetryCategory.registerComparison: JavaScript has no Python type object.");
  }

  /**
   * name (MAP_PROPERTY_READONLY, _Blue.cpp:376-381): over GetName.
   *
   * @implemented
   * @returns {string} The value of `GetName`.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * color (MAP_PROPERTY_READONLY, _Blue.cpp:383-390): over GetColor.
   *
   * @implemented
   * @returns {?BlueTelemetryColor} The value of `GetColor`.
   */
  @type.object.ref("BlueTelemetryColor")
  get color()
  {
    return this.GetColor();
  }
}
