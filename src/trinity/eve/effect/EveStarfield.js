import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/EveStarfield.h
// Source: trinity/trinity/Eve/EveStarfield.cpp
// Source: trinity/trinity/Eve/EveStarfield_Blue.cpp
// Hand-maintained after promotion from generated intake.
import { type } from "#schema";
import { IInitialize, INotify } from "#blue";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";

/** Defines a procedurally seeded starfield with distance, flashing, effect, and star-count controls. */
@be.define({
  name: "EveStarfield",
  // EveStarfield.h:16-18: the C++ base list, in Carbon's order.
  inherit: [ INotify, IInitialize, Tr2DeviceResource ],
  // EveStarfield_Blue.cpp:10-63, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "numStars", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "seed", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "maxDist", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "minDist", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "minFlashRate", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "maxFlashRate", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "minFlashIntensity", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ]
  ]
})
export class EveStarfield extends INotify
{

  /** m_seed (int32_t) [READWRITE, NOTIFY, PERSIST] */


  @type.int32
  seed = 0;

  /** m_minFlashIntensity (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  minFlashIntensity = 0;

  /** m_maxDistance (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  maxDist = 300;

  /** m_minDistance (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  minDist = 100;

  /** m_minFlashRate (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  minFlashRate = 0.5;

  /** m_maxFlashRate (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  maxFlashRate = 1;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_starCount (int32_t) [READWRITE, NOTIFY, PERSIST] */


  @type.int32
  numStars = 500;


  /** @carbon */
  _dirty = false;

  /** @carbon */
  _bytesPerVertex = 0;

  /** @carbon */
  _vertexCount = 0;

