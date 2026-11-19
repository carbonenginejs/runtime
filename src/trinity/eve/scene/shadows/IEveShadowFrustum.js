import { meta } from "#schema";
// Source: trinity/trinity/Eve/IEveShadowCaster.h


/**
 * Carbon IEveShadowFrustum (IEveShadowCaster.h:15-26): the cull view of one
 * shadow pass, implemented by TriShadowOrthoFrustum and TriShadowFrustum.
 *
 * @carbon
 */
@meta.define("IEveShadowFrustum")
export class IEveShadowFrustum
{

  /**
   * Carbon's `bool IsVisible( const TriFrustum& camera, const Vector4& boundingSphere ) const`.
   *
   * @abstract
   * @param {TriFrustum} _camera
   * @param {vec4} _boundingSphere
   * @returns {boolean}
   * @carbon
   */
  @meta.abstract
  IsVisible(_camera, _boundingSphere)
  {
  }

  /**
   * Carbon's `float GetSizeInShadow( const Vector4& boundingSphere ) const`.
   *
   * @abstract
   * @param {vec4} _boundingSphere
   * @returns {number}
   * @carbon
   */
  @meta.abstract
  GetSizeInShadow(_boundingSphere)
  {
  }

  /**
   * Carbon's `const Vector3& GetEyePos() const`.
   *
   * @abstract
   * @returns {vec3}
   * @carbon
   */
  @meta.abstract
  GetEyePos()
  {
  }

  /**
   * Carbon's `TriFrustumTestResult SphereTest( const TriFrustum& camera, const CcpMath::Sphere& sphere ) const`.
   *
   * @abstract
   * @param {TriFrustum} _camera
   * @param {sph3} _sphere
   * @returns {number} A TriFrustumTestResult value.
   * @carbon
   */
  @meta.abstract
  SphereTest(_camera, _sphere)
  {
  }

}
