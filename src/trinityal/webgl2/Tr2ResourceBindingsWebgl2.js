// Source: trinity/trinityal/dx11/Tr2ResourceBindingsDx11.h
// Source: trinity/trinityal/dx11/Tr2ResourceBindingsDx11.cpp
import { meta } from "#schema";
import { ALResult } from "../ALResult.js";
import { Tr2BufferAL } from "../Tr2BufferAL/Tr2BufferAL.js";
import { Tr2TextureAL } from "../Tr2TextureAL/Tr2TextureAL.js";
import { Tr2SamplerStateAL } from "../Tr2SamplerStateAL/Tr2SamplerStateAL.js";
import { MAX_RESOURCES_IN_STAGE } from "../Tr2RegisterMapAL/Tr2RegisterMapAL.js";
import { ShaderType } from "#consts/render-context";
import { CARBON_BACKEND_ADDRESS_MODES_SYMBOL } from "#resource/format";

/** @import { Tr2ShaderProgramALWebgl2 } from "./Tr2ShaderProgramALWebgl2.js" */

/**
 * One shader-resource slot: Carbon's Resource (Tr2ResourceBindingsDx11.h:63-80), made once and assigned in place.
 * @typedef {object} SrvSlot
 * @property {Tr2TextureAL} texture The texture, uncreated unless `type` is RESOURCE_TEXTURE.
 * @property {Tr2BufferAL} buffer The buffer, uncreated unless `type` is RESOURCE_BUFFER.
 * @property {number} type RESOURCE_NONE, RESOURCE_BUFFER or RESOURCE_TEXTURE.
 * @property {number} colorSpace The `Tr2ColorSpace` a texture is read in.
 */

/**
 * One sampler slot: Carbon's Sampler (Tr2ResourceBindingsDx11.h:82-92), made once and assigned in place.
 * @typedef {object} SamplerSlot
 * @property {Tr2SamplerStateAL} sampler The sampler state, uncreated unless `type` is SAMPLER_SET.
 * @property {number} type SAMPLER_NONE or SAMPLER_SET.
 */

/**
 * One texture unit a commit resolved, kept and refilled by each commit.
 * @typedef {object} Webgl2Unit
 * @property {number} unit The GLSL texture unit.
 * @property {Tr2BufferAL|Tr2TextureAL|null} resource The slot's resource, or null.
 * @property {number} colorSpace The `Tr2ColorSpace` the texture is read in.
 * @property {boolean} isBuffer Whether the resource is a buffer.
 * @property {object|null} sampler The paired sampler implementation, or null.
 * @property {boolean} samplerConflict Whether the resource is sampled through more than one sampler.
 * @property {object|null} rawDepthLinearState The program's raw-depth switch for the unit, or null.
 * @property {boolean} isPacked Whether the unit is a packed local-light pair.
 * @property {object|null} packedLocalLights The packed pair's texture source, null for an empty or unpacked unit.
 */

const REGISTER_COUNTS = { srvs: "srvCount", uavs: "uavCount", samplers: "samplerCount" };

/** Resource::Type (Tr2ResourceBindingsDx11.h:65-70). */
const RESOURCE_NONE = 0, RESOURCE_BUFFER = 1, RESOURCE_TEXTURE = 2;

/** Sampler::Type (Tr2ResourceBindingsDx11.h:84-88). */
const SAMPLER_NONE = 0, SAMPLER_SET = 1;

/**
 * A shader-resource slot's resource.
 * @param {SrvSlot} slot A slot whose type is not RESOURCE_NONE.
 * @returns {Tr2BufferAL|Tr2TextureAL} The buffer or the texture.
 */
function SlotResource(slot)
{
  return slot.type === RESOURCE_BUFFER ? slot.buffer : slot.texture;
}

/**
 * Empties a shader-resource slot, Carbon's `Resource()` fill (Tr2ResourceBindingsDx11.cpp:58): its handles let go.
 * @param {SrvSlot} slot The slot.
 */
function ClearSrvSlot(slot)
{
  slot.texture.Destroy();
  slot.buffer.Destroy();
  slot.type = RESOURCE_NONE;
  slot.colorSpace = 0;
}

