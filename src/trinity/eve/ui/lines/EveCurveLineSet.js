// Source: trinity/trinity/Eve/UI/EveCurveLineSet.h
// Source: trinity/trinity/Eve/UI/EveCurveLineSet.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { IEveTransform } from "../../IEveTransform.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { Tr2CurveLineSet } from "../../../core/line/Tr2CurveLineSet.js";
import { Tr2PerObjectDataStandard } from "../../../core/rawData/perObjectData/Tr2PerObjectDataStandard.js";
import { Tr2Effect } from "../../../shader/Tr2Effect.js";
import { Tr2Lod } from "../../EveLODHelper.js";


const LOCAL_TRANSFORM = mat4.create();
const WORLD_SPHERE = vec4.create();


/** An Eve-owned, transformed and visibility-culled Carbon curve-line set. */
@be.define({
  name: "EveCurveLineSet",
  // EveCurveLineSet.h:16-19: the C++ base list, in Carbon's order.
  inherit: [ Tr2CurveLineSet, IEveTransform, IEveSpaceObject2 ],
  // EveCurveLineSet_Blue.cpp:10-14, in Carbon's order.
  interfaces: [ IEveTransform, IEveSpaceObject2 ],
  members: [],
  chainTo: Tr2CurveLineSet
})
export class EveCurveLineSet extends Tr2CurveLineSet
{

  /**
   * Creates the default line and picking effects.
   * The line effect uses Lines3D.fx and the picking effect Lines3DPicking.fx.
   */
  constructor()
  {
    super();
    this.lineEffect = new Tr2Effect();
    this.lineEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/SpecialFX/Lines3D.fx");
    this.pickEffect = new Tr2Effect();
    this.pickEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/SpecialFX/Lines3DPicking.fx");
  }

  /**
   * Carbon: ~EveCurveLineSet (trinity/trinity/Eve/UI/EveCurveLineSet.cpp:40-43): ReleaseResources(TRISTORAGE_ALL), which this class
   * does not override, so the Tr2CurveLineSet hook (Tr2CurveLineSet.cpp:37-40) releases a second time, as Carbon's does.
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Carbon's last visibility result.
   *
   * @carbon
   */
  @type.boolean
  isVisible = false;

  /**
   * Carbon performs no synchronous work for this leaf.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   */
  UpdateSyncronous(_updateContext)
  {
  }

  /**
   * Carbon performs no asynchronous work for this leaf.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Carbon's IEveTransform update is intentionally empty.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The update context; unused by the empty body.
   */
  Update__UpdateContext(updateContext)
  {

  }

  /**
   * Carbon's Update( const EveUpdateContext& ) under its bare name.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed on to Update__UpdateContext.
   * @returns {void} Nothing; Update__UpdateContext returns no value.
   */
  Update(updateContext)
  {
    return this.Update__UpdateContext(updateContext);
  }

