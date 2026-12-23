// Source: trinity/trinity/Sprite2d/Tr2Sprite2dTexture.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dTexture.cpp
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dTexture_Blue.cpp
import { exposure as be } from "#be";
// Hand-maintained after promotion from generated schema intake.
import { ITr2Sprite2dTexture } from "./ITr2Sprite2dTexture.js";
// Imported for the listener set's JSDoc type and so the interface is in the build graph.
import { ITr2Sprite2dTextureNotifyTarget } from "./ITr2Sprite2dTextureNotifyTarget.js";
import { ITr2AtlasTextureNotifyTarget } from "../core/ITr2AtlasTextureNotifyTarget.js";
import { type } from "#schema";
import { blue, IInitialize, INotify } from "#blue";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { mat4 } from "#math/mat4";
import { Tr2Sprite2dTextureSettings } from "../generated/sprite2d/enums.js";

/**
 * Describes a named 2D texture transform around separate rotation and scaling centers.
 *
 * Wraps a supplied atlas texture with cropping, tiling, transforms and listeners.
 * Atlas resource acquisition remains unported; Apply uses the native scene
 * contract, whose GPU renderer is a separate unfinished implementation.
 */
@be.define({
  name: "Tr2Sprite2dTexture",
  // Tr2Sprite2dTexture.h:17-20: the C++ base list, in Carbon's order.
  inherit: [ ITr2Sprite2dTexture, IInitialize, INotify, ITr2AtlasTextureNotifyTarget ],
  // Tr2Sprite2dTexture_Blue.cpp:12-112, in Carbon's order.
  interfaces: [ ITr2Sprite2dTexture, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE ],
    [ be.PROP, "resPath" ],
    [ be.PROP, "srcX" ],
    [ be.PROP, "srcY" ],
    [ be.PROP, "srcWidth" ],
    [ be.PROP, "srcHeight" ],
    [ be.PROP, "tileX" ],
    [ be.PROP, "tileY" ],
    [ be.PROP, "repeatMode" ],
    [ be.PROP, "atlasTexture" ],
    [ be.ATTR, "useTransform", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "translation", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "rotationCenter", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "rotation", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "scalingCenter", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "scalingRotation", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "scale", be.READWRITE | be.NOTIFY ]
  ]
})
export class Tr2Sprite2dTexture extends ITr2Sprite2dTexture
{

  /** m_rotationCenter (Vector2) [READWRITE, NOTIFY] */
  @type.vec2
  rotationCenter = vec2.fromValues(0.5, 0.5);

  /** m_scalingCenter (Vector2) [READWRITE, NOTIFY] */
  @type.vec2
  scalingCenter = vec2.fromValues(0.5, 0.5);

  /** m_useTransform (bool) [READWRITE, NOTIFY] */
  @type.boolean
  useTransform = false;

  /** m_name (std::wstring) [READWRITE] */
  @type.wstring
  name = "";

  /** m_rotation (float) [READWRITE, NOTIFY] */
  @type.float32
  rotation = 0;

  /** m_scale (Vector2) [READWRITE, NOTIFY] */
  @type.vec2
  scale = vec2.fromValues(1, 1);

  /** m_scalingRotation (float) [READWRITE, NOTIFY] */
  @type.float32
  scalingRotation = 0;

  /** m_translation (Vector2) [READWRITE, NOTIFY] */
  @type.vec2
  translation = vec2.create();


  /**
   * m_changeListeners (Tr2Sprite2dTexture.h:128): the registered targets;
   * duplicate registrations identify one listener.
   *
   * @type {Set<ITr2Sprite2dTextureNotifyTarget>}
   * @carbon
   */
  _changeListeners = new Set();

  /**
   * Carbon RegisterForChangeNotification (Tr2Sprite2dTexture.cpp:283-286).
   *
   * @implemented
   * @param {ITr2Sprite2dTextureNotifyTarget} target The listener.
   * @returns {void}
   * @carbon
   */
  RegisterForChangeNotification(target)
  {
    this._changeListeners.add(target);
  }

