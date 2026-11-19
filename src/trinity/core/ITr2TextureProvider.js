import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2TextureProvider.h:11-16
import { meta } from "#schema";
import { exposure as be } from "#be";

/** Native texture-provider contract; IRoot has no JavaScript base class. */
export class ITr2TextureProvider extends IRoot
{
  /**
   * Returns the provider's borrowed AL texture.
   *
   * @abstract
   * @returns {object|null} Texture value supplied by the implementation.
   * @carbon
   */
  @meta.abstract
  GetTexture()
  {
  }

  /**
   * Returns the provider's texture-change event (ITr2TextureProvider.h:16),
   * a Tr2Event broadcast with no arguments.
   *
   * @abstract
   * @returns {import("./Tr2Event.js").Tr2Event} The provider's m_onTextureChange.
   * @carbon
   */
  @meta.abstract
  OnTextureChange()
  {
  }
}

be.interface("ITr2TextureProvider")(ITr2TextureProvider);
