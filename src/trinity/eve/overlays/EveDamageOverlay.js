import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveDamageOverlay.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveDamageOverlay.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveDamageOverlay_Blue.cpp
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { random } from "#math/random";
import { type } from "#schema";
import { TriBatchType } from "#consts/graphics";
import { Tr2ScalarFader } from "../../curves/curve/Tr2ScalarFader.js";
import { ImpactConfiguration } from "../../generated/include/enums.js";
import { EveDamageOverlayOwnerInfo } from "./EveDamageOverlayOwnerInfo.js";
import "../EveImpactOverlay.js";


const IMPACT_HOLE_TO_ARMOR_DAMAGE_RATIO = 12;
const IMPACT_HOLE_TO_HULL_DAMAGE_RATIO = 4;
export const IMPACT_ARMOR_SIZE_FACTOR = 0.0129;
export const IMPACT_ARMOR_SIZE_MAX = 10;


/**
 * Self-contained armour and hull damage state shared by a ship impact overlay
 * and by independently rendered child meshes.
 */
@be.define({
  name: "EveDamageOverlay",
  // EveDamageOverlay.h:30-31: the C++ base list, in Carbon's order.
  inherit: [ IInitialize ],
  // EveDamageOverlay_Blue.cpp:14-59, in Carbon's order.
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seed", be.READWRITE ],
    [ be.ATTR, "damageLocatorCount", be.READWRITE ],
    [ be.ATTR, "configuration", be.READ ],
    [ be.ATTR, "impactDataNextIdx", be.READ ],
    [ be.ATTR, "armorImpactGoalCount", be.READ ],
    [ be.ATTR, "armorImpactParentSize", be.READ ],
    [ be.ATTR, "armorImpactLifeTime", be.READWRITE ],
    [ be.ATTR, "debugForceSpawnDebris", be.READWRITE ],
    [ be.ATTR, "renderPriority", be.READ ],
    [ be.ATTR, "dataTextureBlockID", be.READ ],
    [ be.ATTR, "armorDamageShader", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "armorRepairing", be.READWRITE ],
    [ be.ATTR, "armorHardening", be.READWRITE ],
    [ be.ATTR, "hullRepairing", be.READWRITE ],
    [ be.ATTR, "hullDamageFlickerCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hullDamageFactor", be.READWRITE ],
    [ be.METHOD, "SetDamageState", be.WRAP ],
    [ be.METHOD, "Clear", be.WRAP ],
    [ be.METHOD, "ToggleEffect", be.WRAP ],
    [ be.METHOD, "CreateImpact", be.WRAP ],
    [ be.METHOD, "GetArmorImpactLifeTime", be.WRAP ],
    [ be.METHOD, "GetLastDamageState", be.WRAP ]
  ]
})

export class EveDamageOverlay extends IRoot
{
  @type.int32
  impactDataNextIdx = 1;

  @type.uint64
  armorImpactGoalCount = 0;

  @type.float32
  armorImpactParentSize = 0;

  @type.float32
  renderPriority = 0;

  @type.boolean
  display = true;

  @type.object.ref("Tr2Effect")
  armorDamageShader = null;

  @type.uint32
  seed = 0;

  @type.float32
  armorImpactLifeTime = 10;

  @type.boolean
  debugForceSpawnDebris = false;

  @type.object.ref("Tr2ScalarFader")
  armorRepairing = new Tr2ScalarFader();

  @type.object.ref("Tr2ScalarFader")
  armorHardening = new Tr2ScalarFader();

  @type.object.ref("Tr2ScalarFader")
  hullRepairing = new Tr2ScalarFader();

  @type.float32
  hullDamageFactor = 0;

  @type.int32
  @type.enum("trinity.ITriTargetable.ImpactConfiguration")
  configuration = ImpactConfiguration.IMPACT_INVALID;

  @type.uint32
  damageLocatorCount = 0;

  @type.int32
  dataTextureBlockID = -1;

  @type.object.ref("TriPerlinCurve")
  hullDamageFlickerCurve = null;

  /** @carbon */
  _dataTextureOffset = -1;