/**
 * Lays out the linked GLSL texture units using logical registers and sampler pairing, into kept unit records.
 * @param {object} program The linked WebGL2 program.
 * @param {Function} readResource The source of logical shader-resource slots.
 * @param {Function} readSampler The source of logical sampler slots.
 * @param {Webgl2Unit[]} units The unit records, refilled and sized to the program's textures.
 * @returns {Webgl2Unit[]} `units`.
 */
export function placeWebgl2Units(program, readResource, readSampler, units)
{
  const textures = program.GetTextures();
  for (let i = 0; i < textures.length; ++i)
  {
    const texture = textures[i];
    const unit = units[i] ?? (units[i] = {
      unit: 0, resource: null, colorSpace: 0, isBuffer: false, sampler: null, samplerConflict: false,
      rawDepthLinearState: null, isPacked: false, packedLocalLights: null
    }); // alloc: a unit record the bindings keep
    unit.unit = texture.unit;
    if (texture.localLightRole === "packed-texture")
    {
      // A pair that is incomplete, not two valid buffers, or not representable
      // commits an empty unit, as dx11 binds a null SRV for a slot without a
      // valid resource (Tr2ResourceBindingsDx11.cpp:321-341, :445-457). The null
      // SRV reads zero and GL has no null binding, so the render context binds a
      // texture of zeros to the empty unit. A register outside the program's map
      // reads no slot.
      const indices = readResource(texture.stage, texture.lightIndexRegister);
      const data = readResource(texture.stage, texture.lightDataRegister);
      const packedLocalLights = texture.format === "RGBA32UI"
        && indices !== null && indices.type === RESOURCE_BUFFER && data !== null && data.type === RESOURCE_BUFFER
        && indices.buffer.IsValid() && data.buffer.IsValid()
        ? indices.buffer.TrinityALImpl_GetObject()._GetPackedShaderResource(data.buffer.TrinityALImpl_GetObject(), texture.width, texture.dataTexelBase)
        : null;
      unit.resource = packedLocalLights ? indices.buffer : null;
      unit.colorSpace = 0;
      unit.isBuffer = true;
      unit.sampler = null;
      unit.samplerConflict = false;
      unit.rawDepthLinearState = null;
      unit.isPacked = true;
      unit.packedLocalLights = packedLocalLights;
      continue;
    }
    const slot = texture.kind === "uavTexture" || texture.kind === "uavRead"
      ? null
      : readResource(texture.stage, texture.registerIndex);

    unit.resource = slot === null ? null : SlotResource(slot);
    unit.colorSpace = slot === null ? 0 : slot.colorSpace;
    unit.isBuffer = slot !== null && slot.type === RESOURCE_BUFFER;
    unit.sampler = texture.samplerRegister === null ? null : readSampler(texture.stage, texture.samplerRegister);
    unit.samplerConflict = texture.samplerConflict;
    unit.rawDepthLinearState = texture.rawDepthLinearState ?? null;
    unit.isPacked = false;
    unit.packedLocalLights = null;
  }
  units.length = textures.length;
  return units;
}

/**
 * Maps authored paired-sampler modes to the corresponding GLSL address uniforms, into a kept map.
 * @param {object} program The linked WebGL2 program.
 * @param {Function} readSampler The source of logical sampler slots.
 * @param {Map<object, Float32Array>} addressModes Packed U, V and W modes by linked uniform, each set anew.
 * @returns {Map<object, Float32Array>} `addressModes`.
 */
export function placeWebgl2AddressModes(program, readSampler, addressModes)
{
  const bindings = program.GetConstantBuffers();
  const textures = program.GetTextures();
  for (let i = 0; i < bindings.length; ++i)
  {
    const binding = bindings[i];
    if (binding.symbol !== CARBON_BACKEND_ADDRESS_MODES_SYMBOL) continue;
    // alloc: a new array per commit, as the render context uploads a uniform when its array changes
    const modes = new Float32Array(binding.sizeInVec4 * 4);
    addressModes.set(binding, modes);
    for (let j = 0; j < textures.length; ++j)
    {
      const texture = textures[j];
      if (texture.stage !== binding.stage || texture.samplerRegister === null
        || texture.registerIndex >= binding.sizeInVec4) continue;
      const sampler = readSampler(texture.stage, texture.samplerRegister);
      const description = sampler ? sampler.GetDescription() : null;
      if (!description) continue;
      const offset = texture.registerIndex * 4;
      modes[offset] = description.addressU;
      modes[offset + 1] = description.addressV;
      modes[offset + 2] = description.addressW;
    }
  }
  return addressModes;
}

