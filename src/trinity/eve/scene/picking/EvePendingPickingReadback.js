// Source: trinity/trinity/Eve/EvePicking.h
// Source: trinity/trinity/Eve/EveSpaceScene.cpp (PerformPicking)
import { BeClasses } from "#exposure/registry";
import { meta, type } from "#schema";
import { Tr2ReadbackAL } from "#trinityal";
import { PixelFormat } from "#consts/render-context";
import { Tr2PickBuffer } from "../../../core/scene/Tr2PickBuffer.js";

// No identity registry: a sequence only distinguishes independently retained
// requests. Refuse exhaustion instead of reusing a sequence still in flight.
let nextSequence = 1;

/** A request owns its retained objects and its independently copied GPU result. */
@meta.define({ name: "EvePendingPickingReadback", carbon: "EvePendingPickingReadback" })
export class EvePendingPickingReadback
{
  /** m_pickedX (uint32_t) @carbon */
  pickedX = 0;
  /** m_pickedY (uint32_t) @carbon */
  pickedY = 0;
  /** m_blueObjects (std::vector<IRootPtr>) @carbon */
  blueObjects = [];
  /** m_readback (Tr2ReadbackAL) @carbon */
  readback = new Tr2ReadbackAL();
  /** Ours: the request's number, in place of the process pointer that tells requests apart. */
  sequence = 0;

  /**
   * Pre-92483097 m_debugPickBuffer (EvePicking.h:31): held by value; null on the pointer framework, which has none.
   * @type {?Tr2PickBuffer}
   */
  @type.object.embed("Tr2PickBuffer")
  debugPickBuffer = null;

  /**
   * Pre-92483097 m_mainPickBuffer (EvePicking.h:37): held by value and declared after the debug buffer, so it ends first; null on the pointer framework.
   * @type {?Tr2PickBuffer}
   */
  @type.object.embed("Tr2PickBuffer")
  mainPickBuffer = null;

  /** The debug pick buffer's readback, alongside the main one. */
  debugReadback = new Tr2ReadbackAL();

  /** Pre-92483097 m_collisionSet (EvePicking.h:34): each pickable with its renderable. */
  collisionSet = [];
  /** Pre-92483097 m_instancedTraceback (EvePicking.h:36): each instanced object with its index. */
  instancedTraceback = [];
  /** Pre-92483097 m_debugLineObjects (EvePicking.h:29). */
  debugLineObjects = [];
  /** Pre-92483097 m_debugTriangleObjects (EvePicking.h:30). */
  debugTriangleObjects = [];

  /**
   * Which picking framework this request serves: "objectId" owns the legacy
   * request buffers, "pointer" uses a JS sequence in place of a process
   * pointer. Set from the constructor argument.
   * @type {string}
   */
  framework = "pointer";

