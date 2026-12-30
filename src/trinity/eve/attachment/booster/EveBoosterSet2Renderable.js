// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { TR2SHADERMODEL } from "#consts/graphics";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { TriBatchType } from "#consts/graphics";
// A cycle with EveBoosterSet2.js; each side reads the other only inside methods.
import { EveBoosterSet2 } from "./EveBoosterSet2.js";


/**
 * One ship's instance of a booster set: it carries the parent transform, speed
 * and rotation, derives the booster and trail intensities, and maintains the
 * five-point trail spline and its LOD flags.
 *
 * No own teardown hook: Carbon's destructor (Eve/SpaceObject/Attachments/EveBoosterSet2.cpp:81-84) only frees
 * the aligned m_trailsOffsets array, which is GC-owned storage here.
 */
@be.define({
  name: "EveBoosterSet2Renderable",
  // EveBoosterSet2.h:85-86: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable ],
  // EveBoosterSet2_Blue.cpp:9-24, in Carbon's order.
  interfaces: [ ITr2Renderable ],
  members: [
    [ be.ATTR, "overallIntensity", be.READ ],
    [ be.ATTR, "parentSpeed", be.READWRITE ],
    [ be.ATTR, "parentRotation", be.READWRITE ],
    [ be.ATTR, "trailsBoundsMin", be.READ ],
    [ be.ATTR, "trailsBoundsMax", be.READ ],
    [ be.ATTR, "trailsTimeDelta", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "trailIntensity", be.READ ],
    [ be.ATTR, "trailsTotalLength", be.READ ],
    [ be.ATTR, "isVisible", be.READ ],
    [ be.ATTR, "trailsVisible", be.READ ],
    [ be.ATTR, "boostersVisible", be.READ ],
    [ be.ATTR, "boosterHighLod", be.READ ]
  ]
})
export class EveBoosterSet2Renderable extends ITr2Renderable
{
  /** Scratch: one trail control lane, written into the per-object data. */
  static scratch = { vec4_0: vec4.create() };

  /** m_trailIntensity (float) [READ] */
  @type.float32
  trailIntensity = 0;

  /** m_trailsTotalLength (float) [READ] */
  @type.float32
  trailsTotalLength = 0;

  /** m_isVisible (bool) [READ] */
  @type.boolean
  isVisible = false;

  /** m_trailsVisible (bool) [READ] */
  @type.boolean
  trailsVisible = false;

  /** m_boostersVisible (bool) [READ] */
  @type.boolean
  boostersVisible = false;

  /** m_trailsTimeDelta (float) [READWRITE, PERSIST] */
  @type.float32
  trailsTimeDelta = 1;

  /** m_boosterHighLod (bool) [READ] */
  @type.boolean
  boosterHighLod = false;

  /** m_trailsBoundsMax (Vector3) [READ] */
  @type.vec3
  trailsBoundsMax = vec3.fromValues(
    -EveBoosterSet2Renderable._floatMax,
    -EveBoosterSet2Renderable._floatMax,
    -EveBoosterSet2Renderable._floatMax
  );

  /** m_trailsBoundsMin (Vector3) [READ] */
  @type.vec3
  trailsBoundsMin = vec3.fromValues(
    EveBoosterSet2Renderable._floatMax,
    EveBoosterSet2Renderable._floatMax,
    EveBoosterSet2Renderable._floatMax
  );

  /** m_overallIntensity (float) [READ] */
  @type.float32
  overallIntensity = 0;

  /** m_parentRotation (Quaternion) [READWRITE] */
  @type.quat
  parentRotation = quat.create();

  /** m_parentSpeed (float) [READWRITE] */
  @type.float32
  parentSpeed = 0;

  /** @carbon */
  _boosterSet = null;

  /** @carbon */
  _lastAccFactor = 0;

  /** @carbon */
  _lastValue = 0;

  /** @carbon */
  _parentTransform = mat4.create();

  /** @carbon */
  _trailsControlPositions = Array.from(
    { length: EveBoosterSet2Renderable._controlPointCount },
    () => vec3.create()
  );

  /** @carbon */
  _trailsControlNormals = Array.from(
    { length: EveBoosterSet2Renderable._controlPointCount },
    () => vec3.fromValues(0, 0, -1)
  );