  // Disabled indices are the compact complement of Carbon's enabled-index
  // vector. This preserves uint32 count semantics without allocating several
  // gigabytes when a caller passes a wrapped unsigned value.
  _disabledDamageLocators = [];

  /** @carbon */
  _lastDamageState = vec3.fromValues(1, 1, 1);

  /** @carbon */
  _impactIndexSource = null;

  _armorImpacts = new Map();

  _header = Array.from({ length: 4 }, () => vec4.create());

  _texelRows = [];

  _wasVisible = false;

  /** Global equivalent of Carbon's impact-effect setting. */
  static impactEffectEnabled = true;

  static _locatorPosition = vec3.create();

  /**
   * Initializes the damage-overlay state.
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    return true;
  }

  /**
   * Sets the deterministic seed used to choose damage locators.
   *
   * @implemented
   * @carbon
   */

  SetSeed(seed)
  {
    this.seed = Number(seed) >>> 0;
  }

  /**
   * Sets the number of damage locators owned by the target.
   *
   * @implemented
   * @carbon
   */

  SetDamageLocatorCount(count)
  {
    this.damageLocatorCount = Number(count) >>> 0;
    this._disabledDamageLocators.length = 0;
  }

  /**
   * Replaces the per-locator enabled mask (cpp:74-87). Carbon keeps the enabled indices; this keeps their
   * complement, the indices the filter switches off. Locators past the filter's end stay enabled.
   *
   * @adapted
   * @param {Array<boolean>} enabled Per-locator flags.
   * @carbon
   */

  SetEnabledDamageLocators(enabled)
  {
    this._disabledDamageLocators.length = 0;
    const count = Math.min(this.damageLocatorCount, enabled.length);
    for (let index = 0; index < count; index++)
    {
      if (!enabled[index]) this._disabledDamageLocators.push(index);
    }
  }

  /**
   * Sets whether every armour impact requests debris.
   *
   * @carbon
   */

  SetDebugForceSpawnDebris(value)
  {
    this.debugForceSpawnDebris = !!value;
  }

  /**
   * Sets the authored hull-damage multiplier.
   *
   * @carbon
   */

  SetHullDamageFactor(value)
  {
    this.hullDamageFactor = Number(value);
  }

  /**
   * Sets the material used by the armour-damage pass.
   *
   * @carbon
   */

  SetArmorDamageShaderEffect(value)
  {
    this.armorDamageShader = value;
  }

  /**
   * Sets the curve used to flicker hull damage.
   *
   * @carbon
   */

  SetHullDamageFlickerCurve(value)
  {
    this.hullDamageFlickerCurve = value;
  }

  /**
   * Replaces the armour-repair fader.
   *
   * @carbon
   */

  SetArmorRepairing(value)
  {
    this.armorRepairing = value;
  }

  /**
   * Replaces the armour-hardening fader.
   *
   * @carbon
   */

  SetArmorHardening(value)
  {
    this.armorHardening = value;
  }

  /**
   * Replaces the hull-repair fader.
   *
   * @carbon
   */

  SetHullRepairing(value)
  {
    this.hullRepairing = value;
  }

  /**
   * Shares impact indices with another damage overlay.
   *
   * @carbon
   */

  SetImpactIndexSource(value)
  {
    this._impactIndexSource = value;
  }

  /**
   * Returns the deterministic damage seed.
   *
   * @carbon
   */

  GetSeed()
  {
    return this.seed;
  }

  /**
   * Returns the next locally allocated impact index.
   *
   * @carbon
   */

  GetImpactDataNextIdx()
  {
    return this.impactDataNextIdx;
  }

  /**
   * Returns the target number of live armour impacts.
   *
   * @carbon
   */

  GetArmorImpactGoalCount()
  {
    return this.armorImpactGoalCount;
  }

  /**
   * Returns the parent size used to scale armour impacts.
   *
   * @carbon
   */

  GetArmorImpactParentSize()
  {
    return this.armorImpactParentSize;
  }

  /**
   * Returns whether debris is forced for every impact.
   *
   * @carbon
   */

  GetDebugForceSpawnDebris()
  {
    return this.debugForceSpawnDebris;
  }

