import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.h
// Source: trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { BlueClasses } from "#blue";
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
export class EveFiringEffectElementContainer extends IEveSpaceObject2
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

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
   * @returns {IEveFiringEffectElement|null} The wrapped element.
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
   * @param {IEveFiringEffectElement|null} value The replacement element.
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
   * @returns {boolean} True while the container is firing.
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
   * @param {boolean} value True to start firing, false to stop.
   */
  set active(value)
  {
    this.SetActive(value);
  }

  /** m_source (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  sourceTransform = mat4.create();

  /** m_source translation (Vector3) [READWRITE]: a view of sourceTransform's translation, as Carbon's attribute is (_Blue.cpp:44-48). */
  @type.vec3
  source = this.sourceTransform.subarray(12, 15);

  /** m_destination (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  destination = vec3.create();

  /** m_useSourceTransform (bool) [READWRITE, PERSIST] */
  @type.boolean
  useSourceTransform = false;

  /** m_displayDestination (bool) [READWRITE, PERSIST] */
  @type.boolean
  displayDestination = true;

  /** m_displaySource (bool) [READWRITE, PERSIST] */
  @type.boolean
  displaySource = true;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_destinationScale (float) [READWRITE, PERSIST] */
  @type.float32
  destinationScale = 1;

  /** m_isActive (bool): read and written through the active property. @carbon */
  _active = false;

  /**
   * Pushes the container's endpoint state - source transform or position,
   * destination scale and endpoint display flags - into the wrapped element,
   * then updates the element, but only while the container is firing.
   *
   * @adapted The browser runtime drives the nominal firing-element contract synchronously
   *   instead of Carbon task dispatch.
   * @param {EveUpdateContext} context Passed to the element's Update while firing.
   * @returns {boolean} Always true.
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
   * @param {EveUpdateContext} context Passed on to UpdateSynchronous.
   * @returns {boolean} UpdateSynchronous's result.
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
   * @param {EveUpdateContext} context The update context; unused.
   * @returns {boolean} Always true.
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
   * @param {EveUpdateContext} context Passed on to UpdateAsynchronous.
   * @returns {boolean} UpdateAsynchronous's result.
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
   * @param {EveUpdateContext} context Passed on to the element.
   * @param {mat4} transform The parent transform passed on to the element.
   */
  UpdateVisibility(context, transform)
  {
    if (this.display && this._element) this._element.UpdateVisibility(context, transform);
  }

  /**
   * Appends the wrapped element's renderables to out while the container is displayed.
   *
   * @adapted Renderable collection is backend-neutral and does not build the batch yet.
   * @param {Array} out Receives the element's renderables.
   * @param {*} _impostors The impostor manager; unused.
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
   * @param {boolean} active True to start firing, false to stop.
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
   * @returns {boolean} True while the container is firing.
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
   * @param {IEveFiringEffectElement|null} element The replacement element; null or undefined clears it.
   */
  SetElement(element)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._element ? BeClasses.QueryThisInterface(this._element, EveEntity, this._element.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (previous) previous.UnRegister(registry);
    this._element = element ?? null;
    const entity = this._element ? BeClasses.QueryThisInterface(this._element, EveEntity, this._element.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(registry);
  }

  /**
   * The wrapped firing-effect element, or null.
   *
   * @implemented
   * @carbon
   * @returns {IEveFiringEffectElement|null} The wrapped element.
   */
  GetElement()
  {
    return this._element;
  }

  /**
   * Records the endpoints, accepting either a 16-element source transform - kept
   * whole, its translation read through source - or a source position;
   * which one was given is latched in useSourceTransform and applied on the next
   * synchronous update.
   *
   * @implemented
   * @param {mat4|vec3} source A 16-element source transform, or a source position.
   * @param {vec3} destination The destination position.
   */
  SetFiringTransform(source, destination)
  {
    if (source.length === 16)
    {
      mat4.copy(this.sourceTransform, source);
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
   * @param {number} scale The destination-end scale.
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
   * @param {boolean} displaySource True to draw the source end.
   * @param {boolean} displayDestination True to draw the destination end.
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
   * @param {boolean} display True to show the container.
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
   * @returns {number} The element's curve duration, or 0.
   */
  GetCurveDuration()
  {
    return this._element ? Number(this._element.GetCurveDuration()) : 0;
  }

  /**
   * Carbon EveFiringEffectElementContainer::RegisterComponents
   * (cpp:140-146): registers the wrapped element when it is an EveEntity
   * (no gates; EveEntity.Register tolerates a null registry).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const entity = this._element ? BeClasses.QueryThisInterface(this._element, EveEntity, this._element.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(this.GetComponentRegistry());
  }

  /**
   * Carbon EveFiringEffectElementContainer::UnRegisterComponents
   * (cpp:148-154): unregisters the wrapped element when it is an EveEntity.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const entity = this._element ? BeClasses.QueryThisInterface(this._element, EveEntity, this._element.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.UnRegister(this.GetComponentRegistry());
  }

  /**
   * Carbon: GetBoundingSphere (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:60-63). No bounds; leaves the output untouched.
   *
   * @implemented
   * @carbon
   * @param {vec4} sphere The output sphere; left untouched.
   * @param {number} [query=0] The bounding-sphere query; unused.
   * @returns {boolean} Always false.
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
   * @param {vec3} position The position; left untouched.
   * @param {number} t The time; unused.
   */
  UpdateModelCenterWorldPosition(position, t)
  {
  }

  /**
   * Carbon: GetModelCenterWorldPosition (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:69-71). Intentionally leaves position untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} position The output position; left untouched.
   */
  GetModelCenterWorldPosition(position)
  {
  }

  /**
   * Carbon: GetLocalBoundingBox (trinity/trinity/Eve/Renderable/Stretch/EveFiringEffectElementContainer.cpp:73-76). No bounds; leaves both outputs untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} min The output minimum corner; left untouched.
   * @param {vec3} max The output maximum corner; left untouched.
   * @returns {boolean} Always false.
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
   * @param {mat4} transform Receives the identity matrix.
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  static _zero = vec3.create();

  /**
   * Whether this entity currently belongs to a component registry.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}