  /** @carbon */
  _trailsControlNormalsFactor = new Float32Array(
    EveBoosterSet2Renderable._controlPointCount
  ).fill(1);

  /** @carbon */
  _trailsSequenceLength = new Float32Array(
    EveBoosterSet2Renderable._controlPointCount
  );

  /** @carbon */
  _trailsOffsets = Array.from(
    { length: EveBoosterSet2Renderable._positionOffsetCount },
    () => vec3.create()
  );

  /** @carbon */
  _trailsOffsetLatest = 0;

  /** @carbon */
  _trailsOffsetAccu = vec3.create();

  /** @carbon */
  _trailsTimeToNext = 0;

  /**
   * Reserves the quad-list index buffer for the shader model's shape, as
   * Carbon's constructor does (EveBoosterSet2.cpp:77-78). Before a device
   * exists this is a no-op, and Tr2Renderer.PrepareDeviceResources reserves
   * 128 quads later (Tr2Renderer.cpp:1301).
   */
  constructor()
  {
    super();
    Tr2Renderer.ReserveQuadListIndexBuffer(EveBoosterSet2Renderable._planesCount[EveBoosterSet2Renderable._Shape()]);
  }

  /**
   * Binds this instance to the booster set whose booster records, colours
   * and light data it draws.
   *
   * @adapted
   * @param {EveBoosterSet2|null} boosterSet The booster set, or null.
   */
  SetBoosterSet(boosterSet)
  {
    this._boosterSet = boosterSet ?? null;
  }

  /**
   * Derives the booster intensity from the parent's speed ratio and the
   * acceleration along its backward axis, each low-pass filtered against the
   * previous frame and the result clamped to 2; an always-on set returns its
   * authored intensity instead.
   *
   * @implemented
   * @carbon
   * @param {vec3|null} acceleration The parent's acceleration; zero when missing.
   * @returns {number} The intensity, at most 2.
   */
  CalculateIntensity(acceleration)
  {
    const boosterSet = this._boosterSet;
    if (boosterSet.alwaysOn)
    {
      return boosterSet.alwaysOnIntensity;
    }

    // TriVectorRotatedBasisQuaternion with TRITA_Z (TriMath.cpp:101-127).
    const q = this.parentRotation;
    const backward = EveBoosterSet2Renderable._backward;
    backward[0] = 2 * (q[2] * q[0] + q[3] * q[1]);
    backward[1] = 2 * (q[2] * q[1] - q[3] * q[0]);
    backward[2] = q[3] * q[3] - q[0] * q[0] - q[1] * q[1] + q[2] * q[2];
    const speedRatio = boosterSet.maxVel ? this.parentSpeed / boosterSet.maxVel : 0;
    let accFactor = vec3.dot(acceleration ?? EveBoosterSet2Renderable._zero, backward);
    accFactor *= Math.max(0.3, speedRatio);
    accFactor = Math.min(1, Math.max(0, accFactor));
    accFactor = accFactor * 0.2 + this._lastAccFactor * 0.8;
    this._lastAccFactor = accFactor;

    let value = this._lastValue * 0.8 + (0.8 * speedRatio + 0.2 * accFactor) * 0.2;
    value = Math.min(value, 2);
    this._lastValue = value;
    return value;
  }

  /**
   * Takes the parent transform, speed and rotation for the frame - deriving
   * speed from the transform delta when the set is not destiny-driven - and
   * recomputes the overall intensity, which it returns.
   *
   * @implemented
   * @carbon
   * @param {number} deltaTime Seconds since the last update.
   * @param {number} _time Unused.
   * @param {mat4} parentMatrix The parent's world transform.
   * @param {number} parentSpeed The parent's speed; used only when the set is destiny-driven.
   * @param {vec3} parentAcceleration The parent's acceleration.
   * @param {quat} parentRotation The parent's rotation.
   * @returns {number} The overall intensity.
   */
  Update(deltaTime, _time, parentMatrix, parentSpeed, parentAcceleration, parentRotation)
  {
    if (this._boosterSet.destinyUpdate)
    {
      this.parentSpeed = Number(parentSpeed) || 0;
    }
    else if (deltaTime)
    {
      const dx = parentMatrix[12] - this._parentTransform[12];
      const dy = parentMatrix[13] - this._parentTransform[13];
      const dz = parentMatrix[14] - this._parentTransform[14];
      this.parentSpeed = Math.sqrt(dx * dx + dy * dy + dz * dz) / Number(deltaTime);
    }

    mat4.copy(this._parentTransform, parentMatrix);
    quat.copy(this.parentRotation, parentRotation);
    this.overallIntensity = this.CalculateIntensity(parentAcceleration);
    return this.overallIntensity;
  }

