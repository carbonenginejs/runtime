import { exposure as be } from "#be";

import { IInitialize } from "#exposure/interfaces/IInitialize";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveImpactOverlay.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveImpactOverlay.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveImpactOverlay_Blue.cpp
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { Tr2ScalarFader } from "../curves/curve/Tr2ScalarFader.js";
import { ImpactConfiguration } from "../generated/include/enums.js";
import { Tr2Lod } from "./EveLODHelper.js";
import {
  EveDamageOverlay,
  IMPACT_ARMOR_SIZE_FACTOR,
  IMPACT_ARMOR_SIZE_MAX
} from "./overlays/EveDamageOverlay.js";
import { ITr2GenericEmitterUpdateArguments } from "../particle/ITr2GenericEmitter/index.js";
import { blue } from "#blue";
import { EveDamageOverlayOwnerInfo } from "./overlays/EveDamageOverlayOwnerInfo.js";


const IMPACT_SHIELD_SIZE_MAX = 2000;
const IMPACT_SHIELD_SIZE_MIN = 70;
const IMPACT_SHIELD_FADEOUT = 1.5;
const IMPACT_ARMOR_PARTICLE_LOD_FACTOR = 400;


/**
 * The damage presentation for one ship: shield, armour and hull impact
 * resources, the faders driving hardening and repair effects, and the
 * data-texture bookkeeping that feeds them.
 */
