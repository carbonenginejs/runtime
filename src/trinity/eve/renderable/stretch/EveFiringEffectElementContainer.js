import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.h
// Source: trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { EveEntity } from "../../EveEntity.js";


/**
 * A top-level wrapper that hosts one firing-effect element for editing, owning
 * the endpoint state that is pushed into that element every update.
 */
@be.define({
  name: "EveFiringEffectElementContainer",
  // EveFiringEffectElementContainer.h:17-19: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObject2, EveEntity ],
  // EveFiringEffectElementContainer_Blue.cpp:10-73, in Carbon's order.
  interfaces: [ IEveSpaceObject2, EveEntity ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "element", be.PERSISTONLY, "_element" ],
    [ be.PROP, "element" ],
    [ be.PROP, "active" ],
    [ be.ATTR, "sourceTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "source", be.READWRITE ],
    [ be.ATTR, "destination", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useSourceTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "displaySource", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "displayDestination", be.READWRITE | be.PERSIST ]
  ]
})
export class EveFiringEffectElementContainer extends EveEntity
{
  /**
   * m_element (IEveFiringEffectElementPtr, private, h:62), persisted under its
   * exposed name by MAP_ATTRIBUTE "element" PERSISTONLY
   * (EveFiringEffectElementContainer_Blue.cpp:21-25). Readers write it
   * directly, bypassing the setter.
   * Carbon: EveFiringEffectElementContainer::m_element (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.h:58); MAP_ATTRIBUTE (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer_Blue.cpp:21).
   */

  /** Carbon: m_element (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.h:58).
   */
  @type.object.ref("IEveFiringEffectElement")
  _element = null;

  /**
   * Carbon MAP_PROPERTY "element" over GetElement/SetElement
   * (EveFiringEffectElementContainer_Blue.cpp:27-31): the setter moves
   * component registration to the replacement.
   *
   * @implemented
   */
  @type.rootRef("IEveFiringEffectElement")
  get element()
  {
    return this.GetElement();
  }

  /**
   * Moves component registration to the replacement element.
   *
   * @implemented
   */
  set element(value)
  {
    this.SetElement(value);
  }

  /**
   * Carbon MAP_PROPERTY "active" over GetActive/SetActive
   * (EveFiringEffectElementContainer_Blue.cpp:33-37): setting it starts or
   * stops the element when the state changes.
   *
   * @implemented
   */
  @type.boolean
  get active()
  {
    return this.GetActive();
  }

  /**
   * Starts or stops firing when the requested state differs.
   *
   * @implemented
   */
  set active(value)
  {
    this.SetActive(value);
  }

  @type.vec3
  source = vec3.create();

 @type.mat4
  sourceTransform = mat4.create();

 @type.vec3
  destination = vec3.create();

 @type.boolean
  useSourceTransform = false;

 @type.boolean
  displayDestination = true;

 @type.boolean
  displaySource = true;

 @type.boolean
  display = true;

 @type.float32
  destinationScale = 1;

  _active = false;

