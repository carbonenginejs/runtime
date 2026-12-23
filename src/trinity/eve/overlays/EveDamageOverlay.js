
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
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

export class EveDamageOverlay extends IInitialize
{
  /** m_impactDataNextIdx (int) [READ] */
  @type.int32
  impactDataNextIdx = 1;

  /** m_armorImpactGoalCount (size_t) [READ] */
  @type.uint64
  armorImpactGoalCount = 0;

  /** m_armorImpactParentSize (float) [READ] */
  @type.float32
  armorImpactParentSize = 0;

  /** m_renderPriority (float) [READ] */
  @type.float32
  renderPriority = 0;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_armorDamageShader (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  armorDamageShader = null;

  /** m_seed (unsigned int) [READWRITE] */
  @type.uint32
  seed = 0;

  /** m_armorImpactLifeTime (float) [READWRITE] */
  @type.float32
  armorImpactLifeTime = 10;

  /** m_debugForceSpawnDebris (bool) [READWRITE] */
  @type.boolean
  debugForceSpawnDebris = false;

  /** m_armorRepairing (Tr2ScalarFaderPtr) [READWRITE] */
  @type.object.ref("Tr2ScalarFader")
  armorRepairing = new Tr2ScalarFader();

  /** m_armorHardening (Tr2ScalarFaderPtr) [READWRITE] */
  @type.object.ref("Tr2ScalarFader")
  armorHardening = new Tr2ScalarFader();

  /** m_hullRepairing (Tr2ScalarFaderPtr) [READWRITE] */
  @type.object.ref("Tr2ScalarFader")
  hullRepairing = new Tr2ScalarFader();

  /** m_hullDamageFactor (float) [READWRITE] */
  @type.float32
  hullDamageFactor = 0;

  /** m_configuration (ITriTargetable::ImpactConfiguration) [READ] */
  @type.int32
  @type.enum("trinity.ITriTargetable.ImpactConfiguration")
  configuration = ImpactConfiguration.IMPACT_INVALID;

  /** m_damageLocatorCount (unsigned int) [READWRITE] */
  @type.uint32
  damageLocatorCount = 0;

  /** m_dataTextureBlockID (int32_t) [READ] */
  @type.int32
  dataTextureBlockID = -1;

  /** m_hullDamageFlickerCurve (TriPerlinCurvePtr) [READWRITE, PERSIST] */
  @type.object.ref("TriPerlinCurve")
  hullDamageFlickerCurve = null;

  /** @carbon */
  _dataTextureOffset = -1;

  /**
   * m_enabledDamageLocators (std::vector<uint32_t>, h:152): the damage-locator indices armour impacts may pick.
   *
   * @carbon
   */
  _enabledDamageLocators = [];

  /** @carbon */
  _lastDamageState = vec3.fromValues(1, 1, 1);

  /** @carbon */
  _impactIndexSource = null;

  /** m_armorImpactData (std::map<int, ArmorImpactData>): each armour impact by its index. @carbon */
  _armorImpacts = new Map();

  /** m_impactTexelHeader (DataRow): the impact data texture's header row, four vectors. @carbon */
  _header = Array.from({ length: 4 }, () => vec4.create());

  /** m_impactTexelData (std::vector<DataRow>): the impact data texture's rows, four vectors each. @carbon */
  _texelRows = [];

  /** m_isVisibleLast (bool): whether the owner was in the frustum at the last update. @carbon */
  _wasVisible = false;

  /** Global equivalent of Carbon's impact-effect setting. */
  static impactEffectEnabled = true;

  static _locatorPosition = vec3.create();

  /**
   * Initializes the damage-overlay state.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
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
   * @param {number} seed The seed, converted to an unsigned 32-bit integer.
   */
  SetSeed(seed)
  {
    this.seed = Number(seed) >>> 0;
  }

  /**
   * Carbon EveDamageOverlay::SetDamageLocatorCount (cpp:63-72): sets the number of damage locators owned by the
   * target and enables every one of them.
   *
   * @implemented
   * @carbon
   * @param {number} count The locator count, as an unsigned 32-bit integer.
   */
  SetDamageLocatorCount(count)
  {
    this.damageLocatorCount = count >>> 0;
    this._enabledDamageLocators.length = this.damageLocatorCount;
    for (let i = 0; i < this.damageLocatorCount; i++)
    {
      this._enabledDamageLocators[i] = i;
    }
  }

  /**
   * Carbon EveDamageOverlay::SetEnabledDamageLocators (cpp:74-87): keeps the indices of the locators the filter
   * enables; locators past the filter's end stay enabled.
   *
   * @adapted JavaScript has no iterator pair: the filter comes as one array.
   * @param {Array<boolean>} enabled Per-locator flags.
   * @carbon
   */
  SetEnabledDamageLocators(enabled)
  {
    this._enabledDamageLocators.length = 0;
    for (let i = 0; i < this.damageLocatorCount; i++)
    {
      if (i < enabled.length && !enabled[i])
      {
        continue;
      }
      this._enabledDamageLocators.push(i);
    }
  }

  /**
   * Sets whether every armour impact requests debris.
   *
   * @carbon
   * @param {boolean} value True to request debris for every impact.
   */
  SetDebugForceSpawnDebris(value)
  {
    this.debugForceSpawnDebris = !!value;
  }

  /**
   * Sets the authored hull-damage multiplier.
   *
   * @carbon
   * @param {number} value The hull-damage multiplier.
   */
  SetHullDamageFactor(value)
  {
    this.hullDamageFactor = Number(value);
  }

  /**
   * Sets the material used by the armour-damage pass.
   *
   * @carbon
   * @param {Tr2Effect|null} value The armour-damage material.
   */
  SetArmorDamageShaderEffect(value)
  {
    this.armorDamageShader = value;
  }

  /**
   * Sets the curve used to flicker hull damage.
   *
   * @carbon
   * @param {TriPerlinCurve|null} value The flicker curve.
   */
  SetHullDamageFlickerCurve(value)
  {
    this.hullDamageFlickerCurve = value;
  }

  /**
   * Replaces the armour-repair fader.
   *
   * @carbon
   * @param {Tr2ScalarFader} value The armour-repair fader.
   */
  SetArmorRepairing(value)
  {
    this.armorRepairing = value;
  }

  /**
   * Replaces the armour-hardening fader.
   *
   * @carbon
   * @param {Tr2ScalarFader} value The armour-hardening fader.
   */
  SetArmorHardening(value)
  {
    this.armorHardening = value;
  }

  /**
   * Replaces the hull-repair fader.
   *
   * @carbon
   * @param {Tr2ScalarFader} value The hull-repair fader.
   */
  SetHullRepairing(value)
  {
    this.hullRepairing = value;
  }

  /**
   * Shares impact indices with another damage overlay.
   *
   * @carbon
   * @param {EveDamageOverlay|null} value The overlay whose impact indices this one allocates from; null uses the local counter.
   */
  SetImpactIndexSource(value)
  {
    this._impactIndexSource = value;
  }

  /**
   * Returns the deterministic damage seed.
   *
   * @carbon
   * @returns {number} The seed.
   */
  GetSeed()
  {
    return this.seed;
  }

  /**
   * Returns the next locally allocated impact index.
   *
   * @carbon
   * @returns {number} The next local impact index.
   */
  GetImpactDataNextIdx()
  {
    return this.impactDataNextIdx;
  }

  /**
   * Returns the target number of live armour impacts.
   *
   * @carbon
   * @returns {number} The armour impact goal count.
   */
  GetArmorImpactGoalCount()
  {
    return this.armorImpactGoalCount;
  }

  /**
   * Returns the parent size used to scale armour impacts.
   *
   * @carbon
   * @returns {number} The armour impact parent size.
   */
  GetArmorImpactParentSize()
  {
    return this.armorImpactParentSize;
  }

  /**
   * Returns whether debris is forced for every impact.
   *
   * @carbon
   * @returns {boolean} True when debris is forced.
   */
  GetDebugForceSpawnDebris()
  {
    return this.debugForceSpawnDebris;
  }

  /**
   * Returns the authored hull-damage multiplier.
   *
   * @carbon
   * @returns {number} The hull-damage multiplier.
   */
  GetHullDamageFactor()
  {
    return this.hullDamageFactor;
  }

  /**
   * Returns the armour-damage material.
   *
   * @carbon
   * @returns {Tr2Effect|null} The armour-damage material.
   */
  GetArmorDamageShaderEffect()
  {
    return this.armorDamageShader;
  }

  /**
   * Returns the hull-damage flicker curve.
   *
   * @carbon
   * @returns {TriPerlinCurve|null} The flicker curve.
   */
  GetHullDamageFlickerCurve()
  {
    return this.hullDamageFlickerCurve;
  }

  /**
   * Returns the armour-repair fader.
   *
   * @carbon
   * @returns {Tr2ScalarFader} The armour-repair fader.
   */
  GetArmorRepairing()
  {
    return this.armorRepairing;
  }

  /**
   * Returns the armour-hardening fader.
   *
   * @carbon
   * @returns {Tr2ScalarFader} The armour-hardening fader.
   */
  GetArmorHardening()
  {
    return this.armorHardening;
  }

  /**
   * Returns the hull-repair fader.
   *
   * @carbon
   * @returns {Tr2ScalarFader} The hull-repair fader.
   */
  GetHullRepairing()
  {
    return this.hullRepairing;
  }

  /**
   * Returns the damage overlay render priority.
   *
   * @carbon
   * @returns {number} The render priority.
   */
  GetRenderPriority()
  {
    return this.renderPriority;
  }

  /**
   * Returns this overlay's first row in the shared data texture.
   *
   * @carbon
   * @returns {number} The first data-texture row, or -1.
   */
  GetDataTextureOffset()
  {
    return this._dataTextureOffset;
  }

  /**
   * Returns this overlay's shared data-texture block identifier.
   *
   * @carbon
   * @returns {number} The block identifier, or -1 when no block is held.
   */
  GetDataTextureBlockID()
  {
    return this.dataTextureBlockID;
  }

  /**
   * Returns the active armour or hull impact configuration.
   *
   * @carbon
   * @returns {number} The ImpactConfiguration value.
   */
  GetImpactConfiguration()
  {
    return this.configuration;
  }

  /**
   * Returns the lifetime of one armour impact.
   *
   * @returns {number} The armour impact lifetime in seconds.
   */
  GetArmorImpactLifeTime()
  {
    return this.armorImpactLifeTime;
  }

  /**
   * Copies the last shield, armour and hull values into a caller-owned vector (Carbon returns it by value, cpp:209).
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @param {vec3} out Receives the shield, armour and hull values.
   * @returns {vec3} `out`.
   */
  GetLastDamageState(out)
  {
    return vec3.copy(out, this._lastDamageState);
  }

  /**
   * Returns the mutable header row used by EveImpactOverlay's shield half.
   *
   * @carbon
   * @returns {Array<vec4>} The four header rows themselves.
   */
  HeaderRow()
  {
    return this._header;
  }

  /**
   * Returns one mutable impact texel row.
   *
   * @carbon
   * @param {number} index The impact row index.
   * @returns {Array<vec4>} The four texels of that row.
   */
  TexelRow(index)
  {
    return this._texelRows[index];
  }

  /**
   * Returns the live armour-impact table.
   *
   * @carbon
   * @returns {Map<number, object>} The armour impacts keyed by impact index.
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
   * @returns {number} The allocated impact index.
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
   * @adapted texel rows are vec4 arrays grown and trimmed in place where Carbon resizes a struct vector. The armour
   *   impacts are a Map walked in insertion order where Carbon's std::map walks in key order, and minTexelRows is
   *   converted with Number( minTexelRows ) >>> 0 where Carbon's parameter is typed size_t.
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta and is passed to the faders.
   * @param {EveDamageOverlayOwnerInfo} ownerInfo The owner's frustum state, pixel size, bounding sphere and locator lookup.
   * @param {number} minTexelRows The least number of texel rows to keep.
   * @param {boolean} hasExternalActivity True when another overlay half is active, so the rows are filled even without armour or hull activity.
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
   * @param {EveUpdateContext} updateContext Supplies the data texture manager.
   */
  UpdateSyncronous(updateContext)
  {
    this.UpdateBlockData(updateContext.GetDataTextureManager(), this.HasGeneralActivity());
  }

  /**
   * Requests or releases this overlay's shared data-texture block.
   *
   * @adapted no raw pointers: passes the header and row arrays where Carbon passes first-element pointers, and an
   *   empty row array where Carbon passes nullptr.
   * @carbon
   * @param {Tr2DataTextureManager} dataTextureManager The manager that holds the shared data texture.
   * @param {boolean} hasActivity False releases the block; true requests it.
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
   * @returns {boolean} True when armour presentation is active.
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
   * @returns {boolean} True when hull presentation is active.
   */
  HasHullActivity()
  {
    return EveDamageOverlay.impactEffectEnabled && !this.hullRepairing.IsZero();
  }

  /**
   * Reports whether any armour or hull presentation is active.
   *
   * @carbon
   * @returns {boolean} True when armour or hull presentation is active.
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
   * @param {EveUpdateContext} updateContext Supplies the time that samples the flicker curve.
   * @returns {number} The activation strength; 1 when there is no hull flicker.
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
   * @param {string} name The fader name: "armorhardening", "armorrepair" or "hullrepair".
   * @param {boolean} on True to fade in, false to fade out.
   * @param {number} duration The effect duration; the fade takes a quarter of it.
   * @returns {boolean} True when the name matched a fader.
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
   * @param {number} shield The shield level; above 0.05 it selects the shield configuration.
   * @param {number} armor The armour level; above 0.05 it selects the armour configuration, and it feeds the impact goal count.
   * @param {number} hull The hull level, which feeds the impact goal count, the hull-damage factor and the flicker curve.
   * @param {boolean} [createArmorImpacts=false] True to create armour impacts up to the goal count.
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

    if (createArmorImpacts && this._enabledDamageLocators.length !== 0)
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
        const locator = this._enabledDamageLocators[random.uniformInt(generator, 0, this._enabledDamageLocators.length - 1)];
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
   * @param {number} damageLocatorIndex The damage locator the impact sits on.
   * @param {number} size The impact size; an existing impact keeps the larger size.
   * @param {boolean} [spawnEffects=false] True to request debris for the impact.
   * @returns {number} The impact index.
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
   * @param {number} impactIndex The impact index.
   * @returns {boolean} True when the impact is live.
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
   * @param {number} batchType The TriBatchType being drawn; only the decal pass gets a material.
   * @returns {Tr2Effect|null} The armour-damage material, or null.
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

