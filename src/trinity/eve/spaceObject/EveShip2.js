import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/EveShip2.h
// Source: trinity/trinity/Eve/SpaceObject/EveShip2.cpp
import { exposure as be } from "#be";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
// Hand-maintained after promotion from generated schema intake.
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { EveMobile } from "./EveMobile.js";
import { EveEntity } from "../EveEntity.js";
import { TriFloat } from "../../core/variable/TriFloat.js";

/** A ship space object: booster drive, speed state, and ship shader data. */
@be.define({
  name: "EveShip2",
  // EveShip2.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ EveMobile ],
  // EveShip2_Blue.cpp:10-26, in Carbon's order.
  interfaces: [ IEveSpaceObject2, ITr2Renderable, IListNotify ],
  members: [
    [ be.ATTR, "speed", be.READ ],
    [ be.ATTR, "maxSpeed", be.READWRITE ],
    [ be.ATTR, "displayKillCounterValue", be.READWRITE ],
    [ be.PROP, "audioSpeedParameter" ],
    [ be.ATTR, "boosters", be.PERSISTONLY, "_boosters" ],
    [ be.PROP, "boosters" ],
    [ be.METHOD, "RebuildBoosterSet", be.WRAP ]
  ],
  chainTo: EveMobile
})
export class EveShip2 extends EveMobile
{

  /** Hidden persisted m_boosters storage (EveShip2_Blue.cpp:21), separate from its live property.
   * Carbon: EveShip2::m_boosters (trinity/trinity/Eve/SpaceObject/EveShip2.h:69); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObject/EveShip2_Blue.cpp:21).
   */
  /** Carbon: m_boosters (trinity/trinity/Eve/SpaceObject/EveShip2.h:69).
   */
  @type.object.ref("EveBoosterSet2")
  _boosters = null;

  /**
   * Live booster property; persistence reads and writes the backing member directly.
   *
   * @implemented
   * @returns {EveBoosterSet2|null} The booster set.
   */
  @type.rootRef("EveBoosterSet2")
  get boosters()
  {
    return this.GetBoosters();
  }

  /**
   * Replaces the booster set through Carbon's component-registration setter.
   *
   * @implemented
   * @param {EveBoosterSet2|null} boosters The new booster set.
   */
  set boosters(boosters)
  {
    this.SetBoosters(boosters);
  }

  /** m_displayKillCounterValue (uint32_t) [READWRITE] */
  @type.uint32
  displayKillCounterValue = 0;

  /** m_speed (TriFloatPtr) [READ] */
  @type.object.ref("TriFloat")
  speed = new TriFloat();

  /**
   * m_audioSpeedParameter (IRootPtr, private, h:76) - the audio value holder.
   *
   * @carbon
   */
  _audioSpeedParameter = null;

  /**
   * Carbon MAP_PROPERTY "audioSpeedParameter" over the private
   * GetAudioParameter/SetAudioParameter (EveShip2_Blue.cpp:19): the audio
   * parameter fed the ship's speed every update.
   *
   * @implemented
   * @returns {object|null} The bound audio parameter.
   */
  @type.rootRef("IRoot")
  get audioSpeedParameter()
  {
    return this._GetAudioParameter();
  }

  /**
   * Rebinds the speed feed to the replacement audio parameter.
   *
   * @implemented
   * @param {object|null} value The audio parameter, or null to unbind.
   */
  set audioSpeedParameter(value)
  {
    this._SetAudioParameter(value);
  }

  /**
   * m_acceleration - second derivative of the position curve, fed to boosters.
   *
   * @carbon
   */
  _acceleration = vec3.create();

  /**
   * EveSpaceObject2's m_isAudioOccluder, which Carbon's EveShip2 constructor clears (EveShip2.cpp:33): a ship does
   * not occlude audio. Redeclared here rather than in a constructor, as the class has none; the value is the same
   * when construction ends.
   *
   * @carbon
   */
  _isAudioOccluder = false;

  /**
   * Carbon EveShip2::UpdateSyncronous - base sync, then speed from the world
   * velocity, audio speed parameter, and booster acceleration from the
   * position curve's second derivative (EveShip2.cpp:16-45).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time.
   */
  UpdateSyncronous(updateContext)
  {
    if (!this.update)
    {
      return;
    }
    super.UpdateSyncronous(updateContext);
    const time = updateContext.GetTime();
    if (this.translationCurve)
    {
      this.speed.value = vec3.length(this.worldVelocity);
    }
    this.UpdateShipSpeedForAudio();
    if (this.boosters)
    {
      if (this.translationCurve)
      {
        this.translationCurve.GetValueDoubleDotAt__Ticks(time, this._acceleration);
      }
      else
      {
        vec3.set(this._acceleration, 0, 0, 0);
      }
    }
  }

  /**
   * Carbon EveShip2::UpdateAsyncronous - base async, then boosters.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   */
  UpdateAsyncronous(updateContext)
  {
    if (!this.update)
    {
      return;
    }
    super.UpdateAsyncronous(updateContext);
    this.UpdateBoosters(updateContext);
  }

