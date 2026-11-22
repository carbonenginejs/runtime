// Incarna: reconstructed from Black records. Retired from Carbon: its donor is at trinity a198e5da~1, Tr2HighLevelShader.h, not yet compared. See ../README.md.
import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { meta, type } from "#schema";

/**
 * One Incarna shader as a material names it: its source, the permutation tags
 * that select a compiled row, and its parameters' descriptions.
 *
 * Current Carbon names the class only as the second owner of an effect
 * description's string table, beside Tr2EffectRes
 * (`trinity/trinity/Shader/Tr2EffectDescription.h:44-45`), and no header
 * declares it. The members, and their order, are those of build 1142708's
 * `res:/graphics/shaders/shaderdescriptions.black` and
 * `res:/graphics/shaders/shaderdescriptions/*.black`. The exposure flags are
 * guessed; the records show only that the members persist.
 *
 * A compiled row's stored key is the OR of its active tags' `tagBits`: every
 * one of build 1142708's 10,950 `.fxt` rows uses only its shader's declared
 * bits, and every tag a key sets has a true predicate.
 *
 * Data only.
 *
 * @adapted
 */
@meta.define({
  name: "Tr2HighLevelShader",
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shaderPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "permuteTags", be.READ | be.PERSIST ],
    [ be.ATTR, "renderClass", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameterDescriptions", be.READ | be.PERSIST ]
  ],
  interfaces: [ IRoot ]
})
export class Tr2HighLevelShader extends IRoot
{

  /** The name a material gives in `highLevelShaderName`, such as "IncarnaDetailed". Flags guessed. */
  @type.string
  name = "";

  /**
   * The HLSL source, such as "res:/graphics/shaders/IncarnaDetailed.fx". Not
   * always the name's: IncarnaSimple_Shadow's is IncarnaDetailed_Shadow.fx.
   * Flags guessed.
   */
  @type.path
  shaderPath = "";

  /** The permutation tags, in file order. Flags guessed. */
  @type.list("Tr2ShaderPermuteTag")
  permuteTags = [];

  /** The pass the shader draws in: "opaque", "transparent", "shadow", "normaldepth" and others. Flags guessed. */
  @type.string
  renderClass = "";

  /**
   * The parameters' descriptions: Tr2ShaderTexDesc and the Tr2ShaderFloat*Desc
   * classes, in file order. Flags guessed.
   */
  @type.list("IRoot")
  parameterDescriptions = [];

}
