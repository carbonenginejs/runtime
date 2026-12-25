// Source: audio/src/AudEmitter.h + AudEmitter.cpp
import { exposure as be } from "#be";
// Hand-owned since 2026-07-18 (behavior port); the generator skips this file.
// Verify against audio/AudEmitter.json.
import { meta, type } from "#schema";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { IBlueEventListener, IBluePlacementObserver } from "#blue";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { color as colorMath } from "#math/color";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { AudGameObjResource } from "./AudGameObjResource.js";
import { AudManager } from "./AudManager.js";
import { ITr2AudEmitter } from "../trinityAudioApi/ITr2AudEmitter.js";

// Debug render toggle names (AudEmitter.cpp:11-15).
const AUDIO_ATTENUATION_SPHERE_DEBUG_OPTION = "Audio Attenuation Sphere";
const AUDIO_EMITTER_DIRECTION_DEBUG_OPTION = "Audio Emitter Direction";

/**
 * TRI_DBG_FONT_SMALL (ITr2DebugRenderer2.h:19-24). The audio layer does not import
 * trinity, where the TriDebugFont table lives, so the value is named here.
 */
const TRI_DBG_FONT_SMALL = 0;

// _RenderDebugDirection's direction and arrow end; debug drawing is single-threaded.
const ARROW_DIRECTION = vec3.create();
const ARROW_END = vec3.create();

/**
 * Carbon: DebugUtilities::GenerateRandomNumber (audio/src/DebugUtilities.cpp:19-23):
 * `minRange + rand() / RAND_MAX * ( maxRange - minRange )`, with `Math.random()` for `rand()`.
 *
 * @param {number} minRange Lower bound.
 * @param {number} maxRange Upper bound.
 * @returns {number} A random number between the bounds.
 */
function GenerateRandomNumber(minRange, maxRange)
{
  return Math.fround(minRange + Math.random() * (maxRange - minRange));
}

/**
 * Carbon: DebugUtilities::GenerateDebugColor (audio/src/DebugUtilities.cpp:10-17): an
 * opaque colour whose channels are random in the range and never below 0.3.
 *
 * @param {number} minRange Lower bound of each channel.
 * @param {number} maxRange Upper bound of each channel.
 * @returns {Float32Array} The colour.
 */
function GenerateDebugColor(minRange, maxRange)
{
  const rand1 = Math.max(GenerateRandomNumber(minRange, maxRange), Math.fround(0.3));
  const rand2 = Math.max(GenerateRandomNumber(minRange, maxRange), Math.fround(0.3));
  const rand3 = Math.max(GenerateRandomNumber(minRange, maxRange), Math.fround(0.3));
  return colorMath.fromValues(rand1, rand2, rand3, 1);
}

/** Represents the concrete content-facing audio emitter (ITr2AudEmitter) with authored placement and attenuation controls. */
@be.define({
  name: "AudEmitter",
  // AudEmitter.h:24-30: the C++ base list, in Carbon's order, less ITr2AudParentBall (h:30), which is not ported.
  inherit: [ IBlueEventListener, IBluePlacementObserver, AudGameObjResource, ITr2DebugRenderable, ITr2AudEmitter ],
  interfaces: [ IBlueEventListener, IBluePlacementObserver, ITr2AudEmitter, ITr2DebugRenderable ],
  members: [
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "front" ],
    [ be.PROP_RO, "top" ],
    [ be.ATTR, "normalizeAttenuationScaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minNormalizedValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxNormalizedValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minNormalizedScalingFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxNormalizedScalingFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "visualizationRadius", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "SendEvent", be.WRAP_OPTIONAL_ARGS, 2, "PostEvent" ],
    [ be.METHOD, "SetPlacement", be.WRAP, "SetPosition" ]
  ],
  chainTo: AudGameObjResource
})
export class AudEmitter extends AudGameObjResource
{

  /** m_authoredRotation (Quaternion) [READWRITE, PERSIST, NOTIFY] */


  @type.quat
  @meta.ui({
    group: "Audio Placement"
  })
  rotation = quat.create();

  /**
   * Returns the effective front vector sent to Wwise; Carbon's read-only `front` property (GetFront).
   *
   * @returns {Float32Array} The effective front, held by this emitter.
   */
  @type.vec3
  @meta.ui({
    hidden: true
  })
  get front()
  {
    return this.GetFront();
  }

