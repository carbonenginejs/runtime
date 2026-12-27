import { exposure as be } from "#be";
import { EveDecalPerObjectData } from "../../../core/rawData/perObjectData/EveDecalPerObjectData.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveSpaceObjectDecal.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveSpaceObjectDecal.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveSpaceObjectDecal_Blue.cpp
import { ITr2Pickable } from "../../../core/ITr2Pickable.js";
import { IsMatch, INotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { vec4 } from "#math/vec4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type, SettingCategory } from "#schema";
import { MatrixCopyFrom3x4 } from "../../lights/lightConversion.js";
import { IEveSpaceObject2ParentData } from "../../spaceObject/IEveSpaceObject2ParentData.js";
import { TriBatchType, TriStorageFlags } from "#consts/graphics";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { MeshDecalData } from "#trinity/resources/geometry";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { CreateLodAllocations, SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { CarbonVertexElements } from "../../../core/vertex/vertexUsage.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { Tr2PickType } from "#consts/graphics/tr2PickType";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { BuildDecalGeometry, BuildStaticDecalGeometry, FindCachedDecalGeometry } from "./decalIndices.js";
import "#consts/graphics/trinityEnums";
import { trinity } from "../../../CjsTrinity.js";

/** Carbon's Vector4 temporaries in the per-object fill, made once; each is consumed by the Set that receives it. */
const VECTOR4_SCRATCH = vec4.create();


/**
 * A decal projected onto a parent hull, owning its oriented projection matrix,
 * optional bone attachment, per-LOD triangle index lists and screen-size
 * visibility ramp.
 */
@be.define({
  name: "EveSpaceObjectDecal",
  // EveSpaceObjectDecal.h:79-84: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, Tr2DeviceResource, INotify, ITr2Pickable, ITr2Renderable ],
  // EveSpaceObjectDecal_Blue.cpp:10-34, in Carbon's order.
  interfaces: [ INotify, IInitialize, ITr2Renderable, ITr2Pickable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "position", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "parentBoneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decalEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "batchType", be.READ ],
    [ be.PROP_RO, "hasStaticIndexBuffers" ],
    [ be.METHOD, "GetDecalPrimitiveCounts", be.WRAP ],
    [ be.METHOD, "GetStaticIndexBuffers", be.WRAP ],
    [ meta.ATTR, "staticIndexBuffers", meta.PERSIST ]
  ]
})
export class EveSpaceObjectDecal extends IInitialize
{
  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSpaceObjectDecal.h:79-84).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon's constructor (cpp:45-58).
   *
   * @adapted Carbon registers with the device and prepares its resources here,
   *   as its Tr2DeviceResource base does (Tr2DeviceResource.cpp:10-13); here the
   *   decal does both on its first use, when GetRenderables asks IsGood, so a
   *   decal built and never drawn is never listed and holds no device objects.
   *   Destruct still unregisters.
   */
  constructor()
  {
    super();
    // The schema's legacy TriBatchType default is 0. Carbon's decal default is
    // the opaque batch (1), so establish it after model/schema initialization.
    this.batchType = 1;
  }

  /**
   * Carbon's destructor (cpp:61-64) and its Tr2DeviceResource base's
   * (Tr2DeviceResource.cpp:15-18): releases everything, then unregisters.
   *
   * Ours: JavaScript has no destructor, so the owner calls this when it drops
   * the decal. No owner does yet: EveSpaceObject2, which holds decals, has no
   * Destruct of its own, so a dropped decal stays registered until one is added.
   *
   * Carbon: ~EveSpaceObjectDecal (trinity/trinity/Eve/SpaceObject/Attachments/EveSpaceObjectDecal.cpp:61-64).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon ReleaseResources (cpp:102-104): nothing to release.
   *
   * @implemented
   * @param {number} _s TriStorageFlags.
   * @carbon
   */
  ReleaseResources(_s)
  {
  }

  /**
   * Carbon OnPrepareResources (cpp:107-115): drops built decal geometry whose
   * index buffer no longer exists, so it is rebuilt on the next draw.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._decalGeometry && !this._decalGeometry.indexBuffer.IsValid())
    {
      this._decalGeometry = null;
    }
    return true;
  }

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_batchType (TriBatchType) [READ] */
  @type.int32
  @type.enum("trinity.TriBatchType")
  batchType = 1;


  /** m_position (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  minScreenSize = 0;


  /** m_rotation (Quaternion) [READWRITE, NOTIFY, PERSIST] */
  @type.quat
  rotation = quat.create();


  /** m_scaling (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_parentBoneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  parentBoneIndex = -1;

  /** m_decalEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  decalEffect = null;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /**
   * Ours: the per-LOD triangle lists the SOF hands the decal, persisted so a values document carries them. Carbon has
   * no such attribute. Its exposure maps only the read-only hasStaticIndexBuffers and the tool method
   * GetStaticIndexBuffers (EveSpaceObjectDecal_Blue.cpp:10-38); the lists arrive through C++ SetIndices
   * (EveSpaceObjectDecal.cpp:811-815), which the SOF builder calls (EveSOF.cpp:3206, :3213) with the hull decal data's
   * indexBuffers (EveSOFData_Blue.cpp:1021, :1054). A decal without them builds its own only when the buildDecalBuffers
   * setting is on (EveSpaceObjectDecal.cpp:22-23, :200-207). The YAML writer and reader do not handle the nested
   * array, so no .red carries it.
   */
  @type.array({ kind: "array", itemType: "uint32" })
  staticIndexBuffers = [];

  /** @carbon */
  _decalMatrix = mat4.create();

  /** @carbon */
  _inverseDecalMatrix = mat4.create();

  /** @carbon */
  _priority = 0;

  /**
   * m_baseGeometryResource (TriGeometryResPtr) - the hull's, not the decal's.
   *
   * @carbon
   */
  _baseGeometryResource = null;

  /**
   * m_geometryLodIndex (int)
   *
   * @carbon
   */
  _geometryLodIndex = -1;

  /**
   * m_decalGeometry (std::shared_ptr<MeshDecalData>)
   *
   * @carbon
   */
  _decalGeometry = null;

  /**
   * m_isGeometryFrozen (bool) - pins the decal to LOD 0.
   *
   * @carbon
   */
  _isGeometryFrozen = false;

  /** m_parentData (EveSpaceObjectDecal.h:178) - copied by value from the
   * owning space object each frame; zeroed with an identity transform by
   *
   * @carbon
   * Carbon's constructor (cpp:56-57). Runtime state, never persisted. */
  _parentData = new IEveSpaceObject2ParentData();

  /** m_parentBoneMatrix (h:190) - the animated parent bone this decal rides,
   *
   * @carbon
   * identity until SetBoneMatrix supplies one. */
  _parentBoneMatrix = mat4.create();

  /** m_isVisible (h:204) - a float, not a bool: the non-LOD paths set exactly
   *
   * @carbon
   * 0 or 1 while the LOD path writes a 0..1 fade ramp (cpp:119-176). */
  _isVisible = 0;

  /**
   * m_minBounds / m_maxBounds (h:215): the instanced mesh's bounds, which an instanced decal measures instead of the
   * unit cube; set by GetInstancedRenderables.
   *
   * @carbon
   */
  _minBounds = vec3.create();

  /** m_maxBounds (h:215), the upper corner beside _minBounds. @carbon */
  _maxBounds = vec3.create();

  /**
   * m_instanceData (h:212): the instanced mesh's instance data, set by GetInstancedRenderables; non-null selects the
   * instanced visibility and batch paths.
   *
   * @carbon
   */
  _instanceData = null;

  /**
   * m_instanceScreenSize (cpp:45) - the instanced mesh's screen size, set by GetInstancedRenderables.
   *
   * @carbon
   */
  _instanceScreenSize = -1;

  /**
   * m_vertexDeclarationOverride (h:211): UNINITIALIZED_DECLARATION until GetInstancedRenderables (cpp:227-234) stamps
   * the instanced mesh's declaration.
   *
   * @carbon
   */
  _vertexDeclarationOverride = Tr2EffectStateManager.Unknown;

  /** Carbon m_invParentBoneMatrix (h:191) is declared but never assigned; the
   * value the shader sees is recomputed per fill (cpp:366), so this port keeps
   * no member for it. */
  _inverseParentBoneMatrix = mat4.create();

  /** Scratch for the seven packed SH coefficients copied per fill (cpp:376-383). */
  _shLightingScratch = new Float32Array(IEveSpaceObject2ParentData.SH_COEFFICIENT_COUNT * 4);

  /**
   * Property form of HasStaticIndexBuffers: whether any LOD carries decal
   * triangle indices.
   *
   * @returns {boolean} What HasStaticIndexBuffers returns.
   */
  @type.boolean
  get hasStaticIndexBuffers()
  {
    return this.HasStaticIndexBuffers();
  }

  /**
   * Builds the decal matrix and its inverse from the authored position, rotation
   * and scaling; returns false when the composed matrix is not invertible.
   *
   * @adapted Carbon prepares here (cpp:80); here nothing prepares during a
   *   build: the first use (IsGood) does, so a build that fails or is never drawn
   *   holds no device objects.
   * @carbon
   * @returns {boolean} False when the composed matrix cannot be inverted; otherwise true.
   */
  Initialize()
  {
    return this._UpdateDecalMatrix();
  }

  /**
   * Rebuilds the decal matrix and its inverse after an authored placement
   * change.
   *
   * @carbon
   * @invalidates _decalGeometry
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "position") || IsMatch(propertyName, "rotation") || IsMatch(propertyName, "scaling"))
    {
      this._UpdateDecalMatrix();
      if (!this.HasStaticIndexBuffers()) this._decalGeometry = null;
    }
    return true;
  }

  /**
   * Carbon CopyFrom (EveSpaceObjectDecal.cpp:388-400): copies exactly display, placement, bone index, geometry LOD
   * index, the decal matrix and its inverse, effect and minimum screen size. The name, batch type and per-LOD index
   * buffers are not copied.
   *
   * @implemented
   * @param {EveSpaceObjectDecal} source
   * @carbon
   */
  CopyFrom(source)
  {
    this.display = source.display;
    vec3.copy(this.position, source.position);
    quat.copy(this.rotation, source.rotation);
    vec3.copy(this.scaling, source.scaling);
    this.parentBoneIndex = source.parentBoneIndex;
    this._geometryLodIndex = source._geometryLodIndex;
    mat4.copy(this._decalMatrix, source._decalMatrix);
    mat4.copy(this._inverseDecalMatrix, source._inverseDecalMatrix);
    this.decalEffect = source.decalEffect;
    this.minScreenSize = source.minScreenSize;
  }

  /**
   * Copies the authored decal position into the caller-owned out vector and
   * returns it.
   *
   * @adapted JavaScript has no const references, so the value is copied into a caller-owned out.
   * @carbon
   * @param {vec3} out Receives the position.
   * @returns {vec3} out
   */
  GetPosition(out)
  {
    return vec3.copy(out, this.position);
  }

  /**
   * Carbon SetPosition (EveSpaceObjectDecal.cpp:532-535): assigns the authored decal position only. The decal matrix
   * follows at the next Initialize or OnModified, as when Carbon's SOF sets the placement and then initializes the
   * decal.
   *
   * @implemented
   * @carbon
   * @param {vec3} value The new position.
   */
  SetPosition(value)
  {
    vec3.copy(this.position, value);
  }

  /**
   * Copies the authored decal rotation into the caller-owned out quaternion and
   * returns it.
   *
   * @adapted JavaScript has no const references, so the value is copied into a caller-owned out.
   * @carbon
   * @param {quat} out Receives the rotation.
   * @returns {quat} out
   */
  GetRotation(out)
  {
    return quat.copy(out, this.rotation);
  }

  /**
   * Carbon SetRotation (EveSpaceObjectDecal.cpp:550-553): assigns the authored decal rotation only. The decal matrix
   * follows at the next Initialize or OnModified, as when Carbon's SOF sets the placement and then initializes the
   * decal.
   *
   * @implemented
   * @carbon
   * @param {quat} value The new rotation.
   */
  SetRotation(value)
  {
    quat.copy(this.rotation, value);
  }

  /**
   * Copies the authored decal scaling into the caller-owned out vector and
   * returns it.
   *
   * @adapted JavaScript has no const references, so the value is copied into a caller-owned out.
   * @carbon
   * @param {vec3} out Receives the scaling.
   * @returns {vec3} out
   */
  GetScaling(out)
  {
    return vec3.copy(out, this.scaling);
  }

  /**
   * Copies the decal's projection matrix into out; the value is only current as
   * of the last Initialize, OnModified or placement setter.
   *
   * @adapted
   * @param {mat4} out Receives the decal matrix.
   * @returns {mat4} out
   */
  GetDecalMatrix(out)
  {
    return mat4.copy(out, this._decalMatrix);
  }

  /**
   * Copies the inverse of the decal's projection matrix into out, which is what
   * maps hull-space positions into the decal's unit cube.
   *
   * @adapted
   * @param {mat4} out Receives the inverse decal matrix.
   * @returns {mat4} out
   */
  GetInverseDecalMatrix(out)
  {
    return mat4.copy(out, this._inverseDecalMatrix);
  }

  /**
   * Carbon SetScaling (EveSpaceObjectDecal.cpp:568-571): assigns the authored decal scaling only. The decal matrix
   * follows at the next Initialize or OnModified, as when Carbon's SOF sets the placement and then initializes the
   * decal.
   *
   * @implemented
   * @carbon
   * @param {vec3} value The new scaling.
   */
  SetScaling(value)
  {
    vec3.copy(this.scaling, value);
  }

  /**
   * The parent mesh bone the decal rides, or -1 when it rides the hull transform
   * directly.
   *
   * @implemented
   * @carbon
   * @returns {number} The parent bone index, or -1.
   */
  GetBoneIndex()
  {
    return this.parentBoneIndex;
  }

  /**
   * Sets the parent mesh bone the decal rides; the bone matrix itself is only
   * picked up on the next SetBoneMatrix.
   *
   * @adapted
   * @carbon
   * @param {number} index The parent bone index, read as a 32-bit integer; -1 for none.
   * @returns {boolean} Always true.
   */
  SetBoneIndex(index)
  {
    this.parentBoneIndex = Number(index) | 0;
    return true;
  }

  /**
   * Carbon EveSpaceObjectDecal::SetIndices (cpp:811-815): drops the built decal geometry and keeps a copy of the
   * SOF-authored triangle index lists, one per LOD, so the next build uses them.
   *
   * @implemented
   * @carbon
   * @param {Array<ArrayLike<number>>} indices One triangle index list per LOD.
   * @returns {void}
   */
  SetIndices(indices)
  {
    this._decalGeometry = null;
    this.staticIndexBuffers = Array.from(indices, lod => Array.from(lod));
  }

  /**
   * The per-LOD triangle index lists as fresh copies, so a caller cannot mutate
   * the stored buffers.
   *
   * @implemented
   * @returns {Array<Array<number>>} One copied index list per LOD.
   */
  GetStaticIndexBuffers()
  {
    return this.staticIndexBuffers.map(lod => lod.slice());
  }

  /**
   * Whether any LOD carries triangle indices; a decal without them has no
   * geometry to draw.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when any LOD has indices.
   */
  HasStaticIndexBuffers()
  {
    return this.staticIndexBuffers.some(lod => lod.length > 0);
  }

  /**
   * The triangle count per LOD: the built geometry's per-LOD primitive counts, or without a build each static
   * index list's length divided by three, walked by the hull mesh's LODs in their original order.
   * Carbon: EveSpaceObjectDecal::GetDecalPrimitiveCounts (trinity/trinity/Eve/SpaceObject/Attachments/EveSpaceObjectDecal.cpp:928-956).
   *
   * @implemented
   * @returns {Array<number>} One triangle count per LOD.
   */
  GetDecalPrimitiveCounts()
  {
    const counts = [];
    if (this._decalGeometry)
    {
      for (const buffer of this._decalGeometry.lods)
      {
        counts.push(buffer.primitiveCount);
      }
    }
    else
    {
      const meshData = this._baseGeometryResource.GetMeshData(0);

      if (meshData)
      {
        for (const lod of meshData.lods)
        {
          if (lod.originalLodIndex >= this.staticIndexBuffers.length)
          {
            break;
          }
          const buffer = this.staticIndexBuffers[lod.originalLodIndex];
          counts.push(Math.trunc(buffer.length / 3));
        }
      }
    }
    return counts;
  }

  /**
   * Sets the LOD threshold in screen pixels below which UpdateVisibility culls
   * the decal; zero disables the test and makes the decal always visible.
   *
   * @adapted
   * @carbon
   * @param {number} value The minimum screen size in pixels; 0 when not a number.
   * @returns {boolean} Always true.
   */
  SetMinScreenSize(value)
  {
    this.minScreenSize = Number(value) || 0;
    return true;
  }

  /**
   * Sets the effect that draws the decal; a decal without one is never visible.
   * Carbon: EveSpaceObjectDecal::SetEffect (trinity/trinity/Eve/SpaceObject/Attachments/EveSpaceObjectDecal.cpp:497-500).
   *
   * @adapted
   * @carbon
   * @param {Tr2Effect|null} effect The effect, or null.
   * @returns {boolean} Always true.
   */
  SetEffect(effect)
  {
    this.decalEffect = effect;
    return true;
  }

  /**
   * Sets a shader option on the decal effect; does nothing when no effect is
   * attached (EveSpaceObjectDecal.cpp:502-508).
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    if (this.decalEffect !== null) this.decalEffect.SetOption(name, value);
  }

  /**
   * Sets the TriBatchType the decal submits under, overriding the opaque default
   * the constructor establishes.
   *
   * @adapted
   * @carbon
   * @param {number} value A TriBatchType value, read as a 32-bit integer.
   * @returns {boolean} Always true.
   */
  SetBatchType(value)
  {
    this.batchType = Number(value) | 0;
    return true;
  }

  /**
   * Sets the draw priority the engine sorts decals on; the value is runtime-only
   * and never persisted.
   *
   * @adapted
   * @carbon
   * @param {number} value The priority, read as an unsigned 32-bit integer.
   * @returns {boolean} Always true.
   */
  SetPriority(value)
  {
    this._priority = Number(value) >>> 0;
    return true;
  }

  /**
   * Expands the parent's flat Float4x3 mesh-binding palette at parentBoneIndex.
   * Carbon EveSpaceObjectDecal.cpp:475-491 leaves the previous matrix unchanged
   * for -1 or an index at or beyond the bone count.
   *
   * @adapted returns whether a matrix was copied for existing JS callers;
   *   the native method returns void.
   * @carbon
   * @param {Float32Array} boneMatrices Packed Float4x3 bone matrices.
   * @param {number} boneMatrixCount The number of bones.
   * @returns {boolean} True when a bone matrix was copied.
   */
  SetBoneMatrix(boneMatrices, boneMatrixCount)
  {
    if (this.parentBoneIndex >= boneMatrixCount || this.parentBoneIndex === -1)
    {
      return false;
    }

    MatrixCopyFrom3x4(this._parentBoneMatrix, boneMatrices, this.parentBoneIndex);
    return true;
  }

  /**
   * Carbon EveSpaceObjectDecal::UpdateVisibility (cpp:117-179).
   *
   * `m_isVisible` is a FLOAT: zero when culled, one when no minimum screen
   * size is authored, otherwise a 0..1 fade ramp that reaches the shader as
   * displayData.y. The ramp has no lower clamp because the below-minimum case
   * already returned.
   *
   * On every cull path Carbon leaves m_parentData STALE - only the visibility
   * is cleared - so the copy happens solely on the accept paths.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum and LOD factor.
   * @param {IEveSpaceObject2ParentData|null} parentData The parent's data; copied when the decal is visible.
   * @returns {boolean} Whether the decal is visible.
   */
  UpdateVisibility(updateContext, parentData)
  {
    this._isVisible = 0;

    if (!this.display || !this.decalEffect || !parentData) return false;

    if (!(this.minScreenSize > 0))
    {
      this._isVisible = 1;
      IEveSpaceObject2ParentData.Copy(this._parentData, parentData);
      return true;
    }

    const frustum = updateContext.GetFrustum();

    // Carbon (row-vector): m_parentBoneMatrix * parentData->transform - the
    // bone applies first, so the gl operands swap.
    const worldDecalMatrix = mat4.multiply(
      EveSpaceObjectDecal._worldDecalScratch,
      parentData.transform,
      this._parentBoneMatrix
    );
    const bounds = box3.set(EveSpaceObjectDecal._boundsScratch, -1, -1, -1, 1, 1, 1);

    if (this._instanceData)
    {
      // Instanced decals measure the geometry mesh bounds instead of the unit
      // cube (cpp:135-155). Carbon transforms only the two CORNERS here (not
      // the eight, as it does below), so this is vec3, not box3.transformMat4.
      // Carbon transforms only the two CORNERS here (not the eight, as it does
      // below). A mirroring transform swaps them, which Carbon leaves inverted
      // and box3 would read as EMPTY, so the pair is accumulated as points -
      // ordering it. The eight-corner transform below is indifferent to order,
      // so this only affects the mirrored-decal early-outs (parity note
      // divergence 7).
      const corner = EveSpaceObjectDecal._pointScratch;
      box3.empty(bounds);
      vec3.transformMat4(corner, this._minBounds, worldDecalMatrix);
      box3.addPoint(bounds, bounds, corner);
      vec3.transformMat4(corner, this._maxBounds, worldDecalMatrix);
      box3.addPoint(bounds, bounds, corner);

      if (box3.containsPoint(bounds, frustum.viewPos))
      {
        this._isVisible = 1;
        IEveSpaceObject2ParentData.Copy(this._parentData, parentData);
        return true;
      }

      if (!frustum.IsBoxVisible(bounds))
      {
        return false;
      }

      // Measure from the closest point of the box rather than its centre, so a
      // long box does not lod out while one end is near the camera.
      const offset = box3.getClampedPoint(
        EveSpaceObjectDecal._pointScratch,
        bounds,
        frustum.viewPos
      );
      vec3.subtract(offset, offset, frustum.viewPos);
      mat4.multiply(
        worldDecalMatrix,
        mat4.fromTranslation(EveSpaceObjectDecal._offsetScratch, offset),
        worldDecalMatrix
      );
    }

    // Carbon: m_decalMatrix * worldDecalMatrix - the decal applies first.
    mat4.multiply(worldDecalMatrix, worldDecalMatrix, this._decalMatrix);
    box3.transformMat4(bounds, bounds, worldDecalMatrix);

    // Carbon's sphere is the box's circumscribing sphere: the centre of the
    // transformed box and HALF ITS FULL DIAGONAL (cpp:159-160).
    const center = EveSpaceObjectDecal._pointScratch;
    const radius = box3.toPositionRadius(bounds, center);
    const pixelSize = frustum.GetPixelSizeAccrossEst__CenterRadius(center, radius);
    const modifiedMinScreen = this.minScreenSize * updateContext.GetLodFactor();

    if (pixelSize < modifiedMinScreen) return false;

    this._isVisible = Math.min((pixelSize - modifiedMinScreen) / (modifiedMinScreen * 0.5), 1);
    IEveSpaceObject2ParentData.Copy(this._parentData, parentData);
    return true;
  }

  /**
   * The visibility fade Carbon writes to displayData.y; 0 when lodded out.
   *
   * @adapted Carbon reads the m_isVisible member directly; JavaScript exposes the private runtime value through an
   *   accessor.
   * @returns {number} The visibility fade, from 0 to 1.
   */
  GetVisibility()
  {
    return this._isVisible;
  }

  /**
   * Carbon EveSpaceObjectDecal::HasTransparentBatches (cpp:241-244).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Carbon EveSpaceObjectDecal::GetSortValue (cpp:337-340).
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
   * Carbon ITr2Pickable::GetID is inline on the decal (h:113-116) and returns
   * the object itself; the area id selects nothing on this class.
   *
   * @implemented
   * @carbon
   * @param {number} _areaId The picked area; unused.
   * @returns {EveSpaceObjectDecal} This decal.
   */
  GetID(_areaId)
  {
    return this;
  }

  /**
   * Carbon EveSpaceObjectDecal::GetPerObjectData (cpp:346-386): the
   * EveDecalPerObjectData composite - a DecalVSPerObjectData +
   * DecalPSPerObjectData pair uploaded as TWO constant buffers (cpp:975-976).
   * The existing EveDecalPerObjectData owns both payloads and picking identity.
   *
   * SetAndTranspose performs Carbon's Transpose. Carbon computes the two
   * inverses FROM the already-transposed matrices; because Inverse(M-transpose)
   * equals Inverse(M)-transpose (carbon-math-conventions F2), inverting the
   * logical matrix and letting the encoder transpose produces byte-identical
   * output with one transpose less work.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the record is allocated from.
   * @returns {EveDecalPerObjectData} The filled per-object record.
   */
  GetPerObjectData(accumulator)
  {
    const record = EveDecalPerObjectData.alloc(accumulator);
    const vs = record.vs, ps = record.ps;
    const parentData = this._parentData;

    vs.SetAndTranspose("worldMatrix", parentData.transform);
    // cpp:358 inverts the transposed world matrix in place; by F2 that is the
    // transpose of the logical inverse, so this is the same bytes.
    mat4.invert(this._inverseParentBoneMatrix, parentData.transform);
    vs.SetAndTranspose("invWorldMatrix", this._inverseParentBoneMatrix);

    vs.SetAndTranspose("decalMatrix", this._decalMatrix);
    vs.SetAndTranspose("inverseDecalMatrix", this._inverseDecalMatrix);
    vs.SetAndTranspose("parentBoneMatrix", this._parentBoneMatrix);

    // cpp:366 - Inverse(Transpose(m_parentBoneMatrix)), recomputed per fill;
    // Carbon never reads its own m_invParentBoneMatrix member. Same F2
    // identity as above.
    mat4.invert(this._inverseParentBoneMatrix, this._parentBoneMatrix);
    vs.SetAndTranspose("invParentBoneMatrix", this._inverseParentBoneMatrix);

    // cpp:374 - killCount is a uint widened to float; isVisible is the 0..1
    // visibility ramp; z and w are reserved literals.
    ps.Set("displayData", vec4.set(VECTOR4_SCRATCH, parentData.killCount, this._isVisible, 0, 0));
    ps.Set("shipData", parentData.shipData);
    ps.Set("clipData", vec4.set(VECTOR4_SCRATCH,
      parentData.clipSphereCenter[0],
      parentData.clipSphereCenter[1],
      parentData.clipSphereCenter[2],
      parentData.clipRadiusSq
    ));
    ps.Set("clipRadius2Sq", parentData.clipRadius2Sq);

    // cpp:376-383 - copy the parent's seven packed coefficients, or zero the
    // whole block when the parent supplied none. m_unused stays unwritten.
    const coefficients = this._shLightingScratch;
    coefficients.fill(0);
    const shLighting = parentData.shLighting;
    if (shLighting)
    {
      for (let index = 0; index < coefficients.length && index < shLighting.length; index++)
      {
        coefficients[index] = shLighting[index];
      }
    }
    ps.Set("shLightingCoefficients", coefficients);

    return record;
  }

  /**
   * Adds this decal to the renderable list once its geometry is ready.
   *
   * Carbon EveSpaceObjectDecal::GetRenderables (cpp:182-225). EveSpaceObject2
   * already calls this per decal with the hull's geometry resource and mesh
   * screen size (cpp:1578-1591); ours does the same.
   *
   * The decal is a RENDERABLE, not a batch source the parent drains: it puts
   * itself in the list and the renderer asks it for batches later, which is why
   * everything expensive happens here and GetBatches only submits.
   *
   * @adapted Ours: asks IsGood first, which renews the device resource. One _BuildGeometry stands for
   *   CreateStaticIndexBuffers and CreateDecalIndexBuffers; a failed build clears _decalGeometry, where Carbon's static
   *   builder leaves the previous one. Returns whether the decal was added, where Carbon returns void.
   * @param {Array} out Renderable list.
   * @param {object} _meshCache Carbon's DecalMeshCache, only used by the
   *   selection path to avoid re-mapping hull buffers; unused here because a
   *   decoded payload is already CPU-side.
   * @param {object} geometryResource The hull's geometry.
   * @param {number} screenSize The parent's mesh screen size, for LOD choice.
   * @returns {boolean} Whether the decal was added.
   * @carbon
   */
  GetRenderables(out, _meshCache, geometryResource, screenSize)
  {
    if (this._isVisible <= 0 || !geometryResource) return false;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood).
    if (!this.IsGood()) return false;

    // A NEW MESH INVALIDATES THE BUILD. Carbon's comment calls this out as slow
    // and to be avoided, which is why it is keyed on identity rather than
    // rebuilt every frame.
    if (geometryResource !== this._baseGeometryResource)
    {
      this._decalGeometry = null;
      this._baseGeometryResource = geometryResource;
    }

    const mesh = geometryResource.GetMeshData(0);

    // cpp:198-208: the static lists, or triangle selection when the buildDecalBuffers setting is on.
    if (!this._decalGeometry || (mesh && mesh.lodMask !== this._decalGeometry.lodMask))
    {
      if (this.HasStaticIndexBuffers() || EveSpaceObjectDecal.buildDecalBuffers)
      {
        this._decalGeometry = this._BuildGeometry(mesh);
      }
    }

    if (!this._decalGeometry) return false;

    this._geometryLodIndex = this._isGeometryFrozen
      ? 0
      : geometryResource.GetLodIndexForScreenSize(0, screenSize);

    const lod = this._decalGeometry.lods[this._geometryLodIndex];

    // cpp:216-220: an out-of-range LOD, an invalid index buffer, or a LOD the
    // decal does not reach (zero primitives).
    if (!lod || !this._decalGeometry.indexBuffer.IsValid() || !lod.primitiveCount) return false;

    out.push(this);

    return true;
  }

  /**
   * Carbon EveSpaceObjectDecal::GetInstancedRenderables (cpp:227-234): the decal over an
   * instanced mesh. Gathers as GetRenderables does against the instanced mesh's geometry,
   * then keeps its instance data, vertex declaration and bounds for the instanced
   * visibility and batch paths.
   *
   * @implemented
   * @param {Array} out Renderables collected.
   * @param {object} meshCache Carbon's DecalMeshCache, passed through.
   * @param {Tr2InstancedMesh} instancedMesh The instanced mesh the decal sits on.
   * @param {number} [instanceScreenSize] The instanced mesh's screen size.
   * @carbon
   */
  GetInstancedRenderables(out, meshCache, instancedMesh, instanceScreenSize = Number.MAX_VALUE)
  {
    this.GetRenderables(out, meshCache, instancedMesh.GetGeometryResource(), instanceScreenSize);
    this._instanceScreenSize = instanceScreenSize;
    this._instanceData = instancedMesh.GetInstanceGeometryResource();
    this._vertexDeclarationOverride = instancedMesh.GetVertexDeclaration();
    instancedMesh.GetBoundingBox(this._minBounds, this._maxBounds);
  }

  /**
   * Builds the decal's index list for the hull it is attached to.
   *
   * The static lists win when present, exactly as Carbon orders it: every decal
   * on a shipped hull arrives with them, and GetRenderables asks for triangle
   * selection only when the buildDecalBuffers setting is on (cpp:196-207).
   *
   * Carbon's CreateStaticIndexBuffers / CreateDecalIndexBuffers tails
   * (cpp:848-904, cpp:627-631, :801): the built geometry is CACHED ON THE MESH,
   * keyed by the inverse decal matrix, so every ship sharing a hull shares one
   * index allocation; the indices go into the shared geometry buffer, always
   * 32-bit, where the hull's LODs live.
   *
   * @param {TriGeometryResMeshData} mesh The base geometry's mesh 0 record.
   * @returns {MeshDecalData|null} Built geometry, or null when there is nothing to draw.
   */
  _BuildGeometry(mesh)
  {
    if (!mesh) return null;

    mesh.decals ??= [];
    const cached = FindCachedDecalGeometry(mesh.decals, this._inverseDecalMatrix);
    if (cached) return cached;

    // The static lists follow the record's LODs by their original index, as Carbon's do; selecting
    // triangles reads each LOD's positions and indices from whichever reader ran (GetLodPositions).
    const geometry = this._baseGeometryResource;
    const built = this.HasStaticIndexBuffers()
      ? BuildStaticDecalGeometry(mesh, this.staticIndexBuffers)
      : BuildDecalGeometry({ lods: mesh.lods.map(lod => ({
        vertex: { position: geometry.GetLodPositions(0, lod) }, indexBuffer: geometry.GetLodIndices(0, lod) })) },
      this._decalMatrix, this._inverseDecalMatrix);

    if (!built.indices.length) return null;

    const decalGeometry = new MeshDecalData();
    mat4.copy(decalGeometry.inverseDecalMatrix, this._inverseDecalMatrix);
    decalGeometry.lodMask = mesh.lodMask;
    decalGeometry.lods = built.lods;

    // USE_MAIN_THREAD_RENDER_CONTEXT, then g_sharedBuffer.Allocate( 4, ... ).
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    decalGeometry.indexBuffer = SharedGeometryBuffer(renderContext).Allocate(4, built.indices.length, built.indices, renderContext);

    // A failed allocation returns before the cache push, as Carbon's does.
    if (!decalGeometry.indexBuffer) return null;

    // Fix (EveSpaceObjectDecal.cpp:801, 898; Carbon known defect CE-375): the reversed copy a mirrored parent draws.
    decalGeometry.reversedIndexBuffer = SharedGeometryBuffer(renderContext).Allocate(4, built.indices.length, built.indices.slice().reverse(), renderContext);
    if (!decalGeometry.reversedIndexBuffer)
    {
      decalGeometry.indexBuffer.Destruct();
      return null;
    }

    mesh.decals.push(decalGeometry);
    return decalGeometry;
  }

  /**
   * Carbon EveSpaceObjectDecal::SetHighDetailDecalState (cpp:514-517).
   *
   * @implemented
   * @carbon
   * @param {boolean} isFrozen Whether the decal geometry is frozen.
   * @returns {boolean} Always true.
   */
  SetHighDetailDecalState(isFrozen)
  {
    this._isGeometryFrozen = !!isFrozen;
    return true;
  }

  /**
   * Commits the decal draw: the hull LOD's vertex allocation with the decal's
   * own 32-bit index allocation (Carbon EveSpaceObjectDecal::GetBatches,
   * cpp:250-331).
   *
   * Adapted in one respect: the decoded payload keeps no interned
   * m_vertexDeclarationHandle on the mesh, so the handle is computed from the
   * mesh's elements exactly as Tr2MeshBase.CreateGeometryBatch computes it for
   * the hull (Tr2MeshBase.js:474-488), which bins the hull and decal batches
   * together as Carbon's shared handle does. The instanced branch runs for decals
   * gathered through GetInstancedRenderables.
   *
   * Fix (EveSpaceObjectDecal.cpp:295-323; Carbon known defect CE-375): Carbon draws the one index buffer whatever the
   * parent's transform, where the mesh under it reverses its winding for a mirrored one (EveChildMesh.cpp:990). The
   * shipped decal passes author no cull mode, so RM_DECAL's CULLMODE_CW applies (Tr2EffectStateManager.cpp:54-56) and
   * every triangle of a decal on a mirrored part is culled. Here a mirrored parent draws the reversed copy, as
   * Tr2MeshBase::CreateGeometryBatch does for the mesh (Tr2MeshBase.cpp:363-365; TriGeometryRes.cpp:217-220).
   *
   * @adapted fixes CE-375 (a mirrored parent draws the reversed indices); asks the effect IsGood too; the declaration
   *   handle is computed from the mesh's elements; the decalDPCount statistic is not counted; makes the hull LOD's
   *   allocations when none exist yet, since ours are made at a LOD's first batch where Carbon makes every kept LOD's at
   *   load (TriGeometryRes.cpp:2377-2420), so a decal on a mesh that draws no area of that LOD still draws.
   * @param {object} batches The accumulator batches are committed to.
   * @param {number} batchType The batch type being collected.
   * @param {object} perObjectData This decal's per-object data.
   * @param {number} _reason A Tr2RenderReason value; unused.
   * @returns {void}
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== this.batchType) return;
    if (!this._baseGeometryResource || !this.decalEffect) return;
    if (!this.display) return;
    // Ask both before drawing, so neither is left unrenewed while the other
    // loads: the effect's renewal and shader rebuild, and the geometry's.
    let good = true;
    if (!this._baseGeometryResource.IsGood()) good = false;
    if (!this.decalEffect.IsGood()) good = false;
    if (!good) return;
    if (this._baseGeometryResource.GetMeshCount() < 1) return;

    const decalGeometry = this._decalGeometry;
    if (!decalGeometry || !decalGeometry.indexBuffer.IsValid()) return;

    // cpp:283-287: Carbon's out-of-range index compares against size(); the
    // undefined lookup is the same refusal.
    const decalLod = decalGeometry.lods[this._geometryLodIndex];
    if (!decalLod || !decalLod.primitiveCount) return;

    // Carbon GetMeshLod( 0, int ) is the index overload.
    const lod = this._baseGeometryResource.GetMeshLod__LodIndex(0, this._geometryLodIndex);
    if (!lod.allocationsValid && !CreateLodAllocations(this._baseGeometryResource, 0, lod, Tr2RenderContext_GetMainThreadRenderContext())) return;

    const batch = new Tr2RenderBatch();
    batch.SetPriority(this._priority);
    batch.SetMaterial(this.decalEffect);

    const declaration = this._vertexDeclarationOverride !== Tr2EffectStateManager.Unknown
      ? this._vertexDeclarationOverride
      : Tr2EffectStateManager.getVertexDeclarationHandle(CarbonVertexElements(this._baseGeometryResource.GetMeshVertexElements(0)));

    // Carbon IsMirrored (Utilities/MatrixUtils.cpp:28-31): the parent's world transform has a negative determinant.
    const reversed = mat4.determinant(this._parentData.transform) < 0;
    const indices = reversed ? decalGeometry.reversedIndexBuffer : decalGeometry.indexBuffer;
    batch.SetGeometry__Allocation(declaration, lod.vertexAllocation, indices);
    batch.SetPerObjectData(perObjectData);

    const indexCount = decalLod.primitiveCount * 3;
    const startIndex = reversed
      ? indices.GetStartIndex() + indices.GetSize() / indices.GetStride() - decalLod.startIndex - indexCount
      : indices.GetStartIndex() + decalLod.startIndex;
    const baseVertex = lod.vertexAllocation.GetOffset() / lod.vertexAllocation.GetStride();

    if (this._instanceData)
    {
      const data = this._instanceData.GetInstanceData(0, EveSpaceObjectDecal._floatMax);
      batch.SetDrawIndexedInstanced(indexCount, data.count, startIndex, baseVertex, data.offset / data.stride);
      // Carbon writes m_vertexStreams[1] / m_stride[1] directly (cpp:312-313).
      batch.SetStreamSource(1, data.buffer, data.stride);
    }
    else
    {
      batch.SetDrawIndexedInstanced(indexCount, 1, startIndex, baseVertex, 0);
    }

    // Carbon's `if( batch )` is the batch's validity (it has a shader).
    if (batch.IsValid()) batches.Commit(batch);
  }

  /**
   * Carbon EveSpaceObjectDecal::GetPickingBatches (cpp:919-926): the
   * attachment pick type, then the ordinary batches.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} pickTypes The Tr2PickType flags being collected.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   */
  GetPickingBatches(batches, pickTypes, perObjectData)
  {
    if ((pickTypes & Tr2PickType.PICK_TYPE_ATTACHMENTS) === 0) return;

    this.GetBatches(batches, this.batchType, perObjectData);
  }

  /**
   * Recomposes the decal matrix from the authored rotation, position and scaling
   * and inverts it; returns whether the inverse existed.
   *
   * @carbon
   * @returns {boolean} True when the inverse exists.
   */
  _UpdateDecalMatrix()
  {
    mat4.fromRotationTranslationScale(this._decalMatrix, this.rotation, this.position, this.scaling);
    return !!mat4.invert(this._inverseDecalMatrix, this._decalMatrix);
  }

  /**
   * Carbon's `TRI_REGISTER_SETTING( "buildDecalBuffers", g_buildDecalBuffers )` (EveSpaceObjectDecal.cpp:22-23,
   * default false): whether a decal without static index lists selects its triangles from the hull at runtime.
   * @type {boolean}
   */
  @be.setting({
    name: "buildDecalBuffers",
    category: SettingCategory.GRAPHICS
  })
  static buildDecalBuffers = false;

  /** std::numeric_limits<float>::max(), the instanced draw's distance (cpp:305). */
  static _floatMax = 3.4028234663852886e38;

  /** Per-frame scratch - UpdateVisibility must not allocate. */
  static _boundsScratch = box3.create();

  static _worldDecalScratch = mat4.create();

  static _offsetScratch = mat4.create();

  static _pointScratch = vec3.create();

  /** TriBatchType (ITr2Renderable.h:18). */
  static TriBatchType = TriBatchType;


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }

  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }
}