  /**
   * Carbon UnregisterForChangeNotification (Tr2Sprite2dTexture.cpp:288-291);
   * set erasure ignores an absent registration.
   *
   * @implemented
   * @param {ITr2Sprite2dTextureNotifyTarget} target The listener.
   * @returns {void}
   * @carbon
   */
  UnregisterForChangeNotification(target)
  {
    this._changeListeners.delete(target);
  }

  /**
   * Every mapped transform edit invalidates listeners, regardless of its name.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} _name The changed member's name; not read.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(_name)
  {
    this._SetDirty();
    return true;
  }

  /**
   * Forwards the native atlas-change callback through the same invalidation.
   *
   * @implemented
   * @param {object} _texture The Tr2AtlasTexture that changed; not read.
   * @carbon
   */
  AtlasTextureChanged(_texture)
  {
    this._SetDirty();
  }

  /**
   * Carbon protected SetDirty (Tr2Sprite2dTexture.h:83-84, cpp:299-305):
   * calls Sprite2dTextureChanged on each registered target with this texture.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _SetDirty()
  {
    for (const target of this._changeListeners) target.Sprite2dTextureChanged(this);
  }

  /** @carbon */
  _resPath = "";
  /** @carbon */
  _atlasTexture = null;
  /** @carbon */
  _hasTextureWindow = false;
  /** @carbon */
  _srcX = 0;
  /** @carbon */
  _srcY = 0;
  /** @carbon */
  _srcWidth = 0;
  /** @carbon */
  _srcHeight = 0;
  /** @carbon */
  _settings = Tr2Sprite2dTextureSettings.S2D_TS_NONE;
  /** @carbon */
  _transform = mat4.create();

  /**
   * Explicit JS destruction replaces the native atlas-listener destructor.
   *
   * Carbon: ~Tr2Sprite2dTexture (trinity/trinity/Sprite2d/Tr2Sprite2dTexture.cpp:28-34).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   * @adapted Clearing the JS listener set replaces implicit destruction of native m_changeListeners (Tr2Sprite2dTexture.h:128); the shared atlas itself is not destroyed.
   */
  _Destructor()
  {
    if (this._atlasTexture) this._atlasTexture.UnregisterForChangeNotification(this);
    this._atlasTexture = null;
    this._changeListeners.clear();
  }

  /**
   * Initializes the authored resource path; directly supplied atlas textures need no load.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    if (this._resPath) this.SetResPath(this._resPath);
    return true;
  }

  /**
   * Returns the authored resource path, cleared by direct atlas assignment.
   *
   * @implemented
   * @returns {string} The resource path.
   * @carbon
   */
  GetResPath()
  {
    return this._resPath;
  }

  /**
   * Stores the path and swaps change notification to the atlas texture the resource manager answers for it
   * (`Tr2Sprite2dTexture.cpp:62-80`).
   *
   * @implemented
   * @param {string} path The resource path.
   * @returns {void}
   * @carbon
   */
  SetResPath(path)
  {
    this._resPath = path;

    if (this._atlasTexture) this._atlasTexture.UnregisterForChangeNotification(this);

    this._atlasTexture = blue.resMan.GetResource(this._resPath, { ex: "atlas" });

    if (this._atlasTexture) this._atlasTexture.RegisterForChangeNotification(this);

    this._SetDirty();
  }

  /**
   * Returns the supplied native atlas texture.
   *
   * @implemented
   * @returns {?object} The Tr2AtlasTexture, or null.
   * @carbon
   */
  GetAtlasTexture()
  {
    return this._atlasTexture;
  }

  /**
   * Replaces the atlas listener, clears the path, and notifies texture users.
   *
   * @implemented
   * @param {?object} texture The Tr2AtlasTexture, or null to clear it.
   * @carbon
   */
  SetAtlasTexture(texture)
  {
    if (this._atlasTexture) this._atlasTexture.UnregisterForChangeNotification(this);
    this._atlasTexture = texture;
    if (texture) texture.RegisterForChangeNotification(this);
    this._resPath = "";
    this._SetDirty();
  }

