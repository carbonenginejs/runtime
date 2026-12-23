// Source: trinity/trinity/Sprite2d/Tr2SpriteObject.h
// Source: trinity/trinity/Sprite2d/Tr2SpriteObject.cpp
import { exposure as be } from "#be";
import { Tr2SpriteObjectEffect } from "../generated/sprite2d/enums.js";
import { type } from "#schema";
import { Tr2SpriteObject } from "./Tr2SpriteObject.js";
import { ITr2Sprite2dTextureNotifyTarget } from "./ITr2Sprite2dTextureNotifyTarget.js";

/**
 * Adds primary and secondary texture bindings to the shared 2D sprite render state.
 *
 * @abstract
 */
@be.define({
  name: "Tr2TexturedSpriteObject",
  abstract: true,
  // Tr2SpriteObject.h:120-121: the C++ base list, in Carbon's order.
  inherit: [ Tr2SpriteObject, ITr2Sprite2dTextureNotifyTarget ],
  // Tr2SpriteObject_Blue.cpp:239-252, in Carbon's order.
  members: [
    [ be.PROP, "texturePrimary" ],
    [ be.PROP, "textureSecondary" ]
  ],
  chainTo: Tr2SpriteObject
})
export class Tr2TexturedSpriteObject extends Tr2SpriteObject
{

  /**
   * m_texturePrimary (ITr2Sprite2dTexturePtr)
   *
   * @returns {?ITr2Sprite2dTexture} The primary texture, or null.
   */
  @type.rootRef("ITr2Sprite2dTexture")
  get texturePrimary()
  {
    return this.GetTexturePrimary();
  }
  /**
   * Replaces the primary texture and its change subscription.
   *
   * @param {?ITr2Sprite2dTexture} value The primary texture, or null.
   */
  set texturePrimary(value)
  {
    this.SetTexturePrimary(value);
  }

  /**
   * m_textureSecondary (ITr2Sprite2dTexturePtr)
   *
   * @returns {?ITr2Sprite2dTexture} The secondary texture, or null.
   */
  @type.rootRef("ITr2Sprite2dTexture")
  get textureSecondary()
  {
    return this.GetTextureSecondary();
  }
  /**
   * Replaces the secondary texture and its change subscription.
   *
   * @param {?ITr2Sprite2dTexture} value The secondary texture, or null.
   */
  set textureSecondary(value)
  {
    this.SetTextureSecondary(value);
  }


  /**
   * Primary texture and its native change subscription. @type {ITr2Sprite2dTexture|null}
   *
   * @carbon
   */
  _texturePrimary = null;

  /**
   * Secondary texture and its native change subscription. @type {ITr2Sprite2dTexture|null}
   *
   * @carbon
   */
  _textureSecondary = null;

  /**
   * Invalidates prepared vertices after a texture changes.
   *
   * @implemented
   * @param {ITr2Sprite2dTexture} _texture The texture that changed; not read.
   * @carbon
   */
  Sprite2dTextureChanged(_texture)
  {
    this.SetDirty();
  }

  /**
   * Replaces the primary subscription and invalidates prepared vertices.
   *
   * @implemented
   * @param {?ITr2Sprite2dTexture} texture The primary texture, or null.
   * @carbon
   */
  SetTexturePrimary(texture)
  {
    if (texture === this._texturePrimary) return;

    if (this._texturePrimary) this._texturePrimary.UnregisterForChangeNotification(this);
    this._texturePrimary = texture;
    if (texture) texture.RegisterForChangeNotification(this);
    this.SetDirty();
  }

  /**
   * Returns the current primary texture.
   *
   * @implemented
   * @returns {?ITr2Sprite2dTexture} The primary texture, or null.
   * @carbon
   */
  GetTexturePrimary()
  {
    return this._texturePrimary;
  }

  /**
   * Replaces the secondary subscription and invalidates prepared vertices.
   *
   * @implemented
   * @param {?ITr2Sprite2dTexture} texture The secondary texture, or null.
   * @carbon
   */
  SetTextureSecondary(texture)
  {
    if (texture === this._textureSecondary) return;

    if (this._textureSecondary) this._textureSecondary.UnregisterForChangeNotification(this);
    this._textureSecondary = texture;
    if (texture) texture.RegisterForChangeNotification(this);
    this.SetDirty();
  }

  /**
   * Returns the current secondary texture.
   *
   * @implemented
   * @returns {?ITr2Sprite2dTexture} The secondary texture, or null.
   * @carbon
   */
  GetTextureSecondary()
  {
    return this._textureSecondary;
  }

  /**
   * Validates required textures and applies their current renderer settings.
   *
   * @adapted Renews both required textures before returning for an unavailable slot.
   * @param {Tr2Sprite2dScene} renderer The scene the textures are applied to.
   * @returns {boolean} False when a texture the effect needs is missing or not good; otherwise true.
   * @carbon
   */
  _ValidateAndSetTextures(renderer)
  {
    if (this.spriteEffect >= Tr2SpriteObjectEffect.TR2_SFX_ONE_TEXTURE)
    {
      const primaryGood = this._texturePrimary ? this._texturePrimary.IsGood() : false;
      const needsSecondary = this.spriteEffect >= Tr2SpriteObjectEffect.TR2_SFX_TWO_TEXTURES;
      const secondaryGood = needsSecondary && this._textureSecondary ? this._textureSecondary.IsGood() : false;
      if (!primaryGood) return false;

      this._texturePrimary.Apply(renderer, 0);
      if (this.spriteEffect >= Tr2SpriteObjectEffect.TR2_SFX_TWO_TEXTURES)
      {
        if (!secondaryGood) return false;

        this._textureSecondary.Apply(renderer, 1);
      }
    }

    return true;
  }

  /**
   * Reapplies bindings for vertices already validated while dirty.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer The scene the textures are applied to.
   * @carbon
   */
  _SetValidatedTextures(renderer)
  {
    if (this.spriteEffect < Tr2SpriteObjectEffect.TR2_SFX_ONE_TEXTURE) return;

    this._texturePrimary.Apply(renderer, 0);
    if (this.spriteEffect >= Tr2SpriteObjectEffect.TR2_SFX_TWO_TEXTURES) this._textureSecondary.Apply(renderer, 1);
  }

  /**
   * Explicit cleanup adapts the native texture-listener destructor to JS.
   *
   * Carbon: ~Tr2TexturedSpriteObject (trinity/trinity/Sprite2d/Tr2SpriteObject.cpp:233-243).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    if (this._texturePrimary) this._texturePrimary.UnregisterForChangeNotification(this);
    if (this._textureSecondary) this._textureSecondary.UnregisterForChangeNotification(this);
    this._texturePrimary = null;
    this._textureSecondary = null;
  }
}
