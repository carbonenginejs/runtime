import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { IListNotify } from "#exposure/interfaces/IListNotify";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/EveBaseDistributionMethod.h
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { BlueList } from "#blue";
import { meta, type } from "#schema";
import { IEveDistributionMethod } from "./IEveDistributionMethod.js";
import { IEveDistributionModifier } from "./attributeModifiers/IEveDistributionModifier.js";
import { IEveDistributionPlacementGenerators } from "./placement/IEveDistributionPlacementGenerators.js";
import { IEveDistributionSpawner } from "./spawners/IEveDistributionSpawner.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { PlacementDataWithIdentifier } from "../PlacementDataWithIdentifier.js";
import { DistributionEntityLifeTimeEvent } from "./attributeModifiers/enums.js";
import { IEveDistributionSpawnModifier } from "./spawnModifiers/IEveDistributionSpawnModifier.js";
import { BlueStructureList } from "#exposure/BlueStructureList";

/** Manages an authored placement pool and updates its live entities through placement generators, spawners, and lifetime modifiers. */
@be.define({
  name: "EveBaseDistributionMethod",
  // EveBaseDistributionMethod.h:24-28: the C++ base list, in Carbon's order, less IEveDistributionRulesParent (h:26),
  // which is not ported.
  inherit: [ IEveDistributionMethod, IInitialize, IListNotify ],
  interfaces: [ IEveDistributionMethod, IInitialize, IListNotify ],
  members: [
    [ be.ATTR, "placementData", be.READ ],
    [ be.ATTR, "placementGenerators", be.READ | be.PERSIST ],
    [ be.ATTR, "spawnTriggers", be.READ | be.PERSIST ],
    [ be.ATTR, "spawnModifiers", be.READ | be.PERSIST ],
    [ be.ATTR, "lifetimeModifiers", be.READ | be.PERSIST ],
    [ be.ATTR, "locationsCanReTrigger", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "timeOutOnTriggering", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "playtimeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "freePlacements", be.READ ],
    [ be.ATTR, "entitiesSpawned", be.READ ],
    [ be.METHOD, "AddEntity", be.WRAP, "AddEntities" ],
    [ be.METHOD, "Restart", be.WRAP, "RestartDistribution" ]
  ]
})
@meta.ui({
  icon: "map-location"
})
export class EveBaseDistributionMethod extends IEveDistributionMethod
{

  /** @carbon */
  _initialPlacements = [];

  /** @carbon */
  _uniqueIDIndices = new Map();

  /** @carbon */
  _placementDataCenter = vec3.create();

  /** @carbon */
  _playTime = 0;

  /** @carbon */
  _isPlaying = true;

  /** @carbon */
  _resetTransformOnUpdate = false;

  /** m_distributionModifiers (PIEveDistributionModifierVector) [READ, PERSIST] */
  @type.list("IEveDistributionModifier")
  lifetimeModifiers = new BlueList();

  /** m_locationsCanReTrigger (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "BaseDistributionSettings"
  })
  locationsCanReTrigger = true;

  /** m_timeOutOnTriggering (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "BaseDistributionSettings"
  })
  timeOutOnTriggering = 2;

  /** m_uniqueIDCounter (uint32_t) [READ] */
  @type.uint32
  @meta.ui({
    group: "BaseDistributionSettings"
  })
  entitiesSpawned = 0;

  /** m_numFreePlacements (uint32_t) [READ] */
  @type.uint32
  @meta.ui({
    group: "BaseDistributionSettings"
  })
  freePlacements = 0;

  /** m_playtimeMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "BaseDistributionSettings"
  })
  playtimeMultiplier = 1;

  /** m_placementGenerators (PIEveDistributionPlacementGeneratorsVector) [READ, PERSIST] */
  @type.list("IEveDistributionPlacementGenerators")
  placementGenerators = new BlueList();

  /** m_placementData (PPlacementDataWithIdentifierStructureList) [READ] */
  @type.structList("PlacementDataWithIdentifier")
  @meta.ui({
    hidden: true
  })
  placementData = new BlueStructureList(PlacementDataWithIdentifier);

  /** m_distributionSpawnModifiers (PIEveDistributionSpawnModifierVector) [READ, PERSIST] */
  @type.list("IEveDistributionSpawnModifier")
  spawnModifiers = new BlueList();

  /** m_distributionSpawners (PIEveDistributionSpawnerVector) [READ, PERSIST] */
  @type.list("IEveDistributionSpawner")
  spawnTriggers = new BlueList();

  /**
   * Carbon EveBaseDistributionMethod constructor (cpp:42-44).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.placementGenerators.SetNotify(this);
    this.spawnTriggers.SetNotify(this);
    this.lifetimeModifiers.SetNotify(this);
  }

  /**
   * Carbon method AddEntity -> AddEntities (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} [howMany=1] How many entities to spawn.
   */
  AddEntity(howMany = 1)
  {
    this.AddEntities(howMany);
  }

  /**
   * Carbon method Restart -> RestartDistribution (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  Restart()
  {
    this.RestartDistribution();
  }

  /**
   * Rebuilds the authored placement pool from every Carbon placement generator.
   *
   * Fix (EveBaseDistributionMethod.cpp:47-62; Carbon known defect CE-424): Carbon never clears the id-to-index map, so
   * after a regeneration that yields fewer placements an id past the new count keeps its old index and resolves to
   * another placement; ours clears the map before refilling it, so the id is unknown.
   *
   * @adapted JavaScript has no reference parameters: a mutable { value } object carries the uint32_t tracking ID;
   *   fixes CE-424: the id-to-index map is cleared before it is refilled.
   * @carbon
   */
  RegeneratePlacementData()
  {
    this._initialPlacements.length = 0;
    // Fix (EveBaseDistributionMethod.cpp:47-62; Carbon known defect CE-424): Carbon keeps the old ids.
    this._uniqueIDIndices.clear();

    // Carbon passes a uint32_t by reference. The mutable value object is the
    // direct JavaScript equivalent used by placement generators in this runtime.
    const trackingID = { value: 0 };
    for (const generator of this.placementGenerators)
    {
      generator.GetInitialPlacements(this._initialPlacements, trackingID);
    }

    for (let i = 0; i < this._initialPlacements.length; i++)
    {
      this._uniqueIDIndices.set(this._initialPlacements[i].placement.uniqueID, i);
    }
    this.freePlacements = this._initialPlacements.length;
  }

  /**
   * Returns how many entities are currently live, not how many placements the
   * generators authored.
   *
   * @implemented
   * @carbon
   * @returns {number} The number of live entities.
   */
  GetNumberOfPlacements()
  {
    return this.placementData.length;
  }

  /**
   * Returns the live list of spawned placements; entries are mutated in place
   * each update and removed as entities are killed.
   *
   * @implemented
   * @carbon
   * @returns {Array<PlacementDataWithIdentifier>} The live placement list itself, not a copy.
   */
  GetPlacementData()
  {
    return this.placementData;
  }

  /**
   * Returns a copy of the mean initial-plus-additional translation of the live
   * placements, recomputed on every synchronous update.
   *
   * @adapted Carbon returns Vector3 by value; a new vec3 copy stands in.
   * @carbon
   * @returns {vec3} A new vector holding the placement centre.
   */
  GetPlacementDataCenter()
  {
    return vec3.clone(this._placementDataCenter);
  }

  /**
   * Reports whether any lifetime modifier affects the transform, in which case
   * the per-entity additional transform is cleared and re-accumulated every
   * update.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the additional transforms are reset every update.
   */
  GetHasDynamicMovement()
  {
    return this._resetTransformOnUpdate;
  }

  /**
   * Brings the distribution into its start state by running a full restart.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.RestartDistribution();
    return true;
  }

  /**
   * Restarts the distribution when the placement generator or spawner list
   * changes, and re-evaluates dynamic movement when the lifetime modifier list
   * changes.
   *
   * @implemented
   * @carbon
   * @param {number} _event The list event; unused.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {*} _value The entry that changed; unused.
   * @param {BlueList} list The list that changed, compared against the generator, spawner and lifetime modifier lists.
   */
  OnListModified(_event, _key, _key2, _value, list)
  {
    if (list === this.placementGenerators || list === this.spawnTriggers)
    {
      this.RestartDistribution();
    }
    else if (list === this.lifetimeModifiers)
    {
      this._refreshDynamicMovement();
    }
  }

  /**
   * Drops every live entity, regenerates the placement pool from the generators,
   * resets each spawner against the new pool and clears the play time and spawn
   * counter.
   *
   * @implemented
   */
  @meta.ui({
    placement: "TOOLBAR"
  })
  RestartDistribution()
  {
    this.placementData.Clear();
    this.RegeneratePlacementData();

    for (const spawner of this.spawnTriggers)
    {
      spawner.Reset(this._initialPlacements);
    }

    this._playTime = 0;
    this._isPlaying = true;
    this.entitiesSpawned = 0;
    this._refreshDynamicMovement();
  }

  /**
   * Advances the distribution one frame: honours any generator's regeneration request, ages the live placements by the playtime-scaled delta, applies bone transforms and lifetime modifiers, recomputes the placement centre and finally ticks the spawners.
   *
   * @adapted the re-trigger timeouts and the bone transform run in helpers; the placement loop advances only past survivors
   *   where Carbon steps indx back.
   * @param {EveUpdateContext} updateContext Supplies the frame delta time and is passed on to the generators and spawners.
   * @param {EveChildUpdateParams} params Supplies the bone array and the space-object parent read by the bone transform and the lifetime modifiers.
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    for (let i = 0; i < this.placementGenerators.length; i++)
    {
      const generator = this.placementGenerators[i];
      generator.UpdateSyncronous(updateContext, params, this);
      if (generator.IsRequestingRegeneration())
      {
        this.RestartDistribution();
        return;
      }
    }

    const deltaTime = updateContext.GetDeltaT() * this.playtimeMultiplier;
    this._playTime += deltaTime;
    this._updatePlacementTimeouts(deltaTime);
    vec3.set(this._placementDataCenter, 0, 0, 0);

    let index = 0;
    while (index < this.placementData.length)
    {
      const placement = this.placementData[index];
      placement.lifeTime += deltaTime;

      if (this._resetTransformOnUpdate)
      {
        placement.translationFrameDelta.set(placement.additionalTranslation);
        vec3.set(placement.additionalTranslation, 0, 0, 0);
        placement.additionalRotation.set([0, 0, 0, 1]);
        vec3.set(placement.additionalScale, 1, 1, 1);
      }

      this._applyBoneTransform(placement, params);

      let entityKilled = false;
      for (let i = 0; i < this.lifetimeModifiers.length; i++)
      {
        const modifier = this.lifetimeModifiers[i];
        const event = modifier.ProcessDistributionModifier(placement, deltaTime, params);
        if (event !== DistributionEntityLifeTimeEvent.DO_NOTHING)
        {
          this._HandleDistributionEntityLifetimeEvent(index, event);
          entityKilled = true;
          break;
        }
      }

      if (entityKilled)
      {
        continue;
      }

      if (this._resetTransformOnUpdate)
      {
        for (let axis = 0; axis < 3; axis++)
        {
          placement.translationFrameDelta[axis] -= placement.additionalTranslation[axis];
        }
      }

      for (let axis = 0; axis < 3; axis++)
      {
        this._placementDataCenter[axis] += placement.initialTranslation[axis] + placement.additionalTranslation[axis];
      }
      index++;
    }

    // Bug (EveBaseDistributionMethod.cpp:229; Carbon known defect CE-296): divides by the placement count even when it
    // is 0, so an empty distribution's centre is NaN.
    vec3.scale(this._placementDataCenter, this._placementDataCenter, 1 / this.placementData.length);

    for (let i = 0; i < this.spawnTriggers.length; i++)
    {
      const spawner = this.spawnTriggers[i];
      spawner.UpdateSyncronous(updateContext, params, this);
    }
  }

  /**
   * No asynchronous work; the distribution is driven entirely from the
   * synchronous update.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   */
  UpdateAsyncronous(_updateContext, _params)
  {
  }

  /**
   * Spawns entities on randomly chosen free placements, capped by the free
   * placement count, each taking the next unique entity id.
   *
   * @implemented
   * @param {number} [howMany=1] How many entities to spawn; truncated and capped by the free placement count.
   */
  @meta.ui({
    placement: "TOOLBAR"
  })
  AddEntities(howMany = 1)
  {
    if (this.freePlacements < 1 || this._initialPlacements.length === 0)
    {
      return;
    }

    const count = Math.min(Math.max(0, Math.trunc(howMany)), this.freePlacements);
    for (let i = 0; i < count; i++)
    {
      const placement = this._GetRandomPlacement();
      placement.uniqueID = this.entitiesSpawned++;
      this.placementData.push(placement);
    }
  }

  /**
   * Spawns one entity on the pooled placement with the given unique id, starting that placement's re-trigger timeout and moving it out of the free partition.
   *
   * @adapted an explicit clone replaces the implicit struct copy into the structure list.
   * @param {number} entityID The unique id of the pooled placement to trigger.
   * @returns {number} The index the placement ends up at, or -1 when nothing is free, the id is unknown, or the placement is still timing out.
   * @carbon
   */
  TriggerEntityByID(entityID)
  {
    if (this.freePlacements < 1 || this._initialPlacements.length === 0)
    {
      return -1;
    }

    let entityIndex = this._GetInitialPlacementIndexByID(entityID);
    if (entityIndex < 0 || this._initialPlacements[entityIndex].timeOutDuration > 0)
    {
      return -1;
    }

    this._initialPlacements[entityIndex].timeOutDuration = this.timeOutOnTriggering;
    if (entityIndex < this.freePlacements)
    {
      this.freePlacements--;
      this._SwapInitialPlacements(entityIndex, this.freePlacements);
      entityIndex = this.freePlacements;
    }

    const placement = EveBaseDistributionMethod._clonePlacement(this._initialPlacements[entityIndex].placement);
    placement.initialPlacementID = this._initialPlacements[entityIndex].placement.uniqueID;
    for (const modifier of this.spawnModifiers)
    {
      modifier.ProcessSpawnModifier(placement, this._initialPlacements.length);
    }
    this.placementData.push(placement);
    return entityIndex;
  }

  /**
   * Returns how many pooled placements are currently free to be triggered.
   *
   * @implemented
   * @carbon
   * @returns {number} The free placement count.
   */
  GetFreePlacementCount()
  {
    return this.freePlacements;
  }

  /**
   * Returns the unique id of the free placement whose initial translation is
   * nearest the given position, or -1 when none are free.
   *
   * @implemented
   * @carbon
   * @param {vec3} position The position to measure from.
   * @returns {number} The unique id of the nearest free placement, or -1.
   */
  GetClosestFreePlacement(position)
  {
    if (this._initialPlacements.length === 0 || this.freePlacements < 1)
    {
      return -1;
    }

    let bestIndex = 0;
    let bestDistance = vec3.squaredDistance(position, this._initialPlacements[0].placement.initialTranslation);
    for (let i = 1; i < this.freePlacements; i++)
    {
      const distance = vec3.squaredDistance(position, this._initialPlacements[i].placement.initialTranslation);
      if (distance < bestDistance)
      {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    return this._initialPlacements[bestIndex].placement.uniqueID;
  }

  /**
   * Carbon EveBaseDistributionMethod::GetInitialPlacementData (cpp:428-437): the pooled placement carrying this unique
   * id; this is the pool entry itself, not a copy.
   *
   * Fix (EveBaseDistributionMethod.cpp:432; Carbon known defect CE-403): Carbon tests only `index >= size`, so an
   * unknown id, whose index is -1, reads before the list, where the other callers test `< 0` (cpp:241, :328, :395); the
   * port tests the lower bound too and answers null.
   *
   * @adapted fixes Carbon known defect CE-403: an unknown id answers null.
   * @carbon
   * @param {number} uniqueID The unique id of the pooled placement.
   * @returns {PlacementDataWithIdentifier|null} The pooled placement, or null for an unknown id.
   */
  GetInitialPlacementData(uniqueID)
  {
    const index = this._GetInitialPlacementIndexByID(uniqueID);
    if (index < 0 || index >= this._initialPlacements.length)
    {
      return null;
    }
    return this._initialPlacements[index].placement;
  }

  /**
   * Forwards a named controller value to every spawner so controller-driven
   * triggers can react to it.
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name.
   * @param {number} value The value forwarded to each spawner.
   */
  SetControllerVariable(name, value)
  {
    for (const spawner of this.spawnTriggers)
    {
      spawner.SetControllerVariable(name, value);
    }
  }

  /**
   * Recomputes whether any lifetime modifier affects the transform, which is
   * what enables the per-frame reset of the additional translation, rotation and
   * scale.
   */
  _refreshDynamicMovement()
  {
    this._resetTransformOnUpdate = false;
    for (const modifier of this.lifetimeModifiers)
    {
      this._resetTransformOnUpdate ||= modifier.AffectsTransform();
    }
  }

  /**
   * Maps a placement unique id to its current index in the pool, or -1 when the
   * id is unknown.
   *
   * @carbon
   * @param {number} entityID The placement unique id.
   * @returns {number} The pool index, or -1.
   */
  _GetInitialPlacementIndexByID(entityID)
  {
    return this._uniqueIDIndices.get(entityID) ?? -1;
  }

  /**
   * Swaps two pool entries and updates the id-to-index map; this is how
   * placements move between the free and in-use partitions of the pool.
   *
   * @carbon
   * @param {number} indexA The first pool index.
   * @param {number} indexB The second pool index.
   */
  _SwapInitialPlacements(indexA, indexB)
  {
    if (indexA === indexB)
    {
      return;
    }

    const a = this._initialPlacements[indexA];
    const b = this._initialPlacements[indexB];
    this._initialPlacements[indexA] = b;
    this._initialPlacements[indexB] = a;
    this._uniqueIDIndices.set(a.placement.uniqueID, indexB);
    this._uniqueIDIndices.set(b.placement.uniqueID, indexA);
  }

  /**
   * Takes the identified placement out of the free partition, clones it, starts
   * its re-trigger timeout and runs the spawn modifiers plus a zero-delta
   * lifetime modifier pass over the clone; returns null when that placement is
   * not free.
   *
   * @carbon
   * @param {number} entityID The unique id of the placement to take.
   * @returns {PlacementDataWithIdentifier|null} The prepared clone, or null.
   */
  _GetPlacement(entityID)
  {
    if (this.freePlacements < 1 || this._initialPlacements.length === 0)
    {
      return null;
    }

    const selectedIndex = this._GetInitialPlacementIndexByID(entityID);
    if (selectedIndex < 0 || selectedIndex >= this.freePlacements)
    {
      return null;
    }

    const initial = this._initialPlacements[selectedIndex];
    initial.timeOutDuration = this.timeOutOnTriggering;
    const placement = EveBaseDistributionMethod._clonePlacement(initial.placement);
    placement.initialPlacementID = initial.placement.uniqueID;
    this.freePlacements--;
    this._SwapInitialPlacements(selectedIndex, this.freePlacements);

    for (const modifier of this.spawnModifiers)
    {
      modifier.ProcessSpawnModifier(placement, this._initialPlacements.length);
    }

    for (const modifier of this.lifetimeModifiers)
    {
      modifier.ProcessDistributionModifier(placement, 0, EveBaseDistributionMethod._spawnParams);
    }
    return placement;
  }

  /**
   * Takes a uniformly chosen free placement out of the pool.
   *
   * @carbon
   * @returns {PlacementDataWithIdentifier} The prepared clone, or a default placement when nothing is free.
   */
  _GetRandomPlacement()
  {
    if (this.freePlacements < 1 || this._initialPlacements.length === 0)
    {
      // Carbon's zero-free-placement path leaves the caller with a default
      // constructed PlacementDataWithIdentifier rather than a null pointer.
      return new PlacementDataWithIdentifier();
    }
    const selectedIndex = carbonRandom.triRandInt(this.freePlacements);
    return this._GetPlacement(this._initialPlacements[selectedIndex].placement.uniqueID);
  }

  /**
   * Counts the re-trigger timeout of each used placement down by the frame delta
   * and returns expired ones to the free partition; does nothing when the
   * placements are not allowed to re-trigger.
   *
   * @param {number} deltaTime The frame delta in seconds, already scaled by the playtime multiplier.
   */
  _updatePlacementTimeouts(deltaTime)
  {
    if (!this.locationsCanReTrigger || this._initialPlacements.length === 0 || this.freePlacements >= this._initialPlacements.length)
    {
      return;
    }

    let index = this._initialPlacements.length - 1;
    while (index >= this.freePlacements)
    {
      const initial = this._initialPlacements[index];
      if (initial.timeOutDuration > 0)
      {
        initial.timeOutDuration -= deltaTime;
        index--;
      }
      else
      {
        this._SwapInitialPlacements(index, this.freePlacements);
        this.freePlacements++;
      }
    }
  }

  /**
   * Rebakes a placement's authored transform against its bone and decomposes the
   * result back into the placement's initial translation, rotation and scale;
   * skipped when the bone index falls outside the supplied bone array.
   *
   * @param {PlacementDataWithIdentifier} placement The placement to rebake; its initial transform is overwritten.
   * @param {EveChildUpdateParams} params Supplies the bone array and the bone count.
   */
  _applyBoneTransform(placement, params)
  {
    if (placement.boneIndex < 0 || placement.boneIndex >= params.boneCount)
    {
      return;
    }

    const scratch = EveBaseDistributionMethod.scratch, mat4_0 = scratch.mat4_0, mat4_1 = scratch.mat4_1;
    const boneMatrix = mat4.fromJointMatIndex(mat4_0, params.bones, placement.boneIndex);
    const placementMatrix = this._GetInitialPlacementMatrixForPlacement(placement, mat4_1);
    // Carbon (row-vector): m = m * boneMatrix - placement first, bone last.
    mat4.multiply(placementMatrix, boneMatrix, placementMatrix);
    mat4.decomposeCarbon(placementMatrix, placement.initialRotation, placement.initialTranslation, placement.initialScale);
  }

  /**
   * Rebuilds the matrix of the pooled placement a live entity came from, with
   * the spawn modifiers reapplied, returning identity when that origin placement
   * no longer exists (EveBaseDistributionMethod.cpp:237-255).
   *
   * @adapted the matrix is written into `out`, and Carbon's stack copy of the placement is a static scratch.
   * @param {PlacementDataWithIdentifier} placement The live placement.
   * @param {Float32Array} out Receives the matrix.
   * @returns {Float32Array} `out`.
   * @carbon
   */
  _GetInitialPlacementMatrixForPlacement(placement, out)
  {
    const originIndex = this._GetInitialPlacementIndexByID(placement.initialPlacementID);
    if (originIndex < 0)
    {
      return mat4.identity(out);
    }

    const initial = EveBaseDistributionMethod._copyPlacement(EveBaseDistributionMethod._placementCopy,
      this._initialPlacements[originIndex].placement);
    for (let i = 0; i < this.spawnModifiers.length; i++)
    {
      const modifier = this.spawnModifiers[i];
      modifier.ProcessSpawnModifier(initial, this._initialPlacements.length);
    }
    return mat4.fromRotationTranslationScale(out, initial.initialRotation, initial.initialTranslation, initial.initialScale);
  }

  /**
   * Applies a lifetime modifier's event to the indexed entity: removing it by
   * swapping the last entity into its slot, or replacing it with a fresh
   * placement drawn from the distribution, from its initial position, or from
   * its current position.
   *
   * @carbon
   * @param {number} index The index of the entity in the live placement list.
   * @param {number} event The DistributionEntityLifeTimeEvent value to apply.
   */
  _HandleDistributionEntityLifetimeEvent(index, event)
  {
    if (event === DistributionEntityLifeTimeEvent.KILL_ENTITY)
    {
      const last = this.placementData.length - 1;
      if (index !== last)
      {
        this.placementData[index] = this.placementData[last];
      }
      this.placementData.pop();
      return;
    }

    let replacement;
    const current = this.placementData[index];
    switch (event)
    {
      case DistributionEntityLifeTimeEvent.KILL_AND_SPAWN_NEW_FROM_DISTRIBUTION:
        replacement = this._GetRandomPlacement();
        break;

      case DistributionEntityLifeTimeEvent.KILL_AND_SPAWN_NEW_FROM_INITIAL_POSITION:
        replacement = EveBaseDistributionMethod._clonePlacement(current);
        replacement.lifeTime = 0;
        break;

      case DistributionEntityLifeTimeEvent.KILL_AND_SPAWN_NEW_FROM_CURRENT_POSITION:
        replacement = EveBaseDistributionMethod._clonePlacement(current);
        for (let axis = 0; axis < 3; axis++)
        {
          replacement.initialTranslation[axis] += replacement.additionalTranslation[axis];
          replacement.initialScale[axis] += replacement.additionalScale[axis];
        }
        for (let axis = 0; axis < 4; axis++)
        {
          replacement.initialRotation[axis] += replacement.additionalRotation[axis];
        }
        replacement.lifeTime = 0;
        break;

      default:
        return;
    }

    replacement.uniqueID = this.entitiesSpawned++;
    this.placementData[index] = replacement;
  }

  /**
   * Carbon's spawn-pass `EveChildUpdateParams params;` (EveBaseDistributionMethod.cpp:348): a fresh construction
   * nothing writes; the lifetime modifiers only read it (`const&`).
   * @type {EveChildUpdateParams}
   */
  static _spawnParams = new EveChildUpdateParams();

  /** Scratch for _applyBoneTransform's bone and placement matrices. */
  static scratch = { mat4_0: mat4.create(), mat4_1: mat4.create() };

  /** Carbon's stack `placementCopy` in GetInitialPlacementMatrixForPlacement (cpp:246). */
  static _placementCopy = new PlacementDataWithIdentifier();

  /**
   * Deep-copies a placement record so that a spawned entity never mutates the
   * pooled entry it came from.
   *
   * @param {PlacementDataWithIdentifier} source The placement to copy.
   * @returns {PlacementDataWithIdentifier} A new placement holding the copy.
   */
  static _clonePlacement(source)
  {
    return EveBaseDistributionMethod._copyPlacement(new PlacementDataWithIdentifier(), source);
  }

  /**
   * Carbon's implicit PlacementDataWithIdentifier copy assignment, which JavaScript cannot overload: every member
   * copied into `placement`'s own storage.
   *
   * @param {PlacementDataWithIdentifier} placement Receives the copy.
   * @param {PlacementDataWithIdentifier} source The record copied.
   * @returns {PlacementDataWithIdentifier} `placement`.
   */
  static _copyPlacement(placement, source)
  {
    placement.initialTranslation.set(source.initialTranslation);
    placement.initialRotation.set(source.initialRotation);
    placement.initialScale.set(source.initialScale);
    placement.additionalTranslation.set(source.additionalTranslation);
    placement.translationFrameDelta.set(source.translationFrameDelta);
    placement.additionalRotation.set(source.additionalRotation);
    placement.additionalScale.set(source.additionalScale);
    placement.boneIndex = source.boneIndex;
    placement.lifeTime = source.lifeTime;
    placement.uniqueID = source.uniqueID;
    placement.initialPlacementID = source.initialPlacementID;
    return placement;
  }

}
