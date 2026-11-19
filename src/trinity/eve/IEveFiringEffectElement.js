// Source: trinity/trinity/Eve/IEveFiringEffectElement.h
import { exposure as be } from "#be";
import { EveEntity } from "./EveEntity.js";


/** Required EVE firing-effect element contract. */
@be.interface("IEveFiringEffectElement")
export class IEveFiringEffectElement extends EveEntity
{

  /**
   * Sets the destination-object scale applied by this firing element.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  SetDestObjectScale(_scale)
  {
  }

  /**
   * Starts movement owned by this firing element.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  StartMoving()
  {
  }

  /**
   * Returns the duration of the firing element's authored curves.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetCurveDuration()
  {
  }

  /**
   * Starts firing after the supplied delay.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  StartFiring(_delay)
  {
  }

  /**
   * Stops the active firing sequence.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  StopFiring()
  {
  }

  /**
   * Sets the firing source transform and destination position.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  SetFiringTransform(_source, _destination)
  {
  }

  /**
   * Sets whether the source and destination endpoints are displayed.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  DisplayEndPoints(_displaySource, _displayDestination)
  {
  }

  /**
   * Performs the asynchronous firing-effect update phase.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateEffectAsync(_updateContext)
  {
  }

  /**
   * Performs the synchronous firing-effect update phase.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateEffectSync(_updateContext)
  {
  }

  /**
   * Updates visibility beneath the supplied parent transform.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateVisibility(_updateContext, _parentTransform)
  {
  }

  /**
   * Appends this element's renderer-neutral renderables.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetRenderables(_renderables)
  {
  }

  /**
   * Runs the optional general update hook.
   *
   * @adapted
   * @carbon
   */

  Update(_updateContext)
  {
  }

  /**
   * Registers optional content with a quad renderer.
   *
   * @adapted
   * @carbon
   */

  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Adds optional quad records to a quad renderer.
   *
   * @adapted
   * @carbon
   */

  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
  }

  /**
   * Applies an optional intensity multiplier.
   *
   * @adapted
   * @carbon
   */

  SetIntensity(_intensity)
  {
  }

  /**
   * Applies an optional display state.
   *
   * @adapted
   * @carbon
   */

  SetDisplay(_display)
  {
  }

}
