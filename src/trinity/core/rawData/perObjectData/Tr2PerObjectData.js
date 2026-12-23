import { BeClasses } from "#exposure/registry";
// Source: trinity/Tr2PerObjectData.h (Tr2PerObjectData base)
//
// Per-object render data. Carries Carbon's uint64_t m_pickingPointer
// and is the value a renderable's GetPerObjectData
// returns and a batch references via SetPerObjectData.
//
// The upload lives here, as it does in Carbon: SetPerObjectDataToDevice calls
// FillAndSetConstants (Tr2RenderUtils.h), and this writes a Tr2ConstantBufferAL
// through the abstraction layer.
//
// ApplyConstantBuffers, the indirect-draw sibling, is unported: it takes a
// Tr2IndirectDrawBufferWriter and nothing on this path draws indirectly yet.

import { CjsConstantPayload } from "../CjsConstantPayload.js";
import { meta } from "#schema";
import * as CcpLog from "#logging";
import { ShaderType } from "#consts/render-context";
import { Tr2RenderUtils } from "../../Tr2RenderUtils.js";
import { PER_OBJECT_PS, PER_OBJECT_VS } from "../../Tr2Renderer.js";

/**
 * Per-object render data: the object id a batch is picked and identified by,
 * and the upload of its constant payloads through the abstraction layer.
 *
 * @abstract
 * @carbon
 */
@meta.define({ name: "Tr2PerObjectData", abstract: true })
export class Tr2PerObjectData
{
  /**
   * Carbon `uint64_t m_pickingPointer`, init list `m_pickingPointer( 0 )`
   * (Tr2PerObjectData.h:13, :33), held as a BigInt.
   *
   * @carbon
   */
  pickingPointer = 0n;

  /**
   * Pre-92483097 Tr2PerObjectData.h: the uint32 collision-set index. The
   * current header has no such member, so 0 is a neutral default.
   */
  userData = 0;

  /**
   * Over-capacity palettes already reported, so a frame loop reports each once.
   */
  static reportedBoneOverflows = new Set();

  /**
   * The bones a draw of this object reads, on a backend whose `BONE_BLOCK_CAPACITY`
   * carries them in a uniform block; null where the shader reads Carbon's ring.
   */
  boneBlock = null;

  /**
   * How many bones `boneBlock` holds.
   */
  boneBlockCount = 0;

  /**
   * Puts the fields back to the constructor's values, for the pool's next lease (TriPoolAllocator.Allocate__Object). A
   * subclass with fields of its own puts those back too, then calls this.
   *
   * @adapted JavaScript cannot run a constructor on pooled storage (placement new)
   * @returns {void}
   */
  Reconstruct()
  {
    this.pickingPointer = 0n;
    this.userData = 0;
    this.boneBlock = null;
    this.boneBlockCount = 0;
  }

  /**
   * Records the object's palette for the draw's bone block. Bones past the block's
   * capacity cannot reach the shader, so such an object says so once and does not
   * draw, rather than drawing with some of its bones missing.
   *
   * Carbon's shaders read the ring through a structured buffer; see the capability.
   *
   * @param {Float32Array} transforms The palette, twelve floats a bone.
   * @param {number} count How many bones.
   * @param {number} capacity The backend's `BONE_BLOCK_CAPACITY`.
   * @param {string} owner What the bones belong to, for the report.
   * @returns {void}
   */
  SetBoneBlock(transforms, count, capacity, owner)
  {
    if (!Tr2PerObjectData.fitsBoneBlock(count, capacity, owner)) return;

    this.boneBlock = transforms;
    this.boneBlockCount = count;
  }

  /**
   * Whether a palette fits the bone block, reporting once when it does not.
   *
   * @param {number} count How many bones.
   * @param {number} capacity The backend's `BONE_BLOCK_CAPACITY`.
   * @param {string} owner What the bones belong to, for the report.
   * @returns {boolean} Whether they fit.
   */
  static fitsBoneBlock(count, capacity, owner)
  {
    if (count <= capacity) return true;

    const report = `${owner}:${count}`;
    if (!Tr2PerObjectData.reportedBoneOverflows.has(report))
    {
      Tr2PerObjectData.reportedBoneOverflows.add(report);
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s has %s bones, past the %s a bone block carries; it will not draw.", owner, count, capacity);
    }

    return false;
  }

  /**
   * Pre-92483097 Tr2PerObjectData.h: the uint32 collision-set index.
   *
   * @param {number} value The collision-set index, stored as an unsigned integer.
   * @implemented
   */
  SetUserData(value)
  {
    this.userData = value >>> 0;
  }

