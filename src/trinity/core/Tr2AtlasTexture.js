import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2AtlasTexture.h
// Source: trinity/trinity/Tr2AtlasTexture.cpp
// Source: trinity/trinity/Tr2AtlasTexture_Blue.cpp
// Hand-maintained port. Carbon's class is a BlueAsyncRes, an ICacheable and a
// Tr2DeviceResource (Tr2AtlasTexture.h:29-32), and so is this one.
import { BlueAsyncRes } from "../../blue/resman/BlueAsyncRes.js";
import { Tr2DeviceResource } from "./device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./device/deviceResourceState.js";
import { type } from "#schema";
import { blue, ICacheable, IBlueResource } from "#blue";
import * as CcpLog from "#logging";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2TextureAL, Tr2TextureSubresource, Failed } from "#trinityal";
import { Tr2RenderContext_GetMainThreadRenderContext } from "./context/Tr2RenderContext.js";
import { Tr2Renderer } from "./Tr2Renderer.js";
import { g_textureAtlasMan } from "./Tr2TextureAtlasMan.js";
import { CreateTextureFromBitmap, DescribeBitmap } from "./Tr2ImageIOHelpers.js";
import { HostBitmap, ImageIO, LoadParameters } from "#imageio";
import { PixelFormat } from "#consts/render-context";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";
import { vec4 } from "#math/vec4";

/**
 * A texture that usually lives in a texture atlas, as a window into the
 * atlas's shared AL texture. When the atlas is full it has its own AL texture
 * (an "outsider") and may be pulled into the atlas later.
 *
 * It inherits Tr2DeviceResource as Carbon's does, but nothing registers it with
 * TriDevice: BlueAsyncRes's IsGood and KeepAlive come first, and the device's are
 * not installed over them. A device reset therefore does not call
 * `ReleaseResources` on atlas textures.
 */
@be.define({
  notOwned: [
    "atlas"
  ],
  name: "Tr2AtlasTexture",
  // Tr2AtlasTexture.h:29-32: the C++ base list, in Carbon's order.
  inherit: [ BlueAsyncRes, ICacheable, Tr2DeviceResource ],
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.ICACHEABLE_METHODS ],
    [ be.METHOD, "LockBuffer" ],
    [ be.METHOD, "LockBufferAndMargin" ],
    [ be.METHOD, "UnlockBuffer", be.WRAP ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPath", be.READ ],
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "height", be.READ ],
    [ be.ATTR, "atlasWidth", be.READ ],
    [ be.ATTR, "atlasHeight", be.READ ],
    [ be.ATTR, "x", be.READ ],
    [ be.ATTR, "y", be.READ ],
    [ be.ATTR, "atlas", be.READ ],
    [ be.PROP, "isStandAlone" ],
    [ be.PROP, "textureRes" ]
  ],
  chainTo: BlueAsyncRes
})
export class Tr2AtlasTexture extends BlueAsyncRes
{

  /** Carbon: BLUE_REGISTER_RESOURCE_EXTENSION (trinity/trinity/Tr2AtlasTexture_Blue.cpp:17-22). */
  static extensions = ["ddsatlas", "sddatlas", "pngatlas", "jpgatlas", "jpegatlas", "ecsatlas"];

  /** Declared by Carbon, not routed here: no SDD or ECS image handler is implemented. */
  static unroutedExtensions = {
    sddatlas: "declared by Carbon, not routed here: no image handler",
    ecsatlas: "declared by Carbon, not routed here: no image handler"
  };

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_resPath (std::string) [READ] */
  @type.path
  resPath = "";

  /** m_width (unsigned int) [READ] */
  @type.uint32
  width = 0;

  /** m_height (unsigned int) [READ] */
  @type.uint32
  height = 0;

  /** m_textureWidth (unsigned int) [READ] */
  @type.uint32
  atlasWidth = 0;

  /** m_textureHeight (unsigned int) [READ] */
  @type.uint32
  atlasHeight = 0;

  /** m_x (unsigned int) [READ] */
  @type.uint32
  x = 0;

  /** m_y (unsigned int) [READ] */
  @type.uint32
  y = 0;

