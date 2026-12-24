import { exposure as be } from "#be";
import { INotify } from "#exposure/interfaces/INotify";
// Source: trinity/trinity/Eve/UI/EveTacticalOverlay.h
// Source: trinity/trinity/Eve/UI/EveTacticalOverlay.cpp
// Source: trinity/trinity/Eve/UI/EveTacticalOverlay_Blue.cpp
import { IsMatch, BlueList } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Promoted to hand-maintained source 2026-08-22; quad instance policy is portable CPU work.
import { mat4 } from "#math/mat4";
import { num } from "#math/num";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/index.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { EveTacticalOverlayTrackObject } from "./tacticalOverlay/EveTacticalOverlayTrackObject.js";


const effectIdentities = new WeakMap();
let nextEffectIdentity = 1;

// These three ARE Carbon's AnchorVertex/SphereConnectorVertex/
// VelocityConnectorVertex::GetDefinition statics (EveTacticalOverlay.cpp:
// 31-66) - three nested-struct methods the schema scrape collapses to the
// single name "GetDefinition", which is why the parity baseline carries a
// GetDefinition entry for this class despite all three being ported here.
// Built the way Carbon builds every definition: Tr2VertexDefinition.Add
// with its automatic per-stream offsets.
const ANCHOR_DEFINITION = new Tr2VertexDefinition();
ANCHOR_DEFINITION.Add("FLOAT32_1", "TEXCOORD", 5);
ANCHOR_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 0, 1, 1);

const CONNECTOR_DEFINITION = new Tr2VertexDefinition();
CONNECTOR_DEFINITION.Add("FLOAT32_1", "TEXCOORD", 5);
CONNECTOR_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 0, 1, 1);
CONNECTOR_DEFINITION.Add("FLOAT32_1", "TEXCOORD", 1, 1, 1);

const VELOCITY_DEFINITION = new Tr2VertexDefinition();
VELOCITY_DEFINITION.Add("FLOAT32_1", "TEXCOORD", 5);
VELOCITY_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 0, 1, 1);
VELOCITY_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 1, 1, 1);


function getEffectKey(effect)
{
  let identity = effectIdentities.get(effect);
  if (identity === undefined)
  {
    identity = nextEffectIdentity++;
    effectIdentities.set(effect, identity);
  }
  return `${effect.GetHashValue() >>> 0}:${identity}`;
}


function getSubdivisionCount(pixelSize, low, medium, high, updateContext)
{
  if (pixelSize < updateContext.GetVisibilityThreshold()) return 0;

  let lowCount;
  let highCount;
  let lowStep;
  let highStep;
  if (pixelSize <= updateContext.GetLowDetailThreshold())
  {
    lowCount = 1;
    highCount = low;
    lowStep = updateContext.GetVisibilityThreshold();
    highStep = updateContext.GetLowDetailThreshold();
  }
  else if (pixelSize <= updateContext.GetMediumDetailThreshold())
  {
    lowCount = low;
    highCount = medium;
    lowStep = updateContext.GetLowDetailThreshold();
    highStep = updateContext.GetMediumDetailThreshold();
  }
  else
  {
    lowCount = medium;
    highCount = high;
    lowStep = updateContext.GetMediumDetailThreshold();
    highStep = updateContext.GetHighDetailThreshold();
  }
  return Math.floor(lowCount + (highCount - lowCount) * num.triLinearizeCarbon(lowStep, highStep, pixelSize));
}


