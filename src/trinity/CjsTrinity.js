// Source: trinity/trinity/trinity.cpp:200-296 (InitializeTrinity)
// Source: trinity/trinity/TriDevice.h:135-136, :262-266, :347 (RegisterResource, GetResourcesRegistered, gTriDev)
// Source: trinity/trinity/TriDevice.cpp:1041, :1084-1106
// Source: trinity/trinity/Font/Tr2FontManager.cpp:76-84 (Shutdown)

import { blue, IBlueEvents } from "#blue";
import { TriStorageFlags } from "#consts/graphics";
import { noise } from "#math/noise";
import { Tr2FontManager } from "./font/Tr2FontManager.js";
import { Tr2Renderer } from "./core/Tr2Renderer.js";
import { TRINITY } from "./core/device/trinityTickCookie.js";
import { Tr2GlobalVariableStore } from "./core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "./generated/trinityCore/enums.js";

// The library calls Initialize and hands in the device it built; no device or
// font singleton is acquired here on import. Fresh-process tests in
// test/trinity/trinity-load-order.test.js cover the holder and resource entries.

/**
 * Gives runtime classes one import for the state Carbon exposes through its Trinity Python module
 * (`trinity.cpp:131-138`) and native globals. The `trinity` instance owns the global variable store,
 * starts the font manager and renderer at initialization, takes the library's device, and forwards Blue ticks
 * to the current device. There is one, the exported `trinity`; a second construction throws.
 */
export class CjsTrinity extends IBlueEvents
{
  /** The one instance, set by its construction; a second construction throws. */
  static instance = null;

  /**
   * Constructs the one Trinity; `trinity` is it.
   */
  constructor()
  {
    super();
    if (CjsTrinity.instance) throw new Error("CjsTrinity is a singleton: use the exported trinity");
    CjsTrinity.instance = this;
  }

  /**
   * The device, null until the library builds it for the backend it chose and calls `SetDevice`.
   *
   * Carbon: gTriDev (TriDevice.h:347)
   * @type {TriDevice|null}
   */
  device = null;

  /**
   * The font manager, created by `Initialize` (trinity.cpp:290).
   *
   * Carbon: g_fontManager (Tr2FontManager.h)
   * @type {Tr2FontManager|null}
   */
  fontManager = null;

  /**
   * The debug renderer debug drawing goes to, or null. TriStepSetDebugRenderer sets it.
   *
   * Carbon: g_debugRenderer (trinity.cpp:394)
   * @type {import("./core/ITr2DebugRenderer.js").ITr2DebugRenderer|null}
   */
  debugRenderer = null;

  /**
   * Carbon SetDebugRenderer (trinity.cpp:396-399; MAP_FUNCTION_AND_WRAP, :401): sets the debug renderer.
   *
   * @implemented
   * @param {import("./core/ITr2DebugRenderer.js").ITr2DebugRenderer|null} renderer The debug renderer, or null.
   * @returns {void}
   * @carbon
   */
  SetDebugRenderer(renderer)
  {
    this.debugRenderer = renderer;
  }

  /**
   * Carbon GetDebugRenderer (trinity.cpp:403-406; MAP_FUNCTION_AND_WRAP, :408): the debug renderer.
   *
   * @implemented
   * @returns {import("./core/ITr2DebugRenderer.js").ITr2DebugRenderer|null} The debug renderer, or null.
   * @carbon
   */
  GetDebugRenderer()
  {
    return this.debugRenderer;
  }

  /** Root variable store, created on first read. */
  _variableStore = null;

  /**
   * The root of the variable-store graph, created on first read.
   *
   * Carbon: GlobalStore (Tr2VariableStore.cpp:459-463)
   * @adapted Carbon's is a free function with a function-local static; here it
   *   is Trinity's, created the same way, on first use, so constructors register
   *   into it before `Initialize`.
   * @returns {Tr2GlobalVariableStore} The root store.
   */
  get variableStore()
  {
    if (!this._variableStore) this._variableStore = new Tr2GlobalVariableStore();
    return this._variableStore;
  }

  /**
   * Replaces the root variable store.
   *
   * Carbon's global store lives for the process; a test isolates itself from the rest of the suite, or a host resets between scenes, through this (`Tr2VariableStore.setGlobalStore`).
   *
   * @param {Tr2GlobalVariableStore|null} store The new root; null makes the next read create one.
   */
  set variableStore(store)
  {
    this._variableStore = store;
  }

