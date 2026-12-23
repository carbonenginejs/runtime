import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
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
   * @implemented
   * @carbon
   */
  SetColor(_color)
  {
  }

  /**
   * Carbon's empty default (h:12).
   *
   * @implemented
   * @carbon
   * @param {Array<PlacementDataWithIdentifier>} _placements The distribution placements; unused by this empty default.
   * @param {number} _size The number of placements; unused by this empty default.
   * @param {TriFrustum} _frustum The frustum; unused by this empty default.
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer; unused by this empty default.
   */
  AddQuadsToQuadRenderer(_placements, _size, _frustum, _quadRenderer)
  {
  }

  /**
   * Carbon's empty default (h:13). @param {Array} _renderables
   *
   * @implemented
   * @carbon
   */
  GetRenderables(_renderables)
  {
  }

  /**
   * Carbon's empty default (h:14). The distribution overload of
   * UpdateSyncronous, named as the groups split it.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty default.
   * @param {EveChildUpdateParams} _params The child update parameters; unused by this empty default.
   * @param {IEveDistributionMethod} _distribution The distribution; unused by this empty default.
   */
  UpdateSyncronous__Distribution(_updateContext, _params, _distribution)
  {
  }

  /**
   * Carbon's empty default (h:15); the distribution overload.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty default.
   * @param {EveChildUpdateParams} _params The child update parameters; unused by this empty default.
   * @param {IEveDistributionMethod} _distribution The distribution; unused by this empty default.
   */
  UpdateAsyncronous__Distribution(_updateContext, _params, _distribution)
  {
  }

  /**
   * Carbon's empty default (h:16).
   *
   * @implemented
   * @carbon
   * @param {string} _name The controller variable name; unused by this empty default.
   * @param {number} _value The controller variable value; unused by this empty default.
   */
  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Carbon's empty default (h:17).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>} _colorSet The inherited faction colour set; unused by this empty default.
   */
  SetInheritProperties(_colorSet)
  {
  }

  /**
   * Carbon's empty default (h:18).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty default.
   * @param {mat4} _parentTransform The parent transform; unused by this empty default.
   * @param {number} _parentLod The parent Tr2Lod; unused by this empty default.
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * Carbon's empty default (h:19).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer; unused by this empty default.
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Carbon's empty default (h:20).
   *
   * @implemented
   * @carbon
   * @param {ITr2DebugRenderer2} _renderer The debug renderer; unused by this empty default.
   * @param {Array<PlacementDataWithIdentifier>} _placements The distribution placements; unused by this empty default.
   * @param {number} _size The number of placements; unused by this empty default.
   */
  RenderDebugInfo(_renderer, _placements, _size)
  {
  }
}
