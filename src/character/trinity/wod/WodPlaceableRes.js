// Source: trinity/trinity/Wod/WodPlaceableRes.h
// Source: trinity/trinity/Wod/WodPlaceableRes.cpp
// Source: trinity/trinity/Wod/WodPlaceableRes_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { vec3 } from "#math/vec3";
import { TriCurveSet } from "../../../trinity/curves/TriCurveSet.js";

/** Authored placeable geometry, animations, fade distances and cached bounds. */
@be.define({
  name: "WodPlaceableRes",
  // WodPlaceableRes.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // WodPlaceableRes_Blue.cpp:11-20, in Carbon's order.
  members: [
    [ be.ATTR, "visualModel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "farFadeDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "nearFadeDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "isShadowCaster", be.READWRITE | be.PERSIST ]
  ]
})

export class WodPlaceableRes extends IRoot
{
  /** Native visual model. */
  @type.object.ref("Tr2Model")
  visualModel = null;

  /** Native squared far fade distance. */
  @type.float32
  farFadeDistance = 10000;

  /** Native squared near fade distance. */
  @type.float32
  nearFadeDistance = 2500;

  /** Curves animating the placeable graph. */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** Whether this resource participates in shadow casting. */
  @type.boolean
  isShadowCaster = true;

  /** @carbon */
  _minBounds = vec3.create();
  /** @carbon */
  _maxBounds = vec3.create();
  /**
   * m_bIsReady: whether `IsReady` has cached the bounds; once set it stays set.
   * @carbon
   */
  _isReady = false;

  /**
   * Returns the squared near fade distance.
   *
   * @implemented
   * @returns {number} The squared near fade distance (`nearFadeDistance`).
   * @carbon
   */
  GetNearFadeDistance()
  {
    return this.nearFadeDistance;
  }

  /**
   * Returns the squared far fade distance.
   *
   * @implemented
   * @returns {number} The squared far fade distance (`farFadeDistance`).
   * @carbon
   */
  GetFarFadeDistance()
  {
    return this.farFadeDistance;
  }

  /**
   * Returns the visual model.
   *
   * @implemented
   * @returns {Tr2Model|null} The visual model, or null when none is assigned.
   * @carbon
   */
  GetVisualModel()
  {
    return this.visualModel;
  }

  /**
   * Returns the live curve set collection.
   *
   * @implemented
   * @returns {BlueList} The `curveSets` list itself.
   * @carbon
   */
  GetCurveSets()
  {
    return this.curveSets;
  }

  /**
   * Returns the native shadow-caster flag.
   *
   * @implemented
   * @returns {boolean} Whether this resource casts shadows (`isShadowCaster`).
   * @carbon
   */
  IsShadowCaster()
  {
    return this.isShadowCaster;
  }

  /**
   * Delegates batch construction to the assigned model.
   * Carbon declaration: WodPlaceableRes::GetBatches (trinity/trinity/Wod/WodPlaceableRes.h:35).
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} batches The accumulator the batches are committed to.
   * @param {number} batchType The `TriBatchType` to gather.
   * @param {mat4} matrix The world matrix the model is drawn with.
   * @param {Tr2PerObjectData} data The per-object data set on every batch.
   * @returns {void}
   * @carbon
   */
  GetBatches(batches, batchType, matrix, data)
  {
    if (this.visualModel) this.visualModel.GetBatches(batches, batchType, matrix, data);
  }

  /**
   * Reports transparent areas, including hidden meshes as Carbon does.
   *
   * @implemented
   * @returns {boolean} The visual model's `HasTransparency`; false without a visual model.
   * @carbon
   */
  HasTransparency()
  {
    return this.visualModel ? this.visualModel.HasTransparency() : false;
  }

  /**
   * Caches bounds once every model mesh is ready. Carbon requires a visualModel
   * here; an incomplete authored graph is a contract error, not a ready resource.
   * Subsequent calls retain the native cache even if visualModel changes.
   *
   * @implemented
   * @returns {boolean} True once the bounds are cached; false while the visual model has no bounding box.
   * @carbon
   */
  IsReady()
  {
    if (this._isReady) return true;
    if (!this.visualModel.GetBoundingBox(this._minBounds, this._maxBounds)) return false;
    this._isReady = true;
    return true;
  }

  /**
   * Copies cached bounds, attempting readiness first as in the native header.
   *
   * @implemented
   * @param {vec3} min Receives the cached minimum corner.
   * @param {vec3} max Receives the cached maximum corner.
   * @returns {void}
   * @carbon
   */
  GetBoundingBox(min, max)
  {
    this.IsReady();
    vec3.copy(min, this._minBounds);
    vec3.copy(max, this._maxBounds);
  }
}

