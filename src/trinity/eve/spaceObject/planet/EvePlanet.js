// Source: trinity/trinity/Eve/EvePlanet.h
// Source: trinity/trinity/Eve/EvePlanet.cpp
import { exposure as be } from "#be";
import { ITr2BoundingBox } from "../../../../trinity/core/ITr2BoundingBox.js";
import { IWorldPosition } from "../../../core/IWorldPosition.js";
import { ITr2SoundEmitterOwner } from "../../ITr2SoundEmitterOwner.js";
import { ITr2CurveSetOwner } from "../../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
// Hand-maintained after promotion from generated schema intake.
import { type } from "#schema";
import { IShaderConfigurer } from "../../../shader/IShaderConfigurer.js";
import { IEveEffectChildrenOwner } from "../../child/IEveEffectChildrenOwner.js";
import { EveEffectRoot2 } from "../EveEffectRoot2.js";
import { ITr2SecondaryLightSource } from "../../../core/lighting/ITr2SecondaryLightSource.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildUpdateParams } from "../../EveChildUpdateParams.js";
import { Tr2Lod } from "../../EveLODHelper.js";
import { vec4 } from "#math/vec4";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";

/** A celestial effect root with scaled surface rendering and an ordinary-world depth proxy. */
@be.define({
  name: "EvePlanet",
  // EvePlanet.h:36-37: the C++ base list, in Carbon's order.
  inherit: [ EveEffectRoot2 ],
  // EvePlanet_Blue.cpp:11-51, in Carbon's order.
  interfaces: [ IEveSpaceObject2, ITr2SecondaryLightSource, ITr2CurveSetOwner, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, IWorldPosition, ITr2BoundingBox ],
  members: [
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "albedoColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "zOnlyModel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "emissiveColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "estimatedPixelDiameter", be.READ | be.PERSIST ]
  ],
  chainTo: EveEffectRoot2
})
export class EvePlanet extends EveEffectRoot2
{
  /**
   * A planet lights its neighbours with its own radius, albedo and emissive
   * colour (EvePlanet.cpp:34-37); unregistering is EveEffectRoot2's, by the
   * same translation view.
   *
   * @adapted Carbon passes the radius as a pointer the manager reads live;
   *   a getter supplies the current value at every source refresh.
   * @param {import("../../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager} manager The scene's manager.
   * @returns {boolean} Whether the manager registered it.
   * @carbon
   */
  RegisterSecondaryLightSource(manager)
  {
    return manager.RegisterSecondaryLightSource(this._GetWorldTranslation(), () => this.radius, this.albedoColor, this.emissiveColor);
  }


  /** Carbon EvePlanet::SCALE (cpp:12), shared by scene and planet placement. */
  static scale = 1000000;

  /** @carbon */
  _renderScale = EvePlanet.scale;
  /** @carbon */
  _update = true;
  /** @carbon */
  _estimatedMaxPixelDiameter = 0;

  /**
   * Scratch for Carbon's local `params` in UpdateEffectChildren (EvePlanet.cpp:47), reset each call to
   * EveEffectRoot2._freshParams. Per instance, as Carbon's local is per call.
   * @type {EveChildUpdateParams}
   */
  _childParams = new EveChildUpdateParams();

  /** m_zOnlyModel (EveChildMeshPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveChildMesh")
  zOnlyModel = null;

  /** m_emissiveColor (Color) [READWRITE, PERSIST] */
  @type.color
  emissiveColor = vec4.create();

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  minScreenSize = 2;

  /** m_albedoColor (Color) [READWRITE, PERSIST] */
  @type.color
  albedoColor = vec4.create();

  /** m_estimatedPixelDiameter (float) [READ, PERSIST] */
  @type.float32
  estimatedPixelDiameter = 0;

  /** m_radius (float) [READWRITE, PERSIST] */
  @type.float32
  radius = 1;

  /**
   * Stores the world-to-render scale used by Carbon's planet render path.
   *
   * @implemented
   * @carbon
   * @param {number} value The world-to-render scale.
   */
  SetRenderScale(value)
  {
    this._renderScale = value;
  }

