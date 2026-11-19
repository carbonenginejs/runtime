import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Include/ITr2AnimationUpdater.h:7-15
import { meta } from "#schema";

/** Carbon animation pose-provider interface; IRoot has no JavaScript base. */
export class ITr2AnimationUpdater extends IRoot
{
  /**
   * Updates the pose before physics at the supplied time and model transform.
   *
   * @abstract
   * @param {number} _time Animation time.
   * @param {ArrayLike<number>} _modelTransform Model-to-world transform.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  PrePhysicsAnimation(_time, _modelTransform)
  {
  }

  /**
   * Updates the pose after physics at the supplied time and model transform.
   *
   * @abstract
   * @param {number} _time Animation time.
   * @param {ArrayLike<number>} _modelTransform Model-to-world transform.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  PostPhysicsAnimation(_time, _modelTransform)
  {
  }

  /**
   * Returns the animation's bone transforms.
   * Adapted: JavaScript providers return an array instead of Carbon's matrix pointer.
   *
   * @abstract
   * @returns {Array<ArrayLike<number>>} Bone transforms supplied by the provider.
   * @carbon
   */
  @meta.abstract
  GetAnimationTransforms()
  {
  }

  /**
   * Returns the names corresponding to the animation's bone transforms.
   * Adapted: the returned array carries its count instead of Carbon's output reference.
   *
   * @abstract
   * @returns {Array<string>} Bone names supplied by the provider.
   * @carbon
   */
  @meta.abstract
  GetAnimationBoneList()
  {
  }
}

be.interface({
  name: "ITr2AnimationUpdater",
  inherit: [ IRoot ]
})(ITr2AnimationUpdater);