  /**
   * Returns the authored hull-damage multiplier.
   *
   * @carbon
   */

  GetHullDamageFactor()
  {
    return this.hullDamageFactor;
  }

  /**
   * Returns the armour-damage material.
   *
   * @carbon
   */

  GetArmorDamageShaderEffect()
  {
    return this.armorDamageShader;
  }

  /**
   * Returns the hull-damage flicker curve.
   *
   * @carbon
   */

  GetHullDamageFlickerCurve()
  {
    return this.hullDamageFlickerCurve;
  }

  /**
   * Returns the armour-repair fader.
   *
   * @carbon
   */

  GetArmorRepairing()
  {
    return this.armorRepairing;
  }

  /**
   * Returns the armour-hardening fader.
   *
   * @carbon
   */

  GetArmorHardening()
  {
    return this.armorHardening;
  }

  /**
   * Returns the hull-repair fader.
   *
   * @carbon
   */

  GetHullRepairing()
  {
    return this.hullRepairing;
  }

  /**
   * Returns the damage overlay render priority.
   *
   * @carbon
   */

  GetRenderPriority()
  {
    return this.renderPriority;
  }

  /**
   * Returns this overlay's first row in the shared data texture.
   *
   * @carbon
   */

  GetDataTextureOffset()
  {
    return this._dataTextureOffset;
  }

  /**
   * Returns this overlay's shared data-texture block identifier.
   *
   * @carbon
   */

  GetDataTextureBlockID()
  {
    return this.dataTextureBlockID;
  }

  /**
   * Returns the active armour or hull impact configuration.
   *
   * @carbon
   */

  GetImpactConfiguration()
  {
    return this.configuration;
  }

  /** Returns the lifetime of one armour impact. */
  GetArmorImpactLifeTime()
  {
    return this.armorImpactLifeTime;
  }

  /**
   * Copies the last shield, armour and hull values into a caller-owned vector (Carbon returns it by value, cpp:209).
   *
   * @adapted
   */
  GetLastDamageState(out)
  {
    return vec3.copy(out, this._lastDamageState);
  }

  /**
   * Returns the mutable header row used by EveImpactOverlay's shield half.
   *
   * @carbon
   */

  HeaderRow()
  {
    return this._header;
  }

  /**
   * Returns one mutable impact texel row.
   *
   * @carbon
   */

  TexelRow(index)
  {
    return this._texelRows[index];
  }

  /**
   * Returns the live armour-impact table.
   *
   * @carbon
   */

  ArmorImpacts()
  {
    return this._armorImpacts;
  }

  /**
   * Allocates the next impact identifier from the shared or local source.
   *
   * @implemented
   * @carbon
   */

  AllocateImpactIndex()
  {
    return this._impactIndexSource
      ? this._impactIndexSource.AllocateImpactIndex()
      : this.impactDataNextIdx++;
  }

  /**
   * Advances armour impacts, faders, priorities and data-texture rows.
   *
   * @adapted
   * @carbon
   */