/** Produces tactical anchor, range, and velocity quad-instance records. */
@be.define({
  name: "EveTacticalOverlay",
  // EveTacticalOverlay.h:58-61: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObject2, IInitialize, INotify ],
  // EveTacticalOverlay_Blue.cpp:22-53, in Carbon's order.
  interfaces: [ IEveSpaceObject2, IInitialize ],
  // A counted pointer to the ball the overlay follows (ITriVectorFunctionPtr m_positionCurve, EveTacticalOverlay.h:162),
  // which the 3D scene owns: ending the overlay leaves it alive.
  notOwned: [
    "translationCurve"
  ],
  members: [
    [ be.ATTR, "trackObjects", be.READ ],
    [ be.ATTR, "interestObject", be.READWRITE ],
    [ be.ATTR, "anchorEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "connectorEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "velocityEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "activeRange", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rangeFadeLength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rangeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "interestRange", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "outsideInterestIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minRadiusForRange", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "segmentsLow", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "segmentsMedium", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "segmentsHigh", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "totalSegmentsLast", be.READ ],
    [ be.ATTR, "requestedSegmentsLast", be.READ ],
    [ be.ATTR, "targetMaxSegments", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "arcSegmentMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "segmentCountMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldPosition", be.READWRITE | be.PERSIST ]
  ]
})
export class EveTacticalOverlay extends IEveSpaceObject2
{
  /**
   * Initializes the effect-local variable-store records.
   * Registers the overlay's variables in its own variable store.
   */
  constructor()
  {
    super();
    this._RegisterVariables();
  }

  /**
   * Detaches the owned variable store from the three authored effects.
   * Carbon: ~EveTacticalOverlay (trinity/trinity/Eve/UI/EveTacticalOverlay.cpp:92-99).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this._variableStore = null;
    this._SetVariableStore(this.anchorEffect);
    this._SetVariableStore(this.connectorEffect);
    this._SetVariableStore(this.velocityEffect);
  }

  /**
   * Attaches the owned variable store to every authored effect.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this._SetVariableStore(this.anchorEffect);
    this._SetVariableStore(this.connectorEffect);
    this._SetVariableStore(this.velocityEffect);
    return true;
  }

  /**
   * Reattaches only effect references that changed since the prior settle.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; the three effect references are handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "anchorEffect")) this._SetVariableStore(this.anchorEffect);
    if (IsMatch(propertyName, "connectorEffect")) this._SetVariableStore(this.connectorEffect);
    if (IsMatch(propertyName, "velocityEffect")) this._SetVariableStore(this.velocityEffect);
    return true;
  }

  /**
   * Samples the root and every owned track object, then refreshes effect variables.
   *
   * @adapted Carbon vector-function output pointers use the runtime's established
   *   time-first, out-last JavaScript contract.
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the time, in Blue ticks, and is passed to every track object.
   */
  UpdateSyncronous(updateContext)
  {
    if (this.translationCurve)
    {
      const time = updateContext.GetTime();
      this.translationCurve.GetValueAt__Ticks(time, this.worldPosition);
      this.translationCurve.GetValueDotAt__Ticks(time, this._rootVelocity);
    }
    for (let i = 0; i < this.trackObjects.length; i++)
    {
      const trackObject = this.trackObjects[i];
      trackObject.UpdatePosition(updateContext);
    }
    this._RegisterVariables();
  }

  /**
   * Carbon's asynchronous overlay update is intentionally empty.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Rebuilds the flat CPU instance records for this frame.
   *
   * @adapted Carbon's typed vertex vectors are represented by flat Float32Array-compatible
   *   number buffers consumed by Tr2QuadRenderer.
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frustum.
   * @param {mat4} _parentTransform The parent transform; unused.
   */
  UpdateVisibility(updateContext, _parentTransform)
  {
    this._anchorBuffer.length = 0;
    this._connectorBuffer.length = 0;
    this._velocityBuffer.length = 0;

    const rootX = this.worldPosition[0];
    const rootY = this.worldPosition[1];
    const rootZ = this.worldPosition[2];
    const sourceRadius = this.sourceRadius;
    const distanceThreshold = (this.activeRange + this.rangeFadeLength) * this.rangeMultiplier;
    let requestedSegments = 0;
    const frustum = updateContext.GetFrustum();

    for (let i = 0; i < this.trackObjects.length; i++)
    {
      const trackObject = this.trackObjects[i];
      trackObject.GetPosition(this._positionScratch);
      const positionX = this._positionScratch[0];
      const positionY = this._positionScratch[1];
      const positionZ = this._positionScratch[2];
      const radius = trackObject.GetRadius();
      const deltaX = positionX - rootX;
      const deltaY = positionY - rootY;
      const deltaZ = positionZ - rootZ;
      const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ);
      if (distance > distanceThreshold) continue;

      const planarDirectionLength = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);
      let directionX = planarDirectionLength ? deltaX / planarDirectionLength : 0;
      let directionZ = planarDirectionLength ? deltaZ / planarDirectionLength : 0;
      if (!(directionX || directionZ)) directionX = 0.01;
      const planeX = rootX + directionX * distance;
      const planeY = rootY;
      const planeZ = rootZ + directionZ * distance;

      const halfX = (planeX - positionX) * 0.5;
      const halfY = (planeY - positionY) * 0.5;
      const halfZ = (planeZ - positionZ) * 0.5;
      vec4.set(
        this._sphereScratch,
        positionX + halfX,
        positionY + halfY,
        positionZ + halfZ,
        Math.sqrt(halfX * halfX + halfY * halfY + halfZ * halfZ) + 1e-4
      );
      if (!frustum.IsSphereVisible(this._sphereScratch)) continue;

      const pixelDiameter = frustum.GetPixelSizeAccross(this._sphereScratch);
      let segments = getSubdivisionCount(
        pixelDiameter,
        this.segmentsLow,
        this.segmentsMedium,
        this.segmentsHigh,
        updateContext
      );
      if (segments !== 0)
      {
        const planarX = planeX - positionX, planarZ = planeZ - positionZ;
        const planarLength = Math.sqrt(planarX * planarX + planarZ * planarZ);
        const height = Math.abs(positionY - planeY);
        segments *= 1 + this.arcSegmentMultiplier * planarLength / height;
        requestedSegments += segments * this.segmentCountMultiplier;
        if (this.requestedSegmentsLast && this.requestedSegmentsLast > this.targetMaxSegments)
        {
          segments *= this.targetMaxSegments / this.requestedSegmentsLast;
          segments = Math.max(segments, 1);
        }
        segments = this.segmentCountMultiplier * Math.floor(segments + 0.5);
      }

      const counter = radius > this.minRadiusForRange ? segments + 1 : segments;
      const interestReducedIntensity = this.interestRange > 0.0001 &&
        distance - radius - sourceRadius > this.interestRange
        ? 1 - this.outsideInterestIntensity
        : 0;
      this._anchorBuffer.push(positionX, positionY, positionZ, interestReducedIntensity);
      for (let segmentIndex = 0; segmentIndex < counter; segmentIndex++)
      {
        this._connectorBuffer.push(
          positionX,
          positionY,
          positionZ,
          segments * 256 + segmentIndex,
          Math.floor(radius) + interestReducedIntensity
        );
      }

      trackObject.GetVelocity(this._velocityScratch);
      const velocityX = this._velocityScratch[0];
      const velocityY = this._velocityScratch[1];
      const velocityZ = this._velocityScratch[2];
      for (let kind = 0; kind < 3; kind++)
      {
        if (kind === 1 && !trackObject.IsAggressive()) continue;
        if (kind === 0 && !trackObject.ShowVelocity()) continue;
        this._velocityBuffer.push(
          positionX,
          positionY,
          positionZ,
          kind,
          velocityX,
          velocityY,
          velocityZ,
          Math.floor(radius) + (kind === 1 ? 0.9 : 0)
        );
      }
    }

    this._velocityBuffer.push(
      rootX,
      rootY,
      rootZ,
      0,
      this._rootVelocity[0],
      this._rootVelocity[1],
      this._rootVelocity[2],
      Math.floor(sourceRadius)
    );
    if (this.interestObject && this.interestObject.ShowVelocity())
    {
      this.interestObject.GetPosition(this._positionScratch);
      const interestX = this._positionScratch[0];
      const interestY = this._positionScratch[1];
      const interestZ = this._positionScratch[2];
      const interestRadius = this.interestObject.GetRadius();
      this._velocityBuffer.push(
        interestX,
        interestY,
        interestZ,
        0,
        this._rootVelocity[0],
        this._rootVelocity[1],
        this._rootVelocity[2],
        Math.floor(interestRadius) + 0.9
      );
      this.interestObject.GetVelocity(this._velocityScratch);
      this._velocityBuffer.push(
        rootX,
        rootY,
        rootZ,
        0,
        this._velocityScratch[0],
        this._velocityScratch[1],
        this._velocityScratch[2],
        Math.floor(sourceRadius) + 0.9
      );
    }

    this.totalSegmentsLast = this._connectorBuffer.length / 5;
    this.requestedSegmentsLast = requestedSegments;
  }

  /**
   * Carbon's tactical overlay has no ordinary renderable children.
   *
   * @implemented
   * @carbon
   * @param {Array} _renderables The renderable list; left untouched.
   * @param {*} _impostors The impostor manager; unused.
   */
  GetRenderables__Impostors(_renderables, _impostors)
  {
  }

  /**
   * The overlay supplies no spatial bounds.
   *
   * @implemented
   * @carbon
   * @param {vec4} _sphere The output sphere; left untouched.
   * @param {number} _query The bounding-sphere query; unused.
   * @returns {boolean} Always false.
   */
  GetBoundingSphere(_sphere, _query)
  {
    return false;
  }

  /**
   * The overlay's model center is always the world origin.
   *
   * @implemented
   * @carbon
   * @param {vec3} out Receives the world origin.
   * @param {number} _time The time; unused.
   */
  UpdateModelCenterWorldPosition(out, _time)
  {
    vec3.set(out, 0, 0, 0);
  }

  /**
   * The overlay's model center is always the world origin.
   *
   * @implemented
   * @carbon
   * @param {vec3} out Receives the world origin.
   */
  GetModelCenterWorldPosition(out)
  {
    vec3.set(out, 0, 0, 0);
  }

  /**
   * The overlay supplies no local box.
   *
   * @implemented
   * @carbon
   * @param {vec3} _min The output minimum corner; left untouched.
   * @param {vec3} _max The output maximum corner; left untouched.
   * @returns {boolean} Always false.
   */
  GetLocalBoundingBox(_min, _max)
  {
    return false;
  }

  /**
   * The overlay has no authored object transform.
   *
   * @implemented
   * @carbon
   * @param {mat4} out Receives the identity matrix.
   */
  GetLocalToWorldTransform(out)
  {
    mat4.identity(out);
  }

  /**
   * Registers the three exact instance layouts with the shared quad renderer.
   *
   * @adapted Carbon combines an effect content hash with its native pointer; JavaScript
   *   combines it with a stable WeakMap identity.
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer the effects are registered with.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.connectorEffect)
    {
      this._connectorEffectKey = getEffectKey(this.connectorEffect);
      quadRenderer.RegisterEffect(
        this._connectorEffectKey,
        TriBatchType.TRIBATCHTYPE_ADDITIVE,
        20,
        1,
        CONNECTOR_DEFINITION,
        this.connectorEffect
      );
    }
    if (this.anchorEffect)
    {
      this._anchorEffectKey = getEffectKey(this.anchorEffect);
      quadRenderer.RegisterEffect(
        this._anchorEffectKey,
        TriBatchType.TRIBATCHTYPE_ADDITIVE,
        16,
        1,
        ANCHOR_DEFINITION,
        this.anchorEffect
      );
    }
    if (this.velocityEffect)
    {
      this._velocityEffectKey = getEffectKey(this.velocityEffect);
      quadRenderer.RegisterEffect(
        this._velocityEffectKey,
        TriBatchType.TRIBATCHTYPE_ADDITIVE,
        32,
        1,
        VELOCITY_DEFINITION,
        this.velocityEffect
      );
    }
  }

  /**
   * Adds all three instance streams once their effect registrations exist.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} _frustum The frustum; unused.
   * @param {Tr2QuadRenderer} quadRenderer Receives the three instance streams.
   */
  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (!this._connectorEffectKey || !this._anchorEffectKey || !this._velocityEffectKey) return;
    quadRenderer.AddQuads(this._connectorEffectKey, this._connectorBuffer, this._connectorBuffer.length / 5);
    quadRenderer.AddQuads(this._anchorEffectKey, this._anchorBuffer, this._anchorBuffer.length / 4);
    quadRenderer.AddQuads(this._velocityEffectKey, this._velocityBuffer, this._velocityBuffer.length / 8);
  }

  /**
   * Refreshes the variable-store values exposed to tactical effects.
   *
   * @carbon
   */
  _RegisterVariables()
  {
    vec4.set(
      this._ranges,
      this.activeRange,
      this.rangeFadeLength,
      this.rangeMultiplier,
      this.sourceRadius
    );
    this._variableStore.RegisterVariableInternal("PlanePosition", TriVariableContentType.TRIVARIABLE_FLOAT3, this.worldPosition);
    this._variableStore.RegisterVariableInternal("Fadeout", TriVariableContentType.TRIVARIABLE_FLOAT4, this._ranges);
    this._variableStore.RegisterVariableInternal("RootVelocity", TriVariableContentType.TRIVARIABLE_FLOAT3, this._rootVelocity);
  }

  /**
   * Attaches the local variable store to one nullable effect.
   *
   * @carbon
   * @param {Tr2Effect|null} effect The effect to attach; nothing happens for null.
   */
  _SetVariableStore(effect)
  {
    if (!effect) return;
    effect.StartUpdate();
    effect.SetVariableStore(this._variableStore);
    effect.EndUpdate();
  }

  /** m_trackObjects (PEveTacticalOverlayTrackObjectVector) [READ] */
  @type.list("EveTacticalOverlayTrackObject")
  trackObjects = new BlueList();

  /** m_totalSegmentsLast (float) [READ] */
  @type.float32
  totalSegmentsLast = 0;

  /** m_requestedSegmentsLast (float) [READ] */
  @type.float32
  requestedSegmentsLast = 0;

  /** m_anchorEffect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  anchorEffect = null;

  /** m_connectorEffect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  connectorEffect = null;

  /** m_velocityEffect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  velocityEffect = null;

  /** m_ranges.x (float) [READWRITE, PERSIST] */
  @type.float32
  activeRange = 200000;

  /** m_ranges.y (float) [READWRITE, PERSIST] */
  @type.float32
  rangeFadeLength = 50000;

  /** m_ranges.z (float) [READWRITE, PERSIST] */
  @type.float32
  rangeMultiplier = 1;

  /** m_ranges.w (float) [READWRITE, PERSIST] */
  @type.float32
  sourceRadius = 50;

  /** m_interestRange (float) [READWRITE, PERSIST] */
  @type.float32
  interestRange = 0;

  /** m_outsideInterestIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  outsideInterestIntensity = 0.35;

  /** m_minRadiusForRange (float) [READWRITE, PERSIST] */
  @type.float32
  minRadiusForRange = 150;

  /** m_connectorSegmentsLow (float) [READWRITE, PERSIST] */
  @type.float32
  segmentsLow = 2;

  /** m_connectorSegmentsMedium (float) [READWRITE, PERSIST] */
  @type.float32
  segmentsMedium = 5;

  /** m_connectorSegmentsHigh (float) [READWRITE, PERSIST] */
  @type.float32
  segmentsHigh = 9;

  /** m_targetSegmentCount (float) [READWRITE, PERSIST] */
  @type.float32
  targetMaxSegments = 25000;

  /** m_arcSegmentMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  arcSegmentMultiplier = 1;

  /** m_segmentCountMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  segmentCountMultiplier = 2;

  /** m_positionCurve (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /** m_rootPosition (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  worldPosition = vec3.create();

  /** m_interestObject (EveTacticalOverlayTrackObjectPtr) [READWRITE] */
  @type.object.ref("EveTacticalOverlayTrackObject")
  interestObject = null;

  // Carbon's deterministic destructor detaches this local store from the three
  // effects. JavaScript has no model-level destruction hook: the hydrated
  // overlay and its authored effects therefore share one graph lifetime. A
  // future nominal graph-lifecycle contract must own explicit detachment rather
  // than relying on a finalizer or a backend-specific teardown probe.
  /** @carbon */
  _rootVelocity = vec3.create();
  /** @carbon */
  _variableStore = new Tr2VariableStore();
  /** @carbon */
  _ranges = vec4.fromValues(200000, 50000, 1, 50);
  /** @carbon */
  _anchorBuffer = [];
  /** @carbon */
  _connectorBuffer = [];
  /** @carbon */
  _velocityBuffer = [];
  /** Scratch: a tracked object's position. */
  _positionScratch = vec3.create();
  /** Scratch: a tracked object's velocity. */
  _velocityScratch = vec3.create();
  /** Scratch: a tracked object's bounding sphere. */
  _sphereScratch = vec4.create();
  /** The key the anchor effect is registered under with the quad renderer (`RegisterWithQuadRenderer`). */
  _anchorEffectKey = null;
  /** The key the connector effect is registered under with the quad renderer. */
  _connectorEffectKey = null;
  /** The key the velocity effect is registered under with the quad renderer. */
  _velocityEffectKey = null;
}