  /**
   * Applies native texture, optional window, transform, and tile settings in order.
   *
   * @implemented
   * @param {object} renderer The Tr2Sprite2dScene that receives the settings.
   * @param {number} index The texture slot.
   * @carbon
   */
  Apply(renderer, index)
  {
    renderer.SetTexture(index, this._atlasTexture, this._settings);
    if (this._hasTextureWindow) renderer.SetTextureWindow(index, this._srcX, this._srcY, this._srcWidth, this._srcHeight);
    renderer.SetTextureTransform(index, this.GetTransform());
    renderer.SetTileMode(this._settings);
  }

  /**
   * Zero rectangles and exact full-texture rectangles need no texture window.
   *
   * @implemented
   * @carbon
   */
  CheckTextureWindow()
  {
    if (this._srcX === 0 && this._srcY === 0 && this._srcWidth === 0 && this._srcHeight === 0)
    {
      this._hasTextureWindow = false;
      return;
    }
    if (this._atlasTexture && this._srcX === 0 && this._srcY === 0
      && this._srcWidth === this._atlasTexture.GetWidth() && this._srcHeight === this._atlasTexture.GetHeight())
    {
      this._hasTextureWindow = false;
      return;
    }
    this._hasTextureWindow = true;
  }

  /**
   * Recomputes the native centered 2D transform into retained storage.
   * Carbon Matrix.cpp:147-220 applies m1..m7 in row-vector order; gl's
   * post-multiplies are reversed here, m7 through m1, without per-call vectors.
   *
   * @implemented
   * @returns {?mat4} The retained transform, or null when useTransform is false.
   * @carbon
   */
  GetTransform()
  {
    if (!this.useTransform) return null;
    const out = this._transform, vec3_0 = Tr2Sprite2dTexture.scratch.vec3_0;
    vec3.set(vec3_0, this.rotationCenter[0] + this.translation[0], this.rotationCenter[1] + this.translation[1], 0);
    mat4.fromTranslation(out, vec3_0);
    mat4.rotateZ(out, out, this.rotation);
    vec3.set(vec3_0, this.scalingCenter[0] - this.rotationCenter[0], this.scalingCenter[1] - this.rotationCenter[1], 0);
    mat4.translate(out, out, vec3_0);
    mat4.rotateZ(out, out, this.scalingRotation);
    vec3.set(vec3_0, this.scale[0], this.scale[1], 1);
    mat4.scale(out, out, vec3_0);
    mat4.rotateZ(out, out, -this.scalingRotation);
    vec3.set(vec3_0, -this.scalingCenter[0], -this.scalingCenter[1], 0);
    mat4.translate(out, out, vec3_0);
    return out;
  }

  /**
   * Reads the native repeat bits shifted down by one.
   *
   * @implemented
   * @returns {number} The repeat mode.
   * @carbon
   */
  GetTextureRepeatMode()
  {
    return (this._settings & (Tr2Sprite2dTextureSettings.S2D_TS_REPEAT_MIRROR | Tr2Sprite2dTextureSettings.S2D_TS_REPEAT_CLAMP)) >> 1;
  }

  /**
   * Sets the repeat bits from a repeat mode, keeping the other settings (Tr2Sprite2dTexture.cpp:234-239).
   *
   * Fix (Tr2Sprite2dTexture.cpp:234-239; Carbon known defect CE-460): Carbon ORs the mode in unshifted while
   * GetTextureRepeatMode shifts the bits down, so mode 1 (mirrored) sets FORCEOPAQUE and mode 2 (clamp) sets mirror; here
   * the mode is shifted up into the repeat bits, the inverse of the getter.
   *
   * @implemented
   * @param {number} value The repeat mode, as GetTextureRepeatMode answers it.
   * @carbon
   */
  SetTextureRepeatMode(value)
  {
    const rest = this._settings & ~(Tr2Sprite2dTextureSettings.S2D_TS_REPEAT_MIRROR | Tr2Sprite2dTextureSettings.S2D_TS_REPEAT_CLAMP);
    const repeat = Tr2Sprite2dTextureSettings.S2D_TS_REPEAT_MIRROR | Tr2Sprite2dTextureSettings.S2D_TS_REPEAT_CLAMP;
    this._settings = rest | ((value << 1) & repeat);
    this._SetDirty();
  }

