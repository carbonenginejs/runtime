import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";

/**
 * Maps a named effect value onto a contiguous shader-register span. Its value is borrowed: the effect's parameter
 * lists, or the variable store, own it (Tr2Effect.cpp:1930-1936), so ending a binding does not hand it to the desMan.
 *
 * @carbon
 */
@meta.define({ name: "Tr2EffectParam", notOwned: [ "sourceValue" ] })
export class Tr2EffectParam
{

  /**
   * m_sourceName (std::string)
   *
   * @carbon
   */
  @type.string
  sourceName = "";

  /**
   * m_sourceValue (ITr2EffectValuePtr)
   *
   * @carbon
   */
  @type.object.ref("ITr2EffectValue")
  sourceValue = null;

  /**
   * m_registerIndex (unsigned int). Carbon leaves it unset (Shader/Tr2Material.h:23).
   *
   * @carbon
   */
  @type.uint32
  registerIndex = 0;

  /**
   * m_registerCount (unsigned int). Carbon leaves it unset (Shader/Tr2Material.h:25).
   *
   * @carbon
   */
  @type.uint32
  registerCount = 0;

  /**
   * Runtime-only: the float view of this parameter's bytes in `_constantViewMirror`, made on its first copy and
   * reused while the mirror is the same. Carbon writes through a raw pointer into the mirror
   * (Tr2Material.cpp:274-289, UpdateConstants); a JavaScript view of those bytes is an allocation, so it is made
   * once, not per apply.
   */
  _constantView = null;

  /** Runtime-only: the mirror `_constantView` views. */
  _constantViewMirror = null;

}