  /**
   * Returns the effective top vector sent to Wwise; Carbon's read-only `top` property (GetTop).
   *
   * @returns {Float32Array} The effective top, held by this emitter.
   */
  @type.vec3
  @meta.ui({
    hidden: true
  })
  get top()
  {
    return this.GetTop();
  }

  /** m_normalizeAttenuationScaling (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Attenuation Normalization"
  })
  normalizeAttenuationScaling = false;

  /** m_visualizationRadius (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Debugging"
  })
  visualizationRadius = 0;

  /** m_maxNormalizedValue (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Attenuation Normalization"
  })
  maxNormalizedValue = 9000;

  /** m_maxNormalizedScalingFactor (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Attenuation Normalization"
  })
  maxNormalizedScalingFactor = 3.5;

  /** m_minNormalizedValue (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Attenuation Normalization"
  })
  minNormalizedValue = 30;

  /** m_minNormalizedScalingFactor (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Attenuation Normalization"
  })
  minNormalizedScalingFactor = 0.4;

  /**
   * m_debugColor (Color, AudEmitter.h:76): the emitter's debug colour, random per emitter
   * (AudEmitter.cpp:23, 40) and red once code scales its attenuation.
   *
   * @implemented
   * @carbon
   */
  _debugColor = GenerateDebugColor(0.4, 0.9);

  /**
   * m_simulationColor (Color, AudEmitter.h:77): green, `0xff00ff00` (AudEmitter.cpp:24, 41).
   *
   * @implemented
   * @carbon
   */
  _simulationColor = colorMath.fromARGB(colorMath.create(), 0xff00ff00);

  /**
   * An emitter with its name, initialized: Carbon's Python construction `Py__init__` (AudEmitter_Blue.cpp:12-16, mapped
   * as `__init__` at :52-58), which AudEventCurve::CreateAudioEmitter also calls after CreateInstance
   * (AudEventCurve.cpp:162-164). It sets the name, then runs the no-argument `Initialize()`.
   *
   * @implemented
   * @param {string} [name=""] Emitter name; Carbon defaults it to empty.
   * @returns {AudEmitter} The emitter.
   * @carbon
   */
  static create__Name(name = "")
  {
    const emitter = new AudEmitter();
    emitter.name = name;
    emitter.Initialize();
    return emitter;
  }

  /**
   * Carbon method SendEvent (ITr2AudEmitter.h:18; AudEmitter.cpp:81-84): posts the event. The script "SendEvent" maps
   * PostEvent directly (AudEmitter_Blue.cpp:61-64).
   *
   * @implemented
   * @param {string} name The event's name.
   * @param {boolean} [bypassPrefix=false] Whether to skip `eventPrefix`.
   * @returns {number} The playing ID, or 0 when the event was not played.
   */
  SendEvent(name, bypassPrefix = false)
  {
    return this.PostEvent(name, bypassPrefix);
  }

  /**
   * Carbon method HandleEvent (IBlueEventListener): event tracks post directly on this emitter.
   *
   * @implemented
   * @carbon
   * @param {string} eventName The event's name.
   */
  HandleEvent(eventName)
  {
    this.PostEvent(eventName);
  }

  /**
   * Carbon method SetPosition (AudEmitter.cpp:75-79): the one place Carbon marks
   * a game object as placed (which lets Wake register it), then applies the
   * parent placement.
   *
   * @implemented
   * @param {ArrayLike<number>} front The parent's front direction.
   * @param {ArrayLike<number>} top The parent's top direction.
   * @param {ArrayLike<number>} position The world position.
   * @returns {number} The SetPlacementFromParent result, 1.
   */
  SetPosition(front, top, position)
  {
    this._hasReceivedPosition = true;
    return this.SetPlacementFromParent(front, top, position);
  }

  /**
   * Carbon method UpdatePlacement: placement observers forward here.
   *
   * @implemented
   * @carbon
   * @param {ArrayLike<number>} front The parent's front direction.
   * @param {ArrayLike<number>} top The parent's top direction.
   * @param {ArrayLike<number>} position The world position.
   */
  UpdatePlacement(front, top, position)
  {
    this.SetPosition(front, top, position);
  }

