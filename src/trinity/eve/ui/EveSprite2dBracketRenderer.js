import * as CcpLog from "#logging";
import { TriDevice } from "../../core/device/TriDevice.js";
import { exposure as be } from "#be";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { vec4 } from "#math/vec4";
// Source: trinity/trinity/EveSprite2dBracketRenderer.h
// Source: trinity/trinity/EveSprite2dBracketRenderer.cpp
// Source: trinity/trinity/EveSprite2dBracketRenderer_Blue.cpp
// Derives from Carbon's Tr2SpriteObject to inherit its Sprite2D contract.
import { type } from "#schema";
import { Tr2BufferAL, Tr2BufferDescriptionAL, Failed } from "#trinityal";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2SpriteObjectBlendMode, Tr2SpriteObjectEffect, Tr2SpriteTarget, Tr2Sprite2dTextureSettings } from "../../generated/sprite2d/enums.js";
import { Tr2SpriteObject } from "../../sprite2d/Tr2SpriteObject.js";
import { BlueList } from "#blue";
import { EveSprite2dBracket } from "./EveSprite2dBracket.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


/**
 * Binds a bracket collection and icon atlas for rendering EVE UI markers in a
 * Sprite2D scene: Carbon EveSprite2dBracketRenderer
 * (EveSprite2dBracketRenderer.h:15), a Tr2SpriteObject and a Tr2DeviceResource.
 */
