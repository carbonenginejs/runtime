import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/TriProjection.h
// Source: trinity/trinity/TriProjection.cpp
// Source: trinity/trinity/TriProjection_Blue.cpp
import { mat4 } from "#math/mat4";
import { type } from "#schema";
import { Tr2Renderer } from "../Tr2Renderer.js";

/** SetProjection__RenderContext's viewport adjustment, rebuilt on each call. */
const VIEWPORT_ADJUSTMENT = mat4.create();


/**
 * The camera projection: the selected projection mode with its parameters, plus
 * the 4x4 matrix built from them.
 * TriProjection_Blue.cpp:15-48 supplies the explicit member order below.
 * Its read-only transform property builds the matrix on each read, as Carbon's GetTransform does.
 */
@be.define({
  name: "TriProjection",
  // TriProjection.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [be.METHOD, "PerspectiveFov", be.WRAP],
    [be.METHOD, "PerspectiveOffCenter", be.WRAP],
    [be.METHOD, "PerspectiveOrthographic", be.WRAP],
    [be.METHOD, "GetProjectionType", be.WRAP],
    [be.METHOD, "CustomProjection", be.WRAP],
    [be.PROP_RO, "transform"]
  ]
})
export class TriProjection extends IRoot
{
  static FOV = 1;

  static OFF_CENTER = 2;

  static ORTHO = 3;

  static CUSTOM = 4;

  /** @carbon */
  @type.int8
  projectionType = 0;

  /** @carbon */
  @type.float32
  fov = 0;

  /** @carbon */
  @type.float32
  aspect = 0;

  /** @carbon */
  @type.float32
  left = 0;

  /** @carbon */
  @type.float32
  right = 0;

  /** @carbon */
  @type.float32
  bottom = 0;

  /** @carbon */
  @type.float32
  top = 0;

  /** @carbon */
  @type.float32
  zn = 0;

  /** @carbon */
  @type.float32
  zf = 0;

  /** @carbon */
  @type.mat4
  customTransform = mat4.create();

  /**
   * transform (MAP_PROPERTY_READONLY): Carbon's property over GetTransform (TriProjection_Blue.cpp:48), a new
   * matrix on each read.
   *
   * @returns {mat4} A new matrix holding what `GetTransform` writes.
   * @implemented
   */
  @type.mat4
  get transform()
  {
    return this.GetTransform(mat4.create()); // alloc: Carbon returns the matrix by value
  }

  /**
   * Selects the field-of-view perspective mode, storing fov (in radians), aspect
   * and the near/far planes.
   *
   * @param {number} fov The vertical field of view in radians.
   * @param {number} aspect Width over height.
   * @param {number} zn The near plane distance.
   * @param {number} zf The far plane distance.
   * @implemented
   */
  PerspectiveFov(fov, aspect, zn, zf)
  {
    this.projectionType = TriProjection.FOV;
    this.fov = fov;
    this.aspect = aspect;
    this.zn = zn;
    this.zf = zf;
  }

  /**
   * Selects the off-centre perspective mode from explicit frustum edges measured
   * at the near plane.
   *
   * @param {number} left The left edge at the near plane.
   * @param {number} right The right edge at the near plane.
   * @param {number} bottom The bottom edge at the near plane.
   * @param {number} top The top edge at the near plane.
   * @param {number} zn The near plane distance.
   * @param {number} zf The far plane distance.
   * @implemented
   */
  PerspectiveOffCenter(left, right, bottom, top, zn, zf)
  {
    this.projectionType = TriProjection.OFF_CENTER;
    this.left = left;
    this.right = right;
    this.bottom = bottom;
    this.top = top;
    this.zn = zn;
    this.zf = zf;
  }

  /**
   * Selects the orthographic mode; width and height are stored in the left and
   * top slots and front/back in the near and far slots.
   *
   * @param {number} width The view width.
   * @param {number} height The view height.
   * @param {number} front The near plane distance.
   * @param {number} back The far plane distance.
   * @implemented
   */
  PerspectiveOrthographic(width, height, front, back)
  {
    this.projectionType = TriProjection.ORTHO;
    this.left = width;
    this.top = height;
    this.zn = front;
    this.zf = back;
  }