/**
 * Retains direct resources for the selected WebGL2 program.
 * Carbon: Tr2ResourceBindings (trinity/trinityal/dx11/Tr2ResourceBindingsDx11.h:27-60)
 * @carbon
 */
@meta.define({ name: "Tr2ResourceBindingsWebgl2" })
export class Tr2ResourceBindingsWebgl2
{
  /**
   * m_program: the program whose register map places the bindings, or null.
   * @type {Tr2ShaderProgramALWebgl2|null}
   */
  _program = null;

  /**
   * m_srvs: the shader-resource slots in the program's dense order, made as a register first needs one and kept.
   * @type {SrvSlot[]}
   */
  _srvs = [];

  /**
   * m_samplers: the sampler slots in the program's dense order, made as a register first needs one and kept.
   * @type {SamplerSlot[]}
   */
  _samplers = [];

  /**
   * m_uavs: the texture unordered-access slots in the program's dense order, made as a register first needs one and
   * kept: `{ texture, mip }`, an uncreated texture for an empty slot.
   * @type {{texture: Tr2TextureAL, mip: number}[]}
   */
  _uavs = [];

  /**
   * m_sealed: the batch was committed, so the next setter starts a new one.
   * @type {boolean}
   */
  _sealed = false;

  /**
   * The texture units the last `Commit` resolved, kept and refilled by each commit.
   * @type {Webgl2Unit[]}
   */
  _units = [];

  /**
   * The address modes the last `Commit` resolved, by linked uniform of the selected program.
   * @type {Map<object, Float32Array>}
   */
  _addressModes = new Map();

  /**
   * Reads the shader-resource slot at a stage register of the selected program; null for an empty slot.
   * @type {(stage: number, registerIndex: number) => SrvSlot|null}
   */
  _readResource = (stage, registerIndex) => {
    const slot = this._srvs[this._SlotIndex("srvs", stage, registerIndex)];
    return slot !== undefined && slot.type !== RESOURCE_NONE ? slot : null;
  };

  /**
   * Reads the sampler implementation at a stage register of the selected program.
   * @type {(stage: number, registerIndex: number) => object|null}
   */
  _readSampler = (stage, registerIndex) => {
    const slot = this._samplers[this._SlotIndex("samplers", stage, registerIndex)];
    return slot !== undefined && slot.type !== SAMPLER_NONE && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
  };

  /**
   * Selects the program whose register map places the following bindings, and
   * drops what was set for the previous one.
   * Carbon: Tr2ResourceBindings::SetProgram (Tr2ResourceBindingsDx11.cpp:92-101).
   * @adapted the batch is unsealed and the address modes go too, as the units and modes resolve per program.
   * @param {Tr2ShaderProgramALWebgl2|null} program The program, or null.
   * @returns {void}
   */
  SetProgram(program)
  {
    if (program === this._program) return;
    this.Clear();
    this._program = program;
    this._sealed = false;
    this._addressModes.clear();
  }

  /**
   * The program the bindings are for, or null.
   * Carbon: Tr2ResourceBindings::GetProgram (Tr2ResourceBindingsDx11.h:36-39).
   * @implemented
   * @returns {Tr2ShaderProgramALWebgl2|null} The program.
   */
  GetProgram()
  {
    return this._program;
  }

  /**
   * Empties the selected program's slots; without a program there is nothing to empty.
   * Carbon: Tr2ResourceBindings::Clear (Tr2ResourceBindingsDx11.cpp:51-61).
   * @adapted The slots are made as a register first needs one, so every kept slot is emptied rather than the
   *   program's register counts.
   * @returns {void}
   */
  Clear()
  {
    if (!this._program) return;
    for (let i = 0; i < this._srvs.length; ++i)
    {
      const slot = this._srvs[i];
      if (slot.type !== RESOURCE_NONE) ClearSrvSlot(slot);
    }
    for (let i = 0; i < this._samplers.length; ++i)
    {
      const slot = this._samplers[i];
      if (slot.type !== SAMPLER_NONE)
      {
        slot.sampler.Destroy();
        slot.type = SAMPLER_NONE;
      }
    }
    for (let i = 0; i < this._uavs.length; ++i) this._uavs[i].texture.Destroy();
  }

