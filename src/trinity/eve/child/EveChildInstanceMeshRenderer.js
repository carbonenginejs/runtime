import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceMeshRenderer.h
import { exposure as be } from "#be";
import { INotify } from "#exposure/interfaces/INotify";
import { IEveShadowCaster } from "../IEveShadowCaster.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { EveEntity } from "../EveEntity.js";
//   trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceMeshRenderer.cpp
//   trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceMeshRenderer_Blue.cpp
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { EveChildMesh } from "./EveChildMesh.js";
import { EntityComponents } from "../EntityComponents.js";
import { Tr2InstancedMesh } from "../../core/mesh/Tr2InstancedMesh.js";
import { Tr2RuntimeInstanceData } from "../../core/mesh/Tr2RuntimeInstanceData.js";
import { RotationalConstraints } from "../../generated/eve/child/enums.js";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { blue, BlueClasses } from "#blue";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";


const UP = vec3.fromValues(0, 1, 0);
const LOCAL_POSITION = vec3.create();
const WORLD_POSITION = vec3.create();
const SCALING = vec3.create();
const CAMERA_DIRECTION = vec3.create();
const OBJECT_DIRECTION = vec3.create();
const RIGHT = vec3.create();
const OBJECT_UP = vec3.create();
const MESH_DIRECTION = vec3.create();
const ROW_VECTOR = vec3.create();
const LOCAL_EYE = vec3.create();
const ROTATION = quat.create();
const ORIGIN_ROTATION = quat.create();
const ROTATION_ARC = quat.create();
const OBJECT_UP_TO_CAMERA = quat.create();
const INVERSE_ARC = quat.create();
const ROLL_ADJUSTMENT = quat.create();
const MODIFICATION = quat.create();
const QUATERNION_SCRATCH = quat.create();
const ROTATION_MATRIX = mat4.create();
const ROW_ROTATION_MATRIX = mat4.create();
const INVERSE_WORLD = mat4.create();
const WORLD_SPHERE = vec4.create();
const INSTANCE_SPHERE = vec4.create();


/**
 * A child mesh whose distribution placements are converted into one logical
 * current/previous transform record per instance. Trinity owns the placement,
 * culling and CPU-byte policy; an engine realizes Tr2RuntimeInstanceData.
 */