  /**
   * Returns the pre-92483097 collision-set index without pointer interpretation.
   *
   * @returns {number} The collision-set index.
   * @implemented
   */
  GetUserData()
  {
    return this.userData;
  }

  /**
   * Native uint64_t, held exactly as BigInt; callers encode request-local identity.
   *
   * @param {bigint} pickingPointer The picking identity, kept to 64 unsigned bits.
   * @throws {TypeError} When the value is not a BigInt.
   * @adapted a JavaScript number holds 53 integer bits: the uint64 is a BigInt wrapped to 64 unsigned bits, and an
   *   explicit type test throws for any other type
   * @carbon
   */
  SetPickingPointer(pickingPointer)
  {
    if (typeof pickingPointer !== "bigint") throw new TypeError("Picking pointers require a BigInt.");
    // BigInt.asUintN makes a new BigInt at every call, and this runs for every drawn area: a value already in 64
    // unsigned bits is kept as it is.
    this.pickingPointer = pickingPointer >= 0n && pickingPointer <= 0xffffffffffffffffn
      ? pickingPointer
      : BigInt.asUintN(64, pickingPointer);
  }

  /**
   * Returns all 64 bits without conversion through a JavaScript Number.
   *
   * @returns {bigint} The picking identity.
   * @adapted a JavaScript number holds 53 integer bits: the uint64 is answered as a BigInt
   * @carbon
   */
  GetPickingPointer()
  {
    return this.pickingPointer;
  }

  /**
   * The payloads this object uploads, in binding order.
   *
   * DECLARED BY EACH SUBCLASS, because Carbon's differ in what they hold and
   * there is no single member shape to read. EveDecalPerObjectData owns a
   * vertex/pixel struct pair; EveChildSpherePinPerObjectData owns ONE payload
   * and Carbon uploads the same bytes to both per-object registers;
   * EveChildBehaviorSystemPerObjectData owns nothing and points at the payloads
   * of the object it decorates. A getter covers all three without anything
   * having to guess from properties.
   *
   * The base carries none, matching its empty upload.
   *
   * @returns {object[]} Leased `RawData` payloads.
   */
  GetPayloads()
  {
    return [];
  }

  /**
   * Uploads this object's per-object constants and binds them.
   *
   * AN EMPTY BODY, BECAUSE CARBON'S IS (`Tr2PerObjectData.cpp:29-32`). The base
   * declares the virtual and does nothing; `Tr2PerObjectDataStandard` and
   * `Tr2PerObjectDataSkinned` override it, and `Tr2PerObjectDataPSBuffer`
   * deliberately does not - allocating one of those uploads nothing, which is
   * its donor's behaviour rather than an omission here.
   *
   * The static `setPerObjectDataToDevice` below is the shared mechanism these
   * overrides call; this is the dispatch point Carbon's callers reach through.
   *
   * @implemented
   * @returns {number} How many payloads were uploaded; none, at this level.
   * @carbon
   */
  SetPerObjectDataToDevice()
  {
    return 0;
  }

  /**
   * The indirect-draw sibling.
   *
   * Carbon's base asserts rather than defaulting (`Tr2PerObjectData.cpp:34-37`),
   * so a call that reached here is a porting mistake and must not look valid.
   *
   * Adapted: Tr2IndirectDrawBufferWriter is unported and nothing on this path draws
   * indirectly; Carbon's base asserts here too.
   *
   * @adapted Tr2IndirectDrawBufferWriter is not ported, so neither of Carbon's parameters is declared; throws where
   *   Carbon's base body is only CCP_ASSERT( false ), which a release build compiles out
   * @carbon
   */
  ApplyConstantBuffers()
  {
    throw new Error("Tr2PerObjectData.ApplyConstantBuffers: indirect draw is unported.");
  }

  // Carbon Tr2RenderContextEnum::ShaderType (trinityal/Tr2RenderContextEnum.h:31-43).
  // The order is the bit order used by every constant-binding mask.

  /** Carbon's shader-type vocabulary, in its declared order. */
  static ShaderType = Object.freeze({
    VERTEX_SHADER: 0,
    PIXEL_SHADER: 1,
    COMPUTE_SHADER: 2,
    GEOMETRY_SHADER: 3,
    HULL_SHADER: 4,
    DOMAIN_SHADER: 5
  });

  /** A layout stage name to its shader-type bit. */
  static StageBits = Object.freeze({
    vs: 1 << 0,
    ps: 1 << 1,
    cs: 1 << 2,
    gs: 1 << 3,
    hs: 1 << 4,
    ds: 1 << 5
  });

  // Carbon's perFrameVsMask (Tr2PerObjectData.cpp:49-54): a payload declared
  // for the vertex stage is bound to the whole non-pixel family, because those
  // stages share the per-object vertex register. A struct declaring "vs" is
  // therefore asking for all five, exactly as Carbon's fill does.

