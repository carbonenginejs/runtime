import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/IEveSmartLightGroup.h

/**
 * Contract for a group of smart lights driven by a distribution of placements
 * (IEveSmartLightGroup.h:8-22). Every method has an empty default body in
 * Carbon, not a pure virtual, so a group implements only what it needs.
 */
@be.interface({
  name: "IEveSmartLightGroup",
  inherit: [ IRoot ]
})
export class IEveSmartLightGroup extends IRoot
{

  /**
   * Carbon's empty default (h:11). @param {Float32Array} _color
   *
   * @adapted
   * @carbon
   */
  SetColor(_color)
  {
  }

  /**
   * Carbon's empty default (h:12).
   *
   * @adapted
   * @carbon
   */
  AddQuadsToQuadRenderer(_placements, _size, _frustum, _quadRenderer)
  {
  }

  /**
   * Carbon's empty default (h:13). @param {Array} _renderables
   *
   * @adapted
   * @carbon
   */
  GetRenderables(_renderables)
  {
  }

  /**
   * Carbon's empty default (h:14). The distribution overload of
   * UpdateSyncronous, named as the groups split it (rule 11).
   *
   * @adapted
   * @carbon
   */
  UpdateSyncronous__Distribution(_updateContext, _params, _distribution)
  {
  }

  /**
   * Carbon's empty default (h:15); the distribution overload (rule 11).
   *
   * @adapted
   * @carbon
   */
  UpdateAsyncronous__Distribution(_updateContext, _params, _distribution)
  {
  }

  /**
   * Carbon's empty default (h:16).
   *
   * @adapted
   * @carbon
   */
  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Carbon's empty default (h:17).
   *
   * @adapted
   * @carbon
   */
  SetInheritProperties(_colorSet)
  {
  }

  /**
   * Carbon's empty default (h:18).
   *
   * @adapted
   * @carbon
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * Carbon's empty default (h:19).
   *
   * @adapted
   * @carbon
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Carbon's empty default (h:20).
   *
   * @adapted
   * @carbon
   */
  RenderDebugInfo(_renderer, _placements, _size)
  {
  }
}
