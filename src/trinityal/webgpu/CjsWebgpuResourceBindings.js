// Source: trinity/trinityal/metal/Tr2ResourceBindingsMetal.h
// Source: trinity/trinityal/metal/Tr2ResourceBindingsMetal.mm
import { meta } from "#schema";
import { ALResult } from "../ALResult.js";
import { Tr2BufferAL } from "../Tr2BufferAL/Tr2BufferAL.js";
import { Tr2TextureAL } from "../Tr2TextureAL/Tr2TextureAL.js";
import { Tr2SamplerStateAL } from "../Tr2SamplerStateAL/Tr2SamplerStateAL.js";
import { MAX_RESOURCES_IN_STAGE } from "../Tr2RegisterMapAL/Tr2RegisterMapAL.js";
import { ShaderType } from "#consts/render-context";

/** @import { CjsWebgpuShaderProgramAL } from "./CjsWebgpuShaderProgramAL.js" */

/**
 * One resource or sampler slot: Carbon's Resource or Sampler (Tr2ResourceBindingsMetal.h:59-90), which hold their
 * handles by value. A slot is made once per register and kept; a setter assigns into it and Clear empties it.
 * @typedef {object} BindingSlot
 * @property {number} type 0 for an empty slot, 1 for a buffer or sampler, 2 for a texture (Carbon's Type).
 * @property {Tr2BufferAL} buffer The slot's buffer.
 * @property {Tr2TextureAL} texture The slot's texture.
 * @property {Tr2SamplerStateAL} sampler The slot's sampler, for a sampler slot.
 * @property {number} colorSpace An SRV's `Tr2ColorSpace`, or a UAV's mip.
 */

/**
 * An empty slot, Carbon's Resource() or Sampler(): no type, and empty handles.
 * @returns {BindingSlot}
 */
function createSlot()
{
  return { type: 0, buffer: new Tr2BufferAL(), texture: new Tr2TextureAL(), sampler: new Tr2SamplerStateAL(), colorSpace: 0 };
}

const REGISTER_GROUPS = {
  srv: { indices: "srvs", size: "srvCount" },
  uav: { indices: "uavs", size: "uavCount" },
  sampler: { indices: "samplers", size: "samplerCount" }
};

/** Maps each WebGPU visibility bit to its Carbon shader stage. */
const STAGE_OF_VISIBILITY = [ ShaderType.VERTEX_SHADER, ShaderType.PIXEL_SHADER, ShaderType.COMPUTE_SHADER ];

/**
 * The logical slot a binding reads, trying each stage it is visible to.
 *
 * A binding two stages share was merged by the container because both read
 * the same register; whichever stage the material filled answers.
 */
function findBindingSlot(readSlot, kind, binding)
{
  for (let i = 0; i < STAGE_OF_VISIBILITY.length; ++i)
  {
    if ((binding.visibility & (1 << i)) === 0) continue;
    const stage = STAGE_OF_VISIBILITY[i];

    const slot = readSlot(kind, stage, binding.registerIndex);
    if (slot && slot.type !== 0) return slot;
  }

  return null;
}

/**
 * The depth texture a pass opened now would have attached.
 * @param {object} renderContext The context.
 * @returns {object|null} Its implementation, or null.
 */
function AttachedDepth(renderContext)
{
  const depth = renderContext.GetDepthStencil();
  return depth ? depth.TrinityALImpl_GetObject() : null;
}

