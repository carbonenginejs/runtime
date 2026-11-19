/**
 * Character libraries, typed records, CPU appearance planning and native scene classes.
 *
 * The library builder accepts decoded inputs; the manager hydrates the prepared
 * schema-v11 graph. Resolution and planning retain source identity and diagnostics.
 * This entry exposes no character creator or rendering backend. Resource decoding
 * stays in the resource layer; the library builder accepts injected acquisition.
 */

export { CjsCharacterLibraryBuilder } from "./library/CjsCharacterLibraryBuilder.js";
export { CjsCharacterPartBuilder } from "./library/CjsCharacterPartBuilder.js";
export { CjsCharacterLibrary } from "./library/CjsCharacterLibrary.js";
export { CjsCharacterLibraryManager } from "./library/CjsCharacterLibraryManager.js";
export { CjsCharacterTextureRoles } from "./library/CjsCharacterTextureRoles.js";
export { CjsCharacterFactory } from "./factory/CjsCharacterFactory.js";
export * from "./model/index.js";
export { CjsCharacterRigBinding } from "./controls/CjsCharacterRigBinding.js";
export * from "./generated/index.js";
export * from "./trinity/index.js";
export * from "./incarna/index.js";
export * from "./application/index.js";
export * from "./avatar/index.js";
export { createCharacterYamlTagHandlers, readCharacterYamlObject } from "./formats/yaml.js";
export { CjsCharacterObjectBuilder } from "./formats/CjsCharacterObjectBuilder.js";
export { CjsCharacterPdpType } from "./formats/characterPdpType.js";
export { CjsCharacterLibraryConfiguration } from "./library/CjsCharacterLibraryConfiguration.js";
