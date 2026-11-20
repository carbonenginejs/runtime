import { CJS_CLASS_NAME, CjsSchema } from "./CjsSchema.js";
import { SettingApplies, SettingBackend, SettingCategory } from "../../global/blueexposure/meta.js";

/** Decorators grouped by vocabulary ownership; stored schema records are unchanged. */
const { meta, type } = CjsSchema;

export { CJS_CLASS_NAME, CjsSchema, CjsSchema as schema, meta, type, SettingApplies, SettingBackend, SettingCategory };
export * from "./types/carbonTypes.js";
export * from "./hydration.js";