  /** m_textureAtlas (Tr2TextureAtlasPtr) [READ] */
  @type.object.ref("Tr2TextureAtlas")
  atlas = null;

  /**
   * Ours: this texture as a non-owning pointer. Carbon's atlas and its areas
   * hold raw `Tr2AtlasTexture*` that never keep the texture alive; JavaScript's
   * only non-owning reference is a `WeakRef`, and the atlas needs one identity
   * per texture to key its sets, so each texture carries its own.
   * @type {WeakRef<Tr2AtlasTexture>}
   */
  _selfRef = new WeakRef(this);

  /**
   * m_texture: own AL texture, used when stand-alone or outside the atlas.
   *
   * @carbon
   */
  _texture = new Tr2TextureAL();

  /**
   * m_textureRes (TriTextureResPtr), for dynamic textures.
   *
   * @carbon
   */
  _textureRes = null;

  /**
   * m_renderTarget (Tr2TextureAL*)
   *
   * @carbon
   */
  _renderTarget = null;

  /**
   * @type {import("./Tr2TextureAtlasArea.js").Tr2TextureAtlasArea|null} m_atlasArea
   * @carbon
   */
  _atlasArea = null;

  /**
   * @type {import("#imageio").HostBitmap|null} m_loadedBitmap, filled by _DoLoad and dropped by _DoPrepare.
   * @carbon
   */
  _loadedBitmap = null;

  /**
   * m_textureWindow
   *
   * @carbon
   */
  _textureWindow = vec4.create();

  /**
   * m_widthReciprocal
   *
   * @carbon
   */
  _widthReciprocal = 0;

  /**
   * m_heightReciprocal
   *
   * @carbon
   */
  _heightReciprocal = 0;

  /**
   * m_textureWidthReciprocal
   *
   * @carbon
   */
  _textureWidthReciprocal = 0;

  /**
   * m_textureHeightReciprocal
   *
   * @carbon
   */
  _textureHeightReciprocal = 0;

  /**
   * m_isStandAlone
   *
   * @carbon
   */
  _isStandAlone = false;

  /**
   * m_isLocked
   *
   * @carbon
   */
  _isLocked = false;

  /**
   * m_memoryUsage
   *
   * @carbon
   */
  _memoryUsage = 0;

