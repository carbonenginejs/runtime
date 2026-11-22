// Incarna: reconstructed from Black records. Retired from Carbon: its donor is at trinity a198e5da~1, Shader/Tr2ShaderParameterDescription.h, not yet compared. See ../README.md.
import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { meta, type } from "#schema";

/**
 * Describes one float parameter of a Tr2HighLevelShader, with its default.
 *
 * Current Carbon declares no such class. The members, and their order, are
 * those of build 1142708's `res:/graphics/shaders/shaderdescriptions.black`.
 * The exposure flags are guessed; the records show only that the members
 * persist.
 *
 * Data only.
 *
 * @adapted
 */
@meta.define({
  name: "Tr2ShaderFloatDesc",
  members: [
    [ be.ATTR, "defaultValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameterName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "helpText", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "section", be.READWRITE | be.PERSIST ]
  ],
  interfaces: [ IRoot ]
})
export class Tr2ShaderFloatDesc extends IRoot
{

  /** The value used when a material sets none. Flags guessed. */
  @type.float32
  defaultValue = 0;

  /** The shader parameter, such as "MaterialDiffuseIntensity". Flags guessed. */
  @type.string
  parameterName = "";

  /** The editor's label. Flags guessed. */
  @type.string
  name = "";

  /** The editor's help text. Flags guessed. */
  @type.string
  helpText = "";

  /** The editor's section. Flags guessed. */
  @type.string
  section = "";

}