/** Resolves a reflected WebGPU binding through its Carbon stage and register. */
function resolveBinding(readSlot, binding, renderContext, storage)
{
  if (binding.sampler)
  {
    const slot = findBindingSlot(readSlot, "sampler", binding);
    // Metal's Tr2ResourceBindings::Sampler holds the state by value; Commit
    // reads its implementation (Tr2ResourceBindingsMetal.h/.mm).
    // The null sampler takes the backend dummy.
    const state = slot !== null && slot.type === 1 && slot.sampler && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
    const sampler = state ? state.GetSampler() : null;

    return sampler ?? renderContext.GetDummySampler(binding.sampler.type);
  }

  if (binding.texture)
  {
    const slot = findBindingSlot(readSlot, "srv", binding);
    const texture = slot !== null && slot.type === 2 ? slot.texture : null;
    const dimension = binding.texture.viewDimension ?? "2d";
    const implementation = texture && texture.IsValid() ? texture.TrinityALImpl_GetObject() : null;
    const view = implementation
      ? implementation.GetDeviceTextureView(dimension, slot.colorSpace, binding.texture.sampleType, implementation === AttachedDepth(renderContext))
      : null;

    return view ?? renderContext.GetDummyTexture(dimension, binding.texture.sampleType);
  }

  // A storage texture is a UAV bound at one mip; the description keeps the mip
  // in the slot's colour-space word (Tr2ResourceBindingsMetal.h Resource union).
  //
  // WEBGPU REFUSES TWO WRITABLE BINDINGS OF ONE SUBRESOURCE in a dispatch or
  // draw, where D3D allows them: Carbon binds CORTAO's pack slots past the
  // last mip to the last mip (Tr2SSAO.cpp:659-665), and the kernel never
  // writes those slots. A repeat takes a dummy instead, as an empty slot
  // does, and each dummy is the slot's own, so no two dummies alias either.
  // A texture's storage view is cached per mip, so the view is the
  // subresource's identity.
  if (binding.storageTexture)
  {
    const slot = findBindingSlot(readSlot, "uav", binding);
    const texture = slot !== null && slot.type === 2 ? slot.texture : null;
    const storageTexture = binding.storageTexture;
    const view = texture && texture.IsValid()
      ? texture.TrinityALImpl_GetObject().GetDeviceStorageView(storageTexture.viewDimension, slot.colorSpace)
      : null;
    const writable = storageTexture.access !== "read-only";

    if (view && !(writable && storage.written.has(view)))
    {
      if (writable) storage.written.add(view);
      return view;
    }

    return renderContext.GetDummyStorageTexture(storageTexture.format, storageTexture.viewDimension, storage.dummies++);
  }

  // The shader's own constants, which its program holds (CjsWebgpuShaderProgramAL.Create).
  if (binding.deviceBuffer) return { buffer: binding.deviceBuffer };

  // A storage buffer: read-only ones are SRVs, writable ones UAVs.
  const kind = binding.buffer.type === "storage" ? "uav" : "srv";
  const slot = findBindingSlot(readSlot, kind, binding);
  const resource = slot !== null && slot.type === 1 ? slot.buffer : null;
  const buffer = resource && resource.IsValid() ? resource.TrinityALImpl_GetObject().GetDeviceBuffer() : null;

  return { buffer: buffer ?? renderContext.GetNullBuffer(binding.buffer.minBindingSize ?? 16, "STORAGE") };
}

// Each binding's `group:binding` entry key, made once per binding.
const BINDING_KEYS = new WeakMap();

/**
 * A binding's entry key.
 * @param {object} binding A program binding.
 * @returns {string} `group:binding`.
 */
function BindingKey(binding)
{
  let key = BINDING_KEYS.get(binding);
  if (key === undefined) BINDING_KEYS.set(binding, key = binding.group + ":" + binding.binding);
  return key;
}

/**
 * Resolves the active program’s non-uniform resources into WebGPU entries.
 * @param {object} program The backend shader program.
 * @param {Function} readSlot Reads a logical resource or sampler slot.
 * @param {object} renderContext Supplies typed dummy resources.
 * @param {Map<string, object>} entries Receives the resources; one holding only this program's keys is overwritten in place.
 * @param {{written: Set, dummies: number}} storage The writable views and storage dummies handed out, reset here.
 * @returns {Map<string, object>} Resources keyed by group and binding.
 */