  /**
   * @type {Set<{AtlasTextureChanged: Function}>} m_changeListeners
   * @carbon
   */
  _changeListeners = new Set();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2AtlasTexture.h:29-32).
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

  /**
   * A stand-alone atlas texture is a permanent outsider
   * (`Tr2AtlasTexture_Blue.cpp:167-174`).
   *
   * @returns {boolean} Whether it is stand-alone.
   */
  @type.boolean
  get isStandAlone()
  {
    return this.IsStandAlone();
  }

  /**
   * Sets stand-alone; ejects the texture from its atlas when true.
   *
   * @param {boolean} value Stand-alone.
   */
  set isStandAlone(value)
  {
    this.SetStandAlone(value);
  }

  /**
   * Sets a texture res directly, for dynamic textures
   * (`Tr2AtlasTexture_Blue.cpp:176-180`).
   *
   * @returns {object|null} The texture resource.
   */
  @type.rootRef("TriTextureRes")
  get textureRes()
  {
    return this.GetTextureRes();
  }

  /**
   * Sets the texture resource.
   *
   * @param {object} value The texture resource.
   */
  set textureRes(value)
  {
    this.SetTextureRes(value);
  }

  /**
   * Returns the AL texture to draw from: the atlas's when in the atlas, else
   * its own, else the texture resource's (`Tr2AtlasTexture.cpp:45-64`).
   *
   * @implemented
   * @returns {Tr2TextureAL|null} The texture, or null.
   * @carbon
   */
  GetTexture()
  {
    // are we part of an atlas? If so, go get the texture from that to guarantee pointer identity.
    if (this.atlas && this._atlasArea) return this.atlas.GetTexture();

    if (this._texture.IsValid()) return this._texture;

    // Renew the backing resource before using its GPU texture.
    if (this._textureRes && this._textureRes.IsGood()) return this._textureRes.GetTexture();

    return null;
  }

  /**
   * Returns the render target, if any (`Tr2AtlasTexture.cpp:73-76`).
   *
   * @implemented
   * @returns {Tr2TextureAL|null} The render target.
   * @carbon
   */
  GetRenderTarget()
  {
    return this._renderTarget;
  }

  /**
   * Attaches a render target and makes it the whole texture
   * (`Tr2AtlasTexture.cpp:78-97`).
   *
   * @implemented
   * @param {Tr2TextureAL|null} rt The render target.
   * @returns {void}
   * @carbon
   */
  SetRenderTarget(rt)
  {
    this._renderTarget = rt;
    this._isGood = true;
    this._isPrepared = true;
    if (this._renderTarget)
    {
      this.width = rt.GetWidth();
      this.atlasWidth = this.width;
      this.height = rt.GetHeight();
      this.atlasHeight = this.height;

      this._CalcReciprocals();

      this._textureWindow[0] = 0;
      this._textureWindow[1] = 0;
      this._textureWindow[2] = 1;
      this._textureWindow[3] = 1;
    }
  }

  /**
   * Copies the cached texture window `(u, v, du, dv)` (`Tr2AtlasTexture.cpp:99-102`).
   *
   * @implemented
   * @param {Float32Array|number[]} tw Receives the window.
   * @returns {void}
   * @carbon
   */
  GetTextureWindow(tw)
  {
    tw[0] = this._textureWindow[0];
    tw[1] = this._textureWindow[1];
    tw[2] = this._textureWindow[2];
    tw[3] = this._textureWindow[3];
  }

  /**
   * Caches the window of the whole texture (`Tr2AtlasTexture.cpp:104-107`).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _CalcTextureWindow()
  {
    this.CalcSubTextureWindow(this._textureWindow, 0, 0, 0, 0);
  }

  /**
   * Texture coordinates of a sub-rectangle; zero size means the whole texture
   * (`Tr2AtlasTexture.cpp:109-137`).
   *
   * @implemented
   * @param {Float32Array|number[]} tw Receives `(u, v, du, dv)`.
   * @param {number} rectX Left, in texture pixels.
   * @param {number} rectY Top, in texture pixels.
   * @param {number} rectWidth Width, or 0 for the texture width.
   * @param {number} rectHeight Height, or 0 for the texture height.
   * @returns {void}
   * @carbon
   */
  CalcSubTextureWindow(tw, rectX, rectY, rectWidth, rectHeight)
  {
    const tex = this.GetTexture();

    if (!tex)
    {
      tw[0] = 0;
      tw[1] = 0;
      tw[3] = 1;
      tw[2] = 1;
      return;
    }

    if (rectWidth === 0) rectWidth = this.width;

    if (rectHeight === 0) rectHeight = this.height;

    tw[0] = (this.x + rectX) * this._textureWidthReciprocal;
    tw[1] = (this.y + rectY) * this._textureHeightReciprocal;
    tw[2] = rectWidth * this._textureWidthReciprocal;
    tw[3] = rectHeight * this._textureHeightReciprocal;
  }

  /**
   * Removes the texture from its atlas and releases its resources
   * (`Tr2AtlasTexture.cpp:139-146`). Carbon runs the destructor right after;
   * that body is _Destructor.
   *
   * Carbon calls `OnShutdown` when the last reference goes. JavaScript has no
   * destructors, so the caller must call this explicitly; a texture that is
   * merely dropped is reclaimed by the atlas's `_ReclaimCollectedTextures`
   * (ours) at some later point instead.
   *
   * @adapted JavaScript has no destructors: the caller calls this explicitly, where Carbon runs it at the last release
   * @returns {void}
   * @carbon
   */
  OnShutdown()
  {
    if (this.atlas) this.atlas._RemoveFromAtlas(this);
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon: ~Tr2AtlasTexture (trinity/trinity/Tr2AtlasTexture.cpp:36-43): warns and unlocks a texture still locked.
   *
   * quirk, CE-147 (`Tr2AtlasTexture.cpp:36-43` after :139-146): after Shutdown the
   * area and own texture are gone, so `UnlockBuffer` finds no texture and returns
   * without unmapping. Reproduced; only the warning is effective.
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    if (this._isLocked)
    {
      CcpLog.CCP_LOGWARN("Tr2AtlasTexture locked upon destruction - unlock before destroying");
      this.UnlockBuffer();
    }
  }

  /**
   * Reloads the texture after a device reset (`Tr2AtlasTexture.cpp:148-157`)
   * through `BlueAsyncRes::Initialize`.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this.IsPrepared() || this.IsLoading()) return true;

    this.Initialize(this.path, this.ext);
    return true;
  }

  /**
   * Drops the own texture and the atlas area when the storage class matches
   * (`Tr2AtlasTexture.cpp:159-183`).
   *
   * Carbon deletes the area while the texture stays registered with the atlas.
   * The deleted area is marked by clearing its `tex`, so the atlas's GC
   * reclamation never frees it a second time. `CancelPendingLoad` is skipped:
   * no load can be pending until the load path is ported.
   *
   * @adapted omits Carbon's CancelPendingLoad call; JavaScript has no delete or value assignment: the dropped area is
   *   marked by clearing its tex, and the own texture is destroyed in place where Carbon assigns a fresh Tr2TextureAL;
   *   _isPrepared is cleared directly where Carbon calls SetPrepared( false )
   * @param {number} s A `TriStorageFlags` mask.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(s)
  {
    let texture = null;
    if (this.atlas && this._atlasArea) texture = this.atlas.GetTexture();
    else if (this._texture.IsValid()) texture = this._texture;

    if (texture && (texture.GetMemoryClass() & s))
    {
      // When managed memory is freed, both standalone textures and the
      // ones resident in an atlas are purged.
      this._texture.Destroy();

      if (this._atlasArea) this._atlasArea.tex = null;
      this._atlasArea = null;

      this._isPrepared = false;
    }
  }

  /**
   * Reads the image file into `_loadedBitmap`, converted to B8G8R8A8_UNORM (`Tr2AtlasTexture.cpp:185-205`). The
   * resource extensions are registered with the library's configuration, as Carbon's six
   * BLUE_REGISTER_RESOURCE_EXTENSION lines register them (`Tr2AtlasTexture_Blue.cpp:17-22`).
   *
   * @adapted the browser image read is asynchronous: the bitmap is read into a local and adopted only while this load
   *   is still the resource's current one, where Carbon reads into m_loadedBitmap directly.
   * @returns {Promise<number>} A `BlueAsyncRes.LoadingResult`.
   * @carbon
   */
  async _DoLoad()
  {
    if (!this._dataStream) return BlueAsyncRes.LoadingResult.LR_FAILED;

    const attempt = blue.resMan._GetResourceLoad(this);
    const bitmap = new HostBitmap();
    const result = await ImageIO.readImageAsync(this._dataStream.data, new LoadParameters(this.path), bitmap);
    blue.resMan._AssertResourceLoad(this, attempt);
    this._loadedBitmap = bitmap;

    if (result.IsOk())
    {
      this._loadedBitmap.ConvertFormat(PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
    }
    else
    {
      CcpLog.CCP_LOGWARN("Tr2AtlasTexture: failed to load '%S' - %s", this.path, result.GetErrorMessage());
    }
    return result.IsOk() ? BlueAsyncRes.LoadingResult.LR_SUCCESS : BlueAsyncRes.LoadingResult.LR_FAILED;
  }

  /**
   * Places the loaded bitmap in an atlas or a texture of its own (`Tr2AtlasTexture.cpp:207-268`).
   *
   * Bug (Tr2AtlasTexture.cpp:235, :241, Tr2ImageIOHelpers.cpp:124; Carbon known defect CE-448): Create2DTexture adds
   * the mip sizes to the memory usage it is given and never sets it, so an outsider reports the atlas estimate plus
   * its own size, and each reload adds again.
   *
   * @adapted JavaScript has no value assignment: the own texture is destroyed in place where Carbon assigns an empty
   *   Tr2TextureAL, and CreateTextureFromBitmap answers a new texture where Create2DTexture fills m_texture; a bitmap
   *   with a missing mip adds no memory usage, where Carbon adds the mips before it.
   * @returns {boolean} Whether the bitmap was placed in the atlas or given a texture of its own.
   * @carbon
   */
  _DoPrepare()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2AtlasTexture::DoPrepare");
    try
    {
      if (this.atlas)
      {
        // In case we're reloading
        this.atlas._RemoveFromAtlas(this);
      }
      // Allow loading to a specific atlas by setting this before DoLoad
      if (!this.atlas)
      {
        this.atlas = g_textureAtlasMan.FindAtlas(this._loadedBitmap.GetFormat());
      }

      this._texture.Destroy();

      if (!Tr2Renderer.IsResourceCreationAllowed())
      {
        return false;
      }

      let isOK = false;
      if (this.atlas && !this._isStandAlone)
      {
        isOK = this.atlas._DoPrepare(this);

        // Estimate memory usage based on 32-bit textures (the average case for atlas textures)
        this._memoryUsage = this.width * this.height * 4;
      }

      if (!isOK)
      {
        const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
        const described = DescribeBitmap(this._loadedBitmap);
        if (described !== null) this._memoryUsage += described.memoryUse;
        const texture = CreateTextureFromBitmap(this._loadedBitmap, renderContext);
        if (texture)
        {
          this._texture = texture;
          this.x = 0;
          this.y = 0;
          this.width = this._loadedBitmap.GetWidth();
          this.height = this._loadedBitmap.GetHeight();
          this.atlasWidth = this.width;
          this.atlasHeight = this.height;

          isOK = true;

          if (this.atlas)
          {
            // An appropriate texture atlas was found but it didn't have space.
            // Register with it, and it may pull the texture in at some point.
            this.atlas._RegisterOutsider(this);
          }
        }
      }

      this._FinalizePrepare();

      this._SetGood(isOK);

      this._loadedBitmap = null;

      return isOK;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * BlueAsyncRes's shutdown hook, which Carbon's `OnShutdown` overrides
   * (Tr2AtlasTexture.h:81).
   *
   * BlueAsyncRes.Shutdown calls the protected hook; Carbon's override is public, so `OnShutdown` keeps its name and this forwards to it.
   *
   * @returns {void}
   */
  _OnShutdown()
  {
    this.OnShutdown();
  }

  /**
   * Returns the left offset in the AL texture (`Tr2AtlasTexture.cpp:270-273`).
   *
   * @implemented
   * @returns {number} X.
   * @carbon
   */
  GetX()
  {
    return this.x;
  }

  /**
   * Returns the top offset in the AL texture (`Tr2AtlasTexture.cpp:275-278`).
   *
   * @implemented
   * @returns {number} Y.
   * @carbon
   */
  GetY()
  {
    return this.y;
  }

  /**
   * Returns the width (`Tr2AtlasTexture.cpp:280-283`).
   *
   * @implemented
   * @returns {number} Width.
   * @carbon
   */
  GetWidth()
  {
    return this.width;
  }

  /**
   * Returns `1 / width` (`Tr2AtlasTexture.cpp:285-288`).
   *
   * @implemented
   * @returns {number} The reciprocal.
   * @carbon
   */
  GetWidthReciprocal()
  {
    return this._widthReciprocal;
  }

  /**
   * Returns the height (`Tr2AtlasTexture.cpp:290-293`).
   *
   * @implemented
   * @returns {number} Height.
   * @carbon
   */
  GetHeight()
  {
    return this.height;
  }

  /**
   * Returns `1 / height` (`Tr2AtlasTexture.cpp:295-298`).
   *
   * @implemented
   * @returns {number} The reciprocal.
   * @carbon
   */
  GetHeightReciprocal()
  {
    return this._heightReciprocal;
  }

  /**
   * Returns the width of the AL texture this lives in (`Tr2AtlasTexture.cpp:300-303`).
   *
   * @implemented
   * @returns {number} Width.
   * @carbon
   */
  GetTextureWidth()
  {
    return this.atlasWidth;
  }

  /**
   * Returns the height of the AL texture this lives in (`Tr2AtlasTexture.cpp:305-308`).
   *
   * @implemented
   * @returns {number} Height.
   * @carbon
   */
  GetTextureHeight()
  {
    return this.atlasHeight;
  }

  /**
   * Maps this texture's rectangle for writing (`Tr2AtlasTexture.cpp:310-351`).
   *
   * Carbon returns a bool and writes the pointer and pitch through reference
   * parameters; JS has none, so the AL mapping record is returned on success
   * and null on failure.
   *
   * @adapted JavaScript has no reference parameters: returns the mapping or null, where Carbon returns a bool
   * @returns {{result: number, data: Uint8Array, pitch: number}|null} The mapping, or null.
   */
  LockBuffer()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    let texture = null;
    if (this.atlas && this._atlasArea) texture = this.atlas.GetTexture();
    else if (this._texture.IsValid()) texture = this._texture;

    if (!texture || !texture.IsValid()) return null;

    if (this._isLocked)
    {
      CcpLog.CCP_LOGERR("Tr2AtlasTexture::LockBuffer failed - texture is already locked");
      return null;
    }

    const region = Tr2TextureSubresource.create__MipLevel(0).SetRect(this.x, this.y, this.x + this.width, this.y + this.height);
    const mapping = texture.MapForWriting(region, renderContext);

    if (Failed(mapping.result))
    {
      CcpLog.CCP_LOGERR("Tr2AtlasTexture::LockBuffer failed - another atlas texture may be locked already (HR: %08lx)", mapping.result);
      return null;
    }

    this._isLocked = true;

    return mapping;
  }

  /**
   * Maps this texture's rectangle including the atlas margin
   * (`Tr2AtlasTexture.cpp:353-390`). Outside an atlas the margin is 0 and this
   * is `LockBuffer`. Returns the mapping with `margin` added, or null; JS has
   * no reference parameters.
   *
   * @adapted JavaScript has no reference parameters: returns the mapping with its margin, or null
   * @returns {{result: number, data: Uint8Array, pitch: number, margin: number}|null} The mapping, or null.
   */
  LockBufferAndMargin()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    let texture = null;
    if (this.atlas && this._atlasArea) texture = this.atlas.GetTexture();
    else if (this._texture.IsValid()) texture = this._texture;

    if (!this.atlas || !this._atlasArea || this._isLocked || !texture || !texture.IsValid())
    {
      const mapping = this.LockBuffer();
      return mapping ? { result: mapping.result, data: mapping.data, pitch: mapping.pitch, margin: 0 } : null;
    }

    const margin = this.atlas.GetMargin();
    const region = Tr2TextureSubresource.create__MipLevel(0).SetRect(this.x - margin, this.y - margin, this.x + this.width + margin, this.y + this.height + margin);
    const mapping = texture.MapForWriting(region, renderContext);

    if (Failed(mapping.result))
    {
      CcpLog.CCP_LOGERR("Tr2AtlasTexture::LockBufferAndMargin failed - another atlas texture may be locked already (HR: %08lx)", mapping.result);
      return null;
    }

    this._isLocked = true;

    return { result: mapping.result, data: mapping.data, pitch: mapping.pitch, margin };
  }

  /**
   * Unmaps a rectangle mapped by `LockBuffer`, marks the texture good and
   * notifies listeners (`Tr2AtlasTexture.cpp:392-423`).
   *
   * @implemented
   * @returns {void}
   */
  UnlockBuffer()
  {
    if (!this._isLocked)
    {
      CcpLog.CCP_LOGWARN("Tr2AtlasTexture::UnlockBuffer failed - texture is not locked");
      return;
    }

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    let texture = null;
    if (this.atlas && this._atlasArea) texture = this.atlas.GetTexture();
    else if (this._texture.IsValid()) texture = this._texture;

    if (!texture) return;

    texture.UnmapForWriting(renderContext);

    this._isLocked = false;
    this._isGood = true;

    this._NotifyListenersOfChange();
  }

  /**
   * Whether `GetMemoryUsage` is meaningful (`Tr2AtlasTexture.cpp:425-428`).
   *
   * @implemented
   * @returns {boolean} True unless loading.
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Estimated memory use in bytes (`Tr2AtlasTexture.cpp:430-433`).
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._memoryUsage;
  }

  /**
   * Updates the non-zero reciprocals (`Tr2AtlasTexture.cpp:435-453`). Carbon
   * stores them as float.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _CalcReciprocals()
  {
    if (this.width) this._widthReciprocal = Math.fround(1 / this.width);
    if (this.height) this._heightReciprocal = Math.fround(1 / this.height);
    if (this.atlasWidth) this._textureWidthReciprocal = Math.fround(1 / this.atlasWidth);
    if (this.atlasHeight) this._textureHeightReciprocal = Math.fround(1 / this.atlasHeight);
  }

  /**
   * Recomputes reciprocals and window, then notifies (`Tr2AtlasTexture.cpp:455-461`).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _FinalizePrepare()
  {
    this._CalcReciprocals();
    this._CalcTextureWindow();

    this._NotifyListenersOfChange();
  }

  /**
   * Adds a change listener (`Tr2AtlasTexture.cpp:463-466`).
   *
   * @implemented
   * @param {{AtlasTextureChanged: Function}} p The listener.
   * @returns {void}
   * @carbon
   */
  RegisterForChangeNotification(p)
  {
    this._changeListeners.add(p);
  }

  /**
   * Removes a change listener (`Tr2AtlasTexture.cpp:468-471`).
   *
   * @implemented
   * @param {{AtlasTextureChanged: Function}} p The listener.
   * @returns {void}
   * @carbon
   */
  UnregisterForChangeNotification(p)
  {
    this._changeListeners.delete(p);
  }

  /**
   * Makes the texture a permanent outsider, ejecting it from its atlas
   * (`Tr2AtlasTexture.cpp:473-484`).
   *
   * @implemented
   * @param {boolean} b Stand-alone.
   * @returns {void}
   * @carbon
   */
  SetStandAlone(b)
  {
    this._isStandAlone = b;

    if (this._isStandAlone)
    {
      if (this.atlas) this.atlas.EjectTexture(this);
    }
  }

  /**
   * Whether the texture is a permanent outsider (`Tr2AtlasTexture.cpp:486-489`).
   *
   * @implemented
   * @returns {boolean} Stand-alone.
   * @carbon
   */
  IsStandAlone()
  {
    return this._isStandAlone;
  }

  /**
   * Calls every listener's `AtlasTextureChanged` (`Tr2AtlasTexture.cpp:491-497`).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _NotifyListenersOfChange()
  {
    for (const target of this._changeListeners) target.AtlasTextureChanged(this);
  }

  /**
   * Chooses the atlas to load into, once (`Tr2AtlasTexture.cpp:499-506`).
   *
   * @implemented
   * @param {import("./Tr2TextureAtlas.js").Tr2TextureAtlas} atlas The atlas.
   * @returns {void}
   * @carbon
   */
  SetTargetAtlasBeforeLoad(atlas)
  {
    if (this.atlas) return;
    this.atlas = atlas;
  }

  /**
   * Uses a texture resource directly, for dynamic textures
   * (`Tr2AtlasTexture.cpp:508-525`).
   *
   * @implemented
   * @param {object} p A `TriTextureRes`.
   * @returns {void}
   * @carbon
   */
  SetTextureRes(p)
  {
    this._textureRes = p;
    this._isPrepared = true;
    this._isGood = true;

    this.x = 0;
    this.y = 0;
    this.width = this._textureRes.GetWidth();
    this.atlasWidth = this.width;
    this.height = this._textureRes.GetHeight();
    this.atlasHeight = this.height;

    this._CalcReciprocals();
    this._CalcTextureWindow();
  }

  /**
   * Returns the texture resource (`Tr2AtlasTexture.cpp:527-530`).
   *
   * @implemented
   * @returns {object|null} The texture resource.
   * @carbon
   */
  GetTextureRes()
  {
    return this._textureRes;
  }

  /**
   * Reports atlas readiness and renews a dynamic backing resource.
   *
   * @adapted Dynamic resources must remain alive while their atlas wrapper is used.
   * @param {object} [owner] Registered owner using derived resource data, as BlueAsyncRes.IsGood takes.
   * @returns {boolean} Whether the texture holds valid pixels.
   */
  IsGood(owner)
  {
    const resourceGood = this._textureRes ? this._textureRes.IsGood() : true;
    return BlueAsyncRes.prototype.IsGood.call(this, owner) && resourceGood;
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
}