  /**
   * Carbon EveShip2::UpdateBoosters (EveShip2.cpp:55-64).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time and delta time.
   */
  UpdateBoosters(updateContext)
  {
    if (!this.boosters)
    {
      return;
    }
    const time = updateContext.GetTime();
    const deltaT = updateContext.GetDeltaT();
    this.boosters.Update(
      deltaT,
      time,
      this.worldTransform,
      this.speed.value,
      this._acceleration,
      this.worldRotation
    );
    this.boosters.UpdateTrails(deltaT, time);
  }

  /**
   * Carbon EveShip2::UpdateVisibility - base, then booster visibility.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {mat4} parentTransform The parent transform handed to the base pass.
   */
  UpdateVisibility(updateContext, parentTransform)
  {
    super.UpdateVisibility(updateContext, parentTransform);
    if (!this.display)
    {
      return;
    }
    if (this.DisplayBoosters())
    {
      this.boosters.UpdateVisibility(updateContext);
    }
  }

  /**
   * Carbon EveShip2::GetRenderables - base, then booster renderables.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @param {object|null} _impostors The impostor manager; unused.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    if (!this.display)
    {
      return out;
    }
    super.GetRenderables__Impostors(out, null);
    if (this.DisplayBoosters())
    {
      this.boosters.GetRenderables(out);
    }
    return out;
  }

  /**
   * Carbon EveShip2::RegisterWithQuadRenderer (EveShip2.cpp:165-172): EveMobile's, then the booster glows.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    super.RegisterWithQuadRenderer(quadRenderer);
    if (this.boosters)
    {
      this.boosters.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveShip2::AddQuadsToQuadRenderer (EveShip2.cpp:174-185): EveMobile's, then the booster glows.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }
    super.AddQuadsToQuadRenderer(frustum, quadRenderer);
    if (this.DisplayBoosters())
    {
      this.boosters.AddToQuadRenderer(quadRenderer, this.worldTransform);
    }
  }

  /**
   * Returns the attached booster set, or null when the ship has none.
   *
   * @implemented
   * @carbon
   * @returns {EveBoosterSet2|null} The booster set, or null.
   */
  GetBoosters()
  {
    return this._boosters;
  }

  /**
   * Replaces the backing pointer between the old entity's UnRegister and the
   * new entity's Register calls (EveShip2.cpp:131-143). Register(null) removes
   * an incoming booster from a foreign registry when this ship is detached.
   * JavaScript uses the shared cast for the native EveEntity casts and treats
   * an omitted pointer as null; replacing a reference does not destroy it.
   *
   * @adapted
   * @carbon
   * @param {EveBoosterSet2|null} boosters The new booster set; missing means null.
   */
  SetBoosters(boosters)
  {
    const registry = this.GetComponentRegistry();
    const previous = BeClasses.DynamicCast(this._boosters, EveEntity);
    if (previous)
    {
      previous.UnRegister(registry);
    }
    this._boosters = boosters ?? null;
    const next = BeClasses.DynamicCast(this._boosters, EveEntity);
    if (next)
    {
      next.Register(registry);
    }
  }

  /**
   * Carbon EveShip2::RegisterComponents (cpp:145-153): base registration,
   * then forwards the booster set (no display gate of its own).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    super.RegisterComponents();
    const registry = this.GetComponentRegistry();
    if (registry && this.boosters)
    {
      this.boosters.Register(registry);
    }
  }

  /**
   * Carbon EveShip2::UnRegisterComponents (cpp:155-163): base, then forwards
   * the booster set.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    super.UnRegisterComponents();
    const registry = this.GetComponentRegistry();
    if (registry && this.boosters)
    {
      this.boosters.UnRegister(registry);
    }
  }

  /**
   * Carbon EveShip2::DisplayBoosters - boosters render with the children.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the ship has boosters and DisplayChildren allows them.
   */
  DisplayBoosters()
  {
    return !!this.boosters && this.DisplayChildren();
  }

  /**
   * Carbon EveShip2::GetParentData (cpp:336-342): the base record, plus the
   * kill count the hull's kill-counter decals display.
   *
   * @implemented
   * @param {IEveSpaceObject2ParentData} out Caller-owned record, refreshed in place.
   * @returns {IEveSpaceObject2ParentData} out
   * @carbon
   */
  GetParentData(out)
  {
    const data = super.GetParentData(out);
    data.killCount = this.displayKillCounterValue;
    return data;
  }

  /**
   * Returns the kill count displayed on the hull, which the space-object effect
   * attributes expose to effect bindings.
   *
   * @implemented
   * @carbon
   * @returns {number} The displayed kill count.
   */
  GetKillCounterValue()
  {
    return this.displayKillCounterValue;
  }

