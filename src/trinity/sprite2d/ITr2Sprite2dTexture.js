import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Sprite2d/ITr2Sprite2dTexture.h
import { meta } from "#schema";

/**
 * Native nominal contract for Sprite2D texture inputs.
 *
 * @abstract
 */
@be.interface({
  name: "ITr2Sprite2dTexture",
  abstract: true,
  inherit: [ IRoot ]
})
export class ITr2Sprite2dTexture extends IRoot
{
  /**
   * Applies the texture and sampling settings.
   *
   * @abstract
   * @param {Tr2Sprite2dScene} _renderer The scene the texture is applied to.
   * @param {number} _index The texture slot.
   * @carbon
   */
  @meta.abstract
  Apply(_renderer, _index)
  {
  }

  /**
   * Returns texture width.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetWidth()
  {
  }

  /**
   * Returns texture height.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetHeight()
  {
  }

  /**
   * Returns the source window width.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetSrcWidth()
  {
  }

  /**
   * Returns the source window height.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetSrcHeight()
  {
  }

  /**
   * Reports asynchronous texture loading.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  IsLoading()
  {
  }

  /**
   * Reports whether the texture is ready.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  IsGood()
  {
  }

  /**
   * Registers a change listener.
   *
   * @abstract
   * @param {ITr2Sprite2dTextureNotifyTarget} _target The listener.
   * @carbon
   */
  @meta.abstract
  RegisterForChangeNotification(_target)
  {
  }

  /**
   * Removes a change listener.
   *
   * @abstract
   * @param {ITr2Sprite2dTextureNotifyTarget} _target The listener.
   * @carbon
   */
  @meta.abstract
  UnregisterForChangeNotification(_target)
  {
  }

}
