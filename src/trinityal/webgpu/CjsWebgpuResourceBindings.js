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
 * Reads the selected program's slot of one register space at a stage register, or null.
 * @typedef {(stage: number, registerIndex: number) => BindingSlot|null} SlotReader
 */

/**
 * One program's bind-group entries and what is fixed about its bindings, made at its first commit and kept while
 * its bindings are the same list: each binding's register space and, for each stage it is visible to, its dense
 * slot in that space, read once from the program's register map, as Carbon's Commit reads the map once
 * (Tr2ResourceBindingsMetal.mm:248).
 * @typedef {object} ProgramEntries
 * @property {object[]} bindings The program's `GetBindings()` list these were made for.
 * @property {Array<object|null>} entries The resolved resources by binding index, refilled by each commit; null for a
 *   uniform.
 * @property {Uint8Array} uniform 1 for each uniform binding, which the constant buffers fill instead.
 * @property {Uint8Array} spaces Each binding's register space: SPACE_SRV, SPACE_UAV, SPACE_SAMPLER or SPACE_NONE.
 * @property {Int32Array} slots Three per binding, for the vertex, pixel and compute stages: its dense slot there, or
 *   -1 where it is not visible or the program does not use the register.
 * @property {Array<{buffer: object|null}|null>} records Each buffer binding's entry, by binding index, refilled by
 *   each commit; null for the other bindings.
 */

/**
 * An empty slot, Carbon's Resource() or Sampler(): no type, and empty handles.
 * @returns {BindingSlot}
 */
function createSlot()
{
  return { type: 0, buffer: new Tr2BufferAL(), texture: new Tr2TextureAL(), sampler: new Tr2SamplerStateAL(), colorSpace: 0 };
}

/**
 * The slot at a dense index of one register space, made on its first set and kept.
 * @param {Array<BindingSlot|undefined>} records The register space's slots.
 * @param {number} index The dense index.
 * @returns {BindingSlot}
 */
function SlotAt(records, index)
{
  let slot = records[index];
  if (slot === undefined) records[index] = slot = createSlot(); // alloc: the register's slot, kept
  return slot;
}

/** Maps each WebGPU visibility bit to its Carbon shader stage. */
const STAGE_OF_VISIBILITY = [ ShaderType.VERTEX_SHADER, ShaderType.PIXEL_SHADER, ShaderType.COMPUTE_SHADER ];

/** The register space a binding reads, as ProgramEntries.spaces holds it. */
const SPACE_NONE = 0, SPACE_SRV = 1, SPACE_UAV = 2, SPACE_SAMPLER = 3;

/**
 * The register space a binding reads: samplers, SRVs (textures and read-only storage buffers) or UAVs (storage
 * textures and writable storage buffers); none for the program's own constants and for uniforms.
 * @param {object} binding A program binding.
 * @returns {number} The space.
 */
function BindingSpace(binding)
{
  if (binding.sampler) return SPACE_SAMPLER;
  if (binding.texture) return SPACE_SRV;
  if (binding.storageTexture) return SPACE_UAV;
  if (binding.deviceBuffer || binding.buffer.type === "uniform") return SPACE_NONE;
  return binding.buffer.type === "storage" ? SPACE_UAV : SPACE_SRV;
}

/**
 * The entries of a program's bindings: each binding's register space and dense slots, read once from the register
 * map, and for a buffer binding the record its entry is.
 * @param {object[]} bindings The program's bindings.
 * @param {object} map The program's register map.
 * @returns {ProgramEntries}
 */
function CreateProgramEntries(bindings, map)
{
  const count = bindings.length;
  const uniform = new Uint8Array(count), spaces = new Uint8Array(count), slots = new Int32Array(count * 3).fill(-1); // alloc: once per program
  const entries = new Array(count).fill(null), records = new Array(count).fill(null);
  for (let i = 0; i < count; ++i)
  {
    const binding = bindings[i];
    if (binding.buffer && binding.buffer.type === "uniform")
    {
      uniform[i] = 1;
      continue;
    }
    if (!binding.sampler && !binding.texture && !binding.storageTexture) records[i] = { buffer: null }; // alloc: the binding's entry, refilled by each commit

    const space = BindingSpace(binding);
    spaces[i] = space;
    if (space === SPACE_NONE) continue;
    const registers = space === SPACE_SRV ? map.srvs : space === SPACE_UAV ? map.uavs : map.samplers;
    const used = space === SPACE_SRV ? map.srvCount : space === SPACE_UAV ? map.uavCount : map.samplerCount;

    // A binding two stages share was merged by the container because both read the same register; whichever
    // stage the material filled answers, so each visible stage keeps its slot.
    for (let k = 0; k < STAGE_OF_VISIBILITY.length; ++k)
    {
      if ((binding.visibility & (1 << k)) === 0) continue;
      const index = registers[STAGE_OF_VISIBILITY[k]][binding.registerIndex];
      if (index < used) slots[i * 3 + k] = index;
    }
  }
  return { bindings, entries, uniform, spaces, slots, records };
}

