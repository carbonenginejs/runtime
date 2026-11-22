// Incarna: reconstructed from Black records. Retired from Carbon: its donor is at trinity a198e5da~1, Shader/Tr2ShaderParameterDescription.h, not yet compared. See ../README.md.
import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";

/**
 * Describes one four-component parameter of a Tr2HighLevelShader, with its
 * default and whether the editor shows it as a colour.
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
  name: "Tr2ShaderFloat4Desc",
  members: [
    [ be.ATTR, "defaultValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameterName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "helpText", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "section", be.READWRITE | be.PERSIST ]
  ],
  interfaces: [ IRoot ]
})
export class Tr2ShaderFloat4Desc extends IRoot
{

  /** The value used when a material sets none. Flags guessed. */
  @type.vec4
  defaultValue = vec4.create();

  /** Whether the editor shows the value as a colour. Flags guessed. */
  @type.boolean
  isColor = false;

  /** The shader parameter, such as "MaterialDiffuseColor". Flags guessed. */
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