  /**
   * Recomputes the trail spline and maps its total length onto the trail
   * intensity, fading in above the minimum length and back out approaching the
   * maximum, with nothing drawn outside that band; an always-on set is pinned to
   * full intensity.
   *
   * @adapted
   * @carbon
   * @param {number} deltaTime Seconds since the last update.
   * @param {number} _time Unused.
   * @returns {boolean} Always true.
   */
  UpdateTrails(deltaTime, _time)
  {
    const boosterSet = this._boosterSet;
    this.CalculateSplineData(deltaTime);

    const length = this.trailsTotalLength;
    if (length > EveBoosterSet2.eveSpaceObjectTrailsMinLength &&
      length < EveBoosterSet2.eveSpaceObjectTrailsMinLength +
        EveBoosterSet2.eveSpaceObjectTrailsMinLengthFade)
    {
      this.trailIntensity = EveBoosterSet2Renderable._SinSmooth(
        (length - EveBoosterSet2.eveSpaceObjectTrailsMinLength) /
          EveBoosterSet2.eveSpaceObjectTrailsMinLengthFade
      );
    }
    else if (length > EveBoosterSet2.eveSpaceObjectTrailsMaxLength -
      EveBoosterSet2.eveSpaceObjectTrailsMaxLengthFade &&
      length < EveBoosterSet2.eveSpaceObjectTrailsMaxLength)
    {
      this.trailIntensity = EveBoosterSet2Renderable._SinSmooth(
        (EveBoosterSet2.eveSpaceObjectTrailsMaxLength - length) /
          EveBoosterSet2.eveSpaceObjectTrailsMaxLengthFade
      );
    }
    else if (length < EveBoosterSet2.eveSpaceObjectTrailsMinLength ||
      length > EveBoosterSet2.eveSpaceObjectTrailsMaxLength)
    {
      this.trailIntensity = 0;
    }
    else
    {
      this.trailIntensity = 1;
    }

    // Carbon quirk, reproduced (EveBoosterSet2.cpp:383-387): this also skips the minimum
    // length, so a slow ship with an always-on set draws its whole trail mesh, built for
    // 200 m and up, crushed into a few metres behind each booster.
    if (boosterSet.alwaysOn)
    {
      this.trailIntensity = 1;
    }
    return true;
  }

  /**
   * A freshly allocated snapshot of the trail spline: control positions carrying
   * their normalized segment lengths, control normals carrying their length
   * factors, plus total length, intensity and world bounds.
   *
   * @adapted
   * @returns {object} The spline snapshot.
   */
  GetTrailSplineData()
  {
    return {
      positions: this._trailsControlPositions.map((position, index) => vec4.fromValues(
        position[0],
        position[1],
        position[2],
        this._trailsSequenceLength[index]
      )),
      normals: this._trailsControlNormals.map((normal, index) => vec4.fromValues(
        normal[0],
        normal[1],
        normal[2],
        this._trailsControlNormalsFactor[index]
      )),
      totalLength: this.trailsTotalLength,
      intensity: this.trailIntensity,
      boundsMin: vec3.clone(this.trailsBoundsMin),
      boundsMax: vec3.clone(this.trailsBoundsMax)
    };
  }

  /**
   * The overall booster intensity computed by the last Update.
   *
   * @implemented
   * @carbon
   * @returns {number} The overall intensity.
   */
  GetIntensity()
  {
    return this.overallIntensity;
  }

  /**
   * Carbon EveBoosterSet2Renderable::HasTransparentBatches is always false
   * (additive batches only, via the instanced geometry provider).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon EveBoosterSet2Renderable::GetSortValue is the constant one.
   *
   * @implemented
   * @carbon
   * @returns {number} Always 1.
   */
  GetSortValue()
  {
    return 1;
  }

