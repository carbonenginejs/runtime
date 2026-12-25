// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawnModifiers/EveDistributionSpawnModifierRandomOffset.h
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { blue } from "#blue";
import { IEveDistributionSpawnModifier } from "./IEveDistributionSpawnModifier.js";
import { vec3 } from "#math/vec3";
import { CjsDistributionRandom } from "../../CjsDistributionRandom.js";

/** Adds a seeded random local translation offset to each spawned placement. */
@be.define({
  name: "EveDistributionSpawnModifierRandomOffset",
  // EveDistributionSpawnModifierRandomOffset.h:6-8: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionSpawnModifier, IInitialize ],
  // EveDistributionSpawnModifierRandomOffset_Blue.cpp:10-18, in Carbon's order.
  interfaces: [ IEveDistributionSpawnModifier, IInitialize ],
  members: [
    [ be.ATTR, "consistentRandom", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "uniformOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxOffset", be.READWRITE | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "fa-arrows-up-down-left-right"
})
export class EveDistributionSpawnModifierRandomOffset extends IEveDistributionSpawnModifier
{

  /**
   * `m_timeSeed`: uint32_t( BeOS->GetCurrentFrameTime() ) (EveDistributionSpawnModifierRandomOffset.cpp).
   *
   * @carbon
   */
  _timeSeed = blue.os.GetCurrentFrameTime() >>> 0;

  /** m_minOffset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  minOffset = vec3.create();

  /** m_maxOffset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  maxOffset = vec3.create();

  /** m_consistentRandom (bool) [READWRITE, PERSIST] */
  @type.boolean
  consistentRandom = false;

  /** m_uniformOffset (bool) [READWRITE, PERSIST] */
  @type.boolean
  uniformOffset = false;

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
   * Adds a random offset between minOffset and maxOffset - drawn per axis, or
   * with one shared factor when uniformOffset is set - to the placement's
   * initial translation, rotated into the placement's initial orientation first.
   *
   * @adapted JavaScript has no std::minstd_rand: the seed and the draws come from the CjsDistributionRandom helpers.
   *   vec3.transformQuat rotates the offset where Carbon calls TriVectorRotateQuaternion; the two agree for a unit
   *   rotation only.
   * @carbon
   * @param {PlacementDataWithIdentifier} placement The spawning placement whose initial translation is offset; its unique id seeds the draw.
   * @param {number} _numPlacements The pool size; unused.
   */
  ProcessSpawnModifier(placement, _numPlacements)
  {
    const seed = CjsDistributionRandom.getDistributionSeed(placement.uniqueID, this._timeSeed, this.consistentRandom);
    const random = CjsDistributionRandom.createMinStdRandom(seed);
    const offset = vec3.create();

    if (this.uniformOffset)
    {
      vec3.lerp(offset, this.minOffset, this.maxOffset, random());
    }
    else
    {
      for (let axis = 0; axis < 3; axis++)
      {
        offset[axis] = this.minOffset[axis] + (this.maxOffset[axis] - this.minOffset[axis]) * random();
      }
    }

    vec3.transformQuat(offset, offset, placement.initialRotation);
    vec3.add(placement.initialTranslation, placement.initialTranslation, offset);
  }

}
