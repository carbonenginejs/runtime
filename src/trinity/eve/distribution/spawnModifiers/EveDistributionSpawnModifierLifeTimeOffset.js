// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawnModifiers/EveDistributionSpawnModifierLifeTimeOffset.h
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { blue } from "#blue";
import { IEveDistributionSpawnModifier } from "./IEveDistributionSpawnModifier.js";
import { CjsDistributionRandom } from "../../CjsDistributionRandom.js";

/** Offsets each spawned placement's initial lifetime with random, normalized, or cascading timing. */
@be.define({
  name: "EveDistributionSpawnModifierLifeTimeOffset",
  // EveDistributionSpawnModifierLifeTimeOffset.h:6-8: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionSpawnModifier, IInitialize ],
  // EveDistributionSpawnModifierLifeTimeOffset_Blue.cpp:10-19, in Carbon's order.
  interfaces: [ IEveDistributionSpawnModifier, IInitialize ],
  members: [
    [ be.ATTR, "consistentRandom", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "normalizeOffsets", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cascadingLifetimeOffset", be.READWRITE | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "fa-timeline-arrow"
})
export class EveDistributionSpawnModifierLifeTimeOffset extends IEveDistributionSpawnModifier
{

  /**
   * `m_timeSeed`: uint32_t( BeOS->GetCurrentFrameTime() ) (EveDistributionSpawnModifierLifeTimeOffset.cpp).
   *
   * @carbon
   */
  _timeSeed = blue.os.GetCurrentFrameTime() >>> 0;

  /** @carbon */
  _currentCascadingOffset = 0;

  /** m_minOffset (float) [READWRITE, PERSIST] */
  @type.float32
  minOffset = 0;

  /** m_maxOffset (float) [READWRITE, PERSIST] */
  @type.float32
  maxOffset = 0;

  /** m_consistentRandom (bool) [READWRITE, PERSIST] */
  @type.boolean
  consistentRandom = false;

  /** m_cascadingLifetimeOffset (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    min: 0,
    max: 5
  })
  cascadingLifetimeOffset = 0;

  /** m_normalizeOffsets (bool) [READWRITE, PERSIST] */
  @type.boolean
  normalizeOffsets = false;

  /**
   * Reseeds the random stream from the wall clock, so offsets differ between
   * runs unless consistentRandom pins them to the placement id.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this._timeSeed = blue.os.GetCurrentFrameTime() >>> 0;
    return true;
  }

  /**
   * Staggers a spawning placement's starting lifetime: with normalizeOffsets it
   * replaces the lifetime with an evenly cascading step through the min..max
   * range across the pool, otherwise it adds a random offset in that range plus
   * a per-placement cascade.
   *
   * @adapted JavaScript has no std::minstd_rand: the seed and the draw come from the CjsDistributionRandom helpers.
   * @carbon
   * @param {PlacementDataWithIdentifier} placement The spawning placement whose lifetime is set or offset.
   * @param {number} numPlacements The pool size, which divides the offset range into cascade steps.
   */
  ProcessSpawnModifier(placement, numPlacements)
  {
    if (this.normalizeOffsets)
    {
      const range = this.maxOffset - this.minOffset;
      const perInstanceOffset = range / numPlacements;
      this._currentCascadingOffset += perInstanceOffset;
      placement.lifeTime = this.minOffset + this._currentCascadingOffset % range;
      return;
    }

    const seed = CjsDistributionRandom.getDistributionSeed(placement.uniqueID, this._timeSeed, this.consistentRandom);
    const random = CjsDistributionRandom.createMinStdRandom(seed);
    const randomOffset = this.minOffset + (this.maxOffset - this.minOffset) * random()
      + this.cascadingLifetimeOffset * placement.initialPlacementID;
    this._currentCascadingOffset += this.cascadingLifetimeOffset;
    placement.lifeTime += randomOffset;
  }

}