  /**
   * Returns the native source-rectangle x value.
   *
   * @implemented
   * @returns {number} The source rectangle's x.
   * @carbon
   */
  GetSrcX()
  {
    return this._srcX;
  }

  /**
   * Updates the native source rectangle and invalidates texture listeners.
   *
   * @implemented
   * @param {number} value The source rectangle's x.
   * @carbon
   */
  SetSrcX(value)
  {
    this._srcX = value;
    this.CheckTextureWindow();
    this._SetDirty();
  }

  /**
   * Returns the native source-rectangle y value.
   *
   * @implemented
   * @returns {number} The source rectangle's y.
   * @carbon
   */
  GetSrcY()
  {
    return this._srcY;
  }

  /**
   * Updates the native source rectangle and invalidates texture listeners.
   *
   * @implemented
   * @param {number} value The source rectangle's y.
   * @carbon
   */
  SetSrcY(value)
  {
    this._srcY = value;
    this.CheckTextureWindow();
    this._SetDirty();
  }

  /**
   * Returns the native source-rectangle width value.
   *
   * @implemented
   * @returns {number} The source rectangle's width.
   * @carbon
   */
  GetSrcWidth()
  {
    return this._srcWidth;
  }

  /**
   * Updates the native source rectangle and invalidates texture listeners.
   *
   * @implemented
   * @param {number} value The source rectangle's width.
   * @carbon
   */
  SetSrcWidth(value)
  {
    this._srcWidth = value;
    this.CheckTextureWindow();
    this._SetDirty();
  }

  /**
   * Returns the native source-rectangle height value.
   *
   * @implemented
   * @returns {number} The source rectangle's height.
   * @carbon
   */
  GetSrcHeight()
  {
    return this._srcHeight;
  }

  /**
   * Updates the native source rectangle and invalidates texture listeners.
   *
   * @implemented
   * @param {number} value The source rectangle's height.
   * @carbon
   */
  SetSrcHeight(value)
  {
    this._srcHeight = value;
    this.CheckTextureWindow();
    this._SetDirty();
  }

  /**
   * Delegates native width to the atlas texture when present.
   *
   * @implemented
   * @returns {number} The atlas texture's width, or 0 without one.
   * @carbon
   */
  GetWidth()
  {
    return this._atlasTexture ? this._atlasTexture.GetWidth() : 0;
  }

  /**
   * Delegates native height to the atlas texture when present.
   *
   * @implemented
   * @returns {number} The atlas texture's height, or 0 without one.
   * @carbon
   */
  GetHeight()
  {
    return this._atlasTexture ? this._atlasTexture.GetHeight() : 0;
  }

  /**
   * Delegates native isloading to the atlas texture when present.
   *
   * @implemented
   * @returns {boolean} Whether the atlas texture is loading; false without one.
   * @carbon
   */
  IsLoading()
  {
    return this._atlasTexture ? this._atlasTexture.IsLoading() : false;
  }

  /**
   * Delegates native isgood to the atlas texture when present.
   *
   * @implemented
   * @returns {boolean} Whether the atlas texture is good; false without one.
   * @carbon
   */
  IsGood()
  {
    return this._atlasTexture ? this._atlasTexture.IsGood() : false;
  }

  /**
   * Reads the native tile-x bit.
   *
   * @implemented
   * @returns {boolean} Whether the texture tiles along x.
   * @carbon
   */
  GetTileX()
  {
    return (this._settings & Tr2Sprite2dTextureSettings.S2D_TS_TILE_X) !== 0;
  }

  /**
   * Changes only the tile-x bit and notifies listeners.
   *
   * @implemented
   * @param {boolean} value Whether the texture tiles along x.
   * @carbon
   */
  SetTileX(value)
  {
    if (value) this._settings |= Tr2Sprite2dTextureSettings.S2D_TS_TILE_X;
    else this._settings &= ~Tr2Sprite2dTextureSettings.S2D_TS_TILE_X;
    this._SetDirty();
  }

  /**
   * Reads the native tile-y bit.
   *
   * @implemented
   * @returns {boolean} Whether the texture tiles along y.
   * @carbon
   */
  GetTileY()
  {
    return (this._settings & Tr2Sprite2dTextureSettings.S2D_TS_TILE_Y) !== 0;
  }

