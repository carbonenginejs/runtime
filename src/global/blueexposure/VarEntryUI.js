import { Tr2EffectParameterAnnotationType } from "../consts/shader/effectParameterAnnotation.js";
import { isPlainObject } from "./type.js";

/**
 * A member's editor facts, held on its row as `VarEntry.ui`. Carbon writes them as `:jessica-*:` lines in the row's
 * `mDescription` (BlueTypes.h:329); ours are fields. Every field is null when it is not set. The row has the name.
 *
 * `meta.ui({ ... })` on a field, `ClassInfoUI.setData`, `ClassInfoUI.fromMemberDescription` and
 * `VarEntryUI.fromShaderAnnotations` fill one. Blue, readers and writers never read it: presentation changes nothing
 * a value does.
 */
export class VarEntryUI
{

  /**
   * The section the member is shown in.
   *
   * @type {string|null}
   */
  group = null;

  /**
   * A section inside the group.
   *
   * @type {string|null}
   */
  subGroup = null;

  /**
   * The name shown for the member.
   *
   * @type {string|null}
   */
  label = null;

  /**
   * What the member is, shown as help; the row's `description` is this text.
   *
   * @type {string|null}
   */
  description = null;

  /**
   * Whether an editor leaves the member out.
   *
   * @type {boolean|null}
   */
  hidden = null;

  /**
   * The control an editor uses (`color`, `boneindex`, `filepath`, ...).
   *
   * @type {string|null}
   */
  widget = null;

  /**
   * The lowest value, or one per component.
   *
   * @type {number|number[]|null}
   */
  min = null;

  /**
   * The highest value, or one per component.
   *
   * @type {number|number[]|null}
   */
  max = null;

  /**
   * The change of one step of a number control.
   *
   * @type {number|null}
   */
  step = null;

  /**
   * The decimals a number control shows.
   *
   * @type {number|null}
   */
  precision = null;

  /**
   * Names per component, by swizzle (`x`, `xyz`, ...), each `{ name, ... }`; a bag may give up to four labels
   * instead (`VarEntryUI.normalizeComponents`).
   *
   * @type {Object<string, {name: string}>|null}
   */
  components = null;

  /**
   * Whether a colour is sRGB: false for a linear colour (Carbon's `tuple-type: linearcolor`), true for an sRGB one (a
   * shader's `Tr2sRGB`).
   *
   * @type {boolean|null}
   */
  srgb = null;

  /**
   * The files a path control offers (`texture`, `redfile`, `Name (*.ext)|*.ext`).
   *
   * @type {string|null}
   */
  fileFilter = null;

  /**
   * Whether an editor skips validating the value.
   *
   * @type {boolean|null}
   */
  skipValidation = null;

  /**
   * The icon shown for the member (Carbon puts `:jessica-icon:` on 7 MAP_ATTRIBUTE rows, as
   * EveChildSmartLightSet_Blue.cpp:23).
   *
   * @type {string|null}
   */
  icon = null;

  /**
   * Where the member's documentation is (Carbon's one member `:jessica-help-url:`, EveChildSmartLightSet_Blue.cpp:23).
   *
   * @type {string|null}
   */
  helpUrl = null;

  /**
   * Whether an editor offers it first.
   *
   * @type {boolean|null}
   */
  favorite = null;

  /**
   * Where an editor puts its control (`TOOLBAR`, `BOTH`).
   *
   * @type {string|null}
   */
  placement = null;

  /**
   * Whether it is deprecated: true, or the reason and its replacement.
   *
   * @type {true|string|null}
   */
  deprecated = null;

  /**
   * Converts a shader parameter's annotations (`Tr2Shader.GetParameterAnnotations`, Carbon's
   * Tr2EffectParameterAnnotationMap, Tr2EffectDescription.h:126-155) into a member's facts: `Group` is `group`,
   * `SasUiDescription` `description`, `UIWidget` `widget`, `Tr2sRGB` `srgb`, and `Component1` to `Component4` name
   * the components. Other annotations are not editor facts and are left out.
   *
   * Each value is read only from an annotation of its type, as Carbon reads them: a string from a STRING annotation, a
   * boolean from a BOOL one (Tr2Effect.cpp:1677-1681, TriTextureParameter.cpp:357). An annotation of another type is
   * absent. The parameter is `hidden` unless a BOOL `SasUiVisible` is true: Carbon's GetBool defaults to false
   * (Tr2Effect.cpp:31), so a missing or mistyped SasUiVisible is not shown (Tr2Effect.cpp:982, 1089).
   *
   * @param {Array<{name: string, type: number, boolValue: boolean, stringValue: string}>|null} annotations The
   *   parameter's annotations, or null when it has none.
   * @returns {VarEntryUI} The facts.
   */
  static fromShaderAnnotations(annotations)
  {
    const ui = new VarEntryUI();
    let visible = false;

    for (const annotation of annotations ?? [])
    {
      const isString = annotation.type === Tr2EffectParameterAnnotationType.STRING;
      const isBool = annotation.type === Tr2EffectParameterAnnotationType.BOOL;
      switch (annotation.name)
      {
        case "Group":
          if (isString) ui.group = annotation.stringValue;
          break;

        case "SasUiDescription":
          if (isString) ui.description = annotation.stringValue;
          break;

        case "UIWidget":
          if (isString) ui.widget = annotation.stringValue;
          break;

        case "SasUiVisible":
          if (isBool) visible = annotation.boolValue;
          break;

        case "Tr2sRGB":
          if (isBool) ui.srgb = annotation.boolValue;
          break;

        case "Component1":
        case "Component2":
        case "Component3":
        case "Component4":
          if (isString)
          {
            ui.components ??= {};
            ui.components["xyzw"[Number(annotation.name[9]) - 1]] = { name: annotation.stringValue };
          }
          break;
      }
    }

    if (!visible) ui.hidden = true;
    return ui;
  }

