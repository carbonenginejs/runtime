import { TriDevice } from "../device/TriDevice.js";
// Source: trinity/trinity/Tr2ImpostorManager.h
// Source: trinity/trinity/Tr2ImpostorManager.cpp
// Source: trinity/trinity/Tr2ImpostorManager_Blue.cpp
import { exposure as be } from "#be";
// Hand-maintained after promotion from generated intake.
import { type } from "#schema";
import { IInitialize, INotify } from "#blue";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { fromHalfFloat } from "#math/num";
import { TriBatchType, TR2SHADERMODEL } from "#consts/graphics";
import { PixelFormat, DepthStencilFormat } from "#consts/render-context";
import { Tr2RenderTarget } from "../device/Tr2RenderTarget.js";
import { Tr2DepthStencil } from "../device/Tr2DepthStencil.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2VertexDefinition } from "../vertex/Tr2VertexDefinition/index.js";
import { Tr2QuadRenderer } from "../Tr2QuadRenderer/index.js";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { Tr2TextureAL } from "../../../trinityal/Tr2TextureAL/index.js";
import { Tr2TextureSubresource } from "../../../trinityal/Tr2HalHelperStructures/Tr2TextureSubresource.js";
import { ImpostorAtlas } from "./ImpostorAtlas.js";
import { Impostor } from "./Impostor.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";

const emptyTexture = new Tr2TextureAL();
const vec4_0 = vec4.create(), vec4_1 = vec4.create();
const uint8_0 = new Uint8Array(36); // alloc: reusable native ImposterVertex staging bytes
const dataView_0 = new DataView(uint8_0.buffer);

/** Copies the two native vector members without retaining caller storage. */
function copyHash(out, value)
{
  vec3.copy(out.viewDir, value.viewDir);
  vec3.copy(out.upDir, value.upDir);
}

/** Carries an impostor atlas, tile dimensions, capture effect, and per-frame update budget. */
@be.define({
  name: "Tr2ImpostorManager",
  // Tr2ImpostorManager.h:60-61: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, Tr2DeviceResource ],
  // Tr2ImpostorManager_Blue.cpp:11-26, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "width", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "height", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "itemWidth", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "itemHeight", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "maxUpdates", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "atlas", be.READ ],
    [ be.ATTR, "effect", be.READ ],
    [ be.PROP_RO, "count" ]
  ]
})
export class Tr2ImpostorManager extends IInitialize
{
  /** m_height (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  height = 1024;

  /** m_width (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  width = 1024;

  /** m_rt (Tr2RenderTargetPtr) [READ] */
  @type.object.ref("Tr2RenderTarget")
  atlas = null;

  /** m_itemHeight (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  itemHeight = 32;

  /** m_itemWidth (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  itemWidth = 32;

  /** m_effect (Tr2EffectPtr) [READ] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_maxUpdates (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  maxUpdates = 16;

  /**
   * Native READ projection of the live impostor table.
   *
   * @returns {number} The number of registered impostors.
   */
  @type.uint32
  get count()
  {
    return this.GetImpostorCount();
  }