  /**
   * Writes the render-scaled world-space bounds of the planet sphere.
   *
   * @implemented
   * @param {vec3} min Receives the box minimum.
   * @param {vec3} max Receives the box maximum.
   * @returns {boolean} False when the radius is not positive; otherwise true.
   */
  GetWorldBoundingBox(min, max)
  {
    if (this.radius <= 0) return false;
    const renderScale = this._renderScale > 0 ? this._renderScale : 1;
    const transform = this.GetWorldTransform(EvePlanet._worldTransformScratch);
    const radius = this.radius / renderScale;
    const x = transform[12] / renderScale;
    const y = transform[13] / renderScale;
    const z = transform[14] / renderScale;
    vec3.set(min, x - radius, y - radius, z - radius);
    vec3.set(max, x + radius, y + radius, z + radius);
    return true;
  }

  /**
   * Reports whether the planet radius can currently supply a bounding box.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the radius is positive.
   */
  IsBoundingBoxReady()
  {
    return this.radius > 0;
  }

  /**
   * Carbon EvePlanet::UpdateZOnlyVisibility (EvePlanet.cpp:133-139): forward
   * to the z-only child mesh with the UNSCALED protected world transform (NOT
   * the CalculatePlanetScaleTransform result - the depth-prepass proxy lives
   * in true world units, matching UpdateEffectChildren cpp:60-65) and the
   * current planet LOD. No
   * gates whatsoever - the display / LOD-HIGH gates live downstream in
   * GetZOnlyRenderables (cpp:205-213). Scene call site:
   * EveSpaceScene.cpp:1458-1460 / EveSpaceScene.js UpdateVisibility.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   */
  UpdateZOnlyVisibility(updateContext)
  {
    if (this.zOnlyModel === null) return;
    this.zOnlyModel.UpdateVisibility(
      updateContext,
      this.GetWorldTransform(EvePlanet._worldTransformScratch),
      this.lodLevel
    );
  }