  /**
   * Adopts a caller-supplied matrix verbatim as the projection, copying it
   * rather than retaining the caller's buffer.
   *
   * @adapted Copies the supplied matrix into JavaScript-owned storage.
   * @param {mat4} value The projection matrix to copy.
   */
  CustomProjection(value)
  {
    this.projectionType = TriProjection.CUSTOM;
    mat4.copy(this.customTransform, value);
  }

  /**
   * Carbon SetProjection( renderContext ) (TriProjection.cpp:71-109): sets this
   * projection on the renderer, scaled and offset when the authored viewport
   * extends past the render target and was clipped to the device viewport.
   * Carbon's `_11 _22 _31 _32` are indices 0, 5, 8 and 9.
   *
   * @adapted our state manager has no viewport until a render target or a
   *   viewport is set, where Carbon's always has one; with none, the adjustment
   *   stays the identity.
   * @param {Tr2RenderContext} renderContext The context whose viewport is read.
   * @returns {void}
   * @carbon
   */
  SetProjection__RenderContext(renderContext)
  {
    const adjustment = mat4.identity(VIEWPORT_ADJUSTMENT);
    const esm = renderContext.GetEffectStateManager();
    const viewport = esm.GetViewport();
    const deviceViewport = esm.GetDeviceViewport();

    // In case we shrunk the viewport we need to scale and/or offset the
    // projection matrix.
    if (viewport && deviceViewport)
    {
      adjustment[0] = viewport.width / deviceViewport.width;
      adjustment[5] = viewport.height / deviceViewport.height;
      adjustment[8] = (viewport.width - deviceViewport.width) / deviceViewport.width;
      adjustment[9] = (viewport.height - deviceViewport.height) / deviceViewport.height;
      if (viewport.x < 0)
      {
        adjustment[8] *= -1;
      }

      if (viewport.y + viewport.height > Math.trunc(esm.renderTargetHeight))
      {
        adjustment[9] *= -1;
      }
    }

    switch (this.projectionType)
    {
      case TriProjection.FOV:
        Tr2Renderer.SetPerspectiveProjection__FovAspect(this.fov, this.zn, this.zf, this.aspect, adjustment);
        break;
      case TriProjection.OFF_CENTER:
        Tr2Renderer.SetPerspectiveProjection__LeftRightBottomTop(this.left, this.right, this.bottom, this.top, this.zn, this.zf, adjustment);
        break;
      case TriProjection.ORTHO:
        Tr2Renderer.SetOrthoProjection__WidthHeight(this.left, this.top, this.zn, this.zf, adjustment);
        break;
      case TriProjection.CUSTOM:
        Tr2Renderer.SetProjectionTransform(this.customTransform, adjustment);
        break;
    }
  }

  /**
   * Carbon SetProjection() (TriProjection.cpp:111-128): sets this projection
   * on the renderer with no viewport adjustment.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  SetProjection()
  {
    switch (this.projectionType)
    {
      case TriProjection.FOV:
        Tr2Renderer.SetPerspectiveProjection__FovAspect(this.fov, this.zn, this.zf, this.aspect);
        break;
      case TriProjection.OFF_CENTER:
        Tr2Renderer.SetPerspectiveProjection__LeftRightBottomTop(this.left, this.right, this.bottom, this.top, this.zn, this.zf);
        break;
      case TriProjection.ORTHO:
        Tr2Renderer.SetOrthoProjection__WidthHeight(this.left, this.top, this.zn, this.zf);
        break;
      case TriProjection.CUSTOM:
        Tr2Renderer.SetProjectionTransform(this.customTransform);
        break;
    }
  }

  /**
   * The active mode, one of the FOV, OFF_CENTER, ORTHO or CUSTOM constants.
   *
   * @returns {number} The projection type.
   * @implemented
   */
  GetProjectionType()
  {
    return this.projectionType;
  }

