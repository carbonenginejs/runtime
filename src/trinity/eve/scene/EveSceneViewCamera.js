// Source: trinity/trinity/Eve/EveSceneView.h:12-27 + EveSceneView.cpp:8-26
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { TriFrustum } from "../../core/view/TriFrustum.js";
import { TextureSize2D } from "../../core/Tr2GpuResourcePool/TextureSize2D.js";

/** create__Camera's default jitter, Carbon's IdentityMatrix() (h:25). */
const IDENTITY = mat4.create();

/** Derive's `projection * jitterMatrix`. */
const JITTERED_PROJECTION_SCRATCH = mat4.create();

/** Derive's `Inverse( view )`. */
const INVERSE_VIEW_SCRATCH = mat4.create();

/** Derive's camera position, the inverse view's translation. */
const POSITION_SCRATCH = vec3.create();

/** Derive's CTriViewport of the render size (EveSceneView.cpp:21-23); DeriveFrustum reads its width. */
const VIEWPORT_SCRATCH = { x: 0, y: 0, width: 0, height: 0 };

/**
 * Where a view looks from: its view, projection, jitter, render size, mip bias and upscaling amount, and the frustum
 * derived from them. The frustum comes from the render size, never from the bound viewport.
 *
 * Carbon: EveSceneView::Camera (trinity/trinity/Eve/EveSceneView.h:12-27)
 */
@meta.define({ name: "EveSceneView::Camera", carbon: "EveSceneView::Camera" })
export class EveSceneViewCamera
{

  /** view (Matrix) (h:16). @carbon */
  @type.mat4
  view = mat4.create();

  /** projection (Matrix) (h:17): the unjittered projection. @carbon */
  @type.mat4
  projection = mat4.create();

  /** jitterMatrix (Matrix) (h:18). @carbon */
  @type.mat4
  jitterMatrix = mat4.create();

  /** renderSize (TextureSize2D) (h:19): the size the view renders at; TextureSize2D is not a registered class. @carbon */
  @type.unknown
  renderSize = new TextureSize2D();

  /** mipLodBias (float) (h:20), 0 by default. @carbon */
  @type.float32
  mipLodBias = 0;

  /** upscalingAmount (float) (h:21), 1 by default. @carbon */
  @type.float32
  upscalingAmount = 1;

  /** frustum (TriFrustum) (h:23): derived from the view, the jittered projection and renderSize. @carbon */
  @type.object.embed("TriFrustum")
  frustum = new TriFrustum();

  /**
   * An empty camera, for Derive to write.
   *
   * @adapted Carbon has no empty camera and builds a new one each frame (h:12-13); ours rewrites one camera in place
   *   through Derive, so per-frame paths allocate nothing
   */
  constructor()
  {
  }

  /**
   * Carbon's constructor, Camera( view, projection, renderSize, jitterMatrix, mipLodBias, upscalingAmount )
   * (EveSceneView.cpp:8-26).
   *
   * @param {mat4} view The view transform.
   * @param {mat4} projection The unjittered projection.
   * @param {TextureSize2D} renderSize The size the view renders at.
   * @param {mat4} [jitterMatrix] The sub-pixel offset, identity by default.
   * @param {number} [mipLodBias=0] The texture mip bias.
   * @param {number} [upscalingAmount=1] The upscaler's ratio.
   * @returns {EveSceneViewCamera} A new camera with its frustum derived.
   * @carbon
   */
  static create__Camera(view, projection, renderSize, jitterMatrix = IDENTITY, mipLodBias = 0, upscalingAmount = 1)
  {
    return new EveSceneViewCamera().Derive(view, projection, renderSize, jitterMatrix, mipLodBias, upscalingAmount);
  }

  /**
   * Writes the camera's fields and derives its frustum from the view, `projection * jitterMatrix` and a viewport of
   * renderSize (EveSceneView.cpp:8-26).
   *
   * @adapted Carbon has no empty camera and builds a new one each frame (h:12-13); ours rewrites one camera in place
   *   through Derive, so per-frame paths allocate nothing
   * @param {mat4} view The view transform.
   * @param {mat4} projection The unjittered projection.
   * @param {TextureSize2D} renderSize The size the view renders at.
   * @param {mat4} jitterMatrix The sub-pixel offset.
   * @param {number} mipLodBias The texture mip bias.
   * @param {number} upscalingAmount The upscaler's ratio.
   * @returns {EveSceneViewCamera} This camera.
   */
  Derive(view, projection, renderSize, jitterMatrix, mipLodBias, upscalingAmount)
  {
    mat4.copy(this.view, view);
    mat4.copy(this.projection, projection);
    mat4.copy(this.jitterMatrix, jitterMatrix);
    this.renderSize.width = renderSize.width;
    this.renderSize.height = renderSize.height;
    this.mipLodBias = mipLodBias;
    this.upscalingAmount = upscalingAmount;

    // Carbon (row-vector): projection * jitterMatrix, projection first, so gl-matrix swaps the operands.
    mat4.multiply(JITTERED_PROJECTION_SCRATCH, jitterMatrix, projection);
    mat4.invert(INVERSE_VIEW_SCRATCH, view);
    POSITION_SCRATCH[0] = INVERSE_VIEW_SCRATCH[12];
    POSITION_SCRATCH[1] = INVERSE_VIEW_SCRATCH[13];
    POSITION_SCRATCH[2] = INVERSE_VIEW_SCRATCH[14];

    VIEWPORT_SCRATCH.width = renderSize.width;
    VIEWPORT_SCRATCH.height = renderSize.height;

    this.frustum.DeriveFrustum(this.view, POSITION_SCRATCH, JITTERED_PROJECTION_SCRATCH, VIEWPORT_SCRATCH);

    return this;
  }
}
