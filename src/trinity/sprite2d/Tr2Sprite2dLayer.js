// Source: trinity/trinity/Sprite2d/Tr2Sprite2dLayer.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dLayer.cpp
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dLayer_Blue.cpp
import { exposure as be } from "#be";
// Promoted to hand-maintained source 2026-10-12 from the generated property shell.
import { type } from "#schema";
import { vec4 } from "#math/vec4";
import { CCP_LOGERR } from "#logging";
import { PixelFormat, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { BitmapDimensions } from "#imageio";
import { Failed, Tr2TextureAL } from "#trinityal";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Tr2SpriteObjectBlendMode, Tr2SpriteObjectEffect } from "../generated/sprite2d/enums.js";
import { ITr2Sprite2dTextureNotifyTarget } from "./ITr2Sprite2dTextureNotifyTarget.js";
import { Tr2Sprite2dContainer } from "./Tr2Sprite2dContainer.js";
import { trinity } from "../CjsTrinity.js";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";

/**
 * Carbon's `(uint32_t)` cast of a float display extent (Tr2Sprite2dLayer.cpp:96, 119): truncation
 * toward zero, kept in 32 bits.
 *
 * @param {number} value Display width or height.
 * @returns {number} The unsigned 32-bit extent.
 */
function toUint32(value)
{
  return Math.trunc(value) >>> 0;
}

/**
 * Defines a sprite container layer with blend and effect state plus optional background clearing.
 *
 * Tr2Sprite2dLayer renders its children into its own render target, then draws that target into
 * the parent as one sprite with the layer's colour, effect and blend mode (Tr2Sprite2dLayer.h:16-62).
 * It is a Tr2Sprite2dContainer, a Tr2DeviceResource and an ITr2Sprite2dTextureNotifyTarget. JS
 * has one base class, so the device resource comes through the bag's `inherit`, and the layer
 * registers with `trinity` on use (IsGood in GatherSprites), as the other device resources do.
 */