  /**
   * Composes local SRT with the parent and culls the transformed local sphere.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frustum for the cull.
   * @param {mat4} parentTransform The parent transform composed after the local transform.
   */
  @be.contextual(["camera"])
  UpdateVisibility(updateContext, parentTransform)
  {
    this.isVisible = false;
    if (!this.display)
    {
      return;
    }

    mat4.fromRotationTranslationScale(LOCAL_TRANSFORM, this.rotation, this.translation, this.scaling);
    mat4.multiply(this.worldTransform, parentTransform, LOCAL_TRANSFORM);

    vec4.copy(WORLD_SPHERE, this.boundingSphere);
    vec3.transformMat4(WORLD_SPHERE, WORLD_SPHERE, this.worldTransform);
    const scaleX = Math.sqrt(this.worldTransform[0] * this.worldTransform[0] + this.worldTransform[1] * this.worldTransform[1] + this.worldTransform[2] * this.worldTransform[2]);
    const scaleY = Math.sqrt(this.worldTransform[4] * this.worldTransform[4] + this.worldTransform[5] * this.worldTransform[5] + this.worldTransform[6] * this.worldTransform[6]);
    const scaleZ = Math.sqrt(this.worldTransform[8] * this.worldTransform[8] + this.worldTransform[9] * this.worldTransform[9] + this.worldTransform[10] * this.worldTransform[10]);
    WORLD_SPHERE[3] *= Math.max(scaleX, scaleY, scaleZ);
    this.isVisible = updateContext.GetFrustum().IsSphereVisible(WORLD_SPHERE);
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives this line set when it is visible.
   * @returns {Array} `renderables`.
   */
  GetRenderables(renderables)
  {
    return this.GetRenderables__Impostors(renderables, null);
  }

  /**
   * Appends this renderable only when the last cull passed.
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives this line set when it is visible.
   * @param {*} _impostors The impostor manager; unused.
   * @returns {Array} `renderables`.
   */
  GetRenderables__Impostors(renderables, _impostors)
  {
    if (this.isVisible)
    {
      renderables.push(this);
    }
    return renderables;
  }

  /**
   * Copies Carbon's local-space bound.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the local bounding sphere.
   * @param {number} [_query=0] The bounding-sphere query; unused.
   * @returns {boolean} Always true.
   */
  GetBoundingSphere(out, _query = 0)
  {
    vec4.copy(out, this.boundingSphere);
    return true;
  }

  /**
   * Carbon EveCurveLineSet::GetPerObjectData (cpp:106-125): the same standard
   * pair as EveLineSet, each with a transposed WorldMat.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Allocates the per-object data.
   * @returns {Tr2PerObjectDataStandard} The vertex and pixel records with the world matrix.
   */
  GetPerObjectData(accumulator)
  {
    const data = Tr2PerObjectDataStandard.alloc(accumulator, "EvePerObjectVSData", "EvePerObjectPSData");

    data.vs.SetAndTranspose("WorldMat", this.worldTransform);
    data.ps.SetAndTranspose("WorldMat", this.worldTransform);

    return data;
  }

  /**
   * Carbon always reports the high LOD for this UI renderable.
   *
   * @implemented
   * @carbon
   * @returns {number} Always TR2_LOD_HIGH.
   */
  GetLODLevel()
  {
    return Tr2Lod.TR2_LOD_HIGH;
  }

  /**
   * Carbon provides no model-center update for this object.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position The position; left untouched.
   * @param {number} _time The time; unused.
   */
  UpdateModelCenterWorldPosition(_position, _time)
  {
  }

  /**
   * Carbon provides no model-center result for this object.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position The output position; left untouched.
   */
  GetModelCenterWorldPosition(_position)
  {
  }

  /**
   * Carbon provides no local box for this object.
   *
   * @implemented
   * @carbon
   * @param {vec3} _minBounds The output minimum corner; left untouched.
   * @param {vec3} _maxBounds The output maximum corner; left untouched.
   * @returns {boolean} Always false.
   */
  GetLocalBoundingBox(_minBounds, _maxBounds)
  {
    return false;
  }

  /**
   * Carbon's IEveTransform implementation deliberately returns identity.
   *
   * @implemented
   * @carbon
   * @param {mat4} out Receives the identity matrix.
   * @returns {mat4} `out`.
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.identity(out);
  }

  /** Carbon's `Tr2Lod` (Resources/Tr2LodResource.h:7). */
  static Tr2Lod = Tr2Lod;


  /**
   * Writes the object's world velocity; a static object writes zero.
   *
   * @implemented
   * @param {Float32Array} velocity Receives the velocity.
   * @carbon
   * @returns {void}
   * @delegates IEveSpaceObject2#GetWorldVelocity
   */
  GetWorldVelocity(velocity)
  {
    return IEveSpaceObject2.prototype.GetWorldVelocity.call(this, velocity);
  }

  /**
   * Registers this object and its attachments with the quad renderer.
   *
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#RegisterWithQuadRenderer
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
    return IEveSpaceObject2.prototype.RegisterWithQuadRenderer.call(this, _quadRenderer);
  }

  /**
   * Adds this object's quads for the frame; Carbon calls this in parallel.
   *
   * @param {object} _frustum The frame's frustum.
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#AddQuadsToQuadRenderer
   */
  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
    return IEveSpaceObject2.prototype.AddQuadsToQuadRenderer.call(this, _frustum, _quadRenderer);
  }

  /**
   * Fills the per-object VS and PS constant structs.
   *
   * @param {object} _vsData Receives EveSpaceObjectVSData.
   * @param {object} _psData Receives EveSpaceObjectPSData.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetPerObjectStructs
   */
  GetPerObjectStructs(_vsData, _psData)
  {
    return IEveSpaceObject2.prototype.GetPerObjectStructs.call(this, _vsData, _psData);
  }

  /**
   * Whether picking may hit this object.
   *
   * @implemented
   * @returns {boolean} True unless the object opts out.
   * @carbon
   * @delegates IEveSpaceObject2#IsPickable
   */
  IsPickable()
  {
    return IEveSpaceObject2.prototype.IsPickable.call(this);
  }

  /**
   * Whether this object occludes audio.
   *
   * @implemented
   * @returns {boolean} False unless the object opts in.
   * @carbon
   * @delegates IEveSpaceObject2#IsAudioOccluder
   */
  IsAudioOccluder()
  {
    return IEveSpaceObject2.prototype.IsAudioOccluder.call(this);
  }

  /**
   * Sets one named variable on the object's procedural containers.
   *
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#SetProceduralContainerVariable
   */
  SetProceduralContainerVariable(_name, _value)
  {
    return IEveSpaceObject2.prototype.SetProceduralContainerVariable.call(this, _name, _value);
  }

  /**
   * Fills the ParentData record passed down to children.
   *
   * @param {object} _parentData Receives the record.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetParentData
   */
  GetParentData(_parentData)
  {
    return IEveSpaceObject2.prototype.GetParentData.call(this, _parentData);
  }

  /**
   * Invalidates merged locator state after a structural change.
   *
   * @param {number} _reason A LocatorInvalidationReason.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#InvalidateMergedLocators
   */
  InvalidateMergedLocators(_reason)
  {
    return IEveSpaceObject2.prototype.InvalidateMergedLocators.call(this, _reason);
  }
}