  // Linear remap of the input from [minNormalizedValue, maxNormalizedValue]
  // to [minNormalizedScalingFactor, maxNormalizedScalingFactor]. Carbon does
  // NOT clamp - out-of-domain inputs extrapolate. Preserved.
  /**
   * Carbon method SetAttenuationScalingFactor: optional normalization, then base store/push.
   *
   * @implemented
   * @carbon
   * @param {number} scalingFactor The scaling factor, remapped first when `normalizeAttenuationScaling` is set.
   * @returns {boolean} True when the backend applied the factor.
   */
  SetAttenuationScalingFactor(scalingFactor)
  {
    let finalScalingFactor = scalingFactor;
    if (this.normalizeAttenuationScaling)
    {
      finalScalingFactor = (scalingFactor - this.minNormalizedValue)
        * (this.maxNormalizedScalingFactor - this.minNormalizedScalingFactor)
        / (this.maxNormalizedValue - this.minNormalizedValue)
        + this.minNormalizedScalingFactor;
    }
    // Emitter's whose attenuation is affected by code will always show red in debug.
    colorMath.fromARGB(this._debugColor, 0xaaff0000);
    return super.SetAttenuationScalingFactor(finalScalingFactor);
  }

  /**
   * Carbon method SetName (ITr2AudEmitter).
   *
   * @implemented
   * @carbon
   * @param {string} name The new name.
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon method GetName (ITr2AudEmitter).
   *
   * @implemented
   * @carbon
   * @returns {string} The name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon method SetPrefix (ITr2AudEmitter).
   *
   * @implemented
   * @carbon
   * @param {string} prefix The new event prefix.
   */
  SetPrefix(prefix)
  {
    this.eventPrefix = String(prefix ?? "");
  }

  /**
   * Carbon method SetVisibility (ITr2AudEmitter).
   *
   * @implemented
   * @carbon
   * @param {boolean} isVisible Whether the owner is visible.
   */
  SetVisibility(isVisible)
  {
    this.isVisible = !!isVisible;
  }

  /**
   * Carbon: AudEmitter::GetDebugOptions (AudEmitter.cpp:125-129; AudEmitter.h:61): offers
   * the attenuation sphere and emitter direction toggles.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add(AUDIO_ATTENUATION_SPHERE_DEBUG_OPTION);
    options.add(AUDIO_EMITTER_DIRECTION_DEBUG_OPTION);
  }

  /**
   * Carbon: AudEmitter::RenderDebugInfo (AudEmitter.cpp:131-141; AudEmitter.h:62): draws the
   * sphere, direction arrow and name, but only for an emitter that is not culled while
   * audio is enabled.
   *
   * @adapted `g_audioManager` is the `AudGameObjResource.manager` seam.
   * @param {ITr2DebugRenderer2} renderer The renderer to draw with.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    const manager = AudGameObjResource.manager;

    if (this._culled || manager === null || manager.GetState() !== "enabled")
    {
      return;
    }

    this._RenderDebugBoundingSphere(renderer);
    this._RenderDebugDirection(renderer);
    this._RenderDebugName(renderer);
  }

  /**
   * Carbon: AudEmitter::RenderDebugBoundingSphere (AudEmitter.cpp:143-164; AudEmitter.h:65),
   * protected: the visualisation sphere (scaled by the attenuation factor, in the
   * simulation colour) and the emitter's range sphere (in the debug colour), as
   * wireframes with 8 segments plus one per 5000 of radius, at most 25.
   * Drawn only when every emitter is shown or the attenuation-sphere option is on.
   *
   * @adapted The range is `max( m_visualizationRadius, AK::SoundEngine::Query::GetMaxRadius( m_ID ) )`
   *   in Carbon; that Wwise query has no seam on the sound-engine interface, so the
   *   authored radius this emitter already tracks for its posted events
   *   (`GetMaxAttenuationRadius` is its square times the scaling factor's square) stands in:
   *   `sqrt( radiusSq ) * scalingFactor`.
   * @param {ITr2DebugRenderer2} renderer The renderer to draw with.
   * @carbon
   */
  _RenderDebugBoundingSphere(renderer)
  {
    if (!(AudManager.debugDisplayAllEmitters
      || renderer.HasOption(this, AUDIO_ATTENUATION_SPHERE_DEBUG_OPTION)))
    {
      return;
    }

    const BASE_SEGMENTS = 8;
    const RADIUS_PER_SEGMENT = 5000;
    const MAX_SEGMENTS = 25;

    let debugSphereSegments = Math.trunc(BASE_SEGMENTS + this.visualizationRadius / RADIUS_PER_SEGMENT);
    debugSphereSegments = Math.min(debugSphereSegments, MAX_SEGMENTS);

    const owner = Tr2DebugObjectReference.create__Object(this);

    if (this.visualizationRadius > 0)
    {
      const scaledRadius = this.visualizationRadius * this.scalingFactor;
      renderer.DrawSphere__CenterRadius(owner, this.position, scaledRadius, debugSphereSegments,
        ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Color(this._simulationColor));
    }

    const emitterRange = Math.max(this.visualizationRadius, Math.sqrt(this._maxAttenuationRadiusSq) * this.scalingFactor);
    renderer.DrawSphere__CenterRadius(owner, this.position, emitterRange, debugSphereSegments,
      ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Color(this._debugColor));
  }

