// Source: trinity/trinity/Resources/Tr2GrannyStateRes.h
// Schema: format-carbon resources/GStateBindingCallbackData.json; maintained by the runtime resource layer.
import { CjsSchema, type, meta } from "#schema";

/**
 * Data record mirroring Carbon's GState binding callback payload, holding the `gsf_path` string that identifies the Granny state file to bind.
 *
 * @carbon
 */
export class GStateBindingCallbackData
{

  /**
   * gsf_path (std::string)
   *
   * @carbon
   */
  gsf_path = "";

}

CjsSchema.decorateField(GStateBindingCallbackData, "gsf_path", type.string);
meta.define("GStateBindingCallbackData")(GStateBindingCallbackData);
