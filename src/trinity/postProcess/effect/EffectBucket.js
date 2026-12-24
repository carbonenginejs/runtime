// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:16-65
import { meta } from "#schema";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { GenericEffectInstance } from "./GenericEffectInstance.js";

/** @import { Tr2PPGenericEffect } from "./Tr2PPGenericEffect.js" */

/**
 * One generic effect of one source, with the source's priority and intensity.
 * In Carbon's anonymous namespace.
 * Carbon: EffectInstance (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:16-21)
 * @typedef {object} EffectInstance
 * @property {Tr2PPGenericEffect} effect
 * @property {number} priority
 * @property {number} intensity
 */

/**
 * The generic effects of several post-process sources that can be drawn as one, and the instance that draws them:
 * it starts at the first effect's defaults and accumulates each effect's weighted offset from them.
 *
 * In Carbon's anonymous namespace.
 * Carbon: EffectBucket (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:23-65)
 * @carbon
 */
@meta.define("EffectBucket")
export class EffectBucket
{

  /**
   * The merged effect and its accumulated values. Carbon: instance (cpp:63).
   * @type {GenericEffectInstance}
   * @carbon
   */
  instance = new GenericEffectInstance();

  /**
   * The effects merged into this bucket. Carbon: effects (cpp:64).
   * @type {Array<EffectInstance>}
   * @carbon
   */
  effects = [];

  /**
   * Adds the effect's offset from its blendable defaults, scaled by `weight`, to the instance's values.
   *
   * @implemented
   * @param {Tr2PPGenericEffect} effect
   * @param {number} weight
   * @returns {void}
   * Carbon: EffectBucket::Accumulate (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:48-61).
   * @carbon
   */
  Accumulate(effect, weight)
  {
    const instance = this.instance;

    for (let i = 0; i < effect.blendableFloatParameters.length; i++)
    {
      const param = effect.blendableFloatParameters[i];
      instance.floatValues[i] += (param.parameter.GetValue() - param.defaultValue) * weight;
    }

    const value2 = EffectBucket._vector2Scratch;
    for (let i = 0; i < effect.blendableVector2Parameters.length; i++)
    {
      const param = effect.blendableVector2Parameters[i];
      vec2.subtract(value2, param.parameter.GetValue(value2), param.defaultValue);
      vec2.scaleAndAdd(instance.vector2Values[i], instance.vector2Values[i], value2, weight);
    }

    const value3 = EffectBucket._vector3Scratch;
    for (let i = 0; i < effect.blendableVector3Parameters.length; i++)
    {
      const param = effect.blendableVector3Parameters[i];
      vec3.subtract(value3, param.parameter.GetValue(value3), param.defaultValue);
      vec3.scaleAndAdd(instance.vector3Values[i], instance.vector3Values[i], value3, weight);
    }

    const value4 = EffectBucket._vector4Scratch;
    for (let i = 0; i < effect.blendableVector4Parameters.length; i++)
    {
      const param = effect.blendableVector4Parameters[i];
      vec4.subtract(value4, param.parameter.GetValue(value4), param.defaultValue);
      vec4.scaleAndAdd(instance.vector4Values[i], instance.vector4Values[i], value4, weight);
    }
  }

  /**
   * A bucket holding one effect, its instance seeded with the effect's blendable defaults.
   *
   * @implemented
   * @param {Tr2PPGenericEffect} effect
   * @param {number} priority
   * @param {number} intensity
   * @returns {EffectBucket}
   * Carbon: EffectBucket( Tr2PPGenericEffect*, Priority, float ) (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:26-46).
   * @carbon
   */
  static create__Effect(effect, priority, intensity)
  {
    const bucket = new EffectBucket();
    bucket.instance.effect = effect;
    bucket.effects.push({ effect, priority, intensity });
    const blendableFloatParameters = effect.blendableFloatParameters;
    for (let i = 0; i < blendableFloatParameters.length; i++)
    {
      const param = blendableFloatParameters[i];
      bucket.instance.floatValues.push(param.defaultValue);
    }
    const blendableVector2Parameters = effect.blendableVector2Parameters;
    for (let i = 0; i < blendableVector2Parameters.length; i++)
    {
      const param = blendableVector2Parameters[i];
      bucket.instance.vector2Values.push(vec2.copy(vec2.create(), param.defaultValue)); // alloc: the bucket's own value, kept until the next merge
    }
    const blendableVector3Parameters = effect.blendableVector3Parameters;
    for (let i = 0; i < blendableVector3Parameters.length; i++)
    {
      const param = blendableVector3Parameters[i];
      bucket.instance.vector3Values.push(vec3.copy(vec3.create(), param.defaultValue)); // alloc: the bucket's own value, kept until the next merge
    }
    const blendableVector4Parameters = effect.blendableVector4Parameters;
    for (let i = 0; i < blendableVector4Parameters.length; i++)
    {
      const param = blendableVector4Parameters[i];
      bucket.instance.vector4Values.push(vec4.copy(vec4.create(), param.defaultValue)); // alloc: the bucket's own value, kept until the next merge
    }
    return bucket;
  }

  /** Scratch for a float2 offset. */
  static _vector2Scratch = vec2.create();

  /** Scratch for a float3 offset. */
  static _vector3Scratch = vec3.create();

  /** Scratch for a float4 offset. */
  static _vector4Scratch = vec4.create();

}