export function resolveWebgpuBindings(program, readSlot, renderContext, entries, storage)
{
  if (storage.written.size) storage.written.clear();
  storage.dummies = 0;
  const bindings = program.GetBindings();
  for (let i = 0; i < bindings.length; ++i)
  {
    const binding = bindings[i];
    if (binding.buffer && binding.buffer.type === "uniform") continue;
    entries.set(BindingKey(binding), resolveBinding(readSlot, binding, renderContext, storage));
  }
  return entries;
}

/**
 * Reads the pixel sampler registers used by emulated addressing into `modes`, zeroing the rest of it.
 * @param {Function} readSlot Reads a logical sampler slot.
 * @param {number} registerCount The number of registers covered.
 * @param {Float32Array} modes Receives U, V and W per register, packed as vec4 rows; at least `registerCount * 4` long.
 * @returns {Float32Array} `modes`.
 */
export function getWebgpuAddressModes(readSlot, registerCount, modes)
{
  modes.fill(0);
  for (let registerIndex = 0; registerIndex < registerCount; registerIndex += 1)
  {
    const slot = readSlot("sampler", ShaderType.PIXEL_SHADER, registerIndex);
    const state = slot && slot.type === 1 && slot.sampler && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
    const description = state ? state.GetDescription() : null;
    if (!description) continue;
    const offset = registerIndex * 4;
    modes[offset] = description.addressU;
    modes[offset + 1] = description.addressV;
    modes[offset + 2] = description.addressW;
  }
  return modes;
}

/**
 * Retains direct resources for the program selected by the render context.
 * Carbon: Tr2ResourceBindings (trinity/trinityal/metal/Tr2ResourceBindingsMetal.h:27-55)
 * @carbon
 */
@meta.define({ name: "CjsWebgpuResourceBindings" })
export class CjsWebgpuResourceBindings
{
  /**
   * m_program: the program whose register map places the bindings, or null.
   * @type {CjsWebgpuShaderProgramAL|null}
   */
  _program = null;

  /**
   * m_srvs, m_uavs and m_samplers: each register space's slots in the
   * program's dense order.
   * @type {{ srv: Array<BindingSlot|undefined>, uav: Array<BindingSlot|undefined>, sampler: Array<BindingSlot|undefined> }}
   */
  _records = { srv: [], uav: [], sampler: [] };

  /**
   * The bind-group entries the last `Commit` resolved; null until the batch is
   * committed, and while it is, the batch is sealed (Carbon's m_sealed).
   * @type {Map<string, object>|null}
   */
  _entries = null;

  /** The depth texture that was attached when `_entries` was resolved: an attached depth is read through its copy. */
  _entriesDepth = null;

  /**
   * Each program's entries map, overwritten by every commit for it: a program's keys never change, so its map is
   * refilled in place rather than made for every batch.
   */
  _entryMaps = new WeakMap();

  /** The writable views and storage dummies a commit has handed out, reset by each. */
  _resolveStorage = { written: new Set(), dummies: 0 };

  /**
   * Reads the slot at a stage register of the selected program, in one register space.
   * @type {(kind: "srv"|"uav"|"sampler", stage: number, registerIndex: number) => BindingSlot|null}
   */
  _readSlot = (kind, stage, registerIndex) => this._records[kind][this._SlotIndex(kind, stage, registerIndex)] ?? null;

  /**
   * Selects the program whose register map places the following bindings, and
   * drops what was set for the previous one.
   * Carbon: Tr2ResourceBindings::SetProgram (Tr2ResourceBindingsMetal.mm:35-44).
   * @implemented
   * @param {CjsWebgpuShaderProgramAL|null} program The program, or null.
   * @returns {void}
   */
  SetProgram(program)
  {
    if (program === this._program) return;
    this.Reset();
    this._program = program;
  }

  /**
   * The program the bindings are for, or null.
   * Carbon: Tr2ResourceBindings::GetProgram (Tr2ResourceBindingsMetal.h:35-38).
   * @implemented
   * @returns {CjsWebgpuShaderProgramAL|null} The program.
   */
  GetProgram()
  {
    return this._program;
  }