  /**
   * Pushes the container's endpoint state - source transform or position,
   * destination scale and endpoint display flags - into the wrapped element,
   * then updates the element, but only while the container is firing.
   *
   * @adapted The browser runtime drives the nominal firing-element contract synchronously
   *   instead of Carbon task dispatch.
   */
  UpdateSynchronous(context)
  {
    if (!this._element) return true;
    const source = this.useSourceTransform ? this.sourceTransform : this.source;
    this._element.SetFiringTransform(source, this.destination);
    this._element.SetDestObjectScale(this.destinationScale);
    this._element.DisplayEndPoints(this.displaySource, this.displayDestination);
    if (this._active)
    {
      this._element.Update(context);
    }
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateSynchronous; forwards unchanged.
   *
   * @carbon
   */

  UpdateSyncronous(context)
  {
    return this.UpdateSynchronous(context);
  }

  /**
   * The wrapped element is driven entirely from the synchronous phase, so this
   * only reports success.
   *
   * @adapted The element is updated in the synchronous phase; this asynchronous entry point
   *   only reports success.
   */
  UpdateAsynchronous(context)
  {
    void context;
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateAsynchronous; forwards
   * unchanged.
   *
   * @carbon
   */

  UpdateAsyncronous(context)
  {
    return this.UpdateAsynchronous(context);
  }

  /**
   * Forwards the parent placement to the wrapped element under the container's
   * own display flag.
   *
   * @adapted Visibility is graph-owned; the renderer consumes the collected element later.
   * @carbon
   */

  UpdateVisibility(context, transform)
  {
    if (this.display && this._element) this._element.UpdateVisibility(context, transform);
  }

  /**
   * Appends the wrapped element's renderables to out while the container is displayed.
   *
   * @adapted Renderable collection is backend-neutral and does not build the batch yet.
   * @returns {Array} out
   * @carbon
   */

  GetRenderables__Impostors(out, _impostors)
  {
    if (this.display && this._element) this._element.GetRenderables(out);
    return out;
  }

  /**
   * Starts the wrapped element firing with no delay and marks the container
   * active, which is what enables the per-frame element update; without an
   * element nothing changes (Carbon cpp:83-90).
   *
   * @implemented
   * @carbon
   */

  StartFiring()
  {
    if (this._element)
    {
      this._element.StartFiring(0);
      this._active = true;
    }
  }

  /**
   * Stops the wrapped element and clears the active flag, halting the per-frame
   * element update while still pushing endpoint state; without an element
   * nothing changes (Carbon cpp:92-99).
   *
   * @implemented
   * @carbon
   */

  StopFiring()
  {
    if (this._element)
    {
      this._element.StopFiring();
      this._active = false;
    }
  }

  /**
   * Toggles firing through StartFiring/StopFiring, ignoring a request that
   * matches the current state so a repeated true does not restart the effect.
   *
   * @implemented
   * @carbon
   */

  SetActive(active)
  {
    if (!!active === this._active) return;
    if (active) this.StartFiring();
    else this.StopFiring();
  }

  /**
   * Whether the container is currently firing.
   *
   * @implemented
   * @carbon
   */

  GetActive()
  {
    return this._active;
  }

  /**
   * Replaces the wrapped firing-effect element, moving its component
   * registration from the old element to the new one; the container's active
   * state is not reapplied to the new element (Carbon cpp:121-133).
   *
   * @implemented
   * @carbon
   */

  SetElement(element)
  {
    const registry = this.GetComponentRegistry();
    CjsGraph.cast(this._element, EveEntity)?.UnRegister(registry);
    this._element = element ?? null;
    CjsGraph.cast(this._element, EveEntity)?.Register(registry);
  }

  /**
   * The wrapped firing-effect element, or null.
   *
   * @implemented
   * @carbon
   */

  GetElement()
  {
    return this._element;
  }

  /**
   * Records the endpoints, accepting either a 16-element source transform - kept
   * whole, with its translation mirrored into source - or a source position;
   * which one was given is latched in useSourceTransform and applied on the next
   * synchronous update.
   *
   * @implemented
   */
  SetFiringTransform(source, destination)
  {
    if (source?.length === 16)
    {
      mat4.copy(this.sourceTransform, source);
      mat4.getTranslation(this.source, source);
      this.useSourceTransform = true;
    }
    else
    {
      vec3.copy(this.source, source ?? EveFiringEffectElementContainer._zero);
      this.useSourceTransform = false;
    }
    vec3.copy(this.destination, destination);
  }

  /**
   * Records the destination-end scale forwarded to the element on the next
   * synchronous update.
   *
   * @implemented
   */
  SetDestObjectScale(scale)
  {
    this.destinationScale = Number(scale);
  }

  /**
   * Records which endpoints the element should draw; forwarded on the next
   * synchronous update.
   *
   * @implemented
   */
  DisplayEndPoints(displaySource, displayDestination)
  {
    this.displaySource = !!displaySource;
    this.displayDestination = !!displayDestination;
  }

  /**
   * Shows or hides the container, gating visibility and renderable collection
   * but not the endpoint state push.
   *
   * @implemented
   */
  SetDisplay(display)
  {
    this.display = !!display;
  }

  /**
   * Curve duration reported by the wrapped element, or 0 when there is no
   * element.
   *
   * @implemented
   */
  GetCurveDuration()
  {
    return this._element ? Number(this._element.GetCurveDuration()) : 0;
  }

  /**
   * Carbon EveFiringEffectElementContainer::RegisterComponents
   * (cpp:140-146): forwards the wrapped element (no gates; EveEntity.Register
   * tolerates a null registry).
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    this._element?.Register(this.GetComponentRegistry());
  }

  /**
   * Carbon EveFiringEffectElementContainer::UnRegisterComponents
   * (cpp:148-154): forwards the wrapped element.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    this._element?.UnRegister(this.GetComponentRegistry());
  }

  /**
   * Carbon: GetBoundingSphere (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:60-63). No bounds; leaves the output untouched.
   *
   * @implemented
   * @carbon
   */
  GetBoundingSphere(sphere, query = 0)
  {
    return false;
  }

  /**
   * Carbon: UpdateModelCenterWorldPosition (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:65-67). Intentionally leaves position untouched.
   *
   * @implemented
   * @carbon
   */
  UpdateModelCenterWorldPosition(position, t)
  {
  }

  /**
   * Carbon: GetModelCenterWorldPosition (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:69-71). Intentionally leaves position untouched.
   *
   * @implemented
   * @carbon
   */
  GetModelCenterWorldPosition(position)
  {
  }

  /**
   * Carbon: GetLocalBoundingBox (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:73-76). No bounds; leaves both outputs untouched.
   *
   * @implemented
   * @carbon
   */
  GetLocalBoundingBox(min, max)
  {
    return false;
  }

  /**
   * Carbon: GetLocalToWorldTransform (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:78-81). Writes identity into caller storage.
   *
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  static _zero = vec3.create();
}