  /**
   * Drops every binding and keeps the selected program.
   * Carbon: Tr2ResourceBindings::Reset (Tr2ResourceBindingsDx11.cpp:134-141).
   * @implemented
   * @returns {number} `S_OK`.
   */
  Reset()
  {
    this.Clear();
    this._sealed = false;
    return ALResult.S_OK;
  }

  /**
   * Drops every binding and the program, as the render context does when it is destroyed.
   * Carbon: Tr2ResourceBindings::Discard (Tr2ResourceBindingsDx11.cpp:118-131).
   * @adapted Carbon also zeroes the device's bound SRV, sampler and UAV tables; this backend keeps none, since the
   *   render context binds every unit at each draw. The address modes go with the program.
   * @returns {void}
   */
  Discard()
  {
    this.Clear();
    this._program = null;
    this._sealed = false;
    this._addressModes.clear();
  }

  /**
   * Drops the previous batch when the first setter of a new one runs.
   * Carbon: Tr2ResourceBindings::BeginBatch (Tr2ResourceBindingsDx11.cpp:104-115).
   * @implemented
   * @returns {void}
   */
  _BeginBatch()
  {
    if (!this._sealed) return;
    this._sealed = false;
    this.Clear();
  }

  /**
   * Finds the dense slot of a stage register in the selected program's
   * register map, as each of Carbon's Get*Slot does (Tr2ResourceBindingsDx11.cpp:171-213).
   * @adapted One lookup serves the three register spaces, named by `kind`.
   * @param {"srvs"|"uavs"|"samplers"} kind The register space.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} The slot, or -1 where the program does not use the register.
   */
  _SlotIndex(kind, stage, registerIndex)
  {
    const map = this._program.GetRegisterMap();
    const index = map[kind][stage][registerIndex];
    return index < map[REGISTER_COUNTS[kind]] ? index : -1;
  }

  /**
   * Sets a buffer shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsDx11.cpp:216-229).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._SetSrv(stage, registerIndex, buffer, true, 0);
  }

  /**
   * Sets a texture shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsDx11.cpp:232-246).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [colorSpace] The `Tr2ColorSpace` it is read in.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = 0)
  {
    return this._SetSrv(stage, registerIndex, texture, false, colorSpace);
  }

  /**
   * Writes a shader-resource slot; a register the program does not use, or no
   * selected program, writes nothing, as GetSrvSlot's null does
   * (Tr2ResourceBindingsDx11.cpp:171-183).
   * @adapted Both SRV overloads share one body; a null resource empties the slot, where Carbon's empty handle keeps
   *   the slot's type.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|Tr2TextureAL|null} value The resource handle.
   * @param {boolean} isBuffer Whether the resource is a buffer.
   * @param {number} colorSpace The `Tr2ColorSpace` a texture is read in.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  _SetSrv(stage, registerIndex, value, isBuffer, colorSpace)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._SlotIndex("srvs", stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    while (this._srvs.length <= index)
    {
      this._srvs.push({ texture: new Tr2TextureAL(), buffer: new Tr2BufferAL(), type: RESOURCE_NONE, colorSpace: 0 }); // alloc: a slot the bindings keep
    }
    const slot = this._srvs[index];
    if (!value)
    {
      ClearSrvSlot(slot);
    }
    else if (isBuffer)
    {
      slot.type = RESOURCE_BUFFER;
      slot.buffer.Assign(value);
      slot.texture.Destroy();
      slot.colorSpace = colorSpace;
    }
    else
    {
      slot.type = RESOURCE_TEXTURE;
      slot.texture.Assign(value);
      slot.buffer.Destroy();
      slot.colorSpace = colorSpace;
    }
    return ALResult.S_OK;
  }

  /**
   * Sets a buffer unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsDx11.cpp:249-262).
   * @adapted WebGL2 has no buffer a draw can write, so nothing is kept.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} _buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__BufferAL(stage, registerIndex, _buffer)
  {
    return this._SetUav(stage, registerIndex);
  }

  /**
   * Sets a texture mip unordered-access view at a stage register; a register the program does not use, or no
   * selected program, writes nothing, as GetUavSlot's null does (Tr2ResourceBindingsDx11.cpp:186-198).
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsDx11.cpp:265-279).
   * @adapted WebGL2 has no unordered-access views: the texture is kept for RunComputeShader, which attaches it as
   *   a render target.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [mip] The mip level.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__TextureAL(stage, registerIndex, texture, mip = 0)
  {
    const result = this._SetUav(stage, registerIndex);
    if (result !== ALResult.S_OK || !this._program) return result;
    const index = this._SlotIndex("uavs", stage >>> 0, registerIndex >>> 0);
    if (index < 0) return ALResult.S_OK;

    while (this._uavs.length <= index) this._uavs.push({ texture: new Tr2TextureAL(), mip: 0 }); // alloc: a slot the bindings keep
    const slot = this._uavs[index];
    if (texture) slot.texture.Assign(texture);
    else slot.texture.Destroy();
    slot.mip = mip;
    return ALResult.S_OK;
  }

  /**
   * The texture unordered-access view at a stage register of the selected program.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {{texture: Tr2TextureAL, mip: number}|null} The slot, or null where the program does not use the
   *   register or none was set.
   */
  GetUav(stage, registerIndex)
  {
    const index = this._SlotIndex("uavs", stage, registerIndex);
    return index < 0 || index >= this._uavs.length ? null : this._uavs[index];
  }

