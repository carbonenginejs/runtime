// Source: trinity/trinity/Eve/EveSceneView.h:31-59 + EveSceneView.cpp:28-62
import { meta, type } from "#schema";
import { CullMode } from "#consts/render-context";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";

/**
 * What the scene renders for a view: the render reason and cull mode, which kinds of content it gathers, whether it
 * feeds the next frame, and its lights in the light manager. Every factory sets every field.
 *
 * Carbon: EveSceneView::ViewInfo (trinity/trinity/Eve/EveSceneView.h:31-59)
 */
@meta.define({ name: "EveSceneView::ViewInfo", carbon: "EveSceneView::ViewInfo" })
export class EveSceneViewInfo
{

  /** reason (Tr2RenderReason) (h:34): passed on to GetBatches, so renderables can filter themselves. @carbon */
  @type.uint32
  reason = Tr2RenderReason.TR2RENDERREASON_NORMAL;

  /** cullMode (Tr2RenderContextEnum::CullMode) (h:35). @carbon */
  @type.uint32
  cullMode = CullMode.CULLMODE_CW;

  /** distortion (h:36). @carbon */
  @type.boolean
  distortion = false;

  /** sceneObjects (h:39): gather the scene's objects, camera attachments, static particles and impostors. @carbon */
  @type.boolean
  sceneObjects = false;

  /** temporal (h:42): the view feeds the next frame's history, temporal volumetrics and lens-flare queries. @carbon */
  @type.boolean
  temporal = false;

  /** subsurfaceScattering (h:43). @carbon */
  @type.boolean
  subsurfaceScattering = false;

  /** gpuParticles (h:44). @carbon */
  @type.boolean
  gpuParticles = false;

  /** lensflares (h:45). @carbon */
  @type.boolean
  lensflares = false;

  /**
   * lightView (Tr2LightManager::View*) (h:48): the view's lights, set by the render driver once the light manager has
   * the frame's views; without it the view has no dynamic lights. A Tr2LightManagerView, not a registered class.
   * @carbon
   */
  @type.unknown
  lightView = null;

  /**
   * Whether the view renders as a reflection probe sees it: damped reflection intensity, the reflection background and
   * the reflection shadow map.
   *
   * Carbon: EveSceneView::ViewInfo::IsReflection (EveSceneView.h:52-55)
   *
   * @returns {boolean} True when the reason is TR2RENDERREASON_REFLECTION.
   * @implemented
   * @carbon
   */
  IsReflection()
  {
    return this.reason === Tr2RenderReason.TR2RENDERREASON_REFLECTION;
  }

  /**
   * The main view: normal reason, clockwise culling, every kind of content, temporal, and distortion as asked.
   *
   * Carbon: EveSceneView::ViewInfo::Main (EveSceneView.cpp:28-42)
   *
   * @param {boolean} distortion Whether the view renders distortion.
   * @returns {EveSceneViewInfo} The view.
   * @implemented
   * @carbon
   */
  static main(distortion)
  {
    const view = new EveSceneViewInfo();
    view.reason = Tr2RenderReason.TR2RENDERREASON_NORMAL;
    view.cullMode = CullMode.CULLMODE_CW;
    view.distortion = distortion;
    view.sceneObjects = true;
    view.temporal = true;
    view.subsurfaceScattering = true;
    view.gpuParticles = true;
    view.lensflares = true;
    // Set by the render driver when it gives the view its lights.
    view.lightView = null;
    return view;
  }

  /**
   * A reflection probe face: reflection reason, no cull override (faces render into a left-handed cube map, so the
   * caller inverts the cull mode), only the registry's reflectable renderables, not temporal, and lens flares as asked.
   *
   * Carbon: EveSceneView::ViewInfo::ReflectionFace (EveSceneView.cpp:44-62)
   *
   * @param {boolean} lensflares Whether the face renders lens flares.
   * @returns {EveSceneViewInfo} The view.
   * @implemented
   * @carbon
   */
  static reflectionFace(lensflares)
  {
    const view = new EveSceneViewInfo();
    view.reason = Tr2RenderReason.TR2RENDERREASON_REFLECTION;
    view.cullMode = CullMode.CULLMODE_NONE;
    view.distortion = false;
    view.sceneObjects = false;
    // Faces must not disturb the main view's history.
    view.temporal = false;
    view.subsurfaceScattering = false;
    view.gpuParticles = false;
    view.lensflares = lensflares;
    // Set by the render driver when it gives the view its lights.
    view.lightView = null;
    return view;
  }
}
