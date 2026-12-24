import { Tr2EffectParameterAnnotationType } from "#consts/shader";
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
  static toVarEntryUI(annotations)
  {
    const ui = new VarEntryUI();
    let visible = false;

    const list = annotations ?? [];
    for (let i = 0; i < list.length; i++)
    {
      const annotation = list[i];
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

}
