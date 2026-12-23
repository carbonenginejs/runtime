import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataDistributionDepletionCounter } from "./EveSOFDataDistributionDepletionCounter.js";
import { IEveSOFDataHullExtensionPlacement } from "./IEveSOFDataHullExtensionPlacement.js";
import { BeClasses } from "#exposure/registry";
import * as CcpLog from "#logging";
import { EveSOFDataMgr } from "../EveSOFDataMgr.js";
import { EveSOFDataHullExtensionBucket } from "./EveSOFDataHullExtensionBucket.js";
import { EveSOFDataHullExtensionPlacement } from "./EveSOFDataHullExtensionPlacement.js";
import { EveSOFDataHullExtensionPlacementGroup } from "./EveSOFDataHullExtensionPlacementGroup.js";
import { EveSOFDataHullExtensionPlacementDistributionDepletionCounter } from "./EveSOFDataHullExtensionPlacementDistributionDepletionCounter.js";
import { EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings } from "./EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings.js";
import { EveSOFDataHullExtensionPlacementDistributionParentMatch } from "./EveSOFDataHullExtensionPlacementDistributionParentMatch.js";
import { EveSOFDataHullExtensionPlacementDistributionRandomChance } from "./EveSOFDataHullExtensionPlacementDistributionRandomChance.js";

/** Defines a named, seeded top-level layout with placements, counters, and randomization policy. */
@be.define({
  name: "EveSOFDataLayout",
  // EveSOFData.h:2107-2108: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:299-305, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "randomizeSeedOnLoad", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depletionCounters", be.READ | be.PERSIST ],
    [ be.ATTR, "placements", be.READ | be.PERSIST ]
  ]
})
export class EveSOFDataLayout extends IRoot
{

  /** m_depletionCounters (PEveSOFDataDistributionDepletionCounterVector) [READ, PERSIST] */
  @type.list("EveSOFDataDistributionDepletionCounter")
  depletionCounters = new BlueList();

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_placements (PIEveSOFDataHullExtensionPlacementVector) [READ, PERSIST] */
  @type.list("IEveSOFDataHullExtensionPlacement")
  placements = new BlueList();

  /** m_randomizeSeedOnLoad (bool) [READWRITE, PERSIST] */
  @type.boolean
  randomizeSeedOnLoad = false;

  /** m_seed (int32_t) [READWRITE, PERSIST] */
  @type.int32
  seed = 1337;

  /**
   * Carbon: EveSOFDataMgr::GenerateLayoutData (EveSOFDataMgr.cpp:1704-1723). The layout's LayoutData: its name, seed
   * and seed scrambling, each placement unpacked (UnpackPlacementData) and its depletion counters.
   *
   * Ours: Carbon's data manager keeps this for each layout from load; ours generates it when a caller asks.
   * @adapted Logs a placement with no descriptor or no hull each time a DNA generates it, twice in a build (the resource pass and the assembly pass each set up the DNA); Carbon logs once, when it loads the layout (cpp:1630-1637).
   * @param {EveSOFDataLayout} layout The layout record.
   * @returns {object} The layout's LayoutData.
   */
  static generateLayoutData(layout)
  {
    const placements = [];
    for (let index = 0; index < layout.placements.length; index++)
    {
      placements.push(unpackPlacementData(layout.placements[index]));
    }
    return {
      name: layout.name,
      // m_seed is an int32_t, LayoutData's seed a uint32_t (EveSOFDataMgr.h:190).
      seed: layout.seed >>> 0,
      scrambleSeed: layout.randomizeSeedOnLoad,
      placements,
      depletionCounters: generateDepletionCounters(layout.depletionCounters)
    };
  }

}

// EveSOFDataMgr.cpp:1621-1696.
function unpackPlacementData(placementOrGroup)
{
  // Bug (EveSOFDataMgr.cpp:1625, :1671; Carbon known defect CE-358): a bucket's exposure maps only its own interface
  // (EveSOFData_Blue2.cpp:313-319), so both of Carbon's casts fail and it becomes a value-initialized placement:
  // disabled, unnamed, not a group. Not reproduced yet: ours unpacks it as a group.
  const bucket = BeClasses.DynamicCast(placementOrGroup, EveSOFDataHullExtensionBucket);
  if (bucket !== null) return unpackGroupData(bucket);

  const placement = BeClasses.DynamicCast(placementOrGroup, EveSOFDataHullExtensionPlacement);
  if (placement !== null) return unpackPlacement(placement);

  const group = BeClasses.DynamicCast(placementOrGroup, EveSOFDataHullExtensionPlacementGroup);
  if (group !== null) return unpackGroupData(group);

  // Neither: Carbon's value-initialized ExtensionPlacementData.
  return {
    name: "",
    enabled: false,
    offset: [ 0, 0, 0 ],
    locatorSetName: "",
    descriptor: generateDNADescriptorData(null),
    isInstanced: false,
    isShared: false,
    extendsBoundingSphere: false,
    extendsShieldEllipsoid: false,
    hasDistribution: false,
    distribution: generateDistributionData(null),
    placementConditions: [],
    isAGroup: false,
    depletionCounters: [],
    placements: []
  };
}