  /**
   * Commits the instanced booster draw (Carbon EveBoosterSet2Renderable::GetBatches,
   * EveBoosterSet2.cpp:174-240): additive only; the set's box or star on
   * stream 0, its instance buffer on stream 1, the shared quad-list index
   * buffer, 3 * 2 * planes indices per booster instance.
   *
   * @adapted asks the chosen effect IsGood, which renews its device resources, and skips the booster batch, not the
   *   trails, while it is false, where Carbon commits the batch untested; the Allocation overloads of SetStreamSource
   *   and SetInidices are not ported, so the buffer and stride are read from the instance and index allocations here
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType A TriBatchType value; only additive draws.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   * @param {number} _reason A Tr2RenderReason value; unused.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE) return;

    const boosterSet = this._boosterSet;
    if (!boosterSet.display) return;
    if (!boosterSet._instanceBuffer.IsValid()) return;
    if (boosterSet._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;

    if (this.boostersVisible)
    {
      const shape = EveBoosterSet2Renderable._Shape();
      const indexBuffer = Tr2Renderer.GetQuadListIndexBuffer();
      if (!indexBuffer.IsValid()) return;

      const effect = (this.boosterHighLod || !boosterSet.effectFar) ? boosterSet.effect : boosterSet.effectFar;
      // Ask before drawing: renews what the effect holds, and skips the booster batch while its resource is not good.
      if (effect.IsGood())
      {
        const batch = new Tr2RenderBatch();
        batch.SetMaterial(effect);
        batch.SetPerObjectData(perObjectData);
        batch.SetVertexDeclaration(boosterSet._vertexDeclHandle);

        // Made by the same device prepare that set the declaration handle
        // checked above, so it exists here (see Tr2ProceduralBuffer).
        const vb = boosterSet._vertexBuffer.GetSharedResource();
        batch.SetStreamSource(0, vb.GetBuffer(), vb.GetStride());

        // Carbon's SetStreamSource( index, Allocation& ) and SetInidices(
        // Allocation& ) overloads take the buffer and stride from the allocation.
        const instanceBuffer = boosterSet._instanceBuffer;
        batch.SetStreamSource(1, instanceBuffer.GetBuffer(), instanceBuffer.GetStride());
        batch.SetIndices(indexBuffer.GetBuffer(), indexBuffer.GetStride());

        batch.SetDrawIndexedInstanced(
          3 * 2 * EveBoosterSet2Renderable._planesCount[shape],
          boosterSet._singleBoosters.length,
          indexBuffer.GetStartIndex(),
          vb.GetOffset() / vb.GetStride(),
          instanceBuffer.GetOffset() / instanceBuffer.GetStride());
        batches.Commit(batch);
      }
    }

    // cpp:222-239: the trails, when visible, enabled, and with length and
    // intensity above zero.
    if (this.trailsVisible && boosterSet.trails && EveBoosterSet2.eveSpaceObjectTrailsEnabled
      && this.trailsTotalLength > 0 && this.trailIntensity > 0)
    {
      boosterSet.trails.GetBatches(batches, perObjectData);
    }
  }

  /**
   * The shape every booster site picks from the shader model (cpp:77, :196, :929).
   *
   * @returns {number} An EveBoosterSet2.Shape value: BOX at shader model 3.0 high or above, STAR below.
   */
  static _Shape()
  {
    return Tr2Renderer.GetShaderModel() >= TR2SHADERMODEL.TR2SM_3_0_HI
      ? EveBoosterSet2.Shape.BOX
      : EveBoosterSet2.Shape.STAR;
  }

  /** EVE_BOOSTER_PLANES_COUNT (EveBoosterSet2.cpp:27), indexed by EveBoosterSet2.Shape. */
  static _planesCount = [ 4, 6 ];