  /**
   * A component definition by swizzle: an array of up to four labels, or an object of swizzle to label or record.
   *
   * @param {Array<string>|object} definition The definition.
   * @returns {Object<string, object>} Each swizzle with its `{ name, ... }` record.
   * @throws {TypeError} For a malformed definition.
   */
  static normalizeComponents(definition)
  {
    if (Array.isArray(definition))
    {
      if (definition.length > 4 || definition.some(label => typeof label !== "string"))
        throw new TypeError("UI components must be up to four string labels.");
      definition = Object.fromEntries(definition.map((label, index) => [ "xyzw"[index], label ]));
    }
    if (!isPlainObject(definition)) throw new TypeError("UI components must be labels or a plain object by swizzle.");

    const components = {};
    for (const [ swizzle, value ] of Object.entries(definition))
    {
      components[normalizeSwizzle(swizzle)] = typeof value === "string" ? { name: value } : isPlainObject(value) ? cloneValue(value) : value;
    }
    return components;
  }

  /**
   * The components a swizzle names, one value or a list.
   *
   * @param {ArrayLike<*>} value The vector.
   * @param {string} swizzle The swizzle.
   * @returns {*} The component, or the components.
   */
  static getComponentValue(value, swizzle)
  {
    const indices = VarEntryUI.getComponentIndices(swizzle);
    if (indices.length === 1) return value[indices[0]];
    return indices.map(index => value[index]);
  }

  /**
   * Writes the components a swizzle names.
   *
   * @param {Array<*>} target The vector.
   * @param {string} swizzle The swizzle.
   * @param {*} value One value, or an iterable of as many as the swizzle names.
   * @returns {Array<*>} The vector.
   * @throws {TypeError|RangeError} For no target, or the wrong number of values.
   */
  static setComponentValue(target, swizzle, value)
  {
    if (!target) throw new TypeError("setComponentValue requires a target vector.");

    const indices = VarEntryUI.getComponentIndices(swizzle);
    if (indices.length === 1)
    {
      target[indices[0]] = value;
      return target;
    }

    if (!value || typeof value[Symbol.iterator] !== "function")
      throw new TypeError(`setComponentValue requires an iterable value for '${swizzle}'.`);
    let offset = 0;
    for (const item of value)
    {
      if (offset >= indices.length) break;
      target[indices[offset++]] = item;
    }
    if (offset !== indices.length)
      throw new RangeError(`setComponentValue expected ${indices.length} values for '${swizzle}' but received ${offset}.`);
    return target;
  }

  /**
   * The component indices a swizzle names.
   *
   * @param {string} swizzle The swizzle.
   * @returns {number[]} The indices.
   */
  static getComponentIndices(swizzle)
  {
    return [ ...normalizeSwizzle(swizzle) ].map(componentIndex);
  }

  /** Stable class identity. */
  static className = "VarEntryUI";

}

/**
 * A deep copy of plain data.
 *
 * @param {*} value The value.
 * @returns {*} The copy.
 */
function cloneValue(value)
{
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([ key, item ]) => [ key, cloneValue(item) ]));
  return value;
}

/**
 * A swizzle, trimmed and lower case.
 *
 * @param {*} swizzle The swizzle.
 * @returns {string} It, checked.
 * @throws {TypeError|RangeError} For an empty swizzle or an unknown component.
 */
function normalizeSwizzle(swizzle)
{
  const text = String(swizzle || "").trim().toLowerCase();
  if (!text) throw new TypeError("Component swizzle cannot be empty.");
  for (const char of text) componentIndex(char);
  return text;
}

/**
 * One swizzle character's index: x/r/0 to w/a/3.
 *
 * @param {string} char The character.
 * @returns {number} The index.
 * @throws {RangeError} For another character.
 */
function componentIndex(char)
{
  switch (char)
  {
    case "x": case "r": case "0": return 0;
    case "y": case "g": case "1": return 1;
    case "z": case "b": case "2": return 2;
    case "w": case "a": case "3": return 3;
    default: throw new RangeError(`Unsupported component '${char}'.`);
  }
}
