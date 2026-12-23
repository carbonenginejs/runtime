import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/IEveShadowCaster.h:140-160
//
// The contract every shadow caster answers to, registered as the "ShadowCaster"
// component type. Carbon makes three methods PURE VIRTUAL (the shadow-frustum
// IsCastingShadow, GetShadowBatches, GetShadowPerObjectData) and gives the rest
// defaulted bodies: the position/radius IsCastingShadow answers false, the two
// raytracing hooks do nothing and IsShadowCastingDirty answers false. A caster's
// bag lists it in `inherit`, whose define copies only what the caster does not define.

import { meta } from "#schema";
import { isVector3 } from "#utils/is";
import { exposure as be } from "#be";


/** Contract for an object that can cast cascaded or point-light shadows. */
export class IEveShadowCaster extends IRoot
{

  /**
   * Carbon's bare IsCastingShadow, for literal ports: routes on the second
   * argument, a Vector3 position selecting IsCastingShadow__PositionRadius and
   * anything else the shadow-frustum form IsCastingShadow__ShadowFrustum
   * (h:144-145). Engine code calls the specific names; this inspects its
   * argument only because JavaScript cannot overload.
   *
   * @adapted JavaScript cannot overload: dispatches on the second argument to the two named forms.
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {*} second A shadow frustum, or a Vector3 position for the position and radius form.
   * @param {*} third The render reason for the shadow-frustum form, or the radius for the position form.
   * @param {*} fourth The size-in-shadow out value for the shadow-frustum form, or the render reason for the position form.
   * @returns {boolean}
   * @carbon
   */
  IsCastingShadow(cameraFrustum, second, third, fourth)
  {
    return isVector3(second)
      ? this.IsCastingShadow__PositionRadius(cameraFrustum, second, third, fourth)
      : this.IsCastingShadow__ShadowFrustum(cameraFrustum, second, third, fourth);
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, shadowFrustum, renderReason,
   * sizeInShadow ) (h:144), used for the cascaded shadow map. Pure virtual.
   *
   * @abstract
   * @param {TriFrustum} _cameraFrustum The camera frustum.
   * @param {IEveShadowFrustum} _shadowFrustum The shadow frustum to test against.
   * @param {number} _renderReason A Tr2RenderReason value.
   * @param {Array<number>|null} _sizeInShadow Receives the object's pixel size in the shadow map, Carbon's float& out-parameter.
   * @returns {boolean}
   * @carbon
   */
  IsCastingShadow__ShadowFrustum(_cameraFrustum, _shadowFrustum, _renderReason, _sizeInShadow)
  {
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, position, radius, renderReason )
   * (h:145): false unless a caster overrides it.
   *
   * @implemented
   * @param {TriFrustum} _cameraFrustum The camera frustum.
   * @param {vec3} _position The sphere centre.
   * @param {number} _radius The sphere radius.
   * @param {number} _renderReason A Tr2RenderReason value.
   * @returns {boolean}
   * @carbon
   */
  IsCastingShadow__PositionRadius(_cameraFrustum, _position, _radius, _renderReason)
  {
    return false;
  }

  /**
   * Carbon's GetShadowBatches (h:149). Pure virtual.
   *
   * @abstract
   * @carbon
   * @param {ITriRenderBatchAccumulator} _batches The accumulator that receives the shadow batches.
   * @param {Tr2PerObjectData} _perObjectData The per-object data for the batches.
   * @param {number} _shadowPixelSize The object's pixel size in the shadow map.
   */
  GetShadowBatches(_batches, _perObjectData, _shadowPixelSize)
  {
  }

  /**
   * Carbon's GetShadowPerObjectData (h:150). Pure virtual.
   *
   * @abstract
   * @carbon
   * @param {ITriRenderBatchAccumulator} _accumulator The accumulator the per-object data is allocated for.
   */
  GetShadowPerObjectData(_accumulator)
  {
  }

  /**
   * Carbon's PushRtGeometry (h:152): raytraced shadows; empty by default.
   *
   * @implemented
   * @carbon
   * @param {Tr2RaytracingManager} _raytracingManager The manager that receives the raytracing geometry.
   */
  PushRtGeometry(_raytracingManager)
  {
  }

  /**
   * Carbon's MarkRtDirty (h:155): empty by default.
   *
   * @implemented
   * @carbon
   */
  MarkRtDirty()
  {
  }

  /**
   * Carbon's IsShadowCastingDirty (h:158): false by default.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  IsShadowCastingDirty()
  {
    return false;
  }
}


meta.decorateMethod(IEveShadowCaster, "IsCastingShadow__ShadowFrustum", meta.abstract);
meta.decorateMethod(IEveShadowCaster, "GetShadowBatches", meta.abstract);
meta.decorateMethod(IEveShadowCaster, "GetShadowPerObjectData", meta.abstract);
be.interface({
  name: "IEveShadowCaster",
  inherit: [ IRoot ]
})(IEveShadowCaster);