  /**
   * Carbon EveBoosterSet2Renderable::GetPerObjectData (cpp:260-289): the
   * EveBoosterSetPerObjectData composite - a VertexShaderData + PixelShaderData
   * pair uploaded as TWO constant buffers (cpp:1325-1329). Here that is two
   * Allocs returned as a { vs, ps } record. Set(MATRIX) performs Carbon's
   * `Transpose(m_parentTransform)`; both 5-slot trail arrays are fully
   * written, exactly as Carbon's loop. The padding scalars are never written
   * (Carbon leaves them uninitialized).
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the constant data is allocated from.
   * @returns {object} The vertex and pixel stage data, as { vs, ps }.
   */
  GetPerObjectData(accumulator)
  {
    const vs = accumulator.Alloc("EveBoosterSetVSData");
    const ps = accumulator.Alloc("EveBoosterSetPSData");

    vs.SetAndTranspose("shipMatrix", this._parentTransform);
    vs.Set("boosterIntensity", this.overallIntensity);
    vs.Set("shipSpeed", this.parentSpeed);
    vs.Set("maxBoosterSize", this._boosterSet.maxSize);

    ps.Set("boosterIntensity", this.overallIntensity);
    ps.Set("trailIntensity", this.trailIntensity);
    ps.Set("warpIntensity", this._boosterSet.warpIntensity);

    const vec4_0 = EveBoosterSet2Renderable.scratch.vec4_0;

    for (let index = 0; index < this._trailsControlPositions.length; index++)
    {
      const position = this._trailsControlPositions[index];
      const normal = this._trailsControlNormals[index];

      vs.SetIndex("trailsControlPositions", index, vec4.set(vec4_0, position[0], position[1], position[2], this._trailsSequenceLength[index]));
      vs.SetIndex("trailsControlNormals", index, vec4.set(vec4_0, normal[0], normal[1], normal[2], this._trailsControlNormalsFactor[index]));
    }

    return { vs, ps };
  }

  /**
   * Carbon EveBoosterSet2Renderable::UpdateVisibility (cpp:307-337). Three
   * independent gates, all off the SAME bounding-sphere radius:
   * - boosters: `2 * pixelSize(sphere)`; HIGH lod above `medium * 1.5`, drawn at
   *   all above `low`. `boosterHighLod` picks the effect at batch time
   *   (cpp:208 - `effectFar` when low, unless the set has none), and
   *   `boostersVisible` also gates the glow flare (cpp:1264).
   * - trails: the CLOSEST spline control point to the camera, given the
   *   booster sphere's radius, scaled `7.5x`; drawn above `low`.
   * - `isVisible`: frustum sphere test OR the trail bounds box - a booster whose
   *   hull is off-screen still renders while its trail crosses the view.
   *
   * The sphere is passed as a packed vec4, which is Carbon's `Vector4*` overload
   * and therefore the DEPTH pixel-size formula, not the Est one.
   * No lodFactor is applied anywhere here; Carbon does not apply one either.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum and detail thresholds.
   * @returns {boolean} Whether the instance is visible.
   */
  UpdateVisibility(updateContext)
  {
    const frustum = updateContext.GetFrustum();

    const boundingSphere = this.GetBoundingSphere(
      EveBoosterSet2Renderable._visibilitySphere
    );
    const lowDetailThreshold = updateContext.GetLowDetailThreshold();

    const boosterLod = 2 * frustum.GetPixelSizeAccross(boundingSphere);
    this.boosterHighLod = boosterLod > updateContext.GetMediumDetailThreshold() * 1.5;
    this.boostersVisible = boosterLod > lowDetailThreshold;

    const viewPos = frustum.viewPos;
    let closestIndex = 0;
    let closestSqDistance = Infinity;
    for (let index = 0; index < EveBoosterSet2Renderable._controlPointCount; index++)
    {
      const position = this._trailsControlPositions[index];
      const sqDistance = vec3.squaredDistance(position, viewPos);
      if (sqDistance < closestSqDistance)
      {
        closestSqDistance = sqDistance;
        closestIndex = index;
      }
    }

    const trailsSphere = sph3.fromPositionRadius(
      EveBoosterSet2Renderable._trailsSphere,
      this._trailsControlPositions[closestIndex],
      sph3.radius(boundingSphere)
    );
    const trailsLod = 7.5 * frustum.GetPixelSizeAccross(trailsSphere);
    this.trailsVisible = trailsLod > lowDetailThreshold;

    this.isVisible = frustum.IsSphereVisible(boundingSphere) ||
      frustum.IsBoxVisible__BoundsMinMax(this.trailsBoundsMin, this.trailsBoundsMax);

    return this.isVisible;
  }