  /**
   * Drops every binding and keeps the selected program.
   * Carbon: Tr2ResourceBindings::Reset (Tr2ResourceBindingsMetal.mm:68-75).
   * @implemented
   * @returns {number} `S_OK`.
   */
  Reset()
  {
    this.Clear();
    this._entries = null;
    return ALResult.S_OK;
  }

  /**
   * Empties the selected program's slots; without a program there is nothing to empty.
   * Carbon: Tr2ResourceBindings::Clear (Tr2ResourceBindingsMetal.mm:23-33).
   * @adapted The slots are arrays that hold only what the program placed, so they are emptied rather than refilled
   *   to the register counts, and each slot's handle copy is released.
   * @returns {void}
   */
  Clear()
  {
    if (!this._program) return;
    this._Clear(this._records.srv);
    this._Clear(this._records.uav);
    this._Clear(this._records.sampler);
  }

  /**
   * Drops every binding and the program, as the render context does at EndScene and when it is destroyed.
   * Carbon: Tr2ResourceBindings::Discard (Tr2ResourceBindingsMetal.mm:59-66).
   * @implemented
   * @returns {void}
   */
  Discard()
  {
    this.Clear();
    this._program = null;
    this._entries = null;
  }

  /**
   * Drops the previous batch when the first setter of a new one runs.
   * Carbon: Tr2ResourceBindings::BeginBatch (Tr2ResourceBindingsMetal.mm:46-57).
   * @implemented
   * @returns {void}
   */
  _BeginBatch()
  {
    if (this._entries) this.Reset();
  }

  /**
   * Empties each slot in one register space, releasing its handles, as Carbon fills them with Resource() and
   * Sampler(): one space of Carbon's Tr2ResourceBindings::Clear (Tr2ResourceBindingsMetal.mm:23-33). The slots are kept
   * for the next setters.
   * @param {Array<BindingSlot|undefined>} records The register space's slots.
   * @returns {void}
   */
  _Clear(records)
  {
    for (let i = 0; i < records.length; ++i)
    {
      const slot = records[i];
      if (slot === undefined) continue;
      slot.type = 0;
      slot.buffer.Destroy();
      slot.texture.Destroy();
      slot.sampler.Destroy();
      slot.colorSpace = 0;
    }
  }

  /**
   * Finds the dense slot of a stage register in the selected program's
   * register map, as each of Carbon's Get*Slot does (Tr2ResourceBindingsMetal.mm:77-117).
   * @adapted One lookup serves the three register spaces, named by `kind`.
   * @param {"srv"|"uav"|"sampler"} kind The register space.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} The slot, or -1 where the program does not use the register.
   */
  _SlotIndex(kind, stage, registerIndex)
  {
    const group = REGISTER_GROUPS[kind];
    const map = this._program.GetRegisterMap();
    const index = map[group.indices][stage][registerIndex];
    return index < map[group.size] ? index : -1;
  }