/**
 * The first filled slot of a binding, trying each stage it is visible to in turn.
 * @param {{srv: Array<BindingSlot|undefined>, uav: Array<BindingSlot|undefined>, sampler: Array<BindingSlot|undefined>}} records
 *   The register spaces' slots.
 * @param {ProgramEntries} programEntries The program's entries.
 * @param {number} index The binding's index.
 * @returns {BindingSlot|null} The slot, or null.
 */
function FindBindingSlot(records, programEntries, index)
{
  const space = programEntries.spaces[index];
  const list = space === SPACE_SRV ? records.srv : space === SPACE_UAV ? records.uav : records.sampler;
  const slots = programEntries.slots;
  for (let k = 0; k < 3; ++k)
  {
    const slotIndex = slots[index * 3 + k];
    if (slotIndex < 0) continue;
    const slot = list[slotIndex];
    if (slot !== undefined && slot.type !== 0) return slot;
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

/**
 * Resolves a reflected WebGPU binding through its Carbon stage and register.
 * @param {CjsWebgpuResourceBindings} bindings The bindings whose slots are read.
 * @param {ProgramEntries} programEntries The program's entries.
 * @param {number} index The binding's index.
 * @param {object|null} depth The depth texture attached when the commit runs (AttachedDepth).
 * @param {object} renderContext Supplies typed dummy resources.
 * @param {{written: Set, dummies: number}} storage The writable views and storage dummies handed out.
 * @returns {object} The resource.
 */
function resolveBinding(bindings, programEntries, index, depth, renderContext, storage)
{
  const binding = programEntries.bindings[index];
  if (binding.sampler)
  {
    const slot = FindBindingSlot(bindings._records, programEntries, index);
    // Metal's Tr2ResourceBindings::Sampler holds the state by value; Commit
    // reads its implementation (Tr2ResourceBindingsMetal.h/.mm).
    // The null sampler takes the backend dummy.
    const state = slot !== null && slot.type === 1 && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
    const sampler = state ? state.GetSampler() : null;

    return sampler ?? renderContext.GetDummySampler(binding.sampler.type);
  }

  if (binding.texture)
  {
    const slot = FindBindingSlot(bindings._records, programEntries, index);
    const texture = slot !== null && slot.type === 2 ? slot.texture : null;
    const dimension = binding.texture.viewDimension ?? "2d";
    const implementation = texture && texture.IsValid() ? texture.TrinityALImpl_GetObject() : null;
    const view = implementation
      ? implementation.GetDeviceTextureView(dimension, slot.colorSpace, binding.texture.sampleType, implementation === depth)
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
    const slot = FindBindingSlot(bindings._records, programEntries, index);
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
  const record = programEntries.records[index];
  if (binding.deviceBuffer)
  {
    record.buffer = binding.deviceBuffer;
    return record;
  }

  // A storage buffer: read-only ones are SRVs, writable ones UAVs.
  const slot = FindBindingSlot(bindings._records, programEntries, index);
  const resource = slot !== null && slot.type === 1 ? slot.buffer : null;
  const buffer = resource && resource.IsValid() ? resource.TrinityALImpl_GetObject().GetDeviceBuffer() : null;

  record.buffer = buffer ?? renderContext.GetNullBuffer(binding.buffer.minBindingSize ?? 16, "STORAGE");
  return record;
}

/**
 * Resolves the active program’s non-uniform resources into WebGPU entries.
 * @param {CjsWebgpuResourceBindings} bindings The bindings whose slots are read.
 * @param {object} renderContext Supplies typed dummy resources.
 * @param {ProgramEntries} programEntries The program's entries, overwritten in place.
 * @param {{written: Set, dummies: number}} storage The writable views and storage dummies handed out, reset here.
 * @param {object|null} depth The depth texture attached when the commit runs (AttachedDepth).
 * @returns {Array<object|null>} The resources by binding index; null for a uniform.
 */
export function resolveWebgpuBindings(bindings, renderContext, programEntries, storage, depth)
{
  if (storage.written.size) storage.written.clear();
  storage.dummies = 0;
  const uniform = programEntries.uniform, entries = programEntries.entries;
  for (let i = 0; i < entries.length; ++i)
  {
    if (uniform[i] === 1) continue;
    entries[i] = resolveBinding(bindings, programEntries, i, depth, renderContext, storage);
  }
  return entries;
}

/**
 * Reads the pixel sampler registers used by emulated addressing into `modes`, zeroing the rest of it.
 * @param {SlotReader} readSampler Reads a logical sampler slot.
 * @param {number} registerCount The number of registers covered.
 * @param {Float32Array} modes Receives U, V and W per register, packed as vec4 rows; at least `registerCount * 4` long.
 * @returns {Float32Array} `modes`.
 */
export function getWebgpuAddressModes(readSampler, registerCount, modes)
{
  modes.fill(0);
  for (let registerIndex = 0; registerIndex < registerCount; registerIndex += 1)
  {
    const slot = readSampler(ShaderType.PIXEL_SHADER, registerIndex);
    const state = slot && slot.type === 1 && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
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
   * The bind-group entries the last `Commit` resolved, by the program's binding index; null until the batch is
   * committed, and while it is, the batch is sealed (Carbon's m_sealed).
   * @type {Array<object|null>|null}
   */
  _entries = null;

  /** The depth texture that was attached when `_entries` was resolved: an attached depth is read through its copy. */
  _entriesDepth = null;

  /**
   * Each program's entries, overwritten by every commit for it: a program's keys never change, so its map is
   * refilled in place rather than made for every batch.
   * @type {WeakMap<CjsWebgpuShaderProgramAL, ProgramEntries>}
   */
  _entryMaps = new WeakMap();

  /**
   * The selected program's entries, looked up when the program is selected; null until its first commit.
   * @type {ProgramEntries|null}
   */
  _programEntries = null;

  /** The writable views and storage dummies a commit has handed out, reset by each. */
  _resolveStorage = { written: new Set(), dummies: 0 };

  /**
   * Reads the sampler slot at a stage register of the selected program, for emulated addressing.
   * @type {SlotReader}
   */
  _readSampler = (stage, registerIndex) => this._records.sampler[this._GetSamplerSlot(stage, registerIndex)] ?? null;

  /**
   * Selects the program whose register map places the following bindings, and
   * drops what was set for the previous one.
   * Carbon: Tr2ResourceBindings::SetProgram (Tr2ResourceBindingsMetal.mm:35-44).
   * @adapted also looks up the program's kept entries, so a commit does not.
   * @param {CjsWebgpuShaderProgramAL|null} program The program, or null.
   * @returns {void}
   */
  SetProgram(program)
  {
    if (program === this._program) return;
    this.Reset();
    this._program = program;
    this._programEntries = program === null ? null : this._entryMaps.get(program) ?? null;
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
   * The dense shader-resource slot of a stage register in the selected program's register map: the lookup in
   * Carbon's GetSrvSlot (Tr2ResourceBindingsMetal.mm:77-89).
   * @adapted Returns the index, -1 where the program does not use the register; the setters make GetSrvSlot's
   *   program test and BeginBatch themselves, so Commit's reads use the same lookup.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} The slot, or -1.
   */
  _GetSrvSlot(stage, registerIndex)
  {
    const map = this._program.GetRegisterMap();
    const index = map.srvs[stage][registerIndex];
    return index < map.srvCount ? index : -1;
  }

  /**
   * The dense unordered-access slot of a stage register in the selected program's register map: the lookup in
   * Carbon's GetUavSlot (Tr2ResourceBindingsMetal.mm:91-103).
   * @adapted Returns the index, -1 where the program does not use the register; the setters make GetUavSlot's
   *   program test and BeginBatch themselves, so Commit's reads use the same lookup.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} The slot, or -1.
   */
  _GetUavSlot(stage, registerIndex)
  {
    const map = this._program.GetRegisterMap();
    const index = map.uavs[stage][registerIndex];
    return index < map.uavCount ? index : -1;
  }

  /**
   * The dense sampler slot of a stage register in the selected program's register map: the lookup in Carbon's
   * GetSamplerSlot (Tr2ResourceBindingsMetal.mm:105-117).
   * @adapted Returns the index, -1 where the program does not use the register; the setters make GetSamplerSlot's
   *   program test and BeginBatch themselves, so Commit's reads use the same lookup.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} The slot, or -1.
   */
  _GetSamplerSlot(stage, registerIndex)
  {
    const map = this._program.GetRegisterMap();
    const index = map.samplers[stage][registerIndex];
    return index < map.samplerCount ? index : -1;
  }

  /**
   * Sets a buffer shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsMetal.mm:119-132).
   * @adapted Named overload; the handle is copied explicitly, and the colour-space word is zeroed.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._GetSrvSlot(stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const slot = SlotAt(this._records.srv, index);
    slot.type = 1;
    if (buffer) slot.buffer.Assign(buffer);
    else slot.buffer.Destroy();
    slot.texture.Destroy();
    slot.colorSpace = 0;
    return ALResult.S_OK;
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
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._GetSrvSlot(stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const slot = SlotAt(this._records.srv, index);
    slot.type = 2;
    if (texture) slot.texture.Assign(texture);
    else slot.texture.Destroy();
    slot.buffer.Destroy();
    slot.colorSpace = colorSpace;
    return ALResult.S_OK;
  }

  /**
   * Sets a buffer unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsMetal.mm:150-163).
   * @adapted Named overload; the handle is copied explicitly, and the mip word is zeroed.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__BufferAL(stage, registerIndex, buffer)
  {
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._GetUavSlot(stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const slot = SlotAt(this._records.uav, index);
    slot.type = 1;
    if (buffer) slot.buffer.Assign(buffer);
    else slot.buffer.Destroy();
    slot.texture.Destroy();
    slot.colorSpace = 0;
    return ALResult.S_OK;
  }

  /**
   * Sets a texture mip unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsMetal.mm:165-179).
   * @adapted Named overload; the handle is copied explicitly, and the mip is held in the colour-space word, as
   *   Metal's Resource union holds it.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [mip] The mip level.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__TextureAL(stage, registerIndex, texture, mip = 0)
  {
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._GetUavSlot(stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const slot = SlotAt(this._records.uav, index);
    slot.type = 2;
    if (texture) slot.texture.Assign(texture);
    else slot.texture.Destroy();
    slot.buffer.Destroy();
    slot.colorSpace = mip;
    return ALResult.S_OK;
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
   * @adapted The handle is copied explicitly, and the slot's colour-space word is zeroed: one slot shape serves the
   *   three register spaces.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2SamplerStateAL|null} sampler The sampler state.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSampler(stage, registerIndex, sampler)
  {
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._GetSamplerSlot(stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const slot = SlotAt(this._records.sampler, index);
    slot.type = 1;
    if (sampler) slot.sampler.Assign(sampler);
    else slot.sampler.Destroy();
    slot.colorSpace = 0;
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
      const bindings = this._program.GetBindings();
      let programEntries = this._programEntries;
      if (programEntries === null || programEntries.bindings !== bindings)
      {
        this._programEntries = programEntries = CreateProgramEntries(bindings, this._program.GetRegisterMap());
        this._entryMaps.set(this._program, programEntries);
      }
      this._entries = resolveWebgpuBindings(this, renderContext, programEntries, this._resolveStorage, depth);
      this._entriesDepth = depth;
    }
    return ALResult.S_OK;
  }

  /**
   * Gets the bind-group entries the last `Commit` resolved.
   * @returns {Array<object|null>|null} Entries by the program's binding index, or null before a commit.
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
    return getWebgpuAddressModes(this._readSampler, registerCount, modes);
  }
}

/** Tests the logical bounds before indexing the current program’s map. */
function isValidRegister(stage, registerIndex)
{
  return stage < ShaderType.SHADER_TYPE_COUNT && registerIndex < MAX_RESOURCES_IN_STAGE;
}