  /** The stages a "vs" payload binds to, per Carbon's per-object VS mask. */
  static VertexFamilyMask =
    Tr2PerObjectData.StageBits.vs
    | Tr2PerObjectData.StageBits.cs
    | Tr2PerObjectData.StageBits.gs
    | Tr2PerObjectData.StageBits.hs
    | Tr2PerObjectData.StageBits.ds;

  // Carbon SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  // (Tr2PerObjectData.cpp:47-67 Standard, :75-96 Skinned). getConstantRecords
  // answers WHICH payload binds to WHICH stages for a given technique;
  // SetPerObjectDataToDevice above then uploads them. It is the join Carbon
  // makes per batch, where
  // RenderBatchGroup hoists currentShader->GetShaderTypeMask(technique) once per
  // group and passes it to every batch in that group.
  //
  // A zero mask binds nothing, matching FillAndSetConstants' early return
  // (Tr2RenderUtils.cpp:104-107), so a record is omitted rather than emitted
  // empty.
  //
  // DELIBERATE DEVIATION, because Carbon's two subclasses disagree and one
  // generic path cannot reproduce both. Tr2PerObjectDataStandard binds its
  // PIXEL payload UNMASKED - it passes the PIXEL_SHADER enum straight through,
  // so the pixel constant buffer is filled and bound even for a technique with
  // no pixel stage - while Tr2PerObjectDataSkinned gates the same payload on
  // (constantTypeMask & (1 << PIXEL_SHADER)). This port takes the gated form
  // for every struct; the unmasked form is a known Carbon defect.

  /**
   * Uploads this object's per-object constants and binds them.
   *
   * Carbon `Tr2PerObjectDataStandard::SetPerObjectDataToDevice`
   * (`Tr2PerObjectData.cpp:47-67`), which is two `FillAndSetConstants` calls
   * and nothing else.
   *
   * THE CPU HALF WAS ALREADY HERE - `getConstantRecords` below answers which
   * payload binds to which stages, gated on the technique's mask. What was
   * missing was this last hop, because it was believed to be work for the
   * `trinityal/webgpu` package rather than for Trinity calling the abstraction
   * layer. `FillAndSetConstants` is in `Tr2RenderUtils.h`, which is Trinity.
   *
   * ONE BUFFER PER STAGE, SUPPLIED BY THE CALLER, as Carbon does: the context
   * owns a small array of per-object constant buffers and hands the same ones
   * to every batch in a group, so the buffer is created once and refilled per
   * object rather than allocated per draw. A single payload shared by both
   * families reuses the vertex buffer at each family's distinct register.
   *
   * STATIC, TAKING THE DATA, WHERE CARBON'S IS A VIRTUAL ON IT - and this is
   * forced rather than chosen. Carbon dispatches on the subclass
   * (`Tr2PerObjectDataStandard` / `Tr2PerObjectDataSkinned`), but almost
   * nothing here is a `Tr2PerObjectData` instance: every renderable's
   * `GetPerObjectData` returns a plain `{ vs, ps }` pair of `RawData` records,
   * and only `EveChildCloud2` constructs the class at all. Written as an
   * instance method it would answer for `this` - which has no payloads - and
   * silently upload nothing. `getConstantRecords` beside it is static for the
   * same reason and takes the same argument.
   *
   * The payload's tier is fixed by its producer's class, not decided here. A
   * transient payload is leased from the frame's `TriPoolAllocator` and dies at
   * its `Clear`; a persistent one is a member its owner keeps across frames and
   * `Invalidate`s for re-upload (`EveSpaceObject2`). Both upload the same way.
   *
   * @param {object} objectData A `{ vs, ps }` pair (two payloads, two
   *   buffers), a single payload bound once to each declared stage the mask uses, a
   *   `Tr2PerObjectData` instance (read through `GetPayloads`), or null when
   *   the renderable produced none.
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask The technique's shader-type mask.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} How many payloads were uploaded.
   * @carbon
   */
  static setPerObjectDataToDevice(objectData, buffers, constantTypeMask, renderContext)
  {
    const mask = constantTypeMask >>> 0;

    if (!objectData || !mask) return 0;

    if (BeClasses.DynamicCast(objectData, CjsConstantPayload) !== null) return Tr2PerObjectData._setPayloadToDevice(objectData, buffers, mask, renderContext);

    let uploaded = 0;
    const owned = BeClasses.DynamicCast(objectData, Tr2PerObjectData);

    if (owned)
    {
      for (const payload of owned.GetPayloads()) uploaded += Tr2PerObjectData._setPayloadToDevice(payload, buffers, mask, renderContext);
      return uploaded;
    }

    if (objectData.vs) uploaded += Tr2PerObjectData._setPayloadToDevice(objectData.vs, buffers, mask, renderContext);
    if (objectData.ps) uploaded += Tr2PerObjectData._setPayloadToDevice(objectData.ps, buffers, mask, renderContext);
    return uploaded;
  }

