import { meta } from "#schema";
// Source: trinity/trinity/Eve/IEveShadowCaster.h
import { vec3 } from "#math/vec3";
import { TriFrustumOrtho } from "../../../core/view/TriFrustumOrtho.js";
import { PlaneDotCoord, PlaneDotNormal } from "../../../core/view/TriFrustum.js";
import { TriFrustumTestResult } from "../../../generated/trinityCore/enums.js";
import { IEveShadowFrustum } from "./IEveShadowFrustum.js";

/**
 * Adapts an orthographic frustum for CPU culling in a cascaded shadow pass. The camera argument is a
 * TriFrustum. The adapter owns a TriFrustumOrtho and copies in the shadow frustum (IEveShadowCaster.h:28-105).
 *
 * @carbon
 */
@meta.define({
  name: "TriShadowOrthoFrustum",
  inherit: [ IEveShadowFrustum ]
})
export class TriShadowOrthoFrustum extends IEveShadowFrustum
{

  /**
   * m_shadow (TriFrustumOrtho), by value.
   *
   * @carbon
   */
  shadow = new TriFrustumOrtho();

  /**
   * m_shadowMapSize (uint32_t)
   *
   * @carbon
   */
  shadowMapSize = 0;

  /**
   * m_sunDir (Vector3)
   *
   * @carbon
   */
  sunDir = vec3.create();

  /**
   * Carbon's argument constructor (h:42-47): copies the ortho frustum and the
   * sun direction. The JavaScript constructor is Carbon's default one
   * (h:35-40), whose values are the field initializers.
   * @param {TriFrustumOrtho} shadow
   * @param {number} shadowMapSize
   * @param {Float32Array} sunDir
   * @param {TriShadowOrthoFrustum} [frustum] Receives the values, as Carbon's assignment from a temporary does; a new one when omitted.
   * @returns {TriShadowOrthoFrustum}
   * @carbon
   */
  static create__AllFields(shadow, shadowMapSize, sunDir, frustum = new TriShadowOrthoFrustum())
  {
    frustum.shadow.Copy(shadow);
    frustum.shadowMapSize = shadowMapSize >>> 0;
    vec3.copy(frustum.sunDir, sunDir);
    return frustum;
  }

  /**
   * Carbon TriShadowOrthoFrustum::IsVisible (h:48-69): the sphere must be
   * visible in the ortho shadow frustum (far plane ignored), and for every
   * camera plane facing away from the sun (DotNormal(plane, sunDir) < 0) the
   * sphere must not be entirely behind that plane. (Carbon's unused local
   * `val` on the negated center is dead code and is omitted.)
   *
   * @implemented
   * @param {Object} camera - TriFrustum duck ({ planes })
   * @param {Float32Array} boundingSphere - packed (x, y, z, radius)
   * @returns {boolean}
   * @carbon
   */
  IsVisible(camera, boundingSphere)
  {
    const sphereIsVisible = this.shadow.IsSphereVisibleIgnoreFarPlane(boundingSphere, boundingSphere[3]);
    if (sphereIsVisible)
    {
      const planes = camera.planes;
      for (let j = 0; j < 6; ++j)
      {
        // first check if sun direction is perpendicular of the plane
        const d = PlaneDotNormal(planes[j], this.sunDir);
        // if it's not perpendicular then check if the object is "behind" the plane
        if (d < 0)
        {
          if (PlaneDotCoord(planes[j], boundingSphere) < -boundingSphere[3])
          {
            return false;
          }
        }
      }
    }
    return sphereIsVisible;
  }

  /**
   * Carbon TriShadowOrthoFrustum::GetSizeInShadow (h:70-73) - shadow-map pixel
   * coverage via TriFrustumOrtho.GetPixelSize.
   *
   * @implemented
   * @param {Float32Array} boundingSphere - packed (x, y, z, radius)
   * @returns {number}
   * @carbon
   */
  GetSizeInShadow(boundingSphere)
  {
    return this.shadow.GetPixelSize(boundingSphere, this.shadowMapSize);
  }

  /**
   * Carbon TriShadowOrthoFrustum::GetEyePos (h:74-77).
   *
   * @implemented
   * @returns {Float32Array}
   * @carbon
   */
  GetEyePos()
  {
    return this.shadow.GetEyePos();
  }

  /**
   * Carbon TriShadowOrthoFrustum::SphereTest (h:79-104): the ortho
   * classification (far plane ignored), demoted per sun-facing camera plane -
   * Outside when fully behind one, Intersect when straddling one.
   *
   * @adapted Carbon takes a CcpMath::Sphere; the port accepts that as { center, radius } or a packed vec4.
   * @param {Object} camera - TriFrustum duck ({ planes })
   * @param {Object|Float32Array} sphere - { center, radius } or packed vec4
   * @returns {number} TriFrustumTestResult
   * @carbon
   */
  SphereTest(camera, sphere)
  {
    let orthoResult = this.shadow.SphereTestIgnoreFarPlane(sphere);
    if (orthoResult !== TriFrustumTestResult.Outside)
    {
      const packed = typeof sphere.length === "number" && sphere.length >= 4;
      const center = packed ? sphere : sphere.center;
      const radius = packed ? sphere[3] : sphere.radius;
      const planes = camera.planes;
      for (let j = 0; j < 6; ++j)
      {
        // first check if sun direction is perpendicular of the plane
        const d = PlaneDotNormal(planes[j], this.sunDir);
        // if it's not perpendicular then check if the object is "behind" the plane
        if (d < 0)
        {
          const val = PlaneDotCoord(planes[j], center);
          if (val < -radius)
          {
            return TriFrustumTestResult.Outside;
          }
          if (val < radius)
          {
            orthoResult = TriFrustumTestResult.Intersect;
          }
        }
      }
    }
    return orthoResult;
  }


}