@be.define({
  name: "EveChildInstanceMeshRenderer",
  // EveChildInstanceMeshRenderer.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ EveChildMesh ],
  // EveChildInstanceMeshRenderer_Blue.cpp:20-48, in Carbon's order.
  interfaces: [ EveEntity, EveChildMesh, EveSpaceObjectChild, IEveSpaceObjectChild, ITr2Renderable, IInitialize, INotify, IEveShadowCaster ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distribution", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "rotationConstraint", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveChildInstanceMeshRenderer.RotationalConstraints" ],
    [ be.ATTR, "staticOffsetTranslation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticOffsetRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticOffsetScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "RefreshStaticGeometry", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildInstanceMeshRenderer extends EveChildMesh
{
  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceMeshRenderer_Blue.cpp:37); chooser RotationalConstraintsChooser (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceMeshRenderer_Blue.cpp:7). */
  @type.int32
  @type.enum("trinity.EveChildInstanceMeshRenderer.RotationalConstraints")
  rotationConstraint = RotationalConstraints.NONE;

  /** m_staticOffsetRotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  staticOffsetRotation = quat.create();

  /** m_staticOffsetTranslation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  staticOffsetTranslation = vec3.create();

  /** m_distribution (IEveDistributionMethodPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveDistributionMethod")
  distribution = null;

  /** m_staticOffsetScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  staticOffsetScale = vec3.fromValues(1, 1, 1);

  /**
   * Carbon m_lastEntityCount; protected-style for EveSmartLightMesh.
   *
   * @carbon
   */
  _lastEntityCount = 0;

  /**
   * Carbon m_refreshStaticGeometry.
   *
   * @carbon
   */
  _refreshStaticGeometry = false;

  /**
   * Carbon m_totalObjectCount.
   *
   * @carbon
   */
  _totalObjectCount = 0;

  /**
   * Carbon m_boundingSphere, kept in distribution-local space.
   *
   * @carbon
   */
  _boundingSphere = vec4.create();

  /** Subclass visibility state used by Carbon's synchronous upload gate. */
  _placementVisible = false;

  /**
   * Keeps a skipped first-frame/count refresh armed until CPU bytes are
   * actually published. This JS adaptation records deferred publication
   * explicitly instead of consuming the count/refresh latch while invisible.
   */
  _geometryDirty = false;

  /**
   * Distribution-local bound, valid whenever mesh and distribution exist.
   *
   * @param {vec4} out Receives the distribution-local centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} False without a mesh or distribution, otherwise true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    if (!this.mesh || !this.distribution)
    {
      return false;
    }
    vec4.copy(out, this._boundingSphere);
    return true;
  }

  /**
   * Distribution sphere culling before the full EveChildMesh visibility pass.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context; supplies the frustum and visibility threshold.
   * @returns {boolean} True when there are placements and their sphere is in the frustum and large enough on screen.
   * @adapted Carbon reads the active renderer frustum through EveUpdateContext; the CPU
   *   sphere and threshold policy are unchanged.
   * @carbon
   */
  @be.contextual(["camera"])
  IsVisible(updateContext)
  {
    if (this.GetNumberOfEntities() === 0 || this._boundingSphere[3] === 0)
    {
      return false;
    }

    vec3.transformMat4(WORLD_POSITION, this._boundingSphere, this.worldTransform);
    const frustum = updateContext.GetFrustum();
    const radius = this._boundingSphere[3];
    return frustum.IsSphereVisible__CenterRadius(WORLD_POSITION, radius) &&
      frustum.GetPixelSizeAccrossEst__CenterRadius(WORLD_POSITION, radius) >= updateContext.GetVisibilityThreshold();
  }

  /**
   * Carbon's shadow-frustum overload. The optional final one-element array is
   * the JavaScript form of float& sizeInShadow.
   *
   * @param {object} cameraFrustum The camera frustum, used to test the shadow frustum's visibility.
   * @param {object} shadowFrustum The shadow frustum the sphere is tested and measured against.
   * @param {number} renderReason The Tr2RenderReason; reflection checks the reflection mode.
   * @param {Array<number>|null} [sizeInShadowOut] One-element array that receives the size in shadow.
   * @returns {boolean} True when the renderer casts a shadow larger than 5 pixels.
   * @adapted The float& sizeInShadow output is an optional one-element array; all culling
   *   and >5-pixel policy are ported.
   * @carbon
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadowOut = null)
  {
    if (!this.display || !this.castShadow)
    {
      return false;
    }
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION && !EntityComponents.shouldReflect(this.reflectionMode))
    {
      return false;
    }
    if (!this.mesh)
    {
      return false;
    }

    sph3.transformMat4(WORLD_SPHERE, this._boundingSphere, this.worldTransform);
    let sizeInShadow = 0;
    if (WORLD_SPHERE[3] <= 0)
    {
      if (sizeInShadowOut) sizeInShadowOut[0] = 0;
      return false;
    }

    if (shadowFrustum.IsVisible(cameraFrustum, WORLD_SPHERE))
    {
      let sphere = WORLD_SPHERE;
      // Carbon's cached m_instancedMesh = BlueCastPtr( m_mesh ), a silent QueryThisInterface
      // (EveChildMesh.cpp:197, 1197; read at EveChildInstanceMeshRenderer.cpp:78).
      const instancedMesh = BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (instancedMesh)
      {
        if (!mat4.invert(INVERSE_WORLD, this.worldTransform)) mat4.identity(INVERSE_WORLD);
        vec3.transformMat4(LOCAL_EYE, shadowFrustum.GetEyePos(), INVERSE_WORLD);
        const instanceBounds = instancedMesh.GetInstanceBoundsClosestToPoint(LOCAL_EYE);
        if (instanceBounds)
        {
          sph3.set(
            INSTANCE_SPHERE,
            instanceBounds.center[0],
            instanceBounds.center[1],
            instanceBounds.center[2],
            instanceBounds.radius
          );
          sph3.transformMat4(INSTANCE_SPHERE, INSTANCE_SPHERE, this.worldTransform);
          sphere = INSTANCE_SPHERE;
        }
      }
      sizeInShadow = shadowFrustum.GetSizeInShadow(sphere);
    }

    if (sizeInShadowOut) sizeInShadowOut[0] = sizeInShadow;
    return sizeInShadow > 5;
  }

  /**
   * Two-stage cull: the distribution sphere first, then EveChildMesh.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context.
   * @param {mat4} parentTransform Parent-to-world transform, passed to EveChildMesh.
   * @param {number} parentLod LOD of the owner space object, passed to EveChildMesh.
   * @returns {boolean} Whether the placements are visible.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    this._placementVisible = this.IsVisible(updateContext);
    if (this._placementVisible)
    {
      this._placementVisible = super.UpdateVisibility(updateContext, parentTransform, parentLod);
    }
    else
    {
      this._ResetVisibilityState();
    }
    return this._placementVisible;
  }

  /**
   * Updates the distribution and republishes instance bytes when required.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context, passed to the mesh and distribution.
   * @param {object} params EveChildUpdateParams, passed to the mesh and distribution.
   * @adapted Tr2RuntimeInstanceData replaces Carbon's GPU-backed Tr2DirectInstanceData;
   *   logical transform production and refresh policy remain Trinity-owned.
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    super.UpdateSyncronous(updateContext, params);
    const distribution = this.distribution;
    if (!distribution)
    {
      return;
    }

    distribution.UpdateSyncronous(updateContext, params);
    const placements = distribution.GetPlacementData();
    const entityCount = this.GetNumberOfEntities();
    const updateCount = this._lastEntityCount !== entityCount;
    this._lastEntityCount = entityCount;

    // Carbon's BlueCastPtr<Tr2InstancedMesh>( m_mesh ), a silent QueryThisInterface (cpp:182); a
    // non-instanced mesh has no instances to place.
    const mesh = this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (!mesh)
    {
      return;
    }

    const missingResource = !mesh.GetInstanceGeometryResource();
    if (missingResource)
    {
      this.ConfigureInstanceData();
      this._geometryDirty = true;
    }
    if (updateCount)
    {
      this._geometryDirty = true;
    }

    const alwaysUpdate = distribution.GetHasDynamicMovement() ||
      this.rotationConstraint !== RotationalConstraints.NONE;
    if (this._geometryDirty || alwaysUpdate || this._refreshStaticGeometry)
    {
      const published = this.UpdateGeometryResource(placements, entityCount);
      this.UpdateBoundingSphere(placements, distribution);
      if (published)
      {
        this._geometryDirty = false;
        this._refreshStaticGeometry = false;
      }
    }
  }

  /**
   * Async mesh update followed by distribution lifetime work.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context, passed to the mesh and distribution.
   * @param {object} params EveChildUpdateParams, passed to the mesh and distribution.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    super.UpdateAsyncronous(updateContext, params);
    if (this.distribution)
    {
      this.distribution.UpdateAsyncronous(updateContext, params);
    }
  }

  /**
   * Creates the canonical CPU transform-stream provider and binds it.
   *
   * @returns {Tr2RuntimeInstanceData|null} The new provider bound to the instanced mesh, or null when the mesh is not
   *   instanced.
   * @adapted The engine realizes the bound Tr2RuntimeInstanceData; Trinity owns its
   *   canonical transform layout and bytes.
   * @carbon
   */
  ConfigureInstanceData()
  {
    // Carbon's BlueCastPtr<Tr2InstancedMesh>( m_mesh ), a silent QueryThisInterface (cpp:336).
    const mesh = this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (!mesh)
    {
      return null;
    }
    const resource = new Tr2RuntimeInstanceData();
    mesh.SetInstanceGeometryRes(resource);
    return resource;
  }

  /**
   * Number of live placements in the owned distribution.
   *
   * @returns {number} The distribution's placement count, or 0 without a distribution.
   * @implemented
   * @carbon
   */
  GetNumberOfEntities()
  {
    return this.distribution ? Number(this.distribution.GetNumberOfPlacements()) >>> 0 : 0;
  }

  /**
   * Re-arms static instance geometry publication.
   *
   * @implemented
   */
  RefreshStaticGeometry()
  {
    this._refreshStaticGeometry = true;
    this._geometryDirty = true;
  }

  /**
   * Builds logical current/previous matrices, publishes their canonical 3x4
   * bytes and stores the same logical matrices for ray/filter consumers.
   *
   * @param {Array<object>} placements The distribution's placement records.
   * @param {number} size Number of placements to publish.
   * @returns {boolean} False when the renderer is hidden or below its minimum screen size, otherwise true.
   * @adapted Carbon packs Tr2DirectInstanceData and stores transposed auxiliary
   *   matrices; JS keeps auxiliary ray/filter transforms logical and delegates row
   *   packing to Tr2RuntimeInstanceData. The camera is the renderer's (cpp:243).
   * @carbon
   */
  UpdateGeometryResource(placements, size)
  {
    this._totalObjectCount = Number(size) >>> 0;
    if (this._totalObjectCount === 0)
    {
      // The zero-count transition is logically handled without rewriting the
      // provider: old bytes remain retained but hidden by the zero count. A
      // later 0 -> N transition re-arms publication.
      return true;
    }
    if (
      !this._placementVisible ||
      !this.display ||
      this.currentScreenSize < this.minScreenSize
    )
    {
      return false;
    }

    const cameraPosition = Tr2Renderer.GetViewPosition();
    const instances = [];
    const logicalTransforms = [];

    for (let index = 0; index < this._totalObjectCount; index++)
    {
      const placement = placements[index];

      // Carbon row-vector: additionalRotation * initialRotation.
      quat.multiply(ROTATION, placement.initialRotation, placement.additionalRotation);
      EveChildInstanceMeshRenderer._RotateVectorQuaternion(
        LOCAL_POSITION,
        this.staticOffsetTranslation,
        ROTATION
      );
      vec3.add(LOCAL_POSITION, LOCAL_POSITION, placement.initialTranslation);
      vec3.add(LOCAL_POSITION, LOCAL_POSITION, placement.additionalTranslation);

      vec3.multiply(SCALING, placement.initialScale, placement.additionalScale);
      vec3.multiply(SCALING, SCALING, this.staticOffsetScale);

      if (this.rotationConstraint === RotationalConstraints.BILLBOARD)
      {
        vec3.transformMat4(WORLD_POSITION, LOCAL_POSITION, this.worldTransform);
        vec3.subtract(CAMERA_DIRECTION, cameraPosition, WORLD_POSITION);
        vec3.normalize(CAMERA_DIRECTION, CAMERA_DIRECTION);

        // Carbon RotationQuaternion intentionally reads the raw non-uniformly
        // scaled 3x3. mat4.getRotation normalizes scale and is not equivalent.
        EveChildInstanceMeshRenderer._RotationQuaternionRaw(ORIGIN_ROTATION, this.worldTransform);
        quat.invert(ORIGIN_ROTATION, ORIGIN_ROTATION);
        EveChildInstanceMeshRenderer._RotateVectorQuaternion(
          OBJECT_DIRECTION,
          UP,
          ORIGIN_ROTATION
        );

        vec3.cross(RIGHT, UP, OBJECT_DIRECTION);
        vec3.normalize(RIGHT, RIGHT);
        vec3.cross(OBJECT_UP, OBJECT_DIRECTION, RIGHT);
        if (RIGHT[0] === 0 && RIGHT[1] === 0 && RIGHT[2] === 0)
        {
          vec3.set(OBJECT_UP, 0, 0, -OBJECT_DIRECTION[1]);
        }

        const angle = Math.PI / 2 - Math.atan2(CAMERA_DIRECTION[0], CAMERA_DIRECTION[2]) * 0.5;
        quat.set(ROLL_ADJUSTMENT, 0, 0, Math.cos(angle), Math.sin(angle));
        // Carbon TriQuaternionRotationArc(out, from, to) - same argument order.
        quat.rotationArcCarbon(ROTATION_ARC, UP, OBJECT_UP);
        quat.rotationArcCarbon(OBJECT_UP_TO_CAMERA, CAMERA_DIRECTION, UP);
        quat.invert(INVERSE_ARC, OBJECT_UP_TO_CAMERA);

        // Carbon row-vector: rollAdjustment * rotationArc * inverse(cameraArc).
        quat.multiply(QUATERNION_SCRATCH, ROTATION_ARC, ROLL_ADJUSTMENT);
        quat.multiply(ROTATION, INVERSE_ARC, QUATERNION_SCRATCH);
      }
      else if (this.rotationConstraint === RotationalConstraints.BILLBOARD_WITH_Z_LOCKED)
      {
        vec3.transformMat4(WORLD_POSITION, LOCAL_POSITION, this.worldTransform);
        vec3.subtract(CAMERA_DIRECTION, cameraPosition, WORLD_POSITION);
        mat4.fromQuat(ROTATION_MATRIX, ROTATION);
        // Carbon row-vector: RotationMatrix(rotation) * worldTransform.
        mat4.multiply(ROW_ROTATION_MATRIX, this.worldTransform, ROTATION_MATRIX);
        EveChildInstanceMeshRenderer._TransformMatrixTimesDirection(
          ROW_VECTOR,
          ROW_ROTATION_MATRIX,
          CAMERA_DIRECTION
        );
        quat.setAxisAngle(MODIFICATION, UP, Math.atan2(ROW_VECTOR[0], ROW_VECTOR[2]));
        // Carbon row-vector: modification * rotation.
        quat.multiply(ROTATION, ROTATION, MODIFICATION);
      }
      else
      {
        EveChildInstanceMeshRenderer._RotateVectorQuaternion(
          MESH_DIRECTION,
          UP,
          ROTATION
        );
        vec3.normalize(MESH_DIRECTION, MESH_DIRECTION);
        vec3.scale(MESH_DIRECTION, MESH_DIRECTION, -1);
        quat.arcFromForwardCarbon(ROTATION, MESH_DIRECTION);
      }

      // Carbon row-vector: staticOffsetRotation * rotation.
      quat.multiply(ROTATION, ROTATION, this.staticOffsetRotation);

      const transform = mat4.create();
      const previousTransform = mat4.create();
      mat4.fromRotationTranslationScale(transform, ROTATION, LOCAL_POSITION, SCALING);
      vec3.add(WORLD_POSITION, LOCAL_POSITION, placement.translationFrameDelta);
      mat4.fromRotationTranslationScale(previousTransform, ROTATION, WORLD_POSITION, SCALING);

      instances.push({
        transform,
        previousTransform,
        boneIndex: placement.boneIndex
      });
      logicalTransforms.push(transform);
    }

    this.UpdateInstanceData(instances);
    this.SetInstanceTransforms(logicalTransforms);
    return true;
  }

  /**
   * Recomputes the distribution-local bounding sphere.
   *
   * @param {Array<object>} placements The distribution's placement records.
   * @param {object|null} distribution The distribution; supplies the placement centre.
   * @returns {boolean} False without a mesh or distribution, otherwise true.
   * @adapted The bounding calculation is unchanged; JS reads the same mesh sphere through
   *   TriGeometryRes's maintained geometry facade.
   * @carbon
   */
  UpdateBoundingSphere(placements, distribution)
  {
    if (!this.mesh || !distribution)
    {
      return false;
    }

    let baseMeshSize = 0;
    const geometry = this.mesh.GetGeometryResource();
    if (geometry && geometry.IsGood())
    {
      const sphere = geometry.GetBoundingSphere(this.mesh.GetMeshIndex());
      if (!sphere || sphere.length < 4)
      {
        throw new TypeError("EveChildInstanceMeshRenderer requires a bounding sphere for a good geometry mesh.");
      }
      baseMeshSize = Number(sphere[3]) || 0;
    }

    const center = distribution.GetPlacementDataCenter();
    let longestDistanceSquared = 0;
    let largestScale = 0;
    for (let index = 0; index < this._totalObjectCount; index++)
    {
      const placement = placements[index];
      const x = placement.initialTranslation[0] + placement.additionalTranslation[0] - center[0];
      const y = placement.initialTranslation[1] + placement.additionalTranslation[1] - center[1];
      const z = placement.initialTranslation[2] + placement.additionalTranslation[2] - center[2];
      longestDistanceSquared = Math.max(longestDistanceSquared, x * x + y * y + z * z);
      largestScale = Math.max(
        largestScale,
        placement.initialScale[0] * placement.additionalScale[0],
        placement.initialScale[1] * placement.additionalScale[1],
        placement.initialScale[2] * placement.additionalScale[2]
      );
    }

    vec4.set(
      this._boundingSphere,
      center[0],
      center[1],
      center[2],
      Math.sqrt(longestDistanceSquared) + largestScale * baseMeshSize
    );
    return true;
  }

  /**
   * Publishes transform rows and updates the instanced mesh's dynamic scale.
   *
   * @param {Array} instances The instance transforms to publish.
   * @returns {boolean} False when the mesh is not instanced, otherwise true.
   * @adapted Reconfigures when the resource is not a Tr2RuntimeInstanceData, where Carbon reconfigures when IsInstanceDataReady fails (cpp:360-364) then skips a resource that is not Tr2DirectInstanceData (cpp:366).
   *   Tr2RuntimeInstanceData owns the canonical CPU transform packing while engines
   *   own physical instance-buffer realization.
   * @carbon
   */
  UpdateInstanceData(instances)
  {
    // Carbon's BlueCastPtr<Tr2InstancedMesh>( m_mesh ), a silent QueryThisInterface (cpp:356).
    const mesh = this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (!mesh)
    {
      return false;
    }

    // Carbon's BlueCastPtr<Tr2DirectInstanceData>( geometryResource ) (cpp:366); Tr2RuntimeInstanceData stands in for it.
    let resource = mesh.GetInstanceGeometryResource();
    if (!resource || !BeClasses.QueryThisInterface(resource, Tr2RuntimeInstanceData, resource.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
    {
      resource = this.ConfigureInstanceData();
    }
    const maxScale = resource.SetTransformInstances(instances);
    mesh.SetDynamicScaledBounds(maxScale);
    return true;
  }

  /**
   * Carbon TriVectorRotateQuaternion, including non-unit quaternion scale.
   *
   * @param {vec3} out Receives the rotated vector.
   * @param {vec3} value The vector to rotate.
   * @param {quat} quaternion The rotation; a non-unit quaternion also scales.
   * @returns {vec3} The out vector.
   */
  static _RotateVectorQuaternion(out, value, quaternion)
  {
    const x = value[0];
    const y = value[1];
    const z = value[2];
    const qx = quaternion[0];
    const qy = quaternion[1];
    const qz = quaternion[2];
    const qw = quaternion[3];
    const ww = qw * qw;
    const wx = qw * qx;
    const wy = qw * qy;
    const wz = qw * qz;
    const xx = qx * qx;
    const xy = qx * qy;
    const xz = qx * qz;
    const yy = qy * qy;
    const yz = qy * qz;
    const zz = qz * qz;

    out[0] = x * (ww + xx - yy - zz) + 2 * (y * (xy - wz) + z * (xz + wy));
    out[1] = y * (ww - xx + yy - zz) + 2 * (x * (xy + wz) + z * (yz - wx));
    out[2] = z * (ww - xx - yy + zz) + 2 * (x * (xz - wy) + y * (yz + wx));
    return out;
  }

  /**
   * Carbon CcpMath::RotationQuaternion(Matrix), including raw matrix scale.
   *
   * @param {quat} out Receives the rotation.
   * @param {mat4} matrix The matrix, read without removing its scale.
   * @returns {quat} The out quaternion.
   */
  static _RotationQuaternionRaw(out, matrix)
  {
    const trace = matrix[0] + matrix[5] + matrix[10] + 1;
    if (trace > 1)
    {
      const divisor = 2 * Math.sqrt(trace);
      out[0] = (matrix[6] - matrix[9]) / divisor;
      out[1] = (matrix[8] - matrix[2]) / divisor;
      out[2] = (matrix[1] - matrix[4]) / divisor;
      out[3] = Math.sqrt(trace) / 2;
      return out;
    }

    let maximum = 0;
    if (matrix[5] > matrix[0]) maximum = 1;
    if (matrix[10] > matrix[maximum === 0 ? 0 : 5]) maximum = 2;
    let scale;
    if (maximum === 0)
    {
      scale = 2 * Math.sqrt(1 + matrix[0] - matrix[5] - matrix[10]);
      quat.set(out, 0.25 * scale, (matrix[1] + matrix[4]) / scale, (matrix[2] + matrix[8]) / scale, (matrix[6] - matrix[9]) / scale);
    }
    else if (maximum === 1)
    {
      scale = 2 * Math.sqrt(1 + matrix[5] - matrix[0] - matrix[10]);
      quat.set(out, (matrix[1] + matrix[4]) / scale, 0.25 * scale, (matrix[6] + matrix[9]) / scale, (matrix[8] - matrix[2]) / scale);
    }
    else
    {
      scale = 2 * Math.sqrt(1 + matrix[10] - matrix[0] - matrix[5]);
      quat.set(out, (matrix[2] + matrix[8]) / scale, (matrix[6] + matrix[9]) / scale, 0.25 * scale, (matrix[1] - matrix[4]) / scale);
    }
    return out;
  }


  /**
   * Carbon's literal Matrix * Vector4(w=0) row-dot operation.
   *
   * @param {vec3} out Receives the transformed direction.
   * @param {mat4} matrix The matrix whose rows are dotted with the direction.
   * @param {vec3} direction The direction, with w taken as 0.
   * @returns {vec3} The out vector.
   */
  static _TransformMatrixTimesDirection(out, matrix, direction)
  {
    const x = direction[0];
    const y = direction[1];
    const z = direction[2];
    out[0] = matrix[0] * x + matrix[1] * y + matrix[2] * z;
    out[1] = matrix[4] * x + matrix[5] * y + matrix[6] * z;
    out[2] = matrix[8] * x + matrix[9] * y + matrix[10] * z;
    return out;
  }

  /** @carbon */
  static RotationalConstraints = RotationalConstraints;
}


// EveChildInstanceMeshRenderer_Blue.cpp: native exposure.