  /** @carbon */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /** @carbon */
  _vertexBuffer = new Tr2BufferAL();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveStarfield.h:16-18).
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
   * Explicit final-owner cleanup replaces C++ resource destruction.
   *
   * Carbon: ~EveStarfield (trinity/trinity/Eve/EveStarfield.cpp:56-58).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Initializes device storage when creation is allowed (cpp:98-102).
   *
   * Carbon prepares here (cpp:98-102); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects.
   *
   * @adapted Initializes device storage when creation is allowed (cpp:98-102). Carbon prepares here (cpp:98-102); here nothing prepares during a build: the first use (IsGood) does, so
   *   a build that fails or is never drawn holds no device objects.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    return true;
  }

  /**
   * Explicit AL destruction replaces native assignment to an empty buffer.
   *
   * @adapted Explicit AL destruction replaces native assignment to an empty buffer
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
  }

  /**
   * Generates the native packed sprite stream and uploads it (cpp:110-174).
   * The AL description replaces the C++ stride/count overload. The stars are
   * drawn from the shared TriSrand/TriRand stream, seeded as Carbon seeds it
   * (cpp:142).
   *
   * @adapted Generates the native packed sprite stream and uploads it (cpp:110-174). The AL description replaces the C++ stride/count overload.
   * @carbon
   * @returns {boolean} True when the stream was uploaded or there are no stars; false when the vertex declaration or the buffer creation fails.
   */
  _OnPrepareResources()
  {
    if (this.numStars <= 0) return true;
    const declaration = EveStarfield._declaration;
    if (declaration.empty())
    {
      declaration.Add("FLOAT32_3", "POSITION");
      for (let index = 0; index < 4; index++) declaration.Add("FLOAT32_1", "TEXCOORD", index);
      declaration.Add("UBYTE_4", "TEXCOORD", 4);
    }
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(declaration);
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    this._vertexCount = this.numStars * 4;
    this._bytesPerVertex = 32;
    const bytes = GenerateVertices(this);
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    const result = this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
      this._bytesPerVertex, this._vertexCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE
    ), bytes, context);
    if (Failed(result)) return false;
    Tr2Renderer.ReserveQuadListIndexBuffer(this.numStars);
    return true;
  }

  /**
   * All notified changes request a regenerated seeded stream (cpp:176-181).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} _name The changed member's name; unused, since any change marks the stream dirty.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(_name)
  {
    this._dirty = true;
    return true;
  }

  /**
   * Regenerates dirty storage, retaining the retry flag after failure (cpp:183-193).
   *
   * @implemented
   * @carbon
   * @param {number} _time The update time; unused.
   */
  Update(_time)
  {
    if (!this._dirty) return;
    this.ReleaseResources();
    if (this.PrepareResources()) this._dirty = false;
  }

  /**
   * Returns the assigned star material (header:78-81).
   *
   * @implemented
   * @carbon
   * @returns {Tr2Effect|null} The star material.
   */
  GetEffect()
  {
    return this.effect;
  }

  /**
   * Assigns the material without regenerating vertices (header:83-86).
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} effect The star material.
   */
  SetEffect(effect)
  {
    this.effect = effect;
  }

  /**
   * Submits the sprite quads through the existing shared index allocation (cpp:62-95).
   *
   * @adapted Submits the sprite quads through the existing shared index allocation (cpp:62-95)
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Receives the committed batch.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   */
  GetBatches(accumulator, perObjectData)
  {
    if (!this.effect || !this.display || this.numStars <= 0) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds them.
    const good = this.IsGood();
    const effectGood = this.effect.IsGood();
    if (!good || !effectGood) return;
    if (!this._vertexBuffer.IsValid() || this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;
    const indices = Tr2Renderer.GetQuadListIndexBuffer();
    if (!indices.IsValid()) return;
    // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, this._vertexBuffer, this._bytesPerVertex);
    batch.SetIndices(indices.GetBuffer(), indices.GetStride());
    batch.SetDrawIndexedInstanced(this.numStars * 6, 1, indices.GetStartIndex(), 0, 0);
    accumulator.Commit(batch);
  }

  static _declaration = new Tr2VertexDefinition();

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

/**
 * Packs StarfieldSpriteVertex (cpp:12-40): seven floats and four bytes.
 * Uses the shared TriSrand/TriRand stream (TriMath.cpp:972-996).
 * Padding is deterministically zero instead of native uninitialized padding.
 */
function GenerateVertices(stars)
{
  const bytes = new Uint8Array(stars.numStars * 4 * 32); // alloc: regenerated native vertex payload
  const view = new DataView(bytes.buffer);
  carbonRandom.triSrand(stars.seed);
  const unit = carbonRandom.triRand;
  const f = Math.fround;
  for (let index = 0; index < stars.numStars; index++)
  {
    const angle = f(f(unit() * 2) * f(Math.PI));
    const z = f(f(unit() - 0.5) * 2);
    const distance = unit();
    const radius = f(stars.minDist + f(f(stars.maxDist - stars.minDist) * f(distance * distance)));
    const ring = f(Math.sqrt(f(1 - f(z * z))));
    const x = f(f(radius * ring) * f(Math.cos(angle)));
    const y = f(f(radius * ring) * f(Math.sin(angle)));
    const positionZ = f(radius * z);
    const color = unit();
    const intensity = f(f(unit() * f(1 - stars.minFlashIntensity)) + stars.minFlashIntensity);
    const phase = unit();
    const rate = f(f(unit() * f(stars.maxFlashRate - stars.minFlashRate)) + stars.minFlashRate);
    const texture = carbonRandom.triRandInt(4);
    for (let corner = 0; corner < 4; corner++)
    {
      const offset = (index * 4 + corner) * 32;
      view.setFloat32(offset, x, true);
      view.setFloat32(offset + 4, y, true);
      view.setFloat32(offset + 8, positionZ, true);
      view.setFloat32(offset + 12, color, true);
      view.setFloat32(offset + 16, intensity, true);
      view.setFloat32(offset + 20, phase, true);
      view.setFloat32(offset + 24, rate, true);
      view.setUint8(offset + 28, corner);
      view.setUint8(offset + 29, texture);
    }
  }
  return bytes;
}

