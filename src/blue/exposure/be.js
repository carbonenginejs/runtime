import { CjsSchema } from "../schema/CjsSchema.js";
import { carbonSettingDecorator } from "../../global/blueexposure/meta.js";

/**
 * Target Carbon exposure vocabulary. Named exposure until the service namespace swap. `setting` is Carbon's
 * `TRI_REGISTER_SETTING` (TriSettingsRegistrar.h:13-14), with `meta.setting`'s bag.
 */
export const exposure = {
    ...CjsSchema.exposure,
    setting: carbonSettingDecorator
};
