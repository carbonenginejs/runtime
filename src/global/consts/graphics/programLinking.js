// Ours: when the WebGL2 backend links an effect's shader programs
// (Tr2EffectStateManager.webgl2ProgramLinking). Carbon creates each program
// while reading the effect (Tr2EffectStateManager.cpp:572-574).
import { blueEnums } from "../../enums/CjsBlueEnumRegistry.js";

/**
 * When WebGL2 shader programs link.
 */
export const Webgl2ProgramLinking = {
  /** At the program's first draw: the cheapest start, nothing linked that is never drawn. */
  FIRST_USE: 0,

  /** At effect read, as Carbon does: every program starts linking then, and a refusal is reported once known. */
  EFFECT_READ: 1
};

// Ours, with no Carbon exposure: registered under its own name so a setting can name it (meta.setting `enum`).
blueEnums.Create("Webgl2ProgramLinking", Webgl2ProgramLinking, {
  members: [
    { name: "FIRST_USE", value: Webgl2ProgramLinking.FIRST_USE, description: "At the program's first draw: the cheapest start, nothing linked that is never drawn." },
    { name: "EFFECT_READ", value: Webgl2ProgramLinking.EFFECT_READ, description: "At effect read, as Carbon does: every program starts linking then, and a refusal is reported once known." }
  ]
});