@be.define({
  notOwned: [
    "iconAtlas"
  ],
  name: "EveSprite2dBracketRenderer",
  // EveSprite2dBracketRenderer.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ Tr2SpriteObject, Tr2DeviceResource ],
  // EveSprite2dBracketRenderer_Blue.cpp:11-26, in Carbon's order.
  members: [
    [ be.ATTR, "brackets", be.READ ],
    [ be.ATTR, "iconAtlas", be.READWRITE ]
  ],
  chainTo: Tr2SpriteObject
})
export class EveSprite2dBracketRenderer extends Tr2SpriteObject
{
  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSprite2dBracketRenderer.h:15-16).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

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
   * Carbon's constructor (cpp:9-13).
   *
   * Infrastructure, one per scene: on Carbon's registry from here to `Destruct`, as the
   * Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13), and never
   * swept.
   */
  constructor()
  {
    super();
    TriDevice.RegisterResource(this);
  }

  /**
   * Carbon's destructor: the buffer members release with it, then the
   * Tr2DeviceResource base unregisters (Tr2DeviceResource.cpp:15-18).
   *
   * Ours: JavaScript has no destructor, so the owner calls this when it drops
   * the renderer. No owner in this package does: bracket renderers are made
   * and dropped by the client, so a dropped one stays registered until its
   * owner calls this.
   *
   * Carbon: ~EveSprite2dBracketRenderer, implicit: m_vertexBuffer, m_indexBuffer (trinity/trinity/EveSprite2dBracketRenderer.h:44-45).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources(0);
  }

  /** m_iconAtlas (Tr2AtlasTexturePtr) [READWRITE] */
  @type.object.ref("Tr2AtlasTexture")
  iconAtlas = null;

  /** m_brackets (PEveSprite2dBracketVector) [READ] */
  @type.list("EveSprite2dBracket")
  brackets = new BlueList();

  /**
   * Carbon submits its own buffers directly rather than joining sprite vertices.
   *
   * @implemented
   * @carbon
   * @returns {number} Always 0.
   */
  GetVertexCount()
  {
    return 0;
  }

  /** @carbon */
  _vertexBuffer = new Tr2BufferAL();
  /** @carbon */
  _indexBuffer = new Tr2BufferAL();
  /** @carbon */
  _bracketCountInBuffers = 0;
  /** Scratch: an icon's texture window, u, v, du and dv. */
  _textureWindow = vec4.create();

  /**
   * Native atlas batch. DataView replaces writes through C++ vertex pointers.
   * Resource release is explicit until Tr2DeviceResource registration is ported.
   *
   * @adapted no raw pointers: vertices and indices are written through a DataView over the mapped bytes; every vertex
   *   is zeroed and its constant fields and clip rectangle written each frame, where Carbon writes them only when the
   *   buffers are rebuilt (CE-131) and leaves the other fields unwritten; with no visible bracket it returns before
   *   SetTexture and RenderTriangleVerts, which Carbon calls with zero counts; fixes CE-425: past 16384 brackets the
   *   rest are left out, where Carbon's unsigned short indices wrap; fixes CE-456: an icon from another atlas is left
   *   out, where Carbon draws it with the first atlas.
   * @carbon
   * @param {Tr2Sprite2dScene} renderer Supplies the parent translation and clip rectangle and receives the batch.
   */
  GatherSprites(renderer)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSprite2dBracketRenderer::GatherSprites");
    try
    {
      if (!this.display || !this.brackets.length) return;

      // Fix (EveSprite2dBracketRenderer.cpp:97-103; Carbon known defect CE-425): Carbon's indices are unsigned short, so
      // past 16384 brackets they wrap onto earlier brackets' vertices; ours sizes the batch for the first 16384 brackets
      // and leaves the rest out.
      const count = Math.min(this.brackets.length, 16384);

      const context = Tr2RenderContext_GetMainThreadRenderContext();
      let mapping;
      if (this._bracketCountInBuffers !== count)
      {
        const usage = Tr2CpuUsage.READ | Tr2CpuUsage.WRITE;
        if (Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(88, count * 4, Tr2GpuUsage.VERTEX_BUFFER, usage), null, context)))
        {
          CcpLog.CCP_LOGERR("%s failed to create vertex buffer", "EveSprite2dBracketRenderer::GatherSprites");
          return;
        }
        if (Failed(this._indexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(2, count * 6, Tr2GpuUsage.INDEX_BUFFER, usage), null, context)))
        {
          CcpLog.CCP_LOGERR("%s failed to create index buffer", "EveSprite2dBracketRenderer::GatherSprites");
          return;
        }

        // Bug (EveSprite2dBracketRenderer.cpp:60-77; Carbon known defect CE-436): the count is stored before either
        // buffer is mapped, so after a failed map later frames take the buffers as filled; a failed index map returns
        // with the vertex buffer still mapped.
        this._bracketCountInBuffers = count;
        mapping = this._vertexBuffer.MapForWriting(context);
        if (Failed(mapping.result))
        {
          CcpLog.CCP_LOGERR("%s failed to lock vertex buffer (%d)", "EveSprite2dBracketRenderer::GatherSprites", mapping.result);
          return;
        }
        const indexMapping = this._indexBuffer.MapForWriting(context);
        if (Failed(indexMapping.result))
        {
          CcpLog.CCP_LOGERR("%s failed to lock index buffer (%d)", "EveSprite2dBracketRenderer::GatherSprites", indexMapping.result);
          return;
        }

        try
        {
          const indices = new DataView(indexMapping.data.buffer, indexMapping.data.byteOffset, indexMapping.data.byteLength);
          for (let i = 0; i < count; i++)
          {
            const base = i * 4, offset = i * 12;
            indices.setUint16(offset, base, true);
            indices.setUint16(offset + 2, base + 1, true);
            indices.setUint16(offset + 4, base + 3, true);
            indices.setUint16(offset + 6, base + 3, true);
            indices.setUint16(offset + 8, base + 1, true);
            indices.setUint16(offset + 10, base + 2, true);
          }
        }
        finally
        {
          this._indexBuffer.UnmapForWriting(context);
        }
      }
      else
      {
        mapping = this._vertexBuffer.MapForWriting(context);
        if (Failed(mapping.result))
        {
          CcpLog.CCP_LOGERR("%s failed to lock vertex buffer", "EveSprite2dBracketRenderer::GatherSprites");
          return;
        }
      }

      let visible = 0;
      this.iconAtlas = null;
      {
        const data = new DataView(mapping.data.buffer, mapping.data.byteOffset, mapping.data.byteLength);
        const parent = renderer.GetTranslation(), clip = renderer.GetClipRectangle();
        const xBase = parent[0] + this.displayX, yBase = parent[1] + this.displayY;
        for (let j = 0; j < this.brackets.length; j++)
        {
          const bracket = this.brackets[j];
          // Fix (cpp:97-103; Carbon known defect CE-425): the buffers hold the first 16384 brackets.
          if (visible === count) break;
          if (!bracket.IsDisplay()) continue;

          // Carbon only asserts that a displayed bracket has an icon (cpp:137).
          const icon = bracket.GetIcon();
          if (icon.IsLoading()) continue;

          this.iconAtlas ??= icon;
          // Fix (EveSprite2dBracketRenderer.cpp:152; Carbon known defect CE-456): Carbon only asserts that every icon
          // comes from the first icon's atlas, and draws one from another atlas with the first atlas's texture; ours
          // leaves that icon out.
          if (icon.GetTexture() !== this.iconAtlas.GetTexture()) continue;

          icon.GetTextureWindow(this._textureWindow);
          const [u, v, du, dv] = this._textureWindow;
          const color = bracket.GetColor(), position = bracket.translation;
          const x = xBase + position[0], y = yBase + position[1];
          for (let corner = 0; corner < 4; corner++)
          {
            const right = corner === 1 || corner === 2, bottom = corner >= 2;
            const offset = (visible * 4 + corner) * 88;
            // Native default vertex fields, including unused UVs and outline data.
            // Carbon defect fixed, CE-131 (EveSprite2dBracketRenderer.cpp:56-107, 111):
            // Carbon writes the constant fields and the
            // clip rectangle only when the buffers are rebuilt for a new bracket count,
            // so a changed clip waits for the count to change. This port rewrites them
            // every frame.
            mapping.data.fill(0, offset, offset + 88);
            data.setFloat32(offset, x + (right ? icon.GetWidth() : 0), true);
            data.setFloat32(offset + 4, y + (bottom ? icon.GetHeight() : 0), true);
            for (let c = 0; c < 4; c++) data.setFloat32(offset + 12 + c * 4, color[c], true);
            data.setFloat32(offset + 28, u + (right ? du : 0), true);
            data.setFloat32(offset + 32, v + (bottom ? dv : 0), true);
            data.setFloat32(offset + 44, clip.left, true);
            data.setFloat32(offset + 48, clip.top, true);
            data.setFloat32(offset + 52, clip.right, true);
            data.setFloat32(offset + 56, clip.bottom, true);
            data.setFloat32(offset + 60, 1, true);
            data.setUint8(offset + 65, Tr2SpriteObjectBlendMode.TR2_SBM_BLEND | (Tr2SpriteTarget.COLOR << 3));
            data.setUint8(offset + 66, Tr2SpriteObjectEffect.TR2_SFX_COPY);
          }
          visible++;
        }
      }
      this._vertexBuffer.UnmapForWriting(context);

      if (!visible) return;

      // Carbon (EveSprite2dBracketRenderer.cpp:198-199). The buffer overload's stale
      // start index and texture binding are CE-123 and CE-124, at the scene.
      renderer.SetTexture(0, this.iconAtlas, Tr2Sprite2dTextureSettings.S2D_TS_NONE);
      renderer.RenderTriangleVerts__Tr2BufferAL(this._vertexBuffer, visible * 4, this._indexBuffer, visible * 6);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Native device-resource release; callers also use this for explicit teardown.
   *
   * @implemented
   * @carbon
   * @param {number} _storage The TriStorageFlags; unused.
   */
  ReleaseResources(_storage)
  {
    this._vertexBuffer.Destroy();
    this._indexBuffer.Destroy();
    this._bracketCountInBuffers = 0;
  }

  /**
   * Native resource preparation requires no additional work.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon's bracket renderer is deliberately not point-pickable.
   *
   * @implemented
   * @carbon
   * @param {number} _x The pick x; unused.
   * @param {number} _y The pick y; unused.
   * @param {Tr2Sprite2dScene} _renderer The sprite renderer; unused.
   * @returns {null} Always null.
   */
  PickPoint(_x, _y, _renderer)
  {
    return null;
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