  /** @carbon */
  _itemRt = new Tr2RenderTarget();
  /** @carbon */
  _ds = new Tr2DepthStencil();
  /** @carbon */
  _atlas = new ImpostorAtlas();
  /** @carbon */
  _objects = new Map();
  /** @carbon */
  _renderQueue = [];
  /** @carbon */
  _atlasDirty = true;
  /** @carbon */
  _effectKey = null;
  /** Tr2QuadRenderer::Instance(), cached at preparation. */
  _quadRenderer = null;
  /** The ImposterItemSize variable's value, from m_itemWidth and m_itemHeight. */
  _itemSize = vec4.create();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2ImpostorManager.h:60-61).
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
   * Creates native wrapper/effect owners and registers the quad declaration.
   * A Symbol replaces the native pointer/hash key, preserving per-manager
   * identity. Resource acquisition uses the installed host through Tr2Effect.
   */
  constructor()
  {
    super();
    this.atlas = new Tr2RenderTarget();
    // The manager is never purged and frees its targets itself. The atlas keeps tiles drawn once per impostor, so
    // the idle sweep must not release it under the manager; the two capture targets follow the same owner.
    this.atlas._neverPurge = true;
    this._itemRt._neverPurge = true;
    this._ds._neverPurge = true;
    this.effect = new Tr2Effect();
    const store = Tr2VariableStore.globalStore();
    store.RegisterVariableInternal("ImposterAtlasMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.atlas);
    store.RegisterVariableInternal("ImposterItemSize", TriVariableContentType.TRIVARIABLE_FLOAT4, this._itemSize);
    this.effect.SetEffectPathName("res:/graphics/effect/managed/space/system/impostor.fx");
    this._effectKey = Symbol("Tr2ImpostorManager");
    this._quadRenderer = Tr2QuadRenderer.Instance();
    if (!Tr2ImpostorManager._definition)
    {
      const definition = new Tr2VertexDefinition();
      definition.Add("FLOAT32_1", "TEXCOORD", 5);
      definition.Add("FLOAT32_4", "POSITION", 0, 1, 1);
      definition.Add("FLOAT32_4", "TEXCOORD", 1, 1, 1);
      definition.Add("FLOAT16_2", "TEXCOORD", 0, 1, 1);
      Tr2ImpostorManager._definition = definition;
    }
    this._quadRenderer.RegisterEffect(this._effectKey, TriBatchType.TRIBATCHTYPE_OPAQUE, 36, 1, Tr2ImpostorManager._definition, this.effect);
    TriDevice.RegisterResource(this);
  }

  /**
   * Native initialization resets slots and prepares resources; creation failures remain on the wrappers.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.Reset();
    this.PrepareResources();
    return true;
  }

  /**
   * Every native member notification performs one complete initialization.
   *
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember()
  {
    this.Initialize();
    return true;
  }

  /**
   * Native ReleaseResources is empty; wrapper owners retain their resources until recreation or destruction.
   *
   * @implemented
   * @carbon
   */
  ReleaseResources()
  {
  }

  /**
   * The supplied context replaces the native main-thread device-creation gate.
   *
   * @param {object} [renderContext] The context to create against; defaults to the main-thread render context.
   * @returns {boolean} True when the context is not valid, otherwise what `_OnPrepareResources` returns.
   * @adapted
   */
  PrepareResources(renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    return !renderContext.IsValid() || this._OnPrepareResources(renderContext);
  }

  /**
   * Recreates native atlas/capture surfaces through existing wrappers and an explicit JS context.
   *
   * @param {object} [renderContext] The context to create against; defaults to the main-thread render context.
   * @returns {boolean} Always true.
   * @adapted
   * @carbon
   */
  _OnPrepareResources(renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const width = (this.itemWidth * this.maxUpdates) >>> 0;
    const format = PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM;
    this.atlas.Create(this.width, this.height, 1, format, 1, 0, 0, undefined, renderContext);
    this._itemRt.Create(width, this.itemHeight, 1, format, 1, 0, 0, undefined, renderContext);
    const depthFormat = Tr2Renderer.GetShaderModel() >= TR2SHADERMODEL.TR2SM_3_0_DEPTH ? DepthStencilFormat.DSFMT_READABLE : DepthStencilFormat.DSFMT_D24S8;
    this._ds.Create(width, this.itemHeight, depthFormat, 1, 0, 0, renderContext);
    this._atlasDirty = true;
    // Fix (Tr2ImpostorManager.cpp:162-169, :293-370; Carbon known defect CE-492): Carbon makes the atlas again empty
    // but repaints only new impostors or ones whose view changed, so an unchanged one stays blank until its view
    // changes. Ours clears the hash each was painted with, so its priority rises and EndUpdate queues it.
    for (const impostor of this._objects.values())
    {
      impostor.oldHash.viewDir.fill(0);
      impostor.oldHash.upDir.fill(0);
    }
    return true;
  }

  /**
   * Stores native unsigned sizes and initializes the manager.
   *
   * @param {number} [width=1024] Atlas width in pixels.
   * @param {number} [height=1024] Atlas height in pixels.
   * @param {number} [itemWidth=16] Impostor tile width in pixels.
   * @param {number} [itemHeight=16] Impostor tile height in pixels.
   * @implemented
   */
  Create(width = 1024, height = 1024, itemWidth = 16, itemHeight = 16)
  {
    this.width = width >>> 0;
    this.height = height >>> 0;
    this.itemWidth = itemWidth >>> 0;
    this.itemHeight = itemHeight >>> 0;
    this.Initialize();
  }

  /**
   * Reinitializes only when the native billboard dimensions change.
   *
   * @param {number} width Impostor tile width in pixels.
   * @param {number} height Impostor tile height in pixels.
   * @implemented
   * @carbon
   */
  SetItemSize(width, height)
  {
    width >>>= 0;
    height >>>= 0;
    if (this.itemWidth === width && this.itemHeight === height) return;
    this.itemWidth = width;
    this.itemHeight = height;
    this.Initialize();
  }

  /**
   * Native Reset clears objects and rebuilds slots; the render queue survives until BeginUpdate.
   *
   * @implemented
   * @carbon
   */
  Reset()
  {
    this._objects.clear();
    this._atlas.Resize(this.width, this.height, this.itemWidth, this.itemHeight);
  }

  /**
   * Registers an object or updates its value-copied hash, respecting new-object capture and atlas capacity.
   *
   * @param {ITr2ImpostorSource} object The impostor source to register or update.
   * @param {object} hash The source's `ImpostorHash`, copied by value.
   * @returns {boolean} False when the atlas is invalid, the capture queue is full or no atlas slot is free.
   * @implemented
   * @carbon
   */
  Add(object, hash)
  {
    if (!this.atlas.IsValid()) return false;
    const found = this._objects.get(object);
    if (found)
    {
      copyHash(found.hash, hash);
      found.renderPriority = object.GetRenderPriority(found.oldHash, hash);
      found.used = true;
      return true;
    }
    if (this._renderQueue.length >= this.maxUpdates) return false;
    const impostor = new Impostor();
    if (!this._atlas.Reserve(impostor.texcoord)) return false;
    copyHash(impostor.hash, hash);
    impostor.used = true;
    impostor.renderPriority = 3.4028234663852886e38;
    impostor.render = true;
    this._objects.set(object, impostor);
    this._renderQueue.push(object);
    return true;
  }

  /**
   * Clears this frame's queue and marks existing objects unused until Add.
   *
   * @implemented
   * @carbon
   */
  BeginUpdate()
  {
    this._renderQueue.length = 0;
    for (const impostor of this._objects.values())
    {
      impostor.used = false;
      impostor.render = false;
    }
  }

  /**
   * Retires unused slots, emits native 36-byte quad records, then queues
   * highest-priority recaptures. JS Map order breaks equal-priority ties;
   * native unordered-map iteration does not promise an ordering.
   *
   * @adapted a Map iterates in insertion order where Carbon's unordered map promises none, and an unused entry is
   *   deleted while iterating where Carbon erases after the loop; Array.sort is stable where std::sort is not; the
   *   quad vertex is packed into a DataView; RegisterVariableInternal on the global store stands for the two
   *   Tr2Variable locals, and the item size is kept in _itemSize; the cached _quadRenderer stands for
   *   Tr2QuadRenderer::Instance()
   * @carbon
   */
  EndUpdate()
  {
    for (const [object, impostor] of this._objects)
    {
      if (!impostor.used)
      {
        this._atlas.Drop(impostor.texcoord);
        this._objects.delete(object);
        continue;
      }
      // Native stack Vector4 defaults are zero, even when a getter leaves them untouched.
      vec4.zero(vec4_0);
      vec4.zero(vec4_1);
      object.GetImpostorBoundingSphere(vec4_0);
      object.GetLastImpostorBoundingSphere(vec4_1);
      for (let i = 0; i < 4; i++)
      {
        dataView_0.setFloat32(i * 4, vec4_0[i], true);
        dataView_0.setFloat32(16 + i * 4, vec4_1[i], true);
      }
      dataView_0.setUint16(32, impostor.texcoord[0], true);
      dataView_0.setUint16(34, impostor.texcoord[1], true);
      this._quadRenderer.AddQuads(this._effectKey, uint8_0, 1);
    }
    if (this._renderQueue.length < this.maxUpdates)
    {
      const all = [...this._objects].filter(([, impostor]) => !impostor.render && impostor.renderPriority > 0);
      all.sort((a, b) => Tr2ImpostorManager.compareImpostors(a, b) ? -1 : Tr2ImpostorManager.compareImpostors(b, a) ? 1 : 0);
      const count = Math.min(this.maxUpdates - this._renderQueue.length, all.length);
      for (let i = 0; i < count; i++) this._renderQueue.push(all[i][0]);
    }
    const store = Tr2VariableStore.globalStore();
    store.RegisterVariableInternal("ImposterAtlasMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.atlas);
    vec4.set(this._itemSize, this.itemWidth / this.width, this.itemHeight / this.height, 0, 0);
    store.RegisterVariableInternal("ImposterItemSize", TriVariableContentType.TRIVARIABLE_FLOAT4, this._itemSize);
  }

  /**
   * Returns the current native capture queue length.
   *
   * @returns {number} The number of objects waiting for capture.
   * @implemented
   * @carbon
   */
  GetRenderQueueLength()
  {
    return this._renderQueue.length;
  }

  /**
   * Native comparison is descending despite its ascending-order comment.
   *
   * @param {Array} first An `[object, impostor]` entry.
   * @param {Array} second An `[object, impostor]` entry.
   * @returns {boolean} True when `first` has the higher render priority.
   * @implemented
   * @carbon
   */
  static compareImpostors(first, second)
  {
    return first[1].renderPriority > second[1].renderPriority;
  }

  /**
   * Clears a dirty atlas only with queued captures, then binds and clears the
   * capture strip. JS context options replace native Clear bit flags.
   *
   * @param {object} renderContext The context to bind and clear through.
   * @adapted the context's Clear takes an options object where Carbon passes clear flags; null stands for the empty
   *   Tr2TextureAL Carbon pushes as the depth stencil; JavaScript has no conversion operators, so GetRenderTarget and
   *   GetDepthStencil name the targets
   * @carbon
   */
  BeginUpdateAtlas(renderContext)
  {
    if (!this.atlas.IsValid() || !this._renderQueue.length) return;
    const esm = renderContext.GetEffectStateManager();
    if (this._atlasDirty)
    {
      esm.PushDepthStencilBuffer__TextureAL(null);
      esm.PushRenderTarget__TextureAL(this.atlas.GetRenderTarget());
      renderContext.Clear({ clearColor: true, color: 0, clearDepth: false, clearStencil: false });
      esm.PopRenderTarget();
      esm.PopDepthStencilBuffer();
      this._atlasDirty = false;
    }
    esm.PushRenderTarget__TextureAL(this._itemRt.GetRenderTarget());
    esm.PushDepthStencilBuffer__TextureAL(this._ds.GetDepthStencil());
    renderContext.Clear({ clearColor: true, color: 0, clearDepth: true, depth: 0, clearStencil: false });
  }

  /**
   * Restores targets and copies capture tiles using decoded half coordinates.
   * Native target conversions become GetRenderTarget; hashes are value-copied
   * before each copy, including failed copies, as in Carbon. A failed JS
   * wrapper has null storage, represented by the native empty AL value here.
   *
   * @param {object} renderContext The context to restore targets and copy through.
   * @adapted JavaScript has no conversion operators: GetRenderTarget names the copy source, and an empty AL texture
   *   stands for a failed one
   * @carbon
   */
  EndUpdateAtlas(renderContext)
  {
    if (!this.atlas.IsValid() || !this._renderQueue.length) return;
    renderContext.GetEffectStateManager().PopDepthStencilBuffer();
    renderContext.GetEffectStateManager().PopRenderTarget();
    for (let i = 0; i < this._renderQueue.length; i++)
    {
      const impostor = this._objects.get(this._renderQueue[i]);
      copyHash(impostor.oldHash, impostor.hash);
      const x = Math.fround(fromHalfFloat(impostor.texcoord[0]) * this.width) >>> 0;
      const y = Math.fround(fromHalfFloat(impostor.texcoord[1]) * this.height) >>> 0;
      const destination = Tr2TextureSubresource.create__MipLevel(0);
      destination.SetRect(x, y, x + this.itemWidth, y + this.itemHeight);
      const source = Tr2TextureSubresource.create__MipLevel(0);
      source.SetRect(i * this.itemWidth, 0, (i + 1) * this.itemWidth, this.itemHeight);
      this.atlas.GetRenderTarget().CopySubresourceRegion(destination, this._itemRt.GetRenderTarget() ?? emptyTexture, source, renderContext);
    }
  }

  /**
   * Native viewport selection (Tr2ImpostorManager.cpp:450-458).
   *
   * Fix (Tr2ImpostorManager.cpp:452-457; Carbon known defect CE-449): Carbon tests index > size and reads one past the
   * queue; the port refuses index == size.
   *
   * @param {number} index The capture queue position; selects that tile of the capture strip as the viewport.
   * @param {object} renderContext The context whose viewport is set.
   * @returns {ITr2ImpostorSource|null} The queued object to render, or null for an invalid atlas or index.
   * @adapted an index equal to the queue length answers null with no viewport set (the CE-449 fix above), where Carbon
   *   reads one element past the queue; SetViewport takes an object where Carbon passes six arguments
   * @carbon
   */
  BeginImpostorUpdate(index, renderContext)
  {
    if (!this.atlas.IsValid() || index >= this._renderQueue.length) return null;
    renderContext.GetEffectStateManager().SetViewport({ width: this.itemWidth, height: this.itemHeight, x: index * this.itemWidth, y: 0, minZ: 0, maxZ: 1 });
    return this._renderQueue[index];
  }

  /**
   * Native EndImpostorUpdate is intentionally empty.
   *
   * @implemented
   * @carbon
   */
  EndImpostorUpdate()
  {
  }

  /**
   * Native live count.
   *
   * @returns {number} The number of registered impostors.
   * @implemented
   * @carbon
   */
  GetImpostorCount()
  {
    return this._objects.size;
  }

  /**
   * Returns the native capture depth owner.
   *
   * @returns {Tr2DepthStencil} The depth-stencil used while capturing impostors.
   * @implemented
   * @carbon
   */
  GetItemDepthStencil()
  {
    return this._ds;
  }

  /**
   * Declared without a native definition; billboard draws belong to Tr2QuadRenderer.
   *
   * @notImplemented Carbon declares it and defines it nowhere, so there is no body to port
   * @carbon
   */
  Render()
  {
    throw new Error("Tr2ImpostorManager.Render has no native implementation; use Tr2QuadRenderer batches.");
  }

  /**
   * Unregisters the quad effect record. Global variable bindings persist as in Carbon and may already name
   * another manager.
   *
   * CE-241: Carbon never unregisters the record (its UnregisterEffect is declared and never defined), so its quad renderer keeps this manager's effect; ours unregisters it.
   */
  OnDestruct()
  {
    this._quadRenderer.UnregisterEffect(this._effectKey);
  }

  /**
   * Carbon: ~Tr2ImpostorManager, implicit: m_rt, m_itemRt, m_ds, m_effect, m_atlas, m_objects, m_renderQueue (trinity/trinity/Tr2ImpostorManager.h:151-167).
   * Carbon declares no destructor (h:66 declares the constructor only); C++ destroys the members, last declared
   * first: the queue and object table empty, the atlas's free list goes, and the four Ptrs drop their count.
   * The effect is released here, never destructed; one nobody else holds is freed by disuse (resMan link expiry).
   *
   * @adapted the three targets are _neverPurge (constructor), so disuse never frees them; they are destroyed here,
   *   even while the global ImposterAtlasMap variable still holds the atlas, which Carbon's count would keep alive.
   * @returns {void}
   */
  _Destructor()
  {
    this._renderQueue.length = 0;
    this._objects.clear();
    this._atlas._free.length = 0;
    this.effect = null;
    this._ds.Destroy();
    this._itemRt.Destroy();
    // The nullable render target: built on first Resize, dropped here, so a second run finds null.
    if (this.atlas) this.atlas.Destroy();
    this.atlas = null;
  }

  /**
   * Native private nested record identities, with separate JS source files.
   *
   * @carbon
   */
  static Impostor = Impostor;
  /** @carbon */
  static ImpostorAtlas = ImpostorAtlas;
  static _definition = null;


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