  /**
   * Carbon EveBoosterSet2Renderable::GetRenderables (cpp:349-356): submits
   * itself only when UpdateVisibility left it visible.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list this instance is appended to when visible.
   * @returns {Array} out
   */
  GetRenderables(out)
  {
    if (this.isVisible)
    {
      out.push(this);
    }
    return out;
  }

  /**
   * Protected-equivalent read of Carbon's m_parentTransform
   * (EveBoosterSet2.h:132) - the owning set's GetLights transforms each
   * booster light position by it (cpp:1305/1314). Returns the live buffer;
   * read-only by convention.
   *
   * @adapted Exposes the stored parent transform through an accessor where Carbon reads the
   *   member directly.
   * @returns {mat4} The stored parent transform.
   */
  GetParentTransform()
  {
    return this._parentTransform;
  }

  /**
   * Carbon EveBoosterSet2Renderable::GetBoundingSphere (cpp:295-303): the
   * authored sphere pushed back half a radius to cover the exhaust glow, its
   * centre transformed into world space, and its radius DOUBLED. The radius is
   * set outright rather than run through sph3.transformMat4, because Carbon
   * transforms only the centre (TransformCoord) and never scales w.
   *
   * `out` is required, as in Carbon (`Vector4&`) - this is called per frame and
   * must not allocate.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the sphere as (x, y, z, radius).
   * @returns {vec4} out
   */
  GetBoundingSphere(out)
  {
    const boosterSet = this._boosterSet;
    // The set's private sphere, as Carbon reads m_boosterSet->m_boosterBoundingSphere (EveBoosterSet2.cpp:294). The
    // centre is out[0..2], which the vec3 calls read and write.
    const sphere = boosterSet._boosterBoundingSphere;
    vec3.copy(out, sphere);
    out[2] -= 0.5 * sphere[3];
    vec3.transformMat4(out, out, this._parentTransform);
    out[3] = 2 * sphere[3];
    return out;
  }

  /**
   * Places the five trail control points for the frame - sampled out of the
   * physics offset ring at the trail time delta, or taken from the set's static
   * offsets rotated into parent space - then recomputes the spline metrics;
   * returns false for a non-positive delta.
   *
   * @carbon
   * @param {number} deltaTime Seconds since the last update.
   * @returns {boolean} False for a non-positive delta; otherwise true.
   */
  CalculateSplineData(deltaTime)
  {
    const elapsed = Number(deltaTime);
    if (!(elapsed > 0))
    {
      return false;
    }

    const boosterSet = this._boosterSet;
    const parentPosition = vec3.fromValues(
      this._parentTransform[12],
      this._parentTransform[13],
      this._parentTransform[14]
    );

    if (boosterSet.physicsUpdate)
    {
      this._UpdatePhysicsTrailOffsets(elapsed);
      const stride = Math.trunc(
        this.trailsTimeDelta / EveBoosterSet2Renderable._positionOffsetDelta
      );
      let ringIndex = this._trailsOffsetLatest;
      for (let index = 0; index < EveBoosterSet2Renderable._controlPointCount; index++)
      {
        vec3.add(
          this._trailsControlPositions[index],
          parentPosition,
          this._trailsOffsets[ringIndex]
        );
        ringIndex = EveBoosterSet2Renderable._WrapOffsetIndex(ringIndex - stride);
      }
    }
    else
    {
      const offsets = EveBoosterSet2Renderable._GetStaticOffsets(boosterSet);
      for (let index = 0; index < EveBoosterSet2Renderable._controlPointCount; index++)
      {
        EveBoosterSet2Renderable._TransformNormal(
          this._trailsControlPositions[index],
          offsets[index],
          this._parentTransform
        );
        vec3.add(
          this._trailsControlPositions[index],
          this._trailsControlPositions[index],
          parentPosition
        );
      }
    }

    this._UpdateSplineMetrics();
    return true;
  }