  /**
   * Uploads one payload and binds it at the per-object registers of the stages it shares with the technique's mask.
   *
   * A shared payload still needs two register addresses: native sphere pins bind VS at b3 and PS at b4
   * (EveSpherePin.cpp:415-425). The shared bytes go up once, and that buffer is bound at each family's own register.
   *
   * @param {object} payload A constant payload.
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} mask The technique's shader-type mask.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} 1 when the payload was uploaded, else 0.
   */
  static _setPayloadToDevice(payload, buffers, mask, renderContext)
  {
    const stageMask = Tr2PerObjectData._stageMaskOf(payload, mask);
    const pixelMask = stageMask & Tr2PerObjectData.StageBits.ps;
    const vertexMask = stageMask & ~Tr2PerObjectData.StageBits.ps;
    const buffer = buffers[vertexMask ? ShaderType.VERTEX_SHADER : ShaderType.PIXEL_SHADER];

    // Carbon: each buffers[] pointer is non-null (Tr2PerObjectData.cpp:25-26).
    if (!stageMask) return 0;

    const data = payload.GetData();
    if (!Tr2RenderUtils.fillAndSetConstants(buffer, data, data.byteLength, vertexMask || pixelMask, vertexMask ? PER_OBJECT_VS : PER_OBJECT_PS, renderContext)) return 0;

    if (vertexMask && pixelMask) Tr2RenderUtils.setConstants(buffer, pixelMask, PER_OBJECT_PS, renderContext);
    return 1;
  }

  /**
   * The stages a payload's layout declares, as shader-type bits, that the technique's mask also has.
   *
   * @param {object} payload A constant payload.
   * @param {number} mask The technique's shader-type mask.
   * @returns {number} The shared stage bits; 0 for a layout that declares none.
   */
  static _stageMaskOf(payload, mask)
  {
    const stages = payload.GetLayout().stages;

    if (!stages) return 0;

    let declared = 0;

    for (let index = 0; index < stages.length; index++)
    {
      const stage = stages[index];
      declared |= stage === "vs"
        ? Tr2PerObjectData.VertexFamilyMask
        : (Tr2PerObjectData.StageBits[stage] ?? 0);
    }

    return declared & mask;
  }

  /**
   * The per-object constant records to bind for a technique's shader-type mask:
   * one entry per payload that has a stage in common with the mask, carrying the
   * bytes and the stages to bind them to. Accepts a single record, a { vs, ps }
   * pair, or null, which is every shape a renderable's GetPerObjectData returns.
   *
   * @param {Tr2PerObjectData|object|null} objectData A family record, a single payload, a `{ vs, ps }` pair, or null.
   * @param {number} shaderTypeMask The technique's shader-type mask.
   * @returns {Array<{stageMask: number, payload: object, data: Float32Array, struct: (string|null)}>} The records to bind; empty for null data or a zero mask.
   */
  static getConstantRecords(objectData, shaderTypeMask)
  {
    const mask = shaderTypeMask >>> 0;

    if (!objectData || !mask) return [];

    const records = [];

    for (const payload of Tr2PerObjectData._payloadsOf(objectData))
    {
      const stageMask = Tr2PerObjectData._stageMaskOf(payload, mask);

      if (stageMask)
      {
        records.push({
          stageMask,
          payload,
          data: payload.GetData(),
          struct: payload.GetStruct()
        });
      }
    }

    return records;
  }

  /**
   * The payloads carried by a family instance, a single payload, or a
   * { vs, ps } pair.
   *
   * The pair form is what producers not yet moved onto a Carbon class return.
   * `BeClasses.DynamicCast` is the one sanctioned type test on a class we own and it
   * answers on `extends` lineage, so it separates the two without probing for
   * properties or methods.
   *
   * @param {Tr2PerObjectData|object} objectData A family record, a single payload, or a `{ vs, ps }` pair.
   * @returns {object[]} The payloads.
   */
  static _payloadsOf(objectData)
  {
    if (BeClasses.DynamicCast(objectData, CjsConstantPayload) !== null) return [ objectData ];

    const owned = BeClasses.DynamicCast(objectData, Tr2PerObjectData);

    if (owned) return owned.GetPayloads();

    return [ objectData.vs, objectData.ps ].filter(Boolean);
  }
}
