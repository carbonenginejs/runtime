// The schema's public surface (`@carbonenginejs/runtime/schema`, #schema): the vocabularies `be`, `meta` and `type`,
// which global/blueexposure holds beside ClassInfo, the class-name stamp, the Carbon type descriptors and the hydration
// helpers.
export { exposure as be } from "../../global/blueexposure/be.js";
export { meta, SettingApplies, SettingBackend, SettingCategory } from "../../global/blueexposure/meta.js";
export { type } from "../../global/blueexposure/type.js";
export { CJS_CLASS_NAME } from "../../global/blueexposure/className.js";
export * from "./types/carbonTypes.js";
export * from "./hydration.js";