  /**
   * Carbon's `InitializeTrinity` (trinity.cpp:200-296): registers the global
   * variables, creates the font manager (`Tr2FontManager::Initialize`, :290),
   * runs the renderer's start-up (`Tr2Renderer::Initialize`, :292) and warms the
   * noise table (:295), then registers Trinity for Blue's tick. The device comes
   * separately, through `SetDevice`, as Carbon's host builds its `TriDevice` after
   * the module has started.
   *
   * Not ported, because nothing here consumes them: `TrinityALCrashes`, parallel
   * encoding (:216-242, Metal and DX12 only), the start-up arguments (:244-284) and
   * the Granny allocator (:286-288).
   *
   * @adapted Carbon runs InitializeTrinity when the module loads; here the library
   *   calls it at its start-up, so importing Trinity starts nothing. Carbon's device
   *   registers itself for Blue's tick (TriDevice.cpp:310); here Trinity registers
   *   and forwards to whichever device it holds.
   * @returns {CjsTrinity} This.
   */
  Initialize()
  {
    // trinity.cpp:204-206.
    const store = this.variableStore;
    store.RegisterVariableInternal("BlitOriginal", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    store.RegisterVariableInternal("BlitCurrent", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    store.RegisterVariableInternal("g_texelSize", TriVariableContentType.TRIVARIABLE_FLOAT4, [ 0, 0, 0, 0 ]);

    this.fontManager = Tr2FontManager.initialize();
    Tr2Renderer.initialize();

    // Carbon builds the noise table here before other threads call it; ours is
    // built when noise.js loads, so this call only matches the order.
    noise.perlin1DCarbon(0.0, 1.0, 1.0, 1);

    blue.os.RegisterForTicks(this, TRINITY);
    return this;
  }

  /**
   * Puts a device in place: the one way one gets in. The same device again does
   * nothing. A previous device has every registered resource's device objects
   * released from it first (`ReleaseDeviceResources(TRISTORAGE_ALL)`); then the
   * new one is assigned, takes up the main context's device (`InitD3DDevice`)
   * and prepares everything still registered, as `TriDevice::CreateDevice`
   * ends (TriDevice.cpp:299, :308). Taking up the device is what lets its tick
   * tell a lost device from none. A device lost and recovered is reset in place
   * (`TriDevice.HandleRenderTick`), not replaced through this.
   *
   * Carbon fills `gTriDev` from TriDevice's constructor, with the first device built (`TriDeviceLock`, TriDevice.h:356-365), and never replaces it. Here the device is handed in, so it can be replaced: only `trinity` (and the composition wrapping it) holds it, and every class reads `trinity.device` when it uses it (scripts/lint-device-imports.js).
   *
   * @param {object} device The `TriDevice` to use.
   * @returns {CjsTrinity} This.
   * @throws {TypeError} For a null device: clearing it is `Shutdown`'s.
   */
  SetDevice(device)
  {
    if (!device) throw new TypeError("trinity.SetDevice needs a device; Shutdown clears it.");
    if (device === this.device) return this;
    const previous = this.device;
    if (previous) previous.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);
    this.device = device;
    device.InitD3DDevice();
    device.PrepareDeviceResources();
    return this;
  }

  /**
   * Stops Trinity: unregisters its tick, releases every registered resource's
   * device objects from the device and drops the device and the font manager.
   * The registry and the variable store stay, so a later `Initialize` prepares
   * what is still registered.
   *
   * @adapted Carbon's Trinity lives for the process; this host shutdown calls Tr2FontManager.shutdown
   *   (Tr2FontManager.cpp:76-84) to end the font singleton before releasing the device.
   *
   * @returns {CjsTrinity} This.
   */
  Shutdown()
  {
    Tr2FontManager.shutdown();
    blue.os.UnregisterForTicks(this, TRINITY);
    if (this.device) this.device.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);
    this.device = null;
    this.fontManager = null;
    return this;
  }

  /**
   * Blue's tick: forwards preparation, expiry and rendering to TriDevice.
   *
   * @adapted Carbon's device registers itself for Blue's tick
   *   (`BeOS->RegisterForTicks( this, TRINITY )`, TriDevice.cpp:310); here Trinity
   *   registers as the host's stable device holder.
   * @param {number} realTime Time since the client started, in 100ns ticks.
   * @param {number} simTime The same, slowed under load.
   * @param {*} [cookie] The registration cookie.
   * @param {number} [activeTime] Our optional active-frame ticks, forwarded unchanged.
   * @returns {void}
   */
  OnTick(realTime, simTime, cookie = null, activeTime = undefined)
  {
    this.device.OnTick(realTime, simTime, cookie, activeTime);
  }
}

/** Trinity: the one instance classes import. */
export const trinity = new CjsTrinity();