  /**
   * Carbon: AudEmitter::RenderDebugDirection (AudEmitter.cpp:166-197; AudEmitter.h:66),
   * protected: a solid arrow along the effective front vector, its length 0.025 of the
   * distance to the listener clamped to 25..250 and its radius 0.035 of its length with a
   * 1.5 floor, under the direction option.
   *
   * @adapted the effective front is `GetFront()`, which is Carbon's `m_effectiveOrientation.front`.
   * @param {ITr2DebugRenderer2} renderer The renderer to draw with.
   * @carbon
   */
  _RenderDebugDirection(renderer)
  {
    if (!renderer.HasOption(this, AUDIO_EMITTER_DIRECTION_DEBUG_OPTION))
    {
      return;
    }

    const ARROW_LENGTH_PER_DISTANCE = 0.025;
    const ARROW_MIN_LENGTH = 25.0;
    const ARROW_MAX_LENGTH = 250.0;
    const ARROW_RADIUS_PER_LENGTH = 0.035;
    const ARROW_MIN_RADIUS = 1.5;
    const ARROW_POINTER_LENGTH = 0.22;
    const ARROW_SEGMENTS = 12;

    const listener = AudGameObjResource.manager.GetListener();
    const distanceToListener = vec3.distance(this.position, listener.GetPosition());
    const arrowLength = Math.min(Math.max(distanceToListener * ARROW_LENGTH_PER_DISTANCE, ARROW_MIN_LENGTH), ARROW_MAX_LENGTH);
    const arrowRadius = Math.max(arrowLength * ARROW_RADIUS_PER_LENGTH, ARROW_MIN_RADIUS);

    const direction = vec3.normalize(ARROW_DIRECTION, this.GetFront());
    const end = vec3.scaleAndAdd(ARROW_END, this.position, direction, arrowLength);

    renderer.DrawArrow(
      Tr2DebugObjectReference.create__Object(this),
      this.position,
      end,
      arrowRadius,
      ARROW_POINTER_LENGTH,
      ARROW_SEGMENTS,
      ITr2DebugRenderer2.Effect.Solid,
      Tr2DebugColor.create__Color(this._debugColor)
    );
  }

  /**
   * Carbon: AudEmitter::RenderDebugName (AudEmitter.cpp:204-215; AudEmitter.h:67),
   * protected: the name and game-object id in the small debug font, shown when every
   * emitter is shown or either option is on.
   *
   * Bug (AudEmitter.cpp:213-214; Carbon known defect CE-226): the built string is passed as DrawText's printf
   * format, so a name holding `%` is read as a conversion. Reproduced.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The renderer to draw with.
   * @carbon
   */
  _RenderDebugName(renderer)
  {
    if (!AudManager.debugDisplayAllEmitters
      && !renderer.HasOption(this, AUDIO_ATTENUATION_SPHERE_DEBUG_OPTION)
      && !renderer.HasOption(this, AUDIO_EMITTER_DIRECTION_DEBUG_OPTION))
    {
      return;
    }

    const debugName = `${this.name}(${this.ID})`;
    renderer.DrawText(TRI_DBG_FONT_SMALL, this.position, this._debugColor, debugName);
  }

}
