import { CJS_CLASS_NAME, CjsSchema } from "./CjsSchema.js";
import { SettingApplies, SettingBackend, SettingCategory, carbonSettingDecorator } from "../../global/blueexposure/meta.js";

/** Decorators grouped by vocabulary ownership; stored schema records are unchanged. */
const { meta, type } = CjsSchema;

/**
 * `be`: Carbon's exposure vocabulary, the `EXPOSURE_BEGIN`/`MAP_*` macros as one `be.define({ name, inherit, interfaces,
 * members, chainTo })` bag per class. `setting` is Carbon's `TRI_REGISTER_SETTING` (TriSettingsRegistrar.h:13-14), with
 * `meta.setting`'s bag. The runtime's own `#be` re-exports this object, so a consumer outside the package defines its classes
 * with the same decorators.
 */
const be = {
    ...CjsSchema.exposure,
    setting: carbonSettingDecorator
};

export { CJS_CLASS_NAME, CjsSchema, CjsSchema as schema, be, meta, type, SettingApplies, SettingBackend, SettingCategory };
export * from "./types/carbonTypes.js";
export * from "./hydration.js";
