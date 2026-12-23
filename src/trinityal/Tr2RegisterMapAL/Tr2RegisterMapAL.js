// Source: trinity/trinityal/include/Tr2RegisterMapAL.h:10
// Source: trinity/trinityal/src/Tr2RegisterMapAL.cpp:8-125
import { meta } from "#schema";
import { ShaderType } from "#consts/render-context";

export const MAX_RESOURCES_IN_STAGE = 32;

/**
 * Stage/register to dense resource index, with counts spanning all stages.
 *
 * @carbon
 */
export class Tr2RegisterMapAL
{
  /** @carbon */
  static MAX_RESOURCES_IN_STAGE = MAX_RESOURCES_IN_STAGE;

  /** @carbon */
  srvCount = 0;
  /** @carbon */
  uavCount = 0;
  /** @carbon */
  samplerCount = 0;
  /** @carbon */
  srvs = Array.from({ length: ShaderType.SHADER_TYPE_COUNT }, () => new Uint8Array(MAX_RESOURCES_IN_STAGE).fill(255));
  /** @carbon */
  uavs = Array.from({ length: ShaderType.SHADER_TYPE_COUNT }, () => new Uint8Array(MAX_RESOURCES_IN_STAGE).fill(255));
  /** @carbon */
  samplers = Array.from({ length: ShaderType.SHADER_TYPE_COUNT }, () => new Uint8Array(MAX_RESOURCES_IN_STAGE).fill(255));

  /**
   * JS adaptation: named selectors replace C++ constructor overloads.
   *
   * Each signature's registers are numbered in input order: an SRV, UAV or sampler register takes the next
   * index of its kind at its stage and slot.
   *
   * @param {object} [options] Which overload to build from; with none, an empty map.
   * @param {number|null} [options.stage=null] The `ShaderType` of `signature`.
   * @param {object|null} [options.signature=null] One stage's shader signature; used with `stage`.
   * @param {object[]|null} [options.shaders=null] Shaders whose `GetType` and `GetSignature` give the stages and signatures.
   * @param {number[]} [options.stages=[]] One `ShaderType` per entry of `signatures`.
   * @param {object[]} [options.signatures=[]] Shader signatures; a missing one is skipped.
   * @param {Tr2RegisterMapAL|null} [options.copy=null] A map to copy; wins over every other option.
   */
  constructor({ stage = null, signature = null, shaders = null, stages = [], signatures = [], copy = null } = {})
  {
    // Deterministic 255 replaces uninitialized default arrays. Carbon only
    // reads a category's arrays when its count is nonzero.
    if (copy)
    {
      this.srvCount = copy.srvCount;
      this.uavCount = copy.uavCount;
      this.samplerCount = copy.samplerCount;
      this.srvs = copy.srvs.map(row => row.slice());
      this.uavs = copy.uavs.map(row => row.slice());
      this.samplers = copy.samplers.map(row => row.slice());
      return;
    }
    if (signature)
    {
      stages = [ stage ];
      signatures = [ signature ];
    }
    else if (shaders)
    {
      stages = shaders.map(shader => shader.GetType());
      signatures = shaders.map(shader => shader.GetSignature());
    }
    for (let index = 0; index < signatures.length; index += 1)
    {
      const signature = signatures[index];
      if (!signature) continue;

      // Input order, including duplicate registers, is intentional (Tr2RegisterMapAL.cpp:15-100).
      for (const register of signature.registers)
      {
        const shaderStage = stages[index];
        const slot = register.registerIndex;
        if (register.registerType & 32) this.srvs[shaderStage][slot] = this.srvCount++;
        else if (register.registerType & 64) this.uavs[shaderStage][slot] = this.uavCount++;
        else if (register.registerType === 1) this.samplers[shaderStage][slot] = this.samplerCount++;
      }
    }
  }

  /**
   * Carbon's operator==; a struct method uses lower camel case.
   *
   * @adapted JavaScript spells the C++ equality operator as a method.
   * @renamed operator==
   * @carbon
   * @param {Tr2RegisterMapAL} other The map to compare with.
   * @returns {boolean} True when the counts match and, for each kind with a nonzero count, every slot matches.
   */
  equals(other)
  {
    for (const [ count, slots ] of [ [ "srvCount", "srvs" ], [ "uavCount", "uavs" ], [ "samplerCount", "samplers" ] ])
    {
      if (this[count] !== other[count]) return false;
      if (this[count] === 0) continue;
      for (let stage = 0; stage < ShaderType.SHADER_TYPE_COUNT; stage += 1)
      {
        for (let slot = 0; slot < MAX_RESOURCES_IN_STAGE; slot += 1)
        {
          if (this[slots][stage][slot] !== other[slots][stage][slot]) return false;
        }
      }
    }
    return true;
  }
}

meta.define("Tr2RegisterMapAL")(Tr2RegisterMapAL);