  /**
   * Advances the 300-entry trail offset ring by the parent's movement in fixed
   * ~16.7 ms steps, taking a separate bulk path once twenty or more steps are
   * owed in a single frame so a stalled or teleported ship does not walk the
   * ring one entry at a time.
   *
   * @param {number} deltaTime Seconds since the last update.
   */
  _UpdatePhysicsTrailOffsets(deltaTime)
  {
    const movement = vec3.applyQuaternion(
      vec3.create(),
      EveBoosterSet2Renderable._zAxis,
      this.parentRotation
    );
    vec3.scale(movement, movement, deltaTime * this.parentSpeed);
    this._trailsTimeToNext += deltaTime;
    vec3.subtract(this._trailsOffsetAccu, this._trailsOffsetAccu, movement);

    const iterationCount = Math.trunc(
      this._trailsTimeToNext / EveBoosterSet2Renderable._positionOffsetDelta
    );
    if (!iterationCount)
    {
      return;
    }

    const fraction = EveBoosterSet2Renderable._positionOffsetDelta /
      this._trailsTimeToNext;
    const cumulativeOffset = vec3.scale(
      vec3.create(),
      this._trailsOffsetAccu,
      fraction * iterationCount
    );

    if (iterationCount < 20)
    {
      if (vec3.squaredLength(this._trailsOffsetAccu) > 0.00001)
      {
        for (const offset of this._trailsOffsets)
        {
          vec3.add(offset, offset, cumulativeOffset);
        }
      }
      for (let index = 0; index < iterationCount; index++)
      {
        this._trailsOffsetLatest = EveBoosterSet2Renderable._WrapOffsetIndex(
          this._trailsOffsetLatest + 1
        );
        vec3.scale(
          this._trailsOffsets[this._trailsOffsetLatest],
          this._trailsOffsetAccu,
          (iterationCount - 1 - index) * fraction
        );
      }
    }
    else
    {
      this._trailsOffsetLatest = EveBoosterSet2Renderable._WrapOffsetIndex(
        this._trailsOffsetLatest + 1
      );
      const partialOffset = vec3.scale(
        vec3.create(),
        this._trailsOffsetAccu,
        fraction
      );
      for (let index = 0; index < EveBoosterSet2Renderable._positionOffsetCount; index++)
      {
        const relativeIndex = EveBoosterSet2Renderable._WrapOffsetIndex(
          index - this._trailsOffsetLatest
        );
        if (relativeIndex < iterationCount)
        {
          vec3.scale(
            this._trailsOffsets[index],
            partialOffset,
            iterationCount - 1 - relativeIndex
          );
        }
        else
        {
          vec3.add(this._trailsOffsets[index], this._trailsOffsets[index], cumulativeOffset);
        }
      }
      this._trailsOffsetLatest = EveBoosterSet2Renderable._WrapOffsetIndex(
        this._trailsOffsetLatest + iterationCount - 1
      );
    }

    vec3.subtract(this._trailsOffsetAccu, this._trailsOffsetAccu, cumulativeOffset);
    this._trailsTimeToNext -=
      EveBoosterSet2Renderable._positionOffsetDelta * iterationCount;
  }

