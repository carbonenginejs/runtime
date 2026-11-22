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

  /** Creates the default line and picking effects. */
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
   */

  UpdateSyncronous(_updateContext)
  {
  }

  /**
   * Carbon performs no asynchronous work for this leaf.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Carbon's IEveTransform update is intentionally empty.
   *
   * @implemented
   * @carbon
   */

  Update__UpdateContext(updateContext)
  {

  }

  /**
   * Carbon's Update( const EveUpdateContext& ) under its bare name (rule 11).
   *
   * @implemented
   * @carbon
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
    const scaleX = Math.hypot(this.worldTransform[0], this.worldTransform[1], this.worldTransform[2]);
    const scaleY = Math.hypot(this.worldTransform[4], this.worldTransform[5], this.worldTransform[6]);
    const scaleZ = Math.hypot(this.worldTransform[8], this.worldTransform[9], this.worldTransform[10]);
    WORLD_SPHERE[3] *= Math.max(scaleX, scaleY, scaleZ);
    this.isVisible = updateContext.GetFrustum().IsSphereVisible(WORLD_SPHERE);
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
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
   */

  UpdateModelCenterWorldPosition(_position, _time)
  {
  }

  /**
   * Carbon provides no model-center result for this object.
   *
   * @implemented
   * @carbon
   */

  GetModelCenterWorldPosition(_position)
  {
  }

  /**
   * Carbon provides no local box for this object.
   *
   * @implemented
   * @carbon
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
   */

  GetLocalToWorldTransform(out)
  {
    return mat4.identity(out);
  }

  static Tr2Lod = Tr2Lod;

}