  /**
   * Native coordinates; framework selects legacy buffers or a JS sequence replacing a process pointer.
   *
   * @param {number} [pickedX=0] The pick x coordinate, stored as an unsigned integer.
   * @param {number} [pickedY=0] The pick y coordinate, stored as an unsigned integer.
   * @param {string} [framework="pointer"] "objectId" creates the two pick buffers; "pointer" takes the next request sequence.
   */
  constructor(pickedX = 0, pickedY = 0, framework = "pointer")
  {
    this.framework = framework;
    if (framework === "objectId")
    {
      this.mainPickBuffer = new Tr2PickBuffer(PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
      this.debugPickBuffer = new Tr2PickBuffer(PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT);
    }
    else
    {
      if (nextSequence > 0xffffffff) throw new RangeError("Picking request sequences exhausted.");
      this.sequence = nextSequence++;
    }
    this.pickedX = pickedX >>> 0;
    this.pickedY = pickedY >>> 0;
  }

  /**
   * Replaces native root pointers with a one-based retained index and sequence.
   *
   * @adapted no raw pointers: a request sequence and one-based index stand in for the root pointer written as the
   *   picking id. Carbon has no such method: its callers push the root onto m_blueObjects and write the pointer
   *   themselves.
   * @param {*} object The object to retain for this request.
   * @returns {bigint} The request sequence in the high 32 bits and the one-based retained index in the low 32 bits.
   */
  RetainObject(object)
  {
    this.blueObjects.push(object);
    return (BigInt(this.sequence) << 32n) | BigInt(this.blueObjects.length);
  }

  /**
   * Validates both identity words against this request before returning a root.
   *
   * @adapted no raw pointers: the readback's index and sequence words select the retained object where Carbon matches a
   *   pointer against m_blueObjects. Carbon has no such method: the decode is inline in EveSpaceScene::PerformPicking,
   *   and its three results are returned here as an array. Null data or fewer than 16 bytes gives no hit.
   * @param {Uint8Array|null} data The main readback bytes; fewer than 16 bytes give no hit.
   * @returns {Array} The object (or null), extra data 1 and extra data 2.
   */
  DecodeResult(data)
  {
    if (!data || data.byteLength < 16) return [null, 0, 0];
    const words = new DataView(data.buffer, data.byteOffset, 16);
    const index = words.getUint32(0, true);
    const sequence = words.getUint32(4, true);
    const object = sequence === this.sequence && index > 0 && index <= this.blueObjects.length
      ? this.blueObjects[index - 1] : null;
    return [object, words.getUint32(8, true), words.getUint32(12, true)];
  }

  /**
   * Pre-92483097 EvePicking.cpp: snapshot now; browser synchronization is awaited by the scene.
   *
   * @adapted browser GPU readback is async: takes a readback snapshot the scene awaits where Carbon maps the buffer.
   *   Destructs the previous snapshot first, ignores synchronize, and keeps no data pointer or pitch.
   * @param {boolean} _synchronize Unused; the scene awaits the readback.
   * @param {Tr2RenderContext} context The render context the readback is created on.
   */
  MapMain(_synchronize, context)
  {
    this.readback.Destruct();
    this.readback = this.mainPickBuffer.CreateReadback(context);
  }

  /**
   * Pre-92483097 EvePicking.cpp: independent float debug-result snapshot.
   *
   * @adapted browser GPU readback is async: takes a readback snapshot the scene awaits where Carbon maps the buffer.
   *   Destructs the previous snapshot first, ignores synchronize, and keeps no data pointer or pitch.
   * @param {boolean} _synchronize Unused; the scene awaits the readback.
   * @param {Tr2RenderContext} context The render context the readback is created on.
   */
  MapDebug(_synchronize, context)
  {
    this.debugReadback.Destruct();
    this.debugReadback = this.debugPickBuffer.CreateReadback(context);
  }

  /**
   * Pre-92483097 EveSpaceScene.cpp:3508-3521, 3710-3766. Debug hits take
   * precedence; main BGRA bytes encode two uint16 values with minus-one
   * offsets. Async instance hits retain Carbon's zero instance index and owner
   * index in the high word. A supplied manager owns immediate instance lookup.
   *
   * @adapted return the shared JS result tuple; buffers are browser snapshots.
   * @param {Uint8Array|null} main The main pick buffer bytes, or null.
   * @param {Uint8Array|null} debug The debug pick buffer bytes, or null.
   * @param {boolean} immediate True when the pick was awaited, which routes instanced hits through the manager.
   * @param {*} instancedMeshManager The manager that resolves an immediate instanced hit, or null.
   * @returns {Array} The object (or null), the area id and 0.
   */
  DecodeResult__ObjectId(main, debug, immediate, instancedMeshManager)
  {
    let object = null, area = 0;
    if (debug && debug.byteLength >= 16)
    {
      const pixels = new DataView(debug.buffer, debug.byteOffset, 16);
      const index = ((Math.trunc(pixels.getFloat32(0, true) + 0.5) >>> 0) - 1) >>> 0;
      const objects = pixels.getFloat32(4, true) !== 0 ? this.debugLineObjects : this.debugTriangleObjects;
      if (index < objects.length) ({ object, area } = objects[index]);
    }
    if (object === null && main && main.byteLength >= 4)
    {
      const bytes = new DataView(main.buffer, main.byteOffset, 4);
      const objectId = (((bytes.getUint8(2) << 8) | bytes.getUint8(1)) - 1) >>> 0;
      const areaId = (((bytes.getUint8(0) << 8) | bytes.getUint8(3)) - 1) >>> 0;
      if (objectId < this.collisionSet.length)
      {
        object = this.collisionSet[objectId][0].GetID(areaId);
        area = areaId;
      }
      else if (immediate)
      {
        if (instancedMeshManager) [object, area] = instancedMeshManager.GetPickedObject(objectId, areaId);
      }
      else
      {
        const index = (objectId - this.collisionSet.length) >>> 0;
        if (index < this.instancedTraceback.length)
        {
          const [owner, ownerIndex] = this.instancedTraceback[index];
          object = owner;
          area = (ownerIndex << 16) >>> 0;
        }
      }
    }
    return [object, area, 0];
  }

  /**
   * Pre-92483097 Unmap: snapshot release replaces the native borrowed-map lifetime.
   *
   * @adapted there is no borrowed map to release: destructs the two readback snapshots, unconditionally where Carbon
   *   unmaps each buffer only while its data pointer is set; the context is unused.
   * @param {Tr2RenderContext} _context The render context; unused.
   */
  Unmap(_context)
  {
    this.readback.Destruct();
    this.debugReadback.Destruct();
  }

  /**
   * Ends this object, once: its C++ destruction, level by level.
   *
   * Thin public entry. Carbon's class is not an IRoot, so it does not take IRoot's Destruct.
   *
   * @param {*} [options] Handed to an OnDestruct, where a class below this one has one.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Explicit unique_ptr/shared_ptr destruction, including retained root objects.
   *
   *
   * @adapted no destructors: releases the two readbacks and empties the retained objects, the collision set, the
   *   instanced traceback and the debug object lists explicitly.
   * Carbon: ~EvePendingPickingReadback, implicit: m_blueObjects, m_readback (trinity/trinity/Eve/EvePicking.h:22-24).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    this.Unmap();
    this.blueObjects.length = 0;
    this.collisionSet.length = this.instancedTraceback.length = 0;
    this.debugLineObjects.length = this.debugTriangleObjects.length = 0;
  }
}