  /**
   * Checks an unordered-access request and starts a new batch, as GetUavSlot
   * does (Tr2ResourceBindingsDx11.cpp:186-198); every stage is accepted.
   * @adapted WebGL2 has no unordered-access views, so no slot is written.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  _SetUav(stage, registerIndex)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (this._program) this._BeginBatch();
    return ALResult.S_OK;
  }

  /**
   * Sets a sampler at a stage register; a register the program does not use,
   * or no selected program, writes nothing.
   * Carbon: Tr2ResourceBindings::SetSampler (Tr2ResourceBindingsDx11.cpp:282-294).
   * @adapted a null sampler empties the slot, where Carbon's empty handle keeps the slot's type.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2SamplerStateAL|null} value The sampler state.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSampler(stage, registerIndex, value)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._SlotIndex("samplers", stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    while (this._samplers.length <= index)
    {
      this._samplers.push({ sampler: new Tr2SamplerStateAL(), type: SAMPLER_NONE }); // alloc: a slot the bindings keep
    }
    const slot = this._samplers[index];
    if (!value)
    {
      slot.sampler.Destroy();
      slot.type = SAMPLER_NONE;
    }
    else
    {
      slot.sampler.Assign(value);
      slot.type = SAMPLER_SET;
    }
    return ALResult.S_OK;
  }

  /**
   * Refuses a shader-resource heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1970-1973).
   * @notSupported WebGL2 has no descriptor heaps.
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
   * (Tr2RenderContextDx11.cpp:1976-1979).
   * @notSupported WebGL2 has no descriptor heaps.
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
   * (Tr2RenderContextDx11.cpp:1982-1985).
   * @notSupported WebGL2 has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSamplerHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Resolves the batch into texture units and address modes and seals it; a
   * sealed batch resolves once.
   * Carbon: Tr2ResourceBindings::Commit (Tr2ResourceBindingsDx11.cpp:297-464).
   * @adapted GLSL pairs each resource with its sampler in one texture unit, so
   *   the batch resolves to units, bound at the draw.
   * @returns {number} `E_INVALIDCALL` with no selected program, otherwise `S_OK`.
   */
  Commit()
  {
    if (!this._program) return ALResult.E_INVALIDCALL;
    if (!this._sealed)
    {
      placeWebgl2Units(this._program, this._readResource, this._readSampler, this._units);
      placeWebgl2AddressModes(this._program, this._readSampler, this._addressModes);
      this._sealed = true;
    }
    return ALResult.S_OK;
  }

  /**
   * Gets the texture units the last `Commit` resolved.
   * @returns {Webgl2Unit[]} The kept unit records.
   */
  GetUnits()
  {
    return this._units;
  }

  /**
   * Gets the address modes the last `Commit` resolved for one linked uniform.
   * @param {object} binding The program's constant-buffer record for the uniform.
   * @returns {Float32Array|null} Packed U, V and W modes, or null for another uniform.
   */
  GetAddressModes(binding)
  {
    return this._addressModes.get(binding) ?? null;
  }
}

/** Tests the logical bounds before indexing the current map. */
function isValidRegister(stage, registerIndex)
{
  return stage < ShaderType.SHADER_TYPE_COUNT && registerIndex < MAX_RESOURCES_IN_STAGE;
}