  /**
   * Recomputes everything derived from the control points: total trail length,
   * world trail bounds padded by the booster sphere radius, the per-point
   * tangent normals with their length factors, and the normalized per-segment
   * lengths.
   */
  _UpdateSplineMetrics()
  {
    this.trailsTotalLength = 0;
    for (let index = 1; index < EveBoosterSet2Renderable._controlPointCount; index++)
    {
      this.trailsTotalLength += vec3.distance(
        this._trailsControlPositions[index],
        this._trailsControlPositions[index - 1]
      );
    }

    vec3.set(this.trailsBoundsMin, Infinity, Infinity, Infinity);
    vec3.set(this.trailsBoundsMax, -Infinity, -Infinity, -Infinity);
    const radius = sph3.radius(
      this.GetBoundingSphere(EveBoosterSet2Renderable._boundsSphere)
    );
    for (let i = 0; i < this._trailsControlPositions.length; i++)
    {
      const position = this._trailsControlPositions[i];
      for (let axis = 0; axis < 3; axis++)
      {
        this.trailsBoundsMin[axis] = Math.min(
          this.trailsBoundsMin[axis],
          position[axis] - radius
        );
        this.trailsBoundsMax[axis] = Math.max(
          this.trailsBoundsMax[axis],
          position[axis] + radius
        );
      }
    }

    const firstLength = Math.min(
      this._boosterSet.trailsSmoothing,
      vec3.distance(this._trailsControlPositions[1], this._trailsControlPositions[0])
    );
    EveBoosterSet2Renderable._TransformNormal(
      this._trailsControlNormals[0],
      [0, 0, -firstLength],
      this._parentTransform
    );

    const lastIndex = EveBoosterSet2Renderable._controlPointCount - 1;
    vec3.subtract(
      this._trailsControlNormals[lastIndex],
      this._trailsControlPositions[lastIndex],
      this._trailsControlPositions[lastIndex - 1]
    );
    vec3.scale(
      this._trailsControlNormals[lastIndex],
      this._trailsControlNormals[lastIndex],
      0.5
    );

    for (let index = 1; index < lastIndex; index++)
    {
      const normal = vec3.subtract(
        this._trailsControlNormals[index],
        this._trailsControlPositions[index + 1],
        this._trailsControlPositions[index - 1]
      );
      const nextLength = vec3.distance(
        this._trailsControlPositions[index + 1],
        this._trailsControlPositions[index]
      );
      const previousLength = vec3.distance(
        this._trailsControlPositions[index],
        this._trailsControlPositions[index - 1]
      );
      if (vec3.squaredLength(normal))
      {
        vec3.normalize(normal, normal);
      }
      vec3.scale(normal, normal, nextLength);
      this._trailsControlNormalsFactor[index] = nextLength
        ? previousLength / nextLength
        : 0;
    }

    this._trailsSequenceLength[0] = 0;
    for (let index = 1; index < EveBoosterSet2Renderable._controlPointCount; index++)
    {
      const length = vec3.distance(
        this._trailsControlPositions[index],
        this._trailsControlPositions[index - 1]
      );
      this._trailsSequenceLength[index] = this.trailsTotalLength
        ? length / this.trailsTotalLength
        : 0;
    }
  }

  /**
   * The booster set's five authored static trail offsets gathered into an array
   * in control-point order.
   *
   * @param {EveBoosterSet2} boosterSet The booster set.
   * @returns {Array<vec3>} The set's static trail offsets.
   */
  static _GetStaticOffsets(boosterSet)
  {
    // The set's private array, as Carbon reads m_boosterSet->m_trailsStaticOffsets.
    return boosterSet._trailsStaticOffsets;
  }

  /**
   * Maps 0..1 through a sine ease so a trail length fade starts and ends flat
   * instead of stepping.
   *
   * @param {number} value A value from 0 to 1.
   * @returns {number} The eased value, from 0 to 1.
   */
  static _SinSmooth(value)
  {
    return Math.sin(value * Math.PI - Math.PI / 2) / 2 + 0.5;
  }

  /**
   * Applies only a transform's upper 3x3 rotation and scale to a vector, leaving
   * its translation out, so a direction stays a direction.
   *
   * @param {vec3} out Receives the result.
   * @param {vec3} value The vector to transform.
   * @param {mat4} transform The transform.
   * @returns {vec3} out
   */
  static _TransformNormal(out, value, transform)
  {
    const x = value[0];
    const y = value[1];
    const z = value[2];
    out[0] = transform[0] * x + transform[4] * y + transform[8] * z;
    out[1] = transform[1] * x + transform[5] * y + transform[9] * z;
    out[2] = transform[2] * x + transform[6] * y + transform[10] * z;
    return out;
  }

  /**
   * Wraps an index into the 300-entry trail offset ring, handling negative
   * values so the ring can be walked backwards.
   *
   * @param {number} index The index to wrap; may be negative.
   * @returns {number} The index wrapped into 0..299.
   */
  static _WrapOffsetIndex(index)
  {
    const count = EveBoosterSet2Renderable._positionOffsetCount;
    return ((index % count) + count) % count;
  }

  static _zero = [0, 0, 0];

  static _zAxis = [0, 0, 1];
  /** Scratch for CalculateIntensity. */
  static _backward = vec3.create();

  static _controlPointCount = 5;

  static _positionOffsetCount = 300;

  static _positionOffsetDelta = 0.0167;

  static _floatMax = 3.4028234663852886e38;

  /** Per-frame visibility scratch - UpdateVisibility must not allocate. */
  static _visibilitySphere = sph3.create();

  static _trailsSphere = sph3.create();

  static _boundsSphere = sph3.create();

}