  /**
   * Carbon GetBoosterIntensity (EveShip2.cpp:387-395): the booster set's
   * intensity, or 0 without boosters.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetBoosterIntensity()
  {
    if (this.boosters) return this.boosters.GetBoosterIntensity();
    return 0;
  }

  /**
   * Returns the ship's maximum speed, read by ShipMaxSpeed() and, when zero, it
   * stops UpdateShipSpeedForAudio feeding the audio parameter.
   *
   * @implemented
   * @carbon
   * @returns {number} The maximum speed.
   */
  GetMaxSpeed()
  {
    return this.maxSpeed;
  }

  /**
   * Carbon EveShip2::UpdateShipSpeedForAudio - copies the booster intensity
   * into the bound audio parameter (EveShip2.cpp:362-380).
   *
   * @adapted Blue FindEntry member binding becomes a duck-typed value holder; the runtime
   *   audio layer owns the emitter side.
   * @carbon
   */
  UpdateShipSpeedForAudio()
  {
    if (this.maxSpeed === 0 || !this.boosters)
    {
      return;
    }
    const parameter = this._audioSpeedParameter;
    if (parameter && typeof parameter === "object" && "value" in parameter)
    {
      parameter.value = this.boosters.GetBoosterIntensity();
    }
  }

  /**
   * Carbon EveShip2::SetAudioParameter (private, EveShip2.cpp:291-325):
   * stores the audio parameter that UpdateShipSpeedForAudio feeds.
   *
   * @adapted Carbon also resolves the parameter's float "value" member and
   *   its NOTIFY flag through Blue reflection (m_audioParameterInfo,
   *   cpp:296-324); UpdateShipSpeedForAudio's value-holder check stands in
   *   for that cached member pointer.
   * @param {object|null} aud The audio parameter, or null to unbind.
   * @carbon
   */
  _SetAudioParameter(aud)
  {
    this._audioSpeedParameter = aud ?? null;
  }

  /**
   * Carbon EveShip2::GetAudioParameter (private, EveShip2.cpp:348-351).
   *
   * @implemented
   * @returns {object|null} The bound audio parameter.
   * @carbon
   */
  _GetAudioParameter()
  {
    return this._audioSpeedParameter;
  }

  /**
   * Carbon EveShip2::RebuildCachedData - after geometry load, re-attach
   * turrets to the freshly loaded locators (EveShip2.cpp:169-174).
   *
   * @implemented
   * @carbon
   * @param {TriGeometryRes} asyncRes The geometry that finished loading.
   */
  RebuildCachedData(asyncRes)
  {
    super.RebuildCachedData(asyncRes);
    this.RebuildTurretPositions();
  }

  /**
   * Carbon RebuildBoosterSet (EveShip2.cpp:234-258): one booster per
   * "locator_booster" locator, then the set prepares its resources.
   *
   * @implemented
   */
  RebuildBoosterSet()
  {
    if (!this.boosters) return;
    this.boosters.Clear();
    for (const locator of this.locators)
    {
      if (locator.GetName().startsWith("locator_booster"))
      {
        this.boosters.Add(locator.GetTransform(), EveShip2._boosterFunctionality, true, 0, 0);
      }
    }
    this.boosters.PrepareResources();
  }

  /** RebuildBoosterSet's Vector4 functionality( 0, 1, 1, 1 ). */
  static _boosterFunctionality = vec4.fromValues(0, 1, 1, 1);

  /**
   * Runs the base space-object initialization; the ship adds no setup of its
   * own.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    super.Initialize();
    return true;
  }

  /**
   * Carbon EveShip2::GetPerObjectData - stamps the booster glow intensity
   * into shipData.x before delegating to the base record
   * (EveShip2.cpp:275-289). The ship-data vec4 is exposed for the
   * per-object values builder.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator|null} accumulator The accumulator the records are allocated from.
   * @returns {object} The base per-object record, with shipData restamped in its vs and ps records.
   */
  GetPerObjectData(accumulator = null)
  {
    this.spaceObjectShipData[0] = this.boosters ? this.boosters.GetBoosterIntensity() : 0;

    const data = super.GetPerObjectData(accumulator);
    // The base fill ran during update, so the glow lane has to be restamped
    // into both records here - Carbon writes m_spaceObjectShipData and the
    // records read from it in the same call (EveShip2.cpp:275-289).
    data.vs.Set("shipData", this.spaceObjectShipData);
    data.ps.Set("shipData", this.spaceObjectShipData);

    return data;
  }

  /**
   * The vs/ps ship constants (x = booster glow intensity).
   *
   * @returns {vec4} The live ship data vector.
   */
  GetSpaceObjectShipData()
  {
    return this.spaceObjectShipData;
  }


  /**
   * Carbon: EveShip2::GetDebugOptions (EveShip2.cpp:204-208).
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    super.GetDebugOptions(options);
    options.add("Boosters");
  }

  /**
   * Carbon: EveShip2::RenderDebugInfo (EveShip2.cpp:214-224): the boosters under their option, then the mobile's.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    const boosters = this.boosters;
    if (boosters !== null && renderer.HasOption(this, "Boosters")) boosters.RenderDebugInfo(renderer);
    super.RenderDebugInfo(renderer);
  }
}

// EveShip2_Blue.cpp: native exposure.
