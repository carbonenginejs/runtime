import { VarEntryUI } from "#exposure/VarEntryUI";

/**
 * Reads a shader parameter's annotations as an editor's facts about it, so that an inspector shows a shader parameter
 * as it shows a member.
 *
 * Modelled on: Tr2Effect::PopulateParameters (trinity/trinity/Shader/Tr2Effect.cpp:938-1065)
 */
export class CjsShaderAnnotationsUI
{

  /**
   * Converts a shader parameter's annotations, as `Tr2Effect.GetParameterAnnotations` gives them (Carbon's editor
   * door, Tr2Effect_Blue.cpp:17-89), into a member's facts: `Group` is `group`, `SasUiDescription` `description`,
   * `UIWidget` `widget`, `Tr2sRGB` `srgb`, and `Component1` to `Component4` name the components. Other
   * annotations are not editor facts and are left out.
   *
   * Each value is read only when it has its annotation's type, as Carbon reads them: a string from a STRING
   * annotation, a boolean from a BOOL one (Tr2Effect.cpp:1677-1681, TriTextureParameter.cpp:357); the object carries
   * each value as its typed one. The parameter is `hidden` unless `SasUiVisible` is true: Carbon's GetBool defaults to
   * false (Tr2Effect.cpp:31), so a missing or mistyped SasUiVisible is not shown (Tr2Effect.cpp:982, 1089).
   *
   * @param {Object<string, boolean|number|string>|null} annotations The parameter's annotations by name, or null when
   *   it has none.
   * @returns {VarEntryUI} The facts.
   */
  static toVarEntryUI(annotations)
  {
    const ui = new VarEntryUI();
    if (annotations === null)
    {
      ui.hidden = true;
      return ui;
    }

    if (typeof annotations.Group === "string") ui.group = annotations.Group;
    if (typeof annotations.SasUiDescription === "string") ui.description = annotations.SasUiDescription;
    if (typeof annotations.UIWidget === "string") ui.widget = annotations.UIWidget;
    if (typeof annotations.Tr2sRGB === "boolean") ui.srgb = annotations.Tr2sRGB;
    for (let i = 0; i < 4; i++)
    {
      const label = annotations[`Component${i + 1}`];
      if (typeof label !== "string") continue;
      ui.components ??= {};
      ui.components["xyzw"[i]] = { name: label };
    }
    if (annotations.SasUiVisible !== true) ui.hidden = true;
    return ui;
  }

}