  /**
   * Updates surface children in planet space and the depth proxy in world space
   * (EvePlanet.cpp:43-65). The depth proxy deliberately updates sync before async;
   * the surface children use the opposite order, exactly as Carbon does.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {mat4} worldTransform The planet's world transform.
   * @param {number} renderScale The world-to-render scale.
   */
  UpdateEffectChildren(updateContext, worldTransform, renderScale)
  {
    const params = this._childParams.Copy(EvePlanet._freshParams);
    params.isVisible = this.display && this.lodLevel > Tr2Lod.TR2_LOD_LOW;
    this._CalculatePlanetScaleTransform(worldTransform, renderScale, params.localToWorldTransform);
    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      child.UpdateAsyncronous(updateContext, params);
      child.UpdateSyncronous(updateContext, params);
    }
    if (this.zOnlyModel)
    {
      mat4.copy(params.localToWorldTransform, worldTransform);
      this.zOnlyModel.UpdateSyncronous(updateContext, params);
      this.zOnlyModel.UpdateAsyncronous(updateContext, params);
    }
  }

  /**
   * Evaluates the ball plus authored translation/rotation, then the children,
   * curve sets, controllers and sun audio (EvePlanet.cpp:68-107).
   *
   * @adapted curve outputs are out-last and the explicit context carries renderer
   *   state to curve sets; JavaScript runs the native work sequentially.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time.
   * @param {number} renderScale The world-to-render scale.
   */
  UpdatePlanetSyncronous(updateContext, renderScale)
  {
    if (!this._update) return;
    const { vec3_0, quat_0 } = EvePlanet.scratch;
    vec3.set(vec3_0, 0, 0, 0);
    quat.identity(quat_0);
    const time = updateContext.GetTime();
    if (this.translationCurve) this.translationCurve.Update__Ticks(time, vec3_0);
    if (this.rotationCurve) this.rotationCurve.Update__Ticks(time, quat_0);
    vec3.add(vec3_0, vec3_0, this.translation);
    // Carbon (row-vector): ballRotation * m_rotation - ball first.
    quat.multiply(quat_0, this.rotation, quat_0);
    quat.normalize(quat_0, quat_0);
    mat4.fromRotationTranslationScale(this._worldTransform, quat_0, vec3_0, this.scaling);
    this.UpdateEffectChildren(updateContext, this._worldTransform, renderScale);
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Update__RealTimeSimTime(time, time);
    }
    this.UpdateControllers(0.5);
    for (let i = 0; i < this.observers.length; i++)
    {
      const observer = this.observers[i];
      observer.Update(this._worldTransform);
    }
  }

  /**
   * Applies Carbon's world * ScalingMatrix(1/renderScale) (cpp:110-114).
   *
   * @adapted gl-matrix reverses the operands, including the translation scale;
   *   the caller owns the output matrix instead of receiving a C++ value.
   * @carbon
   * @param {mat4} worldTransform The planet's world transform.
   * @param {number} renderScale The world-to-render scale.
   * @param {mat4} out Receives the scaled transform.
   * @returns {mat4} out
   */
  _CalculatePlanetScaleTransform(worldTransform, renderScale, out)
  {
    const { mat4_0 } = EvePlanet.scratch;
    mat4.identity(mat4_0);
    mat4_0[0] = mat4_0[5] = mat4_0[10] = 1 / renderScale;
    // Carbon world * scale: gl-matrix applies world first, including translation.
    return mat4.multiply(out, mat4_0, worldTransform);
  }

  /**
   * Estimates size and visits children under the scaled transform (cpp:117-130).
   * As in Carbon, size uses the renderer projection, while child culling uses
   * the planet frustum.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {number} renderScale The world-to-render scale.
   */
  UpdatePlanetVisibility(updateContext, renderScale)
  {
    const transform = mat4.alloc();
    try
    {
      this._CalculatePlanetScaleTransform(this._worldTransform, renderScale, transform);
      const { vec3_0 } = EvePlanet.scratch;
      vec3.set(vec3_0, transform[12], transform[13], transform[14]);
      this.estimatedPixelDiameter = this._EstimatePixelDiameterPos(vec3_0, 1 / Tr2Renderer.GetProjectionTransform()[0], renderScale);
      this._estimatedMaxPixelDiameter = this._EstimatePixelDiameterPos(vec3_0, Math.tan(0.65 / 2), renderScale);
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i];
        child.UpdateVisibility(updateContext, transform, this.lodLevel);
      }
    }
    finally
    {
      mat4.unalloc(transform);
    }
  }

  /**
   * Distance from the renderer's view, then the pixel estimate (EvePlanet.cpp:184-191).
   *
   * @implemented
   * @carbon
   * @param {vec3} center The planet centre in render space.
   * @param {number} tanFOV The tangent of half the field of view.
   * @param {number} scale The world-to-render scale.
   * @returns {number} The estimated pixel diameter.
   */
  _EstimatePixelDiameterPos(center, tanFOV, scale)
  {
    return this._EstimatePixelDiameterDist(vec3.distance(center, Tr2Renderer.GetViewPosition()), tanFOV, scale);
  }

  /**
   * Pixel diameter over the renderer's viewport; preserves both epsilon tests (cpp:202-221).
   *
   * @implemented
   * @carbon
   * @param {number} distance The distance from the view, floored at 1e-5.
   * @param {number} tanFOV The tangent of half the field of view.
   * @param {number} scale The world-to-render scale.
   * @returns {number} The estimated pixel diameter; 0 for a radius below 1e-5.
   */
  _EstimatePixelDiameterDist(distance, tanFOV, scale)
  {
    const halfWidthProjection = Tr2Renderer.GetViewport().width * 0.5 / tanFOV;
    const radius = this.radius / scale;
    if (distance < 1e-5) distance = 1e-5;
    if (radius < 1e-5) return 0;
    return radius / distance * halfWidthProjection * 2;
  }

  /**
   * Surface drawing requires HIGH LOD and strictly more than minScreenSize (cpp:243-263).
   *
   * @implemented
   * @carbon
   * @param {Array} renderables The list the child renderables are appended to.
   * @returns {Array} renderables
   */
  GetRenderables(renderables)
  {
    if (!this.display || this.lodLevel !== Tr2Lod.TR2_LOD_HIGH) return renderables;
    if (this.estimatedPixelDiameter > this.minScreenSize)
    {
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i];
        child.GetRenderables(renderables);
      }
    }
    return renderables;
  }

  /**
   * The depth proxy has display/HIGH gates but no pixel-size gate (cpp:224-241).
   *
   * @implemented
   * @carbon
   * @param {Array} renderables The list the depth proxy's renderables are appended to.
   * @returns {Array} renderables
   */
  GetZOnlyRenderables(renderables)
  {
    if (this.display && this.lodLevel === Tr2Lod.TR2_LOD_HIGH && this.zOnlyModel)
    {
      this.zOnlyModel.GetRenderables(renderables);
    }
    return renderables;
  }

  /**
   * Returns the last visibility estimate (cpp:265-268).
   *
   * @implemented
   * @carbon
   * @returns {number} The estimated pixel diameter.
   */
  GetEstimatedPixelDiameter()
  {
    return this.estimatedPixelDiameter;
  }

  /**
   * Returns the ball identity used to recognize the scene sun (cpp:270-273).
   *
   * @implemented
   * @carbon
   * @returns {ITriVectorFunction|null} The translation curve.
   */
  GetTranslationCurve()
  {
    return this.translationCurve;
  }

  /**
   * Applies the previous visibility estimate, preserving Carbon's frame ordering (cpp:275-291).
   *
   * @implemented
   * @carbon
   */
  UpdateLOD()
  {
    if (!this.display) return;
    this._SetLod(this.estimatedPixelDiameter > this.minScreenSize ? Tr2Lod.TR2_LOD_HIGH : Tr2Lod.TR2_LOD_LOW);
  }

  /**
   * Propagates LOD to surface children and the depth proxy (cpp:293-307).
   *
   * @implemented
   * @carbon
   * @param {number} lod A Tr2Lod value.
   */
  _SetLod(lod)
  {
    this.lodLevel = lod;
    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      child.ChangeLOD(lod);
    }
    if (this.zOnlyModel) this.zOnlyModel.ChangeLOD(lod);
  }

  /**
   * Returns the authored rotation, not the ball-composed root rotation (cpp:147-150).
   *
   * @adapted Carbon returns Quaternion by value; JavaScript fills a caller-supplied quat.
   * @carbon
   * @param {quat} out Receives the authored rotation.
   * @returns {quat} out
   */
  GetWorldRotation(out) // alloc: optional output is a caller-owned return value.
  {
    // Adapted: the caller owns the returned quaternion instead of a C++ value.
    return quat.copy(out, this.rotation);
  }

  /**
   * The planet radius is independent of the effect-root bounding sphere (cpp:353-356).
   *
   * @implemented
   * @carbon
   * @returns {number} The planet radius.
   */
  GetRadius()
  {
    return this.radius;
  }

  /**
   * Planets expose one target point (cpp:315-318).
   *
   * @implemented
   * @carbon
   * @returns {number} Always 1.
   */
  GetDamageLocatorCount()
  {
    return 1;
  }

  /**
   * Out-last JS target point: world translation or local zero (cpp:327-331).
   *
   * @adapted Ours: the output vector is the last parameter; Carbon passes it first.
   * @carbon
   * @param {number} _index Unused.
   * @param {boolean} inWorldSpace Whether to write the world position rather than the local origin.
   * @param {vec3} out Receives the position.
   * @returns {boolean} Always true.
   */
  GetDamageLocatorPosition(_index, inWorldSpace, out)
  {
    if (inWorldSpace) this.GetWorldPosition(out);
    else vec3.set(out, 0, 0, 0);
    return true;
  }

  /**
   * Out-last JS miss position is always the planet center (cpp:341-344).
   *
   * @adapted returns out, where Carbon returns void.
   * @carbon
   * @param {vec3} _hit Unused.
   * @param {vec3} _source Unused.
   * @param {vec3} out Receives the planet centre.
   * @returns {vec3} out
   */
  GetMissPosition(_hit, _source, out) // alloc: optional output is a caller-owned return value.
  {
    return this.GetWorldPosition(out);
  }

  /**
   * Native planet impact creation returns zero (cpp:359-362).
   *
   * @implemented
   * @carbon
   * @param {number} _damageLocatorIndex Unused.
   * @param {vec3} _direction Unused.
   * @param {number} _lifeTime Unused.
   * @param {number} _size Unused.
   * @returns {number} Always 0.
   */
  CreateImpact(_damageLocatorIndex, _direction, _lifeTime, _size)
  {
    return 0;
  }

  /**
   * A planet never supplies an impact position (cpp:371-374).
   *
   * @implemented
   * @carbon
   * @param {number} _locator Unused.
   * @param {vec3} _posPrev Unused.
   * @param {vec3} _posNow Unused.
   * @param {number} _epsilon Unused.
   * @param {vec3} _out Unused.
   * @returns {boolean} Always false.
   */
  GetImpactPosition(_locator, _posPrev, _posNow, _epsilon, _out)
  {
    return false;
  }

  static scratch = { vec3_0: vec3.create(), quat_0: quat.create(), mat4_0: mat4.create() };
  static _worldTransformScratch = mat4.create();

}

// EvePlanet_Blue.cpp: native exposure; unported contracts: IEveEffectChildrenOwner, IShaderConfigurer.
