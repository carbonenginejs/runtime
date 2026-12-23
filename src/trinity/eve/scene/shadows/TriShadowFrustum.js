import { meta } from "#schema";
// Source: trinity/trinity/Eve/IEveShadowCaster.h
import { TriFrustum } from "../../../core/view/TriFrustum.js";
import { IEveShadowFrustum } from "./IEveShadowFrustum.js";

/**
 * Adapts a perspective frustum for CPU culling in one shadow pass. The constructor copies the supplied
 * frustum into the adapter's own TriFrustum (IEveShadowCaster.h:107-135).
 *
 * @carbon
 */
@meta.define({
  name: "TriShadowFrustum",
  inherit: [ IEveShadowFrustum ]
})
export class TriShadowFrustum extends IEveShadowFrustum
{

  /**
   * m_shadow (TriFrustum), by value.
   *
   * @carbon
   */
  shadow = new TriFrustum();

  /**
   * Carbon's only constructor (h:112-115): copies the shadow frustum. Carbon
   * has no default constructor; the JavaScript one leaves the frustum at
   * TriFrustum's defaults.
   * @param {TriFrustum} shadow
   * @returns {TriShadowFrustum}
   * @carbon
   */
  static create__Shadow(shadow)
  {
    const frustum = new TriShadowFrustum();
    frustum.shadow.Copy(shadow);
    return frustum;
  }

  /**
   * Carbon TriShadowFrustum::IsVisible (h:116-121) - the shadow frustum's own
   * sphere test; Carbon leaves camera-based culling as a TODO ("do something
   * smart to cull the shadowcasting sphere using the camera frustum").
   *
   * @implemented
   * @param {Object} _camera - TriFrustum duck (unused, Carbon parity)
   * @param {Float32Array} boundingSphere - packed (x, y, z, radius)
   * @returns {boolean}
   * @carbon
   */
  IsVisible(_camera, boundingSphere)
  {
    return this.shadow.IsSphereVisible(boundingSphere);
  }

  /**
   * Carbon TriShadowFrustum::GetSizeInShadow (h:122-125).
   *
   * @implemented
   * @param {Float32Array} boundingSphere - packed (x, y, z, radius)
   * @returns {number}
   * @carbon
   */
  GetSizeInShadow(boundingSphere)
  {
    return this.shadow.GetPixelSizeAccross(boundingSphere);
  }

  /**
   * Carbon TriShadowFrustum::GetEyePos (h:126-129) - the shadow frustum's
   * m_viewPos.
   *
   * @implemented
   * @returns {Float32Array}
   * @carbon
   */
  GetEyePos()
  {
    return this.shadow.viewPos;
  }

  /**
   * Carbon TriShadowFrustum::SphereTest (h:131-134) - delegates to the shadow
   * frustum's six-plane classification (camera unused, Carbon parity).
   *
   * @implemented
   * @param {Object} _camera - TriFrustum duck (unused)
   * @param {Object|Float32Array} sphere - { center, radius } or packed vec4
   * @returns {number} TriFrustumTestResult
   * @carbon
   */
  SphereTest(_camera, sphere)
  {
    return this.shadow.SphereTest(sphere);
  }


}