@be.define({
  name: "EveImpactOverlay",
  // EveImpactOverlay.h:26-27: the C++ base list, in Carbon's order.
  inherit: [ IInitialize ],
  // EveImpactOverlay_Blue.cpp:14-55, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "shieldImpactColorFade", be.READWRITE ],
    [ be.ATTR, "shieldImpactParentSize", be.READ ],
    [ be.ATTR, "shieldIsEllipsoid", be.READWRITE ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxShieldImpacts", be.READ ],
    [ be.ATTR, "overallShieldImpact", be.READWRITE ],
    [ be.ATTR, "shieldHardening", be.READWRITE ],
    [ be.ATTR, "shieldBoosting", be.READWRITE ],
    [ be.ATTR, "armorImpactEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hullImpactEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "damageOverlay", be.READ ],
    [ be.PROP_RO, "seed" ],
    [ be.PROP_RO, "configuration" ],
    [ be.PROP_RO, "impactDataNextIdx" ],
    [ be.PROP_RO, "armorImpactGoalCount" ],
    [ be.PROP_RO, "armorImpactParentSize" ],
    [ be.PROP, "debugForceSpawnDebris" ],
    [ be.PROP_RO, "renderPriority" ],
    [ be.PROP_RO, "dataTextureBlockID" ],
    [ be.PROP_PERSISTED, "armorDamageShader" ],
    [ be.PROP, "armorRepairing" ],
    [ be.PROP, "armorHardening" ],
    [ be.PROP, "hullRepairing" ],
    [ be.PROP_PERSISTED, "hullDamageFlickerCurve" ],
    [ be.PROP, "hullDamageFactor" ],
    [ be.METHOD, "GetArmorImpactLifeTime", be.WRAP ],
    [ be.METHOD, "GetLastDamageState", be.WRAP ]
  ]
})
export class EveImpactOverlay extends IInitialize
{
  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_damageOverlay (EveDamageOverlayPtr) [READ] */
  @type.object.ref("EveDamageOverlay")
  damageOverlay = new EveDamageOverlay();

  // EveImpactOverlay_Blue.cpp:33-48: armour/hull state lives on the damage overlay; these names are live properties over it.

  /**
   * MAP_PROPERTY_READONLY "seed" over GetSeed.
   *
   * @implemented
   * @returns {number} The damage overlay's seed.
   */
  @type.uint32
  get seed()
  {
    return this.GetSeed();
  }

  /**
   * MAP_PROPERTY_READONLY "configuration" over GetImpactConfiguration.
   *
   * @implemented
   * @returns {number} The ImpactConfiguration value.
   */
  @type.int32
  @type.enum("trinity.ITriTargetable.ImpactConfiguration")
  get configuration()
  {
    return this.GetImpactConfiguration();
  }

  /**
   * MAP_PROPERTY_READONLY "impactDataNextIdx" over GetImpactDataNextIdx.
   *
   * @implemented
   * @returns {number} The next shared impact index.
   */
  @type.int32
  get impactDataNextIdx()
  {
    return this.GetImpactDataNextIdx();
  }

  /**
   * MAP_PROPERTY_READONLY "armorImpactGoalCount" over GetArmorImpactGoalCount.
   *
   * @implemented
   * @returns {number} The target number of live armour impacts.
   */
  @type.uint64
  get armorImpactGoalCount()
  {
    return this.GetArmorImpactGoalCount();
  }

  /**
   * MAP_PROPERTY_READONLY "armorImpactParentSize" over GetArmorImpactParentSize.
   *
   * @implemented
   * @returns {number} The parent size used to scale armour impacts.
   */
  @type.float32
  get armorImpactParentSize()
  {
    return this.GetArmorImpactParentSize();
  }

  /**
   * MAP_PROPERTY "debugForceSpawnDebris" over Get/SetDebugForceSpawnDebris.
   *
   * @implemented
   * @returns {boolean} Whether debris is forced for every armour impact.
   */
  @type.boolean
  get debugForceSpawnDebris()
  {
    return this.GetDebugForceSpawnDebris();
  }

  /**
   * Assigns the debris override through the native setter.
   *
   * @param {boolean} value Whether every armour impact requests debris.
   */
  set debugForceSpawnDebris(value)
  {
    this.SetDebugForceSpawnDebris(value);
  }

  /**
   * MAP_PROPERTY_READONLY "renderPriority" over GetRenderPriority.
   *
   * @implemented
   * @returns {number} The damage overlay's render priority.
   */
  @type.float32
  get renderPriority()
  {
    return this.GetRenderPriority();
  }

  /**
   * MAP_PROPERTY_READONLY "dataTextureBlockID" over GetDataTextureBlockID.
   *
   * @implemented
   * @returns {number} The shared data-texture block identifier.
   */
  @type.int32
  get dataTextureBlockID()
  {
    return this.GetDataTextureBlockID();
  }

  /**
   * MAP_PROPERTY_PERSISTED "armorDamageShader" over Get/SetArmorDamageShaderEffect.
   *
   * @implemented
   * @returns {Tr2Effect|null} The armour damage effect.
   */
  @type.rootRef("Tr2Effect")
  get armorDamageShader()
  {
    return this.GetArmorDamageShaderEffect();
  }

  /**
   * Assigns the armour damage effect through the native setter.
   *
   * @param {Tr2Effect|null} value The new armour damage effect.
   */
  set armorDamageShader(value)
  {
    this.SetArmorDamageShaderEffect(value);
  }

  /**
   * MAP_PROPERTY "armorRepairing" over Get/SetArmorRepairing.
   *
   * @implemented
   * @returns {Tr2ScalarFader} The armour repair fader.
   */
  @type.rootRef("Tr2ScalarFader")
  get armorRepairing()
  {
    return this.GetArmorRepairing();
  }

  /**
   * Assigns the armour repair fader through the native setter.
   *
   * @param {Tr2ScalarFader} value The new armour repair fader.
   */
  set armorRepairing(value)
  {
    this.SetArmorRepairing(value);
  }

  /**
   * MAP_PROPERTY "armorHardening" over Get/SetArmorHardening.
   *
   * @implemented
   * @returns {Tr2ScalarFader} The armour hardening fader.
   */
  @type.rootRef("Tr2ScalarFader")
  get armorHardening()
  {
    return this.GetArmorHardening();
  }

  /**
   * Assigns the armour hardening fader through the native setter.
   *
   * @param {Tr2ScalarFader} value The new armour hardening fader.
   */
  set armorHardening(value)
  {
    this.SetArmorHardening(value);
  }

  /**
   * MAP_PROPERTY "hullRepairing" over Get/SetHullRepairing.
   *
   * @implemented
   * @returns {Tr2ScalarFader} The hull repair fader.
   */
  @type.rootRef("Tr2ScalarFader")
  get hullRepairing()
  {
    return this.GetHullRepairing();
  }

  /**
   * Assigns the hull repair fader through the native setter.
   *
   * @param {Tr2ScalarFader} value The new hull repair fader.
   */
  set hullRepairing(value)
  {
    this.SetHullRepairing(value);
  }

  /**
   * MAP_PROPERTY_PERSISTED "hullDamageFlickerCurve" over Get/SetHullDamageFlickerCurve.
   *
   * @implemented
   * @returns {TriPerlinCurve|null} The hull damage flicker curve.
   */
  @type.rootRef("TriPerlinCurve")
  get hullDamageFlickerCurve()
  {
    return this.GetHullDamageFlickerCurve();
  }

  /**
   * Assigns the hull damage flicker curve through the native setter.
   *
   * @param {TriPerlinCurve|null} value The new hull damage flicker curve.
   */
  set hullDamageFlickerCurve(value)
  {
    this.SetHullDamageFlickerCurve(value);
  }

  /**
   * MAP_PROPERTY "hullDamageFactor" over Get/SetHullDamageFactor.
   *
   * @implemented
   * @returns {number} The hull damage factor.
   */
  @type.float32
  get hullDamageFactor()
  {
    return this.GetHullDamageFactor();
  }

  /**
   * Assigns the hull damage factor through the native setter.
   *
   * @param {number} value The new hull damage factor.
   */
  set hullDamageFactor(value)
  {
    this.SetHullDamageFactor(value);
  }

  /** m_shieldImpactColorFade (float) [READWRITE] */
  @type.float32
  shieldImpactColorFade = 0;

  /** m_shieldImpactParentSize (float) [READ] */
  @type.float32
  shieldImpactParentSize = 0;

  /** m_shieldIsEllipsoid (bool) [READWRITE] */
  @type.boolean
  shieldIsEllipsoid = true;

  /** m_mesh (Tr2MeshBasePtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2MeshBase")
  mesh = null;

  /** m_maxShieldImpacts (uint32_t) [READ] */
  @type.uint32
  maxShieldImpacts = 8;

  /** m_overallShieldImpact (float) [READWRITE] */
  @type.float32
  overallShieldImpact = -1;

  /** m_shieldHardening (Tr2ScalarFaderPtr) [READWRITE] */
  @type.object.ref("Tr2ScalarFader")
  shieldHardening = new Tr2ScalarFader();

  /** m_shieldBoosting (Tr2ScalarFaderPtr) [READWRITE] */
  @type.object.ref("Tr2ScalarFader")
  shieldBoosting = new Tr2ScalarFader();

  /** m_armorImpactEmitter (Tr2GpuUniqueEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2GpuUniqueEmitter")
  armorImpactEmitter = null;

  /** m_hullImpactEmitter (Tr2GpuUniqueEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2GpuUniqueEmitter")
  hullImpactEmitter = null;

  /** m_shieldImpactData (std::map<int, ShieldImpactData>): each shield impact by its index. @carbon */
  _shieldImpacts = new Map();

  /** The owner record handed to the damage overlay each update; _ownerParent is the space object it describes. */
  _ownerInfo = new EveDamageOverlayOwnerInfo();

  /** Ours: the space object `_ownerInfo` describes, whose damage locators it reads. */
  _ownerParent = null;

  /** Bind position, not the animated pose (Carbon EveImpactOverlay.cpp:189): seeded decals must not swim with animation. */
  _getOwnerDamageLocatorPositionOS = (index, out) => this._ownerParent.GetDamageLocatorBindPosition(index, out);

  /**
   * Carbon Initialize (cpp:87-90): nothing to set up.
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
   * Carbon Set (cpp:51-59): assigns the shield shape flag, impact emitters and shield mesh, and hands the hull
   * flicker curve and armour damage shader to the damage overlay.
   *
   * @implemented
   * @carbon
   * @param {TriPerlinCurve|null} hullDamageFlickerCurve The hull flicker curve, handed to the damage overlay.
   * @param {Tr2GpuUniqueEmitter|null} armorDamageEmitter The emitter for armour impact debris.
   * @param {Tr2GpuUniqueEmitter|null} hullImpactEmitter The emitter for hull impact debris.
   * @param {Tr2Effect|null} armorDamageShader The armour damage effect, handed to the damage overlay.
   * @param {Tr2MeshBase|null} shieldImpactMesh The mesh shield impacts are drawn with.
   * @param {boolean} shieldIsEllipsoid Whether the shield is a generated ellipsoid.
   */
  Set(hullDamageFlickerCurve, armorDamageEmitter, hullImpactEmitter, armorDamageShader, shieldImpactMesh, shieldIsEllipsoid)
  {
    this.shieldIsEllipsoid = shieldIsEllipsoid;
    this.armorImpactEmitter = armorDamageEmitter;
    this.hullImpactEmitter = hullImpactEmitter;
    this.mesh = shieldImpactMesh;
    this.damageOverlay.SetHullDamageFlickerCurve(hullDamageFlickerCurve);
    this.damageOverlay.SetArmorDamageShaderEffect(armorDamageShader);
  }

  /**
   * Sets the per-ship random seed that varies impact placement between otherwise
   * identical hulls.
   *
   * @implemented
   * @carbon
   * @param {number} seed The seed, handed to the damage overlay.
   */
  SetSeed(seed)
  {
    this.damageOverlay.SetSeed(seed);
  }

  /**
   * Records how many damage locators the owning object exposes; derived from the
   * owner at lifecycle time, so it is deliberately kept out of the values
   * interchange.
   *
   * @implemented
   * @carbon
   * @param {number} count The number of damage locators, handed to the damage overlay.
   */
  SetDamageLocatorCount(count)
  {
    this.damageOverlay.SetDamageLocatorCount(count);
  }

  /**
   * Seconds an armour impact stays alive before it is retired.
   *
   * @implemented
   * @returns {number} The armour impact lifetime in seconds.
   */
  GetArmorImpactLifeTime()
  {
    return this.damageOverlay.GetArmorImpactLifeTime();
  }

  /**
   * Copies the last recorded shield, armour and hull damage state.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @param {Array} out - caller-owned vec3
   * @returns {Array} out
   */
  GetLastDamageState(out)
  {
    return this.damageOverlay.GetLastDamageState(out);
  }

  /**
   * Row offset of this overlay's block in the shared impact data texture, or -1
   * while it has no block.
   *
   * @implemented
   * @carbon
   * @returns {number} The row offset, or -1 without a block.
   */
  GetDataTextureOffset()
  {
    return this.damageOverlay.GetDataTextureOffset();
  }

  /**
   * Which ImpactConfiguration this overlay was authored for.
   *
   * @implemented
   * @carbon
   * @returns {number} The ImpactConfiguration value.
   */
  GetImpactConfiguration()
  {
    return this.damageOverlay.GetImpactConfiguration();
  }

  /**
   * Whether the shield is presented as a generated ellipsoid rather than the
   * authored shield impact mesh.
   *
   * @implemented
   * @carbon
   * @returns {boolean} The shieldIsEllipsoid flag.
   */
  HasShieldEllipsoid()
  {
    return this.shieldIsEllipsoid;
  }

  /**
   * Carbon ToggleEffect (cpp:513-527): the two shield faders fade over a quarter of the duration; every other
   * name goes to the damage overlay.
   *
   * @implemented
   * @param {string} name Effect name.
   * @param {boolean} on Fade in or out.
   * @param {number} duration Seconds.
   * @carbon
   */
  ToggleEffect(name, on, duration)
  {
    if (name === "shieldboost")
    {
      this.shieldBoosting.StartFade(on, duration / 4);
    }
    else if (name === "shieldhardening")
    {
      this.shieldHardening.StartFade(on, duration / 4);
    }
    else
    {
      this.damageOverlay.ToggleEffect(name, on, duration);
    }
  }

  /**
   * Returns the owned armour and hull damage overlay.
   *
   * @implemented
   * @carbon
   * @returns {EveDamageOverlay} The damage overlay.
   */
  GetDamageOverlay()
  {
    return this.damageOverlay;
  }

  /**
   * Returns the next shared impact index.
   *
   * @implemented
   * @carbon
   * @returns {number} The next shared impact index.
   */
  GetImpactDataNextIdx()
  {
    return this.damageOverlay.GetImpactDataNextIdx();
  }

  /**
   * Returns the deterministic damage seed.
   *
   * @implemented
   * @carbon
   * @returns {number} The seed.
   */
  GetSeed()
  {
    return this.damageOverlay.GetSeed();
  }

  /**
   * Returns the target number of live armour impacts.
   *
   * @implemented
   * @carbon
   * @returns {number} The target number of live armour impacts.
   */
  GetArmorImpactGoalCount()
  {
    return this.damageOverlay.GetArmorImpactGoalCount();
  }

  /**
   * Returns the parent size used to scale armour impacts.
   *
   * @implemented
   * @carbon
   * @returns {number} The parent size used to scale armour impacts.
   */
  GetArmorImpactParentSize()
  {
    return this.damageOverlay.GetArmorImpactParentSize();
  }

  /**
   * Returns whether debris is forced for every armour impact.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether debris is forced.
   */
  GetDebugForceSpawnDebris()
  {
    return this.damageOverlay.GetDebugForceSpawnDebris();
  }

  /**
   * Sets whether every armour impact requests debris.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether every armour impact requests debris.
   */
  SetDebugForceSpawnDebris(value)
  {
    this.damageOverlay.SetDebugForceSpawnDebris(value);
  }

  /**
   * Returns the damage overlay render priority.
   *
   * @implemented
   * @carbon
   * @returns {number} The render priority.
   */
  GetRenderPriority()
  {
    return this.damageOverlay.GetRenderPriority();
  }

  /**
   * Returns the shared data-texture block identifier.
   *
   * @implemented
   * @carbon
   * @returns {number} The block identifier.
   */
  GetDataTextureBlockID()
  {
    return this.damageOverlay.GetDataTextureBlockID();
  }

  /**
   * Returns the hull-damage multiplier.
   *
   * @implemented
   * @carbon
   * @returns {number} The hull damage multiplier.
   */
  GetHullDamageFactor()
  {
    return this.damageOverlay.GetHullDamageFactor();
  }

  /**
   * Sets the hull-damage multiplier.
   *
   * @implemented
   * @carbon
   * @param {number} value The new hull damage multiplier.
   */
  SetHullDamageFactor(value)
  {
    this.damageOverlay.SetHullDamageFactor(value);
  }

  /**
   * Returns the armour-damage material.
   *
   * @implemented
   * @carbon
   * @returns {Tr2Effect|null} The armour damage effect.
   */
  GetArmorDamageShaderEffect()
  {
    return this.damageOverlay.GetArmorDamageShaderEffect();
  }

  /**
   * Sets the armour-damage material.
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} value The new armour damage effect.
   */
  SetArmorDamageShaderEffect(value)
  {
    this.damageOverlay.SetArmorDamageShaderEffect(value);
  }

  /**
   * Returns the hull-damage flicker curve.
   *
   * @implemented
   * @carbon
   * @returns {TriPerlinCurve|null} The flicker curve.
   */
  GetHullDamageFlickerCurve()
  {
    return this.damageOverlay.GetHullDamageFlickerCurve();
  }

  /**
   * Sets the hull-damage flicker curve.
   *
   * @implemented
   * @carbon
   * @param {TriPerlinCurve|null} value The new flicker curve.
   */
  SetHullDamageFlickerCurve(value)
  {
    this.damageOverlay.SetHullDamageFlickerCurve(value);
  }

  /**
   * Returns the armour-repair fader.
   *
   * @implemented
   * @carbon
   * @returns {Tr2ScalarFader} The armour repair fader.
   */
  GetArmorRepairing()
  {
    return this.damageOverlay.GetArmorRepairing();
  }

  /**
   * Replaces the armour-repair fader.
   *
   * @implemented
   * @carbon
   * @param {Tr2ScalarFader} value The new armour repair fader.
   */
  SetArmorRepairing(value)
  {
    this.damageOverlay.SetArmorRepairing(value);
  }

  /**
   * Returns the armour-hardening fader.
   *
   * @implemented
   * @carbon
   * @returns {Tr2ScalarFader} The armour hardening fader.
   */
  GetArmorHardening()
  {
    return this.damageOverlay.GetArmorHardening();
  }

  /**
   * Replaces the armour-hardening fader.
   *
   * @implemented
   * @carbon
   * @param {Tr2ScalarFader} value The new armour hardening fader.
   */
  SetArmorHardening(value)
  {
    this.damageOverlay.SetArmorHardening(value);
  }

  /**
   * Returns the hull-repair fader.
   *
   * @implemented
   * @carbon
   * @returns {Tr2ScalarFader} The hull repair fader.
   */
  GetHullRepairing()
  {
    return this.damageOverlay.GetHullRepairing();
  }

  /**
   * Replaces the hull-repair fader.
   *
   * @implemented
   * @carbon
   * @param {Tr2ScalarFader} value The new hull repair fader.
   */
  SetHullRepairing(value)
  {
    this.damageOverlay.SetHullRepairing(value);
  }

  /**
   * Carbon SetDamageState (cpp:534-540): the shield colour fade is (1 - shield)^2 clamped to [0, 1]; the damage
   * overlay derives the configuration.
   *
   * @implemented
   * @carbon
   * @param {number} shield The shield level, 0 to 1.
   * @param {number} armor The armour level, 0 to 1.
   * @param {number} hull The hull level, 0 to 1.
   * @param {boolean} doCreateArmorImpacts Whether the damage overlay may create armour impacts.
   */
  SetDamageState(shield, armor, hull, doCreateArmorImpacts)
  {
    this.shieldImpactColorFade = Math.max(0, Math.min(1, (1 - shield) ** 2));
    this.damageOverlay.SetDamageState(shield, armor, hull, doCreateArmorImpacts);
  }

  /**
   * Removes every live shield and armour impact.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this._shieldImpacts.clear();
    this.damageOverlay.Clear();
  }

  /**
   * Creates a shield impact or forwards an armour/hull impact.
   *
   * @implemented
   * @carbon
   * @param {number} damageLocatorIndex The damage locator that was hit.
   * @param {vec3} direction The impact direction.
   * @param {number} lifeTime The impact lifetime in seconds.
   * @param {number} size The impact size.
   * @param {number} intensity The impact intensity.
   * @param {number} lod A Tr2Lod value; low detail creates no shield impact and asks for no debris.
   * @param {EveSpaceObject2} parent The space object that was hit.
   * @returns {number} The impact index, or -1 when no impact was created.
   */
  CreateImpact(damageLocatorIndex, direction, lifeTime, size, intensity, lod, parent)
  {
    if (!EveDamageOverlay.impactEffectEnabled) return -1;

    const configuration = this.damageOverlay.GetImpactConfiguration();
    if (configuration === ImpactConfiguration.IMPACT_SHIELD && lod !== Tr2Lod.TR2_LOD_LOW)
    {
      return this._CreateShieldImpact(damageLocatorIndex, direction, lifeTime, size, intensity, parent);
    }

    if (configuration === ImpactConfiguration.IMPACT_ARMOR ||
      configuration === ImpactConfiguration.IMPACT_HULL)
    {
      return this.damageOverlay.CreateImpact(
        damageLocatorIndex, size, lod !== Tr2Lod.TR2_LOD_LOW);
    }

    return -1;
  }

  /**
   * Carbon CreateShieldImpact (EveImpactOverlay.cpp:596-673, private):
   * reuse a close-enough existing impact at the same locator (dot > 0.95),
   * else - at the cap - reuse the closest impact anywhere, else intersect
   * the shield ellipsoid and allocate a new record. Extracted from
   * CreateImpact so the surface matches Carbon's; behaviour unchanged.
   *
   * @carbon
   * @param {number} damageLocatorIndex The damage locator that was hit.
   * @param {vec3} direction The impact direction.
   * @param {number} lifeTime The impact lifetime in seconds.
   * @param {number} size The impact size.
   * @param {number} intensity The impact intensity.
   * @param {EveSpaceObject2} parent The space object that was hit.
   * @returns {number} The index of the reused or new impact, or -1 at the cap with no impact to reuse.
   */
  _CreateShieldImpact(damageLocatorIndex, direction, lifeTime, size, intensity, parent)
  {
    {
      const normalizedDirection = vec3.normalize(vec3.create(), direction);
      let closestAtLocatorIndex = -1;
      let closestAtAnyIndex = -1;
      let closestAtLocatorAngle = -Infinity;
      let closestAtAnyAngle = -Infinity;

      for (const [ index, impact ] of this._shieldImpacts)
      {
        const angle = vec3.dot(normalizedDirection, impact.direction);
        if (angle > closestAtAnyAngle)
        {
          closestAtAnyAngle = angle;
          closestAtAnyIndex = index;
        }
        if (impact.damageLocatorIndex === damageLocatorIndex && angle > closestAtLocatorAngle)
        {
          closestAtLocatorAngle = angle;
          closestAtLocatorIndex = index;
        }
      }

      if (closestAtLocatorAngle > 0.95)
      {
        const impact = this._shieldImpacts.get(closestAtLocatorIndex);
        vec3.copy(impact.direction, normalizedDirection);
        impact.timeLeft = IMPACT_SHIELD_FADEOUT * Number(lifeTime);
        impact.size = Math.max(Number(size), impact.size);
        return closestAtLocatorIndex;
      }

      if (this._shieldImpacts.size >= this.maxShieldImpacts)
      {
        if (closestAtAnyIndex !== -1)
        {
          const impact = this._shieldImpacts.get(closestAtAnyIndex);
          vec3.copy(impact.direction, normalizedDirection);
          impact.timeLeft = IMPACT_SHIELD_FADEOUT * Number(lifeTime);
          impact.size = Math.max(Number(size), impact.size);
        }
        return closestAtAnyIndex;
      }

      const parentWorldTransform = parent.GetLocalToWorldTransform(mat4.create());
      // Inverse( parentWorldTransform ) (EveImpactOverlay.cpp:236), unconditional.
      const parentInverseWorldTransform = mat4.inverseCarbon(mat4.create(), parentWorldTransform);
      const ellipsoidCenter = vec3.create();
      const ellipsoidRadii = vec3.fromValues(1, 1, 1);
      parent.GetShapeEllipsoid(ellipsoidCenter, ellipsoidRadii);
      const locatorPositionWorld = vec3.create();
      parent.GetDamageLocatorPosition(damageLocatorIndex, true, locatorPositionWorld);
      const interceptPosition = this._GetShieldImpactPosition(
        parentInverseWorldTransform, locatorPositionWorld,
        normalizedDirection, ellipsoidCenter, ellipsoidRadii, vec3.create());
      vec3.transformMat4(interceptPosition, interceptPosition, parentWorldTransform);

      const index = this.damageOverlay.AllocateImpactIndex();
      const impactLifeTime = IMPACT_SHIELD_FADEOUT * Number(lifeTime);
      this._shieldImpacts.set(index, {
        damageLocatorIndex: Number(damageLocatorIndex) | 0,
        interceptPosition,
        direction: normalizedDirection,
        lifeTime: impactLifeTime,
        timeLeft: impactLifeTime,
        size: Number(size),
        intensity: Number(intensity)
      });
      return index;
    }
  }

  /**
   * Carbon GetShieldImpactPosition (EveImpactOverlay.cpp:247-266, private):
   * ellipsoid shields intersect the impact ray with the shield ellipsoid in
   * object space; non-ellipsoid shields answer the locator position in
   * object space. Reads shieldIsEllipsoid off the instance exactly as
   * Carbon does; the module-level helper carries the math.
   *
   * @carbon
   * @param {mat4} parentInverseWorldTransform The inverse of the parent's world transform.
   * @param {vec3} damageLocatorPositionWorld The damage locator position in world space.
   * @param {vec3} impactDirection The impact direction in world space.
   * @param {vec3} ellipsoidCenter The shield ellipsoid centre.
   * @param {vec3} ellipsoidRadii The shield ellipsoid radii.
   * @param {vec3} out Receives the position in object space.
   * @returns {vec3} out
   */
  _GetShieldImpactPosition(parentInverseWorldTransform, damageLocatorPositionWorld, impactDirection, ellipsoidCenter, ellipsoidRadii, out)
  {
    return getShieldImpactPosition(
      out, this.shieldIsEllipsoid, parentInverseWorldTransform,
      damageLocatorPositionWorld, impactDirection, ellipsoidCenter, ellipsoidRadii);
  }

  /**
   * Resolves a live impact's current position and direction.
   *
   * @implemented
   * @carbon
   * @param {vec3} out Receives a shield impact's intercept position.
   * @param {vec3} direction The impact's new direction; stored on a shield impact.
   * @param {number} impactIndex The impact index.
   * @returns {boolean} True when the impact is live; false for -1 or an unknown index.
   */
  UpdateImpact(out, direction, impactIndex)
  {
    if (impactIndex === -1) return false;
    const impact = this._shieldImpacts.get(Number(impactIndex) | 0);
    if (!impact) return this.damageOverlay.HasImpact(impactIndex);
    vec3.copy(out, impact.interceptPosition);
    vec3.copy(impact.direction, direction);
    return true;
  }

  /**
   * Reports whether any shield impact or shield fader is active.
   *
   * @carbon
   * @returns {boolean} True when impacts are enabled and a shield impact or fader is active.
   */
  HasShieldActivity()
  {
    return EveDamageOverlay.impactEffectEnabled &&
      (this._shieldImpacts.size !== 0 || this.overallShieldImpact > 0 ||
        !this.shieldHardening.IsKickInZero() || !this.shieldBoosting.IsKickInZero());
  }

  /**
   * Reports whether armour damage or its faders are active.
   *
   * @carbon
   * @returns {boolean} What the damage overlay reports.
   */
  HasArmorActivity()
  {
    return this.damageOverlay.HasArmorActivity();
  }

  /**
   * Reports whether hull damage or its fader is active.
   *
   * @carbon
   * @returns {boolean} What the damage overlay reports.
   */
  HasHullActivity()
  {
    return this.damageOverlay.HasHullActivity();
  }

  /**
   * Reports whether any shield, armour or hull effect is active.
   *
   * @carbon
   * @returns {boolean} True when any effect is active.
   */
  HasGeneralActivity()
  {
    return this.HasShieldActivity() || this.damageOverlay.HasGeneralActivity();
  }

  /**
   * Returns the current hull-flicker activation strength.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @returns {number} The damage overlay's activation strength.
   */
  GetActivationStrength(updateContext)
  {
    return this.damageOverlay.GetActivationStrength(updateContext);
  }

  /**
   * Advances shield faders and publishes the shared damage block.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {EveSpaceObject2} parent The space object this overlay belongs to.
   */
  UpdateSyncronous(updateContext, parent)
  {
    // Carbon EveImpactOverlay.cpp:96-110: debris spawns BEFORE the activity
    // early-out, so part overlays spawn even while the ship's is idle.
    this.SpawnImpactDebris(updateContext, parent);

    const hasGeneralActivity = this.HasGeneralActivity();
    this.damageOverlay.UpdateBlockData(
      hasGeneralActivity ? updateContext.GetDataTextureManager() : null,
      hasGeneralActivity);
  }

  /**
   * Spawns debris particles once for every armour impact that requested them,
   * on the ship's overlay and then on each part's, offsetting part locators by
   * their range in the merged damage set (Carbon EveImpactOverlay.cpp:116-180).
   * The hull-emitter test reads the SHIP's impact configuration even for a
   * part overlay; ported as written.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the GPU particle system, time and origin shift.
   * @param {EveSpaceObject2} parent The space object this overlay belongs to.
   */
  SpawnImpactDebris(updateContext, parent)
  {
    if (!EveDamageOverlay.impactEffectEnabled) return;
    const gpuParticleSystem = updateContext.GetGpuParticleSystem();
    if (!gpuParticleSystem || !this.armorImpactEmitter) return;

    const spawnFromOverlay = (overlay, mergedIndexOffset) =>
    {
      const armorImpactParentSize = overlay.GetArmorImpactParentSize();
      if (armorImpactParentSize <= 0) return;
      for (const impact of overlay.ArmorImpacts().values())
      {
        if (!impact.requestSpawnDebris) continue;
        const locatorIndex = mergedIndexOffset + impact.damageLocatorIndex;
        const impactPosWS = vec3.create();
        parent.GetDamageLocatorPosition(locatorIndex, true, impactPosWS);
        this.armorImpactEmitter.SetPosition(impactPosWS);
        const impactDirWS = vec3.fromValues(0, 1, 0);
        parent.GetDamageLocatorDirection(locatorIndex, true, impactDirWS);
        this.armorImpactEmitter.SetDirection(impactDirWS);
        const parentVelocityWS = vec3.create();
        parent.GetWorldVelocity(parentVelocityWS);
        const scale = impact.size * armorImpactParentSize / (IMPACT_ARMOR_SIZE_MAX / IMPACT_ARMOR_SIZE_FACTOR);
        const rateModifier = Math.min(Math.max(
          overlay.GetRenderPriority() / IMPACT_ARMOR_PARTICLE_LOD_FACTOR, 0), 1);
        const args = new ITr2GenericEmitterUpdateArguments();
        args.time = updateContext.GetTime();
        args.system = gpuParticleSystem;
        vec3.copy(args.originShift, updateContext.GetOriginShift());
        this.armorImpactEmitter.SpawnOnce(args, parentVelocityWS, scale, rateModifier);
        impact.requestSpawnDebris = false;

        if (this.hullImpactEmitter &&
          this.damageOverlay.GetImpactConfiguration() === ImpactConfiguration.IMPACT_HULL)
        {
          this.hullImpactEmitter.SetPosition(impactPosWS);
          this.hullImpactEmitter.SetDirection(impactDirWS);
          this.hullImpactEmitter.SpawnOnce(args, parentVelocityWS, scale, rateModifier);
        }
      }
    };

    spawnFromOverlay(this.damageOverlay, 0);
    for (const [ overlay, start ] of parent.CollectPartDamageOverlays([]))
    {
      spawnFromOverlay(overlay, start);
    }
  }

  /**
   * Ages shield impacts and rebuilds the shared damage rows.
   *
   * @adapted a reused owner record and stored callback stand in for Carbon's per-call OwnerInfo and lambda; reads the
   *   parent's estimatedPixelDiameter field where Carbon calls GetEstimatedPixelDiameter; the impacts are a Map walked
   *   in insertion order where Carbon's std::map walks in index order.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {EveSpaceObject2} parent The space object this overlay belongs to.
   */
  UpdateAsyncronous(updateContext, parent)
  {
    const delta = updateContext.GetDeltaT();
    for (const [ index, impact ] of this._shieldImpacts)
    {
      impact.timeLeft -= delta;
      if (impact.timeLeft <= 0) this._shieldImpacts.delete(index);
    }

    this.shieldBoosting.Update(updateContext);
    this.shieldHardening.Update(updateContext);

    const info = this._ownerInfo;
    parent.GetBoundingSphere(info.boundingSphere);
    info.estimatedPixelDiameter = parent.estimatedPixelDiameter;
    info.isInFrustum = parent.IsInFrustum();
    this._ownerParent = parent;
    info.getDamageLocatorPositionOS = this._getOwnerDamageLocatorPositionOS;
    this.damageOverlay.UpdateAsyncronous(updateContext, info, this._shieldImpacts.size, this.HasShieldActivity());

    const header = this.damageOverlay.HeaderRow();
    vec4.set(header[0],
      this._shieldImpacts.size,
      this.overallShieldImpact,
      this.shieldImpactColorFade,
      this.shieldImpactParentSize);
    vec4.set(header[1],
      this.shieldHardening.GetFaderValue(),
      this.shieldBoosting.GetFaderValue(),
      this.shieldHardening.GetKickInValue(),
      this.shieldBoosting.GetKickInValue());

    if (!this.HasGeneralActivity()) return;

    const parentWorldTransform = parent.GetLocalToWorldTransform(mat4.create());
    // Inverse( parentWorldTransform ) (EveImpactOverlay.cpp:672), unconditional.
    const parentInverseWorldTransform = mat4.inverseCarbon(mat4.create(), parentWorldTransform);

    this.shieldImpactParentSize = Math.max(
      IMPACT_SHIELD_SIZE_MIN,
      Math.min(IMPACT_SHIELD_SIZE_MAX, info.boundingSphere[3]));

    if (!this._shieldImpacts.size) return;

    const ellipsoidCenter = vec3.create();
    const ellipsoidRadii = vec3.fromValues(1, 1, 1);
    parent.GetShapeEllipsoid(ellipsoidCenter, ellipsoidRadii);
    const locatorPositionWorld = vec3.create();
    const position = vec3.create();
    let row = 0;
    for (const impact of this._shieldImpacts.values())
    {
      parent.GetDamageLocatorPosition(
        impact.damageLocatorIndex, true, locatorPositionWorld);
      getShieldImpactPosition(
        position, this.shieldIsEllipsoid, parentInverseWorldTransform,
        locatorPositionWorld, impact.direction, ellipsoidCenter, ellipsoidRadii);
      const texel = this.damageOverlay.TexelRow(row++);
      vec4.set(texel[0], position[0], position[1], position[2], impact.timeLeft);
      vec4.set(texel[1], impact.size, impact.intensity, 0, impact.lifeTime);
      vec3.transformMat4(impact.interceptPosition, position, parentWorldTransform);
    }
  }

  /**
   * Emits the active shield-impact mesh batches.
   *
   * @adapted
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batches.
   * @param {number} batchType A TriBatchType value.
   * @param {Tr2PerObjectData} perObjectData The per-object data for the batches.
   * @param {number} screenSize The object's size on screen.
   * @returns {boolean} False when nothing is drawn; otherwise what the mesh's GetBatches returns.
   */
  GetBatches(accumulator, batchType, perObjectData, screenSize)
  {
    if (!this.display || !this.mesh ||
      this.damageOverlay.GetDataTextureBlockID() === -1 ||
      this.damageOverlay.GetDataTextureOffset() === -1 ||
      !this.HasShieldActivity()) return false;
    return this.mesh.GetBatches(
      accumulator, this.mesh.GetAreas(batchType), perObjectData, screenSize);
  }

  /**
   * Returns the active armour-damage material for a batch type.
   *
   * @implemented
   * @carbon
   * @param {number} batchType A TriBatchType value.
   * @returns {Tr2Effect|null} The damage overlay's armour damage effect for that batch type.
   */
  GetArmorDamageShader(batchType)
  {
    return this.damageOverlay.GetArmorDamageShader(batchType);
  }

  /** Carbon's `ITriTargetable::ImpactConfiguration` (include/ITriTargetable.h:9). */
  static ImpactConfiguration = ImpactConfiguration;

}


function getShieldImpactPosition(
  out,
  shieldIsEllipsoid,
  parentInverseWorldTransform,
  damageLocatorPositionWorld,
  impactDirection,
  ellipsoidCenter,
  ellipsoidRadii)
{
  vec3.transformMat4(out, damageLocatorPositionWorld, parentInverseWorldTransform);
  if (!shieldIsEllipsoid) return out;

  const directionObject = transformNormal(
    vec3.create(), impactDirection, parentInverseWorldTransform);
  return intersectEllipsoidRay(
    out, ellipsoidCenter, ellipsoidRadii, out, directionObject);
}


function transformNormal(out, direction, matrix)
{
  const x = direction[0];
  const y = direction[1];
  const z = direction[2];
  out[0] = matrix[0] * x + matrix[4] * y + matrix[8] * z;
  out[1] = matrix[1] * x + matrix[5] * y + matrix[9] * z;
  out[2] = matrix[2] * x + matrix[6] * y + matrix[10] * z;
  return out;
}


function intersectEllipsoidRay(out, center, radii, origin, direction)
{
  const vx = direction[0] / radii[0];
  const vy = direction[1] / radii[1];
  const vz = direction[2] / radii[2];
  const sx = (origin[0] - center[0]) / radii[0];
  const sy = (origin[1] - center[1]) / radii[1];
  const sz = (origin[2] - center[2]) / radii[2];
  const vv = vx * vx + vy * vy + vz * vz;
  if (!(vv > 0)) return vec3.set(out, 0, 0, 0);
  const vs = vx * sx + vy * sy + vz * sz;
  const ss = sx * sx + sy * sy + sz * sz;
  let discriminant = (vs / vv) ** 2 - ss / vv + 1 / vv;
  if (discriminant < 0) return vec3.set(out, 0, 0, 0);
  discriminant = Math.sqrt(discriminant);
  let t = -discriminant - vs / vv;
  if (t < 0) t = discriminant - vs / vv;
  return vec3.scaleAndAdd(out, origin, direction, t);
}