// EveSOFDataMgr.cpp:1625-1667.
function unpackPlacement(placement)
{
  const descriptor = placement.descriptor;
  if (descriptor === null) CcpLog.CCP_LOGERR("Layout placement (%s) has no dna descriptor", placement.name);
  // Bug (EveSOFDataMgr.cpp:1630-1637; Carbon known defect CE-359): after logging a missing descriptor Carbon reads
  // through it. Not reproduced yet: ours takes an empty descriptor.
  else if (descriptor.hull === "") CcpLog.CCP_LOGERR("Layout placement (%s) has no hull", placement.name);

  const conditions = [];
  for (let index = 0; index < placement.distributionConditions.length; index++)
  {
    conditions.push(generateDistributionConditionData(placement.distributionConditions[index]));
  }
  return {
    name: placement.name,
    enabled: placement.enabled,
    offset: Array.from(placement.offset),
    locatorSetName: placement.locatorSetName,
    descriptor: generateDNADescriptorData(descriptor),
    isInstanced: placement.isInstanced,
    isShared: placement.isShared,
    extendsBoundingSphere: placement.extendsBoundingSphere,
    extendsShieldEllipsoid: placement.extendsShieldEllipsoid,
    hasDistribution: placement.distribution !== null,
    distribution: generateDistributionData(placement.distribution),
    placementConditions: conditions,
    isAGroup: false,
    depletionCounters: [],
    placements: []
  };
}

// EveSOFDataMgr.cpp:1669-1694.
function unpackGroupData(group)
{
  const placements = [];
  for (let index = 0; index < group.placements.length; index++)
  {
    placements.push(unpackPlacementData(group.placements[index]));
  }
  const conditions = [];
  for (let index = 0; index < group.distributionConditions.length; index++)
  {
    conditions.push(generateDistributionConditionData(group.distributionConditions[index]));
  }
  return {
    name: group.name,
    enabled: group.enabled,
    isAGroup: true,
    depletionCounters: generateDepletionCounters(group.depletionCounters),
    placements,
    placementConditions: conditions
  };
}

// A descriptor's DNADescriptorData (EveSOFDataMgr.cpp:1640-1648); Carbon never writes its seed. With no descriptor,
// the value-initialized struct.
function generateDNADescriptorData(descriptor)
{
  if (descriptor === null)
  {
    return {
      hull: "", faction: "", race: "", pattern: "", material1: "", material2: "", material3: "", material4: "",
      layout: "", seed: ""
    };
  }
  return {
    hull: descriptor.hull,
    faction: descriptor.faction,
    race: descriptor.race,
    pattern: descriptor.pattern,
    material1: descriptor.material1,
    material2: descriptor.material2,
    material3: descriptor.material3,
    material4: descriptor.material4,
    layout: descriptor.layout,
    seed: ""
  };
}

// EveSOFDataMgr.cpp:1725-1741; with no distribution, the value-initialized struct, which nothing reads
// (hasDistribution is false).
function generateDistributionData(distribution)
{
  if (distribution === null)
  {
    return {
      completeness: 0,
      placementBias: [ 0, 0, 0 ],
      centerBias: 0,
      cap: 0,
      randomRotationStepSizeYPR: [ 0, 0, 0, 0 ],
      randomRotationMaxSteps: [ 0, 0, 0 ],
      randomScaleMin: [ 0, 0, 0 ],
      randomScaleMax: [ 0, 0, 0 ],
      uniformScaling: false,
      occupyLocators: false
    };
  }
  return {
    completeness: distribution.completeness,
    placementBias: Array.from(distribution.placementBias),
    centerBias: distribution.centerBias,
    cap: distribution.cap,
    randomRotationStepSizeYPR: Array.from(distribution.randomRotationStepSizeYPR),
    randomRotationMaxSteps: Array.from(distribution.randomRotationMaxSteps),
    randomScaleMin: Array.from(distribution.randomScaleMin),
    randomScaleMax: Array.from(distribution.randomScaleMax),
    uniformScaling: distribution.uniformScale,
    occupyLocators: distribution.occupyLocators
  };
}

// EveSOFDataMgr.cpp:1744-1795: the value-initialized condition, a random chance of 0, set by the condition's class.
function generateDistributionConditionData(condition)
{
  const { DistributionMethod } = EveSOFDataMgr;
  const data = {
    distributionType: DistributionMethod.RANDOM_INCLUCION,
    seed: 0,
    spaceObjectParentDescriptor: generateDNADescriptorData(null),
    depletionCounters: [],
    triggerChance: 0,
    displayModifier: 0
  };

  const parentMatch = BeClasses.DynamicCast(condition, EveSOFDataHullExtensionPlacementDistributionParentMatch);
  if (parentMatch !== null)
  {
    // Bug (EveSOFDataMgr.cpp:1750-1767; Carbon known defect CE-360): Carbon makes it a parent match only with a parent
    // descriptor, so one without stays a random chance of 0. Not reproduced yet: ours makes it a parent match.
    data.distributionType = DistributionMethod.PARENT_MATCH;
    data.spaceObjectParentDescriptor = generateDNADescriptorData(parentMatch.parentDescriptor);
    return data;
  }
  const depletion = BeClasses.DynamicCast(condition, EveSOFDataHullExtensionPlacementDistributionDepletionCounter);
  if (depletion !== null)
  {
    data.distributionType = DistributionMethod.DEPLETION_COUNTER;
    data.depletionCounters = generateDepletionCounters(depletion.depletionCounters);
    return data;
  }
  const randomChance = BeClasses.DynamicCast(condition, EveSOFDataHullExtensionPlacementDistributionRandomChance);
  if (randomChance !== null)
  {
    data.triggerChance = randomChance.chanceOfUsage;
    return data;
  }
  const graphicSettings = BeClasses.DynamicCast(
    condition,
    EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings
  );
  if (graphicSettings !== null)
  {
    data.distributionType = DistributionMethod.GRAPHIC_SETTING_MAP;
    data.displayModifier = graphicSettings.displayFilter;
  }
  return data;
}

// Each depletion counter's name and value (EveSOFDataMgr.cpp:1709-1715).
function generateDepletionCounters(counters)
{
  const result = [];
  for (let index = 0; index < counters.length; index++)
  {
    result.push({ counterName: counters[index].name, counterValue: counters[index].value });
  }
  return result;
}
