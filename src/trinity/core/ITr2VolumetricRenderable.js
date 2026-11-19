// Source: trinity/trinity/ITr2VolumetricRenderable.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2_Blue.cpp:7 (BLUE_DEFINE_INTERFACE)
import { exposure as be } from "#be";
//
// Carbon also registers this as the "VolumetricRenderable" component type
// (ITr2VolumetricRenderable.h:55, REGISTER_COMPONENT_TYPE); the component
// registry is a separate mechanism and is not declared here.
//
// The nested SceneInformation (h:26-36) and ShadowInfo (h:38-43) structs are
// not ported as classes here: callers pass plain records carrying their
// fields (EveChildCloud2.SetSceneInformation, EveSpaceScene).
import { IRoot } from "#exposure/IRoot";


/**
 * Carbon ITr2VolumetricRenderable (ITr2VolumetricRenderable.h:22-53): an
 * object the volumetrics renderer sorts, batches, lights and shadows.
 */
@be.interface({
  name: "ITr2VolumetricRenderable",
  inherit: [ IRoot ]
})
export class ITr2VolumetricRenderable extends IRoot
{

  /**
   * Carbon's pure virtual `float GetSortValue( const TriFrustum& frustum )`
   * (h:45).
   *
   * Named GetSortValue__Frustum (rule 11): every implementer also takes
   * ITr2Renderable, whose GetSortValue has a different parameter, and the
   * two meet on one JavaScript class.
   *
   * @abstract
   * @param {TriFrustum} _frustum The view frustum.
   * @returns {number} The sort value.
   * @carbon
   */
  @be.abstract
  GetSortValue__Frustum(_frustum)
  {
  }

  /**
   * Carbon's pure virtual `void GetVolumetricBatches( const TriFrustum&
   * frustum, ITriRenderBatchAccumulator* batches )` (h:46).
   *
   * @abstract
   * @param {TriFrustum} _frustum The view frustum.
   * @param {ITriRenderBatchAccumulator} _batches Receives the batches.
   * @carbon
   */
  @be.abstract
  GetVolumetricBatches(_frustum, _batches)
  {
  }

  /**
   * Carbon's pure virtual `bool UpdateVolumetricLightmap( Tr2RenderContext&
   * renderContext )` (h:47).
   *
   * @abstract
   * @param {Tr2RenderContext} _renderContext The render context.
   * @returns {boolean} Whether the lightmap is up to date.
   * @carbon
   */
  @be.abstract
  UpdateVolumetricLightmap(_renderContext)
  {
  }

  /**
   * Carbon's pure virtual `void SetSceneInformation( const SceneInformation&
   * sceneInformation )` (h:48).
   *
   * @abstract
   * @param {object} _sceneInformation A SceneInformation record (h:26-36).
   * @carbon
   */
  @be.abstract
  SetSceneInformation(_sceneInformation)
  {
  }

  /**
   * Carbon's pure virtual `void GetVolumetricShadowBatches(
   * ITriRenderBatchAccumulator* batches )` (h:49).
   *
   * @abstract
   * @param {ITriRenderBatchAccumulator} _batches Receives the batches.
   * @carbon
   */
  @be.abstract
  GetVolumetricShadowBatches(_batches)
  {
  }

  /**
   * Carbon's pure virtual `void GetVolumetricShadowInfo( ShadowInfo&
   * shadowInfo, Vector3 sunDir )` (h:50).
   *
   * @abstract
   * @param {object} _shadowInfo The ShadowInfo record (h:38-43) to fill.
   * @param {vec3} _sunDir The sun direction.
   * @carbon
   */
  @be.abstract
  GetVolumetricShadowInfo(_shadowInfo, _sunDir)
  {
  }

  /**
   * Carbon's pure virtual `bool PrepareCloudShadowMap( Tr2RenderContext&
   * renderContext )` (h:51).
   *
   * @abstract
   * @param {Tr2RenderContext} _renderContext The render context.
   * @returns {boolean} Whether the shadow map is ready.
   * @carbon
   */
  @be.abstract
  PrepareCloudShadowMap(_renderContext)
  {
  }

  /**
   * Carbon's pure virtual `void SetCloudShadowMapHandle()` (h:52).
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  SetCloudShadowMapHandle()
  {
  }
}