  UpdateAsyncronous(updateContext, ownerInfo, minTexelRows, hasExternalActivity)
  {
    if (this.armorImpactGoalCount < this._armorImpacts.size)
    {
      let ordinal = 0;
      for (const [ index, impact ] of this._armorImpacts)
      {
        if (ordinal++ < this.armorImpactGoalCount) continue;
        impact.size -= updateContext.GetDeltaT() / this.armorImpactLifeTime;
        if (impact.size <= 0) this._armorImpacts.delete(index);
      }
    }

    this.armorHardening.Update(updateContext);
    this.armorRepairing.Update(updateContext);
    this.hullRepairing.Update(updateContext);

    const rowCount = Math.max(Number(minTexelRows) >>> 0, this._armorImpacts.size);
    while (this._texelRows.length < rowCount)
    {
      this._texelRows.push(Array.from({ length: 4 }, () => vec4.create()));
    }
    this._texelRows.length = rowCount;

    vec4.set(this._header[2],
      this._armorImpacts.size,
      this.armorImpactParentSize,
      this.hullRepairing.GetFaderValue(),
      this.hullRepairing.GetKickInValue());
    vec4.set(this._header[3],
      this.armorRepairing.GetFaderValue(),
      this.armorHardening.GetFaderValue(),
      this.armorRepairing.GetKickInValue(),
      this.armorHardening.GetKickInValue());

    if (!hasExternalActivity && !this.HasGeneralActivity()) return;

    this.renderPriority = this._wasVisible || ownerInfo.isInFrustum ? ownerInfo.estimatedPixelDiameter : 0;
    this._wasVisible = ownerInfo.isInFrustum;
    this.armorImpactParentSize = Math.min(ownerInfo.boundingSphere[3], IMPACT_ARMOR_SIZE_MAX / IMPACT_ARMOR_SIZE_FACTOR);

    // Carbon EveDamageOverlay.cpp:301: an owner that cannot resolve its
    // locators (an instanced part whose mesh is not loaded) supplies none.
    if (!ownerInfo.getDamageLocatorPositionOS) return;
    let row = 0;
    for (const impact of this._armorImpacts.values())
    {
      const texel = this._texelRows[row++];
      const position = vec3.zero(EveDamageOverlay._locatorPosition);
      ownerInfo.getDamageLocatorPositionOS(impact.damageLocatorIndex, position);
      vec4.set(texel[2], position[0], position[1], position[2], 0);
      vec4.set(texel[3], impact.size * IMPACT_ARMOR_SIZE_FACTOR * this.armorImpactParentSize, 0, 0, 0);
    }
  }

  /**
   * Publishes the current damage block during the synchronous update.
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext)
  {
    this.UpdateBlockData(updateContext.GetDataTextureManager(), this.HasGeneralActivity());
  }

  /**
   * Requests or releases this overlay's shared data-texture block.
   *
   * @adapted
   * @carbon
   */

  UpdateBlockData(dataTextureManager, hasActivity)
  {
    if (!hasActivity)
    {
      this.dataTextureBlockID = -1;
      return;
    }

    this._dataTextureOffset = dataTextureManager.GetTextureOffset(this.dataTextureBlockID);
    this.dataTextureBlockID = dataTextureManager.RequestBlockData(
      this._header, this._texelRows.length, this._texelRows, this.renderPriority);
  }

  /**
   * Reports whether armour impacts or armour faders are active.
   *
   * @carbon
   */

  HasArmorActivity()
  {
    return EveDamageOverlay.impactEffectEnabled &&
      (this._armorImpacts.size !== 0 || !this.armorHardening.IsZero() || !this.armorRepairing.IsZero());
  }

  /**
   * Reports whether hull damage presentation is active.
   *
   * @carbon
   */

  HasHullActivity()
  {
    return EveDamageOverlay.impactEffectEnabled && !this.hullRepairing.IsZero();
  }

  /**
   * Reports whether any armour or hull presentation is active.
   *
   * @carbon
   */

  HasGeneralActivity()
  {
    return this.HasHullActivity() || this.HasArmorActivity();
  }

  /**
   * Calculates the current hull-flicker activation strength.
   *
   * @implemented
   * @carbon
   */

  GetActivationStrength(updateContext)
  {
    if (EveDamageOverlay.impactEffectEnabled && this.hullDamageFactor > 0 && this.hullDamageFlickerCurve)
    {
      const value = Math.max(0.3, Math.min(1, this.hullDamageFlickerCurve.Update__Ticks(updateContext.GetTime())));
      return value / Math.exp(this.hullDamageFactor);
    }
    return 1;
  }

  /**
   * Starts or stops a named armour or hull fader.
   *
   * @implemented
   */
  ToggleEffect(name, on, duration)
  {
    let fader = null;
    if (name === "armorhardening") fader = this.armorHardening;
    else if (name === "armorrepair") fader = this.armorRepairing;
    else if (name === "hullrepair") fader = this.hullRepairing;
    if (!fader) return false;
    fader.StartFade(!!on, Number(duration) / 4);
    return true;
  }