  /**
   * Carbon TriProjection::GetMatrixWithoutViewAdjustment (TriProjection.cpp:130-151): rebuilds the projection matrix
   * from the stored parameters, without any view-dependent adjustment. An unset projection type leaves `out`
   * untouched.
   *
   * @adapted
   * @param {mat4} out Caller-owned destination.
   * @returns {mat4} The destination matrix.
   * @carbon
   */
  GetMatrixWithoutViewAdjustment(out)
  {
    switch (this.projectionType)
    {
      case TriProjection.FOV:
        TriProjection._perspectiveFov(out, this.fov, this.aspect, this.zn, this.zf);
        break;
      case TriProjection.OFF_CENTER:
        TriProjection._perspectiveOffCenter(out, this.left, this.right, this.bottom, this.top, this.zn, this.zf);
        break;
      case TriProjection.ORTHO:
        TriProjection._ortho(out, this.left, this.top, this.zn, this.zf);
        break;
      case TriProjection.CUSTOM:
        mat4.copy(out, this.customTransform);
        break;
    }
    return out;
  }

  /**
   * The projection matrix without view adjustment (TriProjection.cpp:153-158). `out` starts as identity, as
   * Carbon's default-constructed Matrix does (Matrix_inline.h:7-12), so an unset projection type answers identity.
   *
   * @adapted writes into out where Carbon returns the matrix by value.
   * @param {mat4} out Receives the projection matrix.
   * @returns {mat4} `out`.
   * @carbon
   */
  GetTransform(out)
  {
    mat4.identity(out);
    this.GetMatrixWithoutViewAdjustment(out);
    return out;
  }

  /**
   * Builds the right-handed field-of-view perspective matrix with a zero-to-one
   * depth range (w takes -z).
   *
   * @param {mat4} out Receives the matrix.
   * @param {number} fov The vertical field of view in radians.
   * @param {number} aspect Width over height.
   * @param {number} zn The near plane distance.
   * @param {number} zf The far plane distance.
   * @returns {mat4} `out`.
   * @carbon
   */
  static _perspectiveFov(out, fov, aspect, zn, zf)
  {
    const yScale = 1 / Math.tan(fov * 0.5);
    const xScale = yScale / aspect;
    out.fill(0);
    out[0] = xScale;
    out[5] = yScale;
    out[10] = zf / (zn - zf);
    out[11] = -1;
    out[14] = zn * zf / (zn - zf);
    return out;
  }

  /**
   * Builds the right-handed off-centre perspective matrix from the near-plane
   * frustum edges; the vertical terms follow Carbon's top-above-bottom
   * convention and so carry the opposite sign to the usual form.
   *
   * @param {mat4} out Receives the matrix.
   * @param {number} left The left edge at the near plane.
   * @param {number} right The right edge at the near plane.
   * @param {number} bottom The bottom edge at the near plane.
   * @param {number} top The top edge at the near plane.
   * @param {number} zn The near plane distance.
   * @param {number} zf The far plane distance.
   * @returns {mat4} `out`.
   * @carbon
   */
  static _perspectiveOffCenter(out, left, right, bottom, top, zn, zf)
  {
    out.fill(0);
    out[0] = 2 * zn / (right - left);
    out[5] = -2 * zn / (bottom - top);
    out[8] = 1 + 2 * left / (right - left);
    out[9] = -1 - 2 * top / (bottom - top);
    out[10] = zf / (zn - zf);
    out[11] = -1;
    out[14] = zn * zf / (zn - zf);
    return out;
  }

  /**
   * Builds the orthographic matrix from width, height and the near/far planes,
   * with a zero-to-one depth range.
   *
   * @param {mat4} out Receives the matrix.
   * @param {number} width The view width.
   * @param {number} height The view height.
   * @param {number} zn The near plane distance.
   * @param {number} zf The far plane distance.
   * @returns {mat4} `out`.
   */
  static _ortho(out, width, height, zn, zf)
  {
    mat4.identity(out);
    out[0] = 2 / width;
    out[5] = 2 / height;
    out[10] = 1 / (zn - zf);
    out[14] = zn / (zn - zf);
    return out;
  }
}