  /**
   * Changes only the tile-y bit and notifies listeners.
   *
   * @implemented
   * @param {boolean} value Whether the texture tiles along y.
   * @carbon
   */
  SetTileY(value)
  {
    if (value) this._settings |= Tr2Sprite2dTextureSettings.S2D_TS_TILE_Y;
    else this._settings &= ~Tr2Sprite2dTextureSettings.S2D_TS_TILE_Y;
    this._SetDirty();
  }

  /**
   * Native Blue resPath property.
   *
   * @returns {string} The resource path.
   */
  @type.path
  get resPath()
  {
    return this.GetResPath();
  }

  /**
   * Delegates the native Blue resPath setter.
   *
   * @param {string} value The resource path.
   */
  set resPath(value)
  {
    this.SetResPath(value);
  }

  /**
   * Native Blue atlasTexture property.
   *
   * @returns {?object} The Tr2AtlasTexture, or null.
   */
  @type.rootRef("Tr2AtlasTexture")
  get atlasTexture()
  {
    return this.GetAtlasTexture();
  }

  /**
   * Delegates the native Blue atlasTexture setter.
   *
   * @param {?object} value The Tr2AtlasTexture, or null.
   */
  set atlasTexture(value)
  {
    this.SetAtlasTexture(value);
  }

  /**
   * Native Blue repeatMode property.
   *
   * @returns {number} The repeat mode.
   */
  @type.int32
  get repeatMode()
  {
    return this.GetTextureRepeatMode();
  }

  /**
   * Delegates the native Blue repeatMode setter.
   *
   * @param {number} value The repeat mode.
   */
  set repeatMode(value)
  {
    this.SetTextureRepeatMode(value);
  }

  /**
   * Native Blue srcX property.
   *
   * @returns {number} The source rectangle's x.
   */
  @type.float32
  get srcX()
  {
    return this.GetSrcX();
  }

  /**
   * Delegates the native Blue srcX setter.
   *
   * @param {number} value The source rectangle's x.
   */
  set srcX(value)
  {
    this.SetSrcX(value);
  }

  /**
   * Native Blue srcY property.
   *
   * @returns {number} The source rectangle's y.
   */
  @type.float32
  get srcY()
  {
    return this.GetSrcY();
  }

  /**
   * Delegates the native Blue srcY setter.
   *
   * @param {number} value The source rectangle's y.
   */
  set srcY(value)
  {
    this.SetSrcY(value);
  }

  /**
   * Native Blue srcWidth property.
   *
   * @returns {number} The source rectangle's width.
   */
  @type.float32
  get srcWidth()
  {
    return this.GetSrcWidth();
  }

  /**
   * Delegates the native Blue srcWidth setter.
   *
   * @param {number} value The source rectangle's width.
   */
  set srcWidth(value)
  {
    this.SetSrcWidth(value);
  }

  /**
   * Native Blue srcHeight property.
   *
   * @returns {number} The source rectangle's height.
   */
  @type.float32
  get srcHeight()
  {
    return this.GetSrcHeight();
  }

  /**
   * Delegates the native Blue srcHeight setter.
   *
   * @param {number} value The source rectangle's height.
   */
  set srcHeight(value)
  {
    this.SetSrcHeight(value);
  }

  /**
   * Native Blue tileX property.
   *
   * @returns {boolean} Whether the texture tiles along x.
   */
  @type.boolean
  get tileX()
  {
    return this.GetTileX();
  }

  /**
   * Delegates the native Blue tileX setter.
   *
   * @param {boolean} value Whether the texture tiles along x.
   */
  set tileX(value)
  {
    this.SetTileX(value);
  }

  /**
   * Native Blue tileY property.
   *
   * @returns {boolean} Whether the texture tiles along y.
   */
  @type.boolean
  get tileY()
  {
    return this.GetTileY();
  }

  /**
   * Delegates the native Blue tileY setter.
   *
   * @param {boolean} value Whether the texture tiles along y.
   */
  set tileY(value)
  {
    this.SetTileY(value);
  }

  static scratch = { vec3_0: vec3.create() };
}
