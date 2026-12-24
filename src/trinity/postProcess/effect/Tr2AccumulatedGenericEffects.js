// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.h:75-92
// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:67-118, 299-363
import { meta } from "#schema";
import { Priority } from "../../generated/postProcess/enums.js";
import { EffectBucket } from "./EffectBucket.js";
import { Tr2PPGenericEffect } from "./Tr2PPGenericEffect.js";

/**
 * @import { GenericEffectInstance } from "./GenericEffectInstance.js"
 * @import { Tr2PostProcess2 } from "../Tr2PostProcess2.js"
 * @import { Tr2PostProcessAttributes } from "../Tr2PostProcessAttributes.js"
 */

/**
 * The generic post effects a combined post process draws, one list per execution slot, each sorted by order.
 * AccumulateGenericEffects fills it from the scene's generic effect and every source's genericEffects: effects that
 * can be merged share one instance, whose blendable values are the priority-weighted blend of theirs.
 *
 * Carbon: Tr2AccumulatedGenericEffects (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.h:75-90)
 * @carbon
 */
@meta.define("Tr2AccumulatedGenericEffects")
export class Tr2AccumulatedGenericEffects
{

  /**
   * The instances to draw, indexed by Tr2PPGenericEffect.ExecutionSlot. Carbon: effects
   * (std::array<std::vector<GenericEffectInstance>, ExecutionSlotCount>, h:89).
   * @type {Array<Array<GenericEffectInstance>>}
   * @carbon
   */
  effects = Array.from({ length: Tr2PPGenericEffect.executionSlotCount }, () => []);

  /**
   * Partitions the generic effects into buckets of effects that can be blended together: the post process's own
   * generic effect first, at the scene default priority and full intensity, then each source's active, valid effects,
   * each merged into the first bucket it can be merged with.
   *
   * @implemented
   * @param {Tr2PostProcess2} postprocess
   * @param {Array<Tr2PostProcessAttributes>} sources
   * @returns {Array<EffectBucket>}
   * In Carbon's anonymous namespace.
   * Carbon: PopulateBuckets (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:67-118).
   * @carbon
   */
  static _populateBuckets(postprocess, sources)
  {
    const buckets = [];

    const deprecated = postprocess.GetGenericEffectIfAvailable();
    if (deprecated)
    {
      if (deprecated.IsActive())
      {
        deprecated.UpdateEffectParameters();
        if (deprecated.IsValid())
        {
          buckets.push(EffectBucket.create__Effect(deprecated, Priority.SCENE_DEFAULT_PRIORITY, 1.0));
        }
      }
    }

    for (let i = 0; i < sources.length; i++)
    {
      const src = sources[i];
      if (src.intensity <= 0)
      {
        continue;
      }

      for (let j = 0; j < src.genericEffects.length; j++)
      {
        const effect = src.genericEffects[j];
        if (effect === null || !effect.IsActive())
        {
          continue;
        }
        effect.UpdateEffectParameters();
        if (!effect.IsValid())
        {
          continue;
        }
        const found = buckets.find(bucket => effect.CanBeMerged(bucket.effects[0].effect));
        if (found === undefined)
        {
          buckets.push(EffectBucket.create__Effect(effect, src.priority, src.intensity));
        }
        else
        {
          found.effects.push({ effect, priority: src.priority, intensity: src.intensity });
        }
      }
    }
    return buckets;
  }

  /**
   * Blends each bucket's effects by priority, highest first: the sources of one priority share the weight still
   * left, in proportion to their intensities, and use it up by their total intensity. Then the post process's slot
   * lists are refilled with the buckets' instances, each list sorted by the effects' order.
   *
   * @implemented
   * @param {Tr2PostProcess2} postprocess
   * @param {Array<Tr2PostProcessAttributes>} sources
   * @returns {void}
   * Carbon: AccumulateGenericEffects (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:299-363).
   * @carbon
   */
  static accumulateGenericEffects(postprocess, sources)
  {
    const buckets = Tr2AccumulatedGenericEffects._populateBuckets(postprocess, sources);

    for (let i = 0; i < buckets.length; i++)
    {
      const bucket = buckets[i];
      let remainingWeight = 1.0;

      bucket.effects.sort((a, b) => b.priority - a.priority);

      let it = 0;
      while (it !== bucket.effects.length)
      {
        // figure out the range of sources with the same priority
        let jt = it;
        while (jt !== bucket.effects.length && bucket.effects[jt].priority === bucket.effects[it].priority)
        {
          ++jt;
        }

        let totalPriorityIntensity = 0.0;
        for (let kt = it; kt !== jt; ++kt)
        {
          totalPriorityIntensity += bucket.effects[kt].intensity;
        }
        if (totalPriorityIntensity === 0.0)
        {
          it = jt;
          continue;
        }

        const normalizationFactor = 1 / Math.max(totalPriorityIntensity, 1.0) * remainingWeight;

        for (let kt = it; kt !== jt; ++kt)
        {
          const weight = bucket.effects[kt].intensity * normalizationFactor;
          bucket.Accumulate(bucket.effects[kt].effect, weight);
        }

        remainingWeight -= totalPriorityIntensity;
        it = jt;
        if (remainingWeight <= 0)
        {
          break;
        }
      }
    }

    for (let i = 0; i < postprocess.genericEffects.effects.length; i++)
    {
      const effects = postprocess.genericEffects.effects[i];
      effects.length = 0;
    }

    for (let i = 0; i < buckets.length; i++)
    {
      const bucket = buckets[i];
      postprocess.genericEffects.effects[bucket.instance.effect.executionSlot].push(bucket.instance);
    }
    for (let i = 0; i < postprocess.genericEffects.effects.length; i++)
    {
      const each = postprocess.genericEffects.effects[i];
      // Array.prototype.sort is stable and std::sort is not: effects of equal order may draw in another order in Carbon.
      each.sort((a, b) => a.effect.order - b.effect.order);
    }
  }

}
