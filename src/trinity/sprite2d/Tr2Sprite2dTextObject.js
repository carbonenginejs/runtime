// Source: trinity/trinity/Sprite2d/Tr2Sprite2dTextObject.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dTextObject.cpp
import { exposure as be } from "#be";
// Maintained implementation promoted from generated metadata.
import { type } from "#schema";
import { Tr2SpriteObject } from "./Tr2SpriteObject.js";
import { ITr2FontMeasurerNotifyTarget } from "../font/ITr2FontMeasurerNotifyTarget.js";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";
import { Tr2SpriteObjectEffect, Tr2SpriteObjectPickState } from "../generated/sprite2d/enums.js";

/** Defines a 2D text sprite's measured extent, primary texture, picking radius, shadow-effect mode, and tooltip flag. */
@be.define({
  name: "Tr2Sprite2dTextObject",
  // Tr2Sprite2dTextObject.h:15-17: the C++ base list, in Carbon's order.
  inherit: [ Tr2SpriteObject, Tr2DeviceResource, ITr2FontMeasurerNotifyTarget ],
  // Tr2Sprite2dTextObject_Blue.cpp:11-70, in Carbon's order.
  members: [
    [ be.PROP, "fontMeasurer" ],
    [ be.ATTR, "pickRadius", be.READWRITE ],
    [ be.ATTR, "texturePrimary", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "useSizeFromTexture", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "textWidth", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "textHeight", be.READWRITE | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "shadowSpriteEffect", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2SpriteObjectEffect" ],
    [ be.ATTR, "useShadowSpriteEffect", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "hasAuxiliaryTooltip", be.READWRITE ]
  ],
  chainTo: Tr2SpriteObject
})
export class Tr2Sprite2dTextObject extends Tr2SpriteObject
{

  /**
   * m_shadowSpriteEffect (Tr2SpriteObjectEffect - enum Tr2SpriteObjectEffect) [READWRITE, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2Sprite2dTextObject_Blue.cpp:49); chooser Tr2SpriteObjectEffectChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:32).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteObjectEffect")
  shadowSpriteEffect = 43;

  /** m_hasAuxiliaryTooltip (bool) [READWRITE] */
  @type.boolean
  hasAuxiliaryTooltip = false;

  /** m_textHeight (float) [READWRITE, NOTIFY] */

  @type.float32
  textHeight = 0;

  /** m_useSizeFromTexture (bool) [READWRITE, NOTIFY] */

  @type.boolean
  useSizeFromTexture = false;

  /** m_useShadowSpriteEffect (bool) [READWRITE, NOTIFY] */

  @type.boolean
  useShadowSpriteEffect = false;

  /** m_texturePrimary (ITr2Sprite2dTexturePtr) [READWRITE, NOTIFY] */

  @type.object.ref("ITr2Sprite2dTexture")
  texturePrimary = null;

  /** m_pickRadius (float) [READWRITE] */
  @type.float32
  pickRadius = 0;

  /** m_textWidth (float) [READWRITE, NOTIFY] */

  @type.float32
  textWidth = 0;

  static Tr2SpriteObjectEffect = Tr2SpriteObjectEffect;


  /** @carbon */
  _fontMeasurer = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2Sprite2dTextObject.h:15-17).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:22-62).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /** Native mapped property routes through subscription management. */
  @type.rootRef("Tr2FontMeasurer")
  get fontMeasurer()
  {
    return this.GetFontMeasurer();
  }
  /** Replaces the measurer and its change subscription. */
  set fontMeasurer(value)
  {
    this.SetFontMeasurer(value);
  }

  /** Native text constructor selects the font shader effect. */
  constructor()
  {
    super();
    this.spriteEffect = Tr2SpriteObjectEffect.TR2_SFX_FONT;
  }

  /**
   * Changes the measurer subscription and invalidates geometry.
   *
   * @implemented
   * @carbon
   */

  SetFontMeasurer(value)
  {
    if (value === this._fontMeasurer) return;
    if (this._fontMeasurer) this._fontMeasurer.UnregisterForChangeNotification(this);
    this._fontMeasurer = value;
    if (value) value.RegisterForChangeNotification(this);
    this.SetDirty();
  }

  /**
   * Returns the subscribed measurer.
   *
   * @implemented
   * @carbon
   */

  GetFontMeasurer()
  {
    return this._fontMeasurer;
  }

  /**
   * Invalidates cached geometry after a measurer edit.
   *
   * @implemented
   * @carbon
   */

  FontMeasurerChanged(_source)
  {
    this.SetDirty();
  }

  /**
   * Prepares dirty text then submits it within its native shadow-expanded clip.
   *
   * @implemented
   * @carbon
   */

  GatherSprites(renderer)
  {
    if (!this.display || this.textWidth <= 0 || this.textHeight <= 0 || !this._fontMeasurer) return;
    const translation = [this.displayX, this.displayY];
    if (this.isDirty)
    {
      this._fontMeasurer.PrepareSprites(renderer, translation, this.color, this.spriteEffect,
        this.blendMode, this.spriteTarget, this.glowBrightness, this.shadowOffset[0] !== 0 || this.shadowOffset[1] !== 0,
        this.shadowOffset, this.shadowColor, this.useShadowSpriteEffect ? this.shadowSpriteEffect : this.spriteEffect);
      this.isDirty = false;
    }
    const padding = this.spriteEffect === Tr2SpriteObjectEffect.TR2_SFX_BLUR || this.spriteEffect === Tr2SpriteObjectEffect.TR2_SFX_GLOW ? 1 : 0;
    renderer.PushClipRectangle(translation[0] - padding + Math.min(this.shadowOffset[0], 0),
      translation[1] - padding + Math.min(this.shadowOffset[1], 0),
      this.textWidth + padding * 2 + Math.abs(this.shadowOffset[0]),
      this.textHeight + padding * 2 + Math.abs(this.shadowOffset[1]));
    try { this._fontMeasurer.SubmitSprites(renderer); }
    finally { renderer.PopClipRectangle(); }
  }

  /**
   * Includes auxiliary labels in picking even when normal picking is disabled.
   *
   * @implemented
   * @carbon
   */

  PickPoint(x, y, renderer)
  {
    if (!this.display) return null;
    if (this.pickState !== Tr2SpriteObjectPickState.TR2_SPS_ON && !this.hasAuxiliaryTooltip) return null;
    return renderer.IsInside([x, y], [this.displayX, this.displayY], this.displayWidth, this.displayHeight, this.pickRadius) ? this : null;
  }

  /**
   * Reports a tooltip-only hit target.
   *
   * @implemented
   * @carbon
   */

  IsAuxMouseover()
  {
    return this.pickState !== Tr2SpriteObjectPickState.TR2_SPS_ON && this.hasAuxiliaryTooltip;
  }

  /**
   * Returns the attached measurer's vertex budget.
   *
   * @implemented
   * @carbon
   */

  GetVertexCount()
  {
    return this.display && this._fontMeasurer ? this._fontMeasurer.GetVertexCount() : 0;
  }

  /**
   * Invalidates geometry and drops cached atlas references.
   *
   * @implemented
   * @carbon
   */

  ReleaseResources(_storage)
  {
    this.SetDirty();
    if (this._fontMeasurer) this._fontMeasurer.ClearSprites();
  }

  /**
   * Native preparation has no extra resources of its own.
   *
   * @implemented
   * @carbon
   */

  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon ~Tr2Sprite2dTextObject (Tr2Sprite2dTextObject.cpp:20-26): only
   * unregisters from the measurer, without dirtying the parent.
   * JS has no destructors, so the body runs from this explicit call.
   *
   *
   * @returns {void}
   * Carbon: ~Tr2Sprite2dTextObject (trinity/trinity/Sprite2d/Tr2Sprite2dTextObject.cpp:20-26).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    if (this._fontMeasurer) this._fontMeasurer.UnregisterForChangeNotification(this);
    this._fontMeasurer = null;
  }
}