@be.define({
  name: "Tr2Sprite2dLayer",
  // Tr2Sprite2dLayer.h:16-18: the C++ base list, in Carbon's order.
  inherit: [ Tr2Sprite2dContainer, Tr2DeviceResource, ITr2Sprite2dTextureNotifyTarget ],
  // Tr2Sprite2dLayer_Blue.cpp:10-57, in Carbon's order.
  members: [
    [ be.ATTR, "backgroundColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "clearBackground", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "blendMode", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2SpriteObjectBlendMode" ],
    [ be.ATTR_CHOOSER, "spriteEffect", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2SpriteObjectEffect" ],
    [ be.PROP, "textureSecondary" ],
    [ be.ATTR, "children", be.READ | be.PERSIST ]
  ],
  chainTo: Tr2Sprite2dContainer
})
export class Tr2Sprite2dLayer extends Tr2Sprite2dContainer
{

  /** m_backgroundColor (Color) [READWRITE, PERSIST, NOTIFY]: clear colour when `clearBackground` is set. */


  @type.color
  backgroundColor = vec4.fromValues(0, 0, 0, 0);

  /** m_color (Color) [READWRITE, PERSIST, NOTIFY]: tint of the layer sprite. */


  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /** m_clearBackground (bool) [READWRITE, PERSIST, NOTIFY]: whether the target is cleared before the children draw. */


  @type.boolean
  clearBackground = true;

  /**
   * m_blendMode (Tr2SpriteObjectBlendMode) [READWRITE, ENUM, NOTIFY]: how the layer blends with the background.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2Sprite2dLayer_Blue.cpp:31); chooser Tr2SpriteObjectBlendModeChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:17).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteObjectBlendMode")
  blendMode = Tr2SpriteObjectBlendMode.TR2_SBM_NONE;

  /**
   * m_spriteEffect (Tr2SpriteObjectEffect) [READWRITE, ENUM, NOTIFY]: Carbon's constructor sets TR2_SFX_COPY (Tr2Sprite2dLayer.cpp:16).
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2Sprite2dLayer_Blue.cpp:38); chooser Tr2SpriteObjectEffectChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:32).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteObjectEffect")
  spriteEffect = Tr2SpriteObjectEffect.TR2_SFX_COPY;

  /**
   * textureSecondary (MAP_PROPERTY GetTextureSecondary/SetTextureSecondary): secondary texture for the layer sprite.
   *
   * @returns {ITr2Sprite2dTexture|null} The secondary texture.
   */
  @type.rootRef("ITr2Sprite2dTexture")
  get textureSecondary()
  {
    return this._GetTextureSecondary();
  }

  /**
   * Replaces the secondary texture and its change subscription.
   * @param {ITr2Sprite2dTexture|null} value New secondary texture.
   */
  set textureSecondary(value)
  {
    this._SetTextureSecondary(value);
  }

  /**
   * children [READ, PERSIST]: Tr2Sprite2dLayer_Blue.cpp re-maps the inherited `m_children` with
   * PERSIST, where Tr2Sprite2dContainerBase exposes it READ only. The redeclaration keeps the
   * list the base constructor created and wired for notifications.
   */
  @type.list("ITr2SpriteObject")
  children = this.children;

  /**
   * Carbon m_renderTarget: the layer's render target, uncreated until gathered. @type {Tr2TextureAL}
   *
   * @carbon
   */
  _renderTarget = new Tr2TextureAL();

  /**
   * Carbon m_textureSecondary. @type {ITr2Sprite2dTexture|null}
   *
   * @carbon
   */
  _textureSecondary = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2Sprite2dLayer.h:16-18).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  static Tr2SpriteObjectBlendMode = Tr2SpriteObjectBlendMode;

  static Tr2SpriteObjectEffect = Tr2SpriteObjectEffect;

  /**
   * Carbon Tr2Sprite2dLayer::SetChildDirty (Tr2Sprite2dLayer.cpp:30-37).
   *
   * @implemented
   * @param {ITr2SpriteObject} _child The child that changed.
   * @returns {void}
   * @carbon
   */
  SetChildDirty(_child)
  {
    this.isDirty = true;
    if (this._parent) this._parent.SetChildDirty(this);
  }

  /**
   * Carbon Tr2Sprite2dLayer::GatherSprites (Tr2Sprite2dLayer.cpp:39-85). This replaces the
   * container's traversal: the scene's `StartLayer` redirects drawing into the layer's render
   * target with fresh transform and clip stacks, the children are re-gathered only when the
   * layer is dirty, and `EndLayer` draws the target into the parent at the layer's rectangle.
   *
   * The render context's `Clear` takes the JS options object; `{ clearColor: true }` is Carbon's
   * `CLEARFLAGS_TARGET` with depth and stencil 0 (cpp:64).
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer Scene gathering this layer.
   * @returns {void}
   * @carbon
   */
  GatherSprites(renderer)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (!this.display) return;

    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). A bare call: the
    // allocation below prepares the render target itself.
    this.IsGood();
    this._AllocateRenderTarget();
    if (!this._renderTarget.IsValid()) return;

    renderer.StartLayer(this._renderTarget);

    const oldOpacity = renderer.GetAccumulatedAlpha();
    renderer.SetAccumulatedAlpha(this.opacity * oldOpacity);

    if (this.isDirty)
    {
      if (this.clearBackground) renderContext.Clear({ clearColor: true, clearDepth: false, clearStencil: false, color: this.backgroundColor, depth: 0, stencil: 0 });

      for (let index = this.background.length - 1; index >= 0; index--) this.background[index].GatherSprites(renderer);
      for (let index = this.children.length - 1; index >= 0; index--) this.children[index].GatherSprites(renderer);

      this.isDirty = false;
    }

    renderer.SetColor(this.color);
    renderer.SetSpriteEffect(this.spriteEffect);
    renderer.SetBlendmode(this.blendMode);
    renderer.EndLayer(this.displayX, this.displayY, this.displayWidth, this.displayHeight, this._textureSecondary);

    renderer.SetAccumulatedAlpha(oldOpacity);
  }

  /**
   * Carbon Tr2Sprite2dLayer::OnPrepareResources (Tr2Sprite2dLayer.cpp:87-110): a B8G8R8A8
   * render target the size of the display rectangle, readable as a shader resource. Carbon's
   * memory statistic is not ported.
   *
   * Nothing prepares this during a build, as in Carbon (constructor, cpp:11-19): the target is
   * the size of the display rectangle, known only when the layer gathers its sprites, so
   * AllocateRenderTarget prepares it there (cpp:117-129).
   *
   * @implemented
   * @returns {boolean} Whether the render target exists.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._renderTarget.IsValid()) return true;

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const result = this._renderTarget.Create__GpuUsageCpuUsage(
      BitmapDimensions.create__WidthHeightMipCountFormat(toUint32(this.displayWidth), toUint32(this.displayHeight), 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM),
      Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.READ,
      renderContext);

    if (Failed(result))
    {
      CCP_LOGERR("Tr2Sprite2dLayer::AllocateRenderTarget failed to create a render target");
      return false;
    }

    return true;
  }

  /**
   * Carbon Tr2Sprite2dLayer::ReleaseResources (Tr2Sprite2dLayer.cpp:112-115).
   *
   * @implemented
   * @param {number} [_storage] Carbon's TriStorage; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(_storage)
  {
    this._FreeRenderTarget();
  }

  /**
   * Carbon Tr2Sprite2dLayer::AllocateRenderTarget (Tr2Sprite2dLayer.cpp:117-129): keeps a valid
   * target of the current display size, otherwise marks the layer dirty and recreates it.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _AllocateRenderTarget()
  {
    if (this._renderTarget.IsValid() && toUint32(this.displayWidth) === this._renderTarget.GetWidth() && toUint32(this.displayHeight) === this._renderTarget.GetHeight()) return;

    this.isDirty = true;

    this._FreeRenderTarget();

    this.PrepareResources();
  }

  /**
   * Carbon Tr2Sprite2dLayer::FreeRenderTarget (Tr2Sprite2dLayer.cpp:131-136).
   *
   * @adapted Carbon assigns an empty `Tr2TextureAL`, releasing its reference; JS has no
   *   reference counting, so the value is destroyed explicitly and replaced. The memory statistic
   *   is not ported.
   * @returns {void}
   * @carbon
   */
  _FreeRenderTarget()
  {
    this._renderTarget.Destroy();
    this._renderTarget = new Tr2TextureAL();
  }

  /**
   * Carbon Tr2Sprite2dLayer::GetVertexCount (Tr2Sprite2dLayer.cpp:138-142): asserts in debug
   * builds and returns 0.
   *
   * @implemented
   * @returns {number} 0.
   * @carbon
   */
  GetVertexCount()
  {
    return 0;
  }

  /**
   * Carbon Tr2Sprite2dLayer::SetTextureSecondary (Tr2Sprite2dLayer.cpp:144-159): moves the change
   * subscription and marks the layer dirty.
   *
   * @implemented
   * @param {ITr2Sprite2dTexture|null} t New secondary texture.
   * @returns {void}
   * @carbon
   */
  _SetTextureSecondary(t)
  {
    if (t !== this._textureSecondary)
    {
      if (this._textureSecondary) this._textureSecondary.UnregisterForChangeNotification(this);
      this._textureSecondary = t;
      if (this._textureSecondary) this._textureSecondary.RegisterForChangeNotification(this);
      this.SetDirty();
    }
  }

  /**
   * Carbon Tr2Sprite2dLayer::GetTextureSecondary (Tr2Sprite2dLayer.cpp:161-164).
   *
   * @implemented
   * @returns {ITr2Sprite2dTexture|null} The secondary texture.
   * @carbon
   */
  _GetTextureSecondary()
  {
    return this._textureSecondary;
  }

  /**
   * Carbon Tr2Sprite2dLayer::Sprite2dTextureChanged (Tr2Sprite2dLayer.cpp:166-169), the
   * ITr2Sprite2dTextureNotifyTarget callback.
   *
   * @implemented
   * @param {ITr2Sprite2dTexture} _p The texture that changed.
   * @returns {void}
   * @carbon
   */
  Sprite2dTextureChanged(_p)
  {
    this.SetDirty();
  }

  /**
   * Explicit owner teardown for Carbon's destructor (Tr2Sprite2dLayer.cpp:21-28) and
   * Tr2DeviceResource's (Tr2DeviceResource.cpp:15-18), which JS has no deterministic equivalent
   * of: frees the target, drops the texture subscription and unregisters from the device.
   *
   * Carbon: ~Tr2Sprite2dLayer (trinity/trinity/Sprite2d/Tr2Sprite2dLayer.cpp:21-28).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this._FreeRenderTarget();
    if (this._textureSecondary) this._textureSecondary.UnregisterForChangeNotification(this);
  }


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}
