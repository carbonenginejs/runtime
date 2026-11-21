import test from "node:test";
import { EveSprite2dBracket } from "../../npm/dist/trinity/index.js";
import { vec2 } from "../../npm/dist/global/math/vec2.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { MarkerTag } from "../support/markerTags.js";


test("EveSprite2dBracket ports Carbon's CPU-side UI contract", () =>
{
  const bracket = new EveSprite2dBracket();
  const translation = bracket.translation;
  const out = vec2.create();

  bracket.SetTranslation([4, 5]);
  if (bracket.translation !== translation || bracket.GetTranslation(out) !== out)
  {
    throw new Error("translation storage identity or out-parameter contract changed");
  }
  if (out[0] !== 4 || out[1] !== 5)
  {
    throw new Error("translation was not copied");
  }
  if (bracket.GetIcon() !== null || bracket.GetColor() !== bracket.color || !bracket.IsDisplay())
  {
    throw new Error("Carbon defaults or accessors differ");
  }
  bracket.SetDisplay(0);
  if (bracket.IsDisplay())
  {
    throw new Error("display state was not updated");
  }
  if (getRegisteredConstructor("EveSprite2dBracket") !== EveSprite2dBracket)
  {
    throw new Error("EveSprite2dBracket was not registered");
  }
  if (MarkerTag("EveSprite2dBracket", "SetTranslation") !== "adapted")
  {
    throw new Error("SetTranslation lacks source-backed implementation metadata");
  }
});
