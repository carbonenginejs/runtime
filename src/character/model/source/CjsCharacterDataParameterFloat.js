import { meta, type } from "#schema";

/**
 * One named float of the character library's data (a morph by name and its weight): Carbon has no map of plain
 * values, so a set of them is a list of these, keyed by `name`.
 *
 * Modelled on: EveSOFDataParameterFloat (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:41-57)
 */
@meta.define({
  name: "CjsCharacterDataParameterFloat",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataParameterFloat
{

    /** The entry's name. */
    @type.string
    name = "";

    /** Its value, a 32-bit float as Carbon's `m_value` is (exposed as `value`, EveSOFData_Blue2.cpp:20-35). */
    @type.float32
    value = 0;

}
