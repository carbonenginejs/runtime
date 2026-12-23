// Source: trinity/trinity/Sprite2d/Tr2Sprite2dDisplayList.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dDisplayList.cpp
// Carbon's nested Tr2Sprite2dDisplayList::Entry is ported in
// Tr2Sprite2dDisplayListEntry.js.
import { meta } from "#schema";
import { Tr2BufferAL } from "#trinityal";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { Tr2Sprite2dDisplayListEntry } from "./Tr2Sprite2dDisplayListEntry.js";

/**
 * Carbon's captured UI geometry, a Tr2DeviceResource (trinity/trinity/Sprite2d/Tr2Sprite2dDisplayList.h:18-63).
 *
 * @carbon
 */
@meta.define({
  name: "Tr2Sprite2dDisplayList",
  carbon: "Tr2Sprite2dDisplayList",
  inherit: [ Tr2DeviceResource ]
})
export class Tr2Sprite2dDisplayList extends Tr2DeviceResource
{
  /** vertexBuffer (Tr2BufferAL) */
  vertexBuffer = new Tr2BufferAL();
  /** indexBuffer (Tr2BufferAL) */
  indexBuffer = new Tr2BufferAL();
  /** entries (std::list<Entry>) */
  entries = [];
  /** m_owner (ITr2SpriteObject*) @carbon */
  _owner = null;

  /**
   * Carbon's constructor (cpp:15-20): retains the owner to invalidate when captured resources are released.
   *
   * @adapted Registers on first KeepAlive (use-driven residency), not in the constructor (cpp:19).
   * @param {ITr2SpriteObject} owner The sprite object that recaptures when the resources are released.
   */
  constructor(owner)
  {
    super();
    this._owner = owner;
  }

  /**
   * Native release drops geometry and dirties the owner for recapture.
   *
   * @implemented
   * @param {number} _storage TriStorageFlags bits; not read.
   */
  ReleaseResources(_storage)
  {
    this.vertexBuffer.Destroy();
    this.indexBuffer.Destroy();
    this.entries.length = 0;
    this._owner.SetDirty();
  }

  /**
   * Carbon's private `OnPrepareResources` override of Tr2DeviceResource
   * (Tr2Sprite2dDisplayList.h:59, cpp:56-59). Carbon prepares nothing here
   * and reports success.
   *
   * @implemented
   * @returns {boolean} Always true, as Carbon returns.
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Explicit equivalent of the native destructor: JS has no deterministic destruction.
   *
   * Carbon: ~Tr2Sprite2dDisplayList (trinity/trinity/Sprite2d/Tr2Sprite2dDisplayList.cpp:22-37).
   * @adapted The memory counters (cpp:25, :29, :34) are not kept; the device unregistration (cpp:24) is the Tr2DeviceResource level's.
   */
  _Destructor()
  {
    this.vertexBuffer.Destroy();
    this.indexBuffer.Destroy();
    this.entries.length = 0;
  }

  /** Carbon Tr2Sprite2dDisplayList::Entry (public, Tr2Sprite2dDisplayList.h:23-47). */
  static Entry = Tr2Sprite2dDisplayListEntry;
}