  /**
   * Applies shield, armour and hull state and optionally creates armour impacts.
   *
   * @implemented
   */
  SetDamageState(shield, armor, hull, createArmorImpacts = false)
  {
    if (shield > 0.05) this.configuration = ImpactConfiguration.IMPACT_SHIELD;
    else if (armor > 0.05) this.configuration = ImpactConfiguration.IMPACT_ARMOR;
    else if (hull > 0) this.configuration = ImpactConfiguration.IMPACT_HULL;

    this.armorImpactGoalCount = Math.trunc(
      IMPACT_HOLE_TO_ARMOR_DAMAGE_RATIO * clamp01(1 - armor) +
      IMPACT_HOLE_TO_HULL_DAMAGE_RATIO * clamp01(1 - hull));
    this.hullDamageFactor = linearize(0.9, 0.1, hull);

    if (this.hullDamageFlickerCurve)
    {
      const modifier = linearize(1, 0, hull);
      this.hullDamageFlickerCurve.scale = modifier;
      this.hullDamageFlickerCurve.offset = 1 - modifier;
    }

    const enabledLocatorCount = this.damageLocatorCount - this._disabledDamageLocators.length;
    if (createArmorImpacts && enabledLocatorCount)
    {
      // Carbon cpp:481-491: std::mt19937 seeded with m_seed plus the impact
      // count, a uniform locator among the enabled ones and a uniform size
      // in [0.2, 0.8).
      const generator = random.mt19937((this.seed + this._armorImpacts.size) >>> 0);
      const firstImpact = this._armorImpacts.size;
      for (let impactIndex = firstImpact; impactIndex < this.armorImpactGoalCount; impactIndex++)
      {
        // Both draws are arguments of one CreateImpact call, whose evaluation
        // order C++ leaves unspecified. MSVC 14.50 (/O2, x64) draws the size
        // first: the same call compiled there matches this sequence exactly.
        const size = random.uniformRealFloat(generator, 0.2, 0.8);
        let locator = random.uniformInt(generator, 0, enabledLocatorCount - 1);
        for (const disabled of this._disabledDamageLocators)
        {
          if (disabled > locator) break;
          locator++;
        }
        this.CreateImpact(locator, size, this.debugForceSpawnDebris);
      }
    }

    vec3.set(this._lastDamageState, shield, armor, hull);
  }

  /**
   * Removes every live armour impact.
   *
   * @implemented
   */
  Clear()
  {
    this._armorImpacts.clear();
  }

  /**
   * Creates or enlarges an armour impact at a damage locator.
   *
   * @implemented
   */
  CreateImpact(damageLocatorIndex, size, spawnEffects = false)
  {
    for (const [ index, impact ] of this._armorImpacts)
    {
      if (impact.damageLocatorIndex !== damageLocatorIndex) continue;
      impact.size = Math.max(Number(size), impact.size);
      impact.requestSpawnDebris = !!spawnEffects;
      return index;
    }

    const impactIndex = this.AllocateImpactIndex();
    this._armorImpacts.set(impactIndex, {
      damageLocatorIndex: Number(damageLocatorIndex) | 0,
      size: Number(size),
      requestSpawnDebris: !!spawnEffects
    });
    return impactIndex;
  }

  /**
   * Reports whether an armour impact identifier is live.
   *
   * @implemented
   * @carbon
   */

  HasImpact(impactIndex)
  {
    return this._armorImpacts.has(Number(impactIndex) | 0);
  }

  /**
   * Returns the active armour-damage material for the decal pass.
   *
   * @implemented
   * @carbon
   */

  GetArmorDamageShader(batchType)
  {
    if (!this.display || batchType !== TriBatchType.TRIBATCHTYPE_DECAL ||
      this.dataTextureBlockID === -1 || this._dataTextureOffset === -1 ||
      !this.HasArmorActivity())
    {
      return null;
    }
    return this.armorDamageShader;
  }

  static ImpactConfiguration = ImpactConfiguration;

  /**
   * Carbon EveDamageOverlay::OwnerInfo (public, EveDamageOverlay.h:63-69).
   *
   * @carbon
   */
  static OwnerInfo = EveDamageOverlayOwnerInfo;
}


function clamp01(value)
{
  return Math.max(0, Math.min(1, Number(value)));
}


function linearize(min, max, value)
{
  return clamp01((Number(value) - min) / (max - min));
}

