/**
 * The avatar, the character records and formats it reads, and native scene classes.
 *
 * The avatar (`avatar/`) builds a character from its catalogue's data; the typed records (`model/`) and the
 * character readers (`formats/`) are what the catalogue reads. The native Trinity classes sit beside them; the
 * Incarna classes (`incarna/`) are not exported. This entry exposes no rendering backend; resource decoding stays in
 * the resource layer.
 */

export * from "./model/index.js";
export { CjsCharacterRigBinding } from "./controls/CjsCharacterRigBinding.js";
export * from "./generated/index.js";
export * from "./trinity/index.js";
export * from "./avatar/index.js";
export * from "./space/index.js";
export * from "./cloth/index.js";
export { createCharacterYamlTagHandlers, readCharacterYamlObject } from "./formats/yaml.js";
export { CjsCharacterObjectBuilder } from "./formats/CjsCharacterObjectBuilder.js";
export { CjsCharacterPdpType } from "./formats/characterPdpType.js";
