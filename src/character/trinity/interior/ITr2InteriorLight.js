// Source: trinity/trinity/Include/ITr2Interior.h
import { exposure as be } from "#be";
import { ITr2InteriorCullable } from "./ITr2InteriorCullable.js";

/** Native interior-light interface identity; it has no persisted model fields. */
@be.interface("ITr2InteriorLight")
export class ITr2InteriorLight extends ITr2InteriorCullable
{
  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorLight::GetBoundingBox (Include/ITr2Interior.h:122).
   * Current Carbon dropped this obligation; nothing calls it now.
   * @abstract
   * @returns {{ min: vec3, max: vec3 }}
   * @carbon
   */
  @be.abstract
  GetBoundingBox() {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorLight::IsDirty (Include/ITr2Interior.h:131).
   * Current Carbon dropped this obligation; nothing calls it now.
   * @abstract
   * @returns {boolean}
   * @carbon
   */
  @be.abstract
  IsDirty() {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorLight::SetDirtyFlag (Include/ITr2Interior.h:139).
   * Current Carbon dropped this obligation; nothing calls it now.
   * @abstract
   * @param {boolean} isDirty The donor argument.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  SetDirtyFlag(isDirty) {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorLight::TestCellIntersectionAndAdd (Include/ITr2Interior.h:147).
   * Current Carbon dropped this obligation; nothing calls it now.
   * @abstract
   * @param {Tr2InteriorCell} cell The donor argument.
   * @returns {boolean}
   * @carbon
   */
  @be.abstract
  TestCellIntersectionAndAdd(cell) {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorLight::AddToScene (Include/ITr2Interior.h:153).
   * Current Carbon dropped this obligation; nothing calls it now.
   * @abstract
   * @returns {void}
   * @carbon
   */
  @be.abstract
  AddToScene() {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorLight::RemoveFromScene (Include/ITr2Interior.h:159).
   * Current Carbon dropped this obligation; nothing calls it now.
   * @abstract
   * @returns {void}
   * @carbon
   */
  @be.abstract
  RemoveFromScene() {}

  /**
   * Copies light parameters into the caller's per-object light data.
   *
   * @abstract
   * @param {Tr2InteriorPerObjectLightData} lightData The per-object light data to fill.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  PopulateLightData(lightData) {}

  /**
   * Advances light animation to the supplied time.
   *
   * @abstract
   * @param {number} time The current time, in Blue ticks.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  Update(time) {}
}
