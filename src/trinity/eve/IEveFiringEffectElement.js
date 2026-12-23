// Source: trinity/trinity/Eve/IEveFiringEffectElement.h
import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";


/**
 * Carbon firing-effect element interface (IEveFiringEffectElement.h:11-45): an IRoot that a turret or PlayFX fires,
 * moves and draws. EveStretch, EveStretch2 and EveStretch3 implement it, each with EveEntity as a later base.
 */
@be.interface({
  name: "IEveFiringEffectElement",
  inherit: [ IRoot ]
})
export class IEveFiringEffectElement extends IRoot
{

  /**
   * Sets the destination-object scale applied by this firing element.
   *
   * @abstract
   * @carbon
   * @param {number} _scale The destination object's scale.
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
   * @param {number} _delay The delay before firing starts, in seconds.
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
   * @param {mat4|vec3} _source The source transform, or the source position.
   * @param {vec3} _destination The destination position.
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
   * @param {boolean} _displaySource Whether the source endpoint is displayed.
   * @param {boolean} _displayDestination Whether the destination endpoint is displayed.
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
   * @param {EveUpdateContext} _updateContext The frame's update context.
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
   * @param {EveUpdateContext} _updateContext The frame's update context.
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
   * @param {EveUpdateContext} _updateContext The frame's update context.
   * @param {mat4} _parentTransform The parent's world transform.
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
   * @param {Array<ITr2Renderable>} _renderables The list the element appends its renderables to.
   */
  @be.abstract
  GetRenderables(_renderables)
  {
  }

  /**
   * Runs the optional general update hook.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The frame's update context; unused by default.
   */
  Update(_updateContext)
  {
  }

  /**
   * Registers optional content with a quad renderer.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer; unused by default.
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Adds optional quad records to a quad renderer.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} _frustum The frame's frustum; unused by default.
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer; unused by default.
   */
  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
  }

  /**
   * Applies an optional intensity multiplier.
   *
   * @implemented
   * @carbon
   * @param {number} _intensity The intensity multiplier; unused by default.
   */
  SetIntensity(_intensity)
  {
  }

  /**
   * Applies an optional display state.
   *
   * @implemented
   * @carbon
   * @param {boolean} _display Whether the element is displayed; unused by default.
   */
  SetDisplay(_display)
  {
  }

}