  /**
   * Sets a buffer shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsMetal.mm:119-132).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._Set("srv", stage, registerIndex, buffer, "buffer", 1, 0);
  }

  /**
   * Sets a texture shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsMetal.mm:134-148).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [colorSpace] The `Tr2ColorSpace` it is read in.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = 0)
  {
    return this._Set("srv", stage, registerIndex, texture, "texture", 2, colorSpace);
  }

  /**
   * Sets a buffer unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsMetal.mm:150-163).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__BufferAL(stage, registerIndex, buffer)
  {
    return this._Set("uav", stage, registerIndex, buffer, "buffer", 1, 0);
  }

  /**
   * Sets a texture mip unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsMetal.mm:165-179).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [mip] The mip level.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__TextureAL(stage, registerIndex, texture, mip = 0)
  {
    return this._Set("uav", stage, registerIndex, texture, "texture", 2, mip);
  }

  /**
   * Refuses a shader-resource heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1970-1973); Metal binds one
   * (Tr2ResourceBindingsMetal.mm:181-193).
   * @notSupported WebGPU has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSrvHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Refuses an unordered-access heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1976-1979); Metal binds one
   * (Tr2ResourceBindingsMetal.mm:195-207).
   * @notSupported WebGPU has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetUavHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Refuses a sampler heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1982-1985); Metal binds one
   * (Tr2ResourceBindingsMetal.mm:223-235).
   * @notSupported WebGPU has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSamplerHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Sets a sampler at a stage register.
   * Carbon: Tr2ResourceBindings::SetSampler (Tr2ResourceBindingsMetal.mm:209-221).
   * @adapted The handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2SamplerStateAL|null} sampler The sampler state.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSampler(stage, registerIndex, sampler)
  {
    return this._Set("sampler", stage, registerIndex, sampler, "sampler", 1, 0);
  }

  /**
   * Writes a slot; a register the program does not use, or no selected
   * program, writes nothing, as each Get*Slot's null does
   * (Tr2ResourceBindingsMetal.mm:77-117).
   * @adapted Every setter shares one body.
   * @param {"srv"|"uav"|"sampler"} kind The register space.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|Tr2TextureAL|Tr2SamplerStateAL|null} value The handle; null empties the slot's handle.
   * @param {"buffer"|"texture"|"sampler"} field The slot field the value is assigned to.
   * @param {number} type The slot's Carbon `Type`.
   * @param {number} viewParameter An SRV's `Tr2ColorSpace`, or a UAV's mip.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  _Set(kind, stage, registerIndex, value, field, type, viewParameter)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._SlotIndex(kind, stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const records = this._records[kind];
    let slot = records[index];
    if (slot === undefined) records[index] = slot = createSlot(); // alloc: the register's slot, kept
    // Carbon assigns the slot's handle of the value's kind and resets the other (Tr2ResourceBindingsMetal.mm:119-179).
    if (value) slot[field].Assign(value);
    else slot[field].Destroy();
    if (field === "buffer") slot.texture.Destroy();
    else if (field === "texture") slot.buffer.Destroy();
    slot.type = type;
    // Metal’s Resource union holds SRV color space or UAV mip.
    slot.colorSpace = viewParameter;
    return ALResult.S_OK;
  }

  /**
   * Resolves the batch into bind-group entries and seals it; a sealed batch
   * resolves once.
   * Carbon: Tr2ResourceBindings::Commit (Tr2ResourceBindingsMetal.mm:237-416).
   * @adapted A WebGPU bind group must be complete, so every slot resolves to
   *   a resource or the backend's typed dummy.
   * @param {object} renderContext The context that supplies the dummies.
   * @returns {number} `E_INVALIDCALL` with no selected program, otherwise `S_OK`.
   */
  Commit(renderContext)
  {
    if (!this._program) return ALResult.E_INVALIDCALL;
    const depth = AttachedDepth(renderContext);
    if (!this._entries || this._entriesDepth !== depth)
    {
      let entries = this._entryMaps.get(this._program);
      if (entries === undefined) this._entryMaps.set(this._program, entries = new Map());
      this._entries = resolveWebgpuBindings(this._program, this._readSlot, renderContext, entries, this._resolveStorage);
      this._entriesDepth = depth;
    }
    return ALResult.S_OK;
  }

  /**
   * Gets the bind-group entries the last `Commit` resolved.
   * @returns {Map<string, object>|null} Entries keyed by `group:binding`, or null before a commit.
   */
  GetEntries()
  {
    return this._entries;
  }

  /**
   * Reads the address modes of the pixel samplers, for emulated addressing.
   * @param {number} registerCount The number of sampler registers covered.
   * @param {Float32Array} modes Receives U, V and W per register, a vec4 each; the rest of it is zeroed.
   * @returns {Float32Array} `modes`.
   */
  GetAddressModes(registerCount, modes)
  {
    return getWebgpuAddressModes(this._readSlot, registerCount, modes);
  }
}

/** Tests the logical bounds before indexing the current program’s map. */
function isValidRegister(stage, registerIndex)
{
  return stage < ShaderType.SHADER_TYPE_COUNT && registerIndex < MAX_RESOURCES_IN_STAGE;
}
