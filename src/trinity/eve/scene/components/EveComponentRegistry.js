import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/EveComponentRegistry.h
// Source: trinity/trinity/Eve/EveComponentRegistry.cpp
// Hand-maintained after promotion from generated schema intake.

import { EveComponentCollection } from "./EveComponentCollection.js";
import { EveComponentRequiredMethods, EveComponentType } from "../../EntityComponents.js";
import { ITr2FroxelFogSettings } from "../../child/ITr2FroxelFogSettings.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { ITr2VolumetricRenderable } from "../../../core/ITr2VolumetricRenderable.js";
import { ITr2PostProcessOwner } from "../../../postProcess/ITr2PostProcessOwner.js";
import { IEveInstanceMeshProvider } from "../../instancedMeshManager/IEveInstanceMeshProvider.js";
import { IEveUnboundedRenderable } from "../../IEveUnboundedRenderable.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

/** Indexes Eve entities and their component collections for scene processing. */
@be.define({
  name: "EveComponentRegistry",
  // EveComponentRegistry.h:72-73: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveComponentRegistry_Blue.cpp:10-12, in Carbon's order.
  members: [
    [ be.METHOD, "GetComponentInfo", be.WRAP ]
  ]
})

export class EveComponentRegistry extends IRoot
{

  /** @carbon */
  _componentCollections = [];

  /**
   * m_componentCollectionLoopGuard (mutable std::shared_mutex)
   *
   * @carbon
   */
  componentCollectionLoopGuard = null;

  /**
   * m_registeredEntities (std::vector<EveEntity*>): Carbon exposes no member of this class.
   *
   * @carbon
   */
  registeredEntities = [];

  /**
   * Empties every component collection and detaches all registered entities,
   * resetting their registry link and component state.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveComponentRegistry::Clear");
    for (const collection of this._componentCollections)
    {
      collection.Clear();
    }
    for (const entity of this.registeredEntities)
    {
      if (entity.registry === this)
      {
        // The registry is EveEntity's friend and resets it directly (EveComponentRegistry.cpp:32-34).
        entity.indexInRegistry = -1;
        entity.registry = null;
        entity._componentIndexLookup.clear();
      }
    }
    this.registeredEntities.length = 0;
    TelemetryZone.end(zone);
  }

  /**
   * Carbon `template <typename T> void Clear()` (EveComponentRegistry.h:232-247):
   * empties one component type's collection, first clearing that component's
   * bit from each entity in it. Nothing happens when the collection was never
   * created.
   *
   * @adapted JavaScript names the component explicitly, as RegisterComponent
   *   does, because it has no template specialization. Carbon's collection
   *   loop guard has no counterpart without threads.
   * @param {string} componentName The component type's registered name.
   * @carbon
   */
  Clear__Component(componentName)
  {
    const collection = this.GetComponentCollection(componentName);
    if (collection === null)
    {
      return;
    }
    for (const entity of collection.collection)
    {
      this.RemoveCollectionFromEntityState(collection, entity);
    }
    collection.Clear();
  }

  /**
   * Removes the entity from this registry and adds it back, moving it to the end
   * of the registration order.
   *
   * @implemented
   * @carbon
   * @param {EveEntity} entity The entity to re-register.
   */
  ReRegister(entity)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveComponentRegistry::ReRegister");
    entity.UnRegister(this);
    entity.Register(this);
    TelemetryZone.end(zone);
  }

  /**
   * Adds an entity to the registry and records its index, returning false if the
   * entity is already registered anywhere.
   *
   * @implemented
   * @carbon
   * @param {EveEntity} entity The entity to register.
   * @returns {boolean} True when the entity was added; false when it was already registered.
   */
  Register(entity)
  {
    if (entity.indexInRegistry !== -1)
    {
      return false;
    }
    entity.registry = this;
    entity.indexInRegistry = this.registeredEntities.length;
    this.registeredEntities.push(entity);
    return true;
  }

  /**
   * Removes an entity by swapping the last registered entity into its slot,
   * keeping the entity list dense, and returns false if the entity is not
   * registered here.
   *
   * @implemented
   * @carbon
   * @param {EveEntity} entity The entity to remove.
   * @returns {boolean} True when the entity was removed; false when it is not registered here.
   */
  UnRegister(entity)
  {
    const index = entity.indexInRegistry;
    if (entity.registry !== this || index < 0 || index >= this.registeredEntities.length)
    {
      return false;
    }
    const lastIndex = this.registeredEntities.length - 1;
    if (index !== lastIndex)
    {
      const swappedEntity = this.registeredEntities[lastIndex];
      swappedEntity.indexInRegistry = index;
      this.registeredEntities[index] = swappedEntity;
    }
    this.registeredEntities.pop();
    entity.registry = null;
    entity.indexInRegistry = -1;
    return true;
  }

  /**
   * Drops the entity from every component collection while leaving it registered
   * in the entity list.
   *
   * @implemented
   * @carbon
   * @param {EveEntity} entity The entity whose component memberships are dropped.
   */
  UnRegisterAllComponents(entity)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveComponentRegistry::UnRegisterAllComponents");
    for (const collection of this._componentCollections)
    {
      this.RemoveFromCollection(collection, entity);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Returns the collection for a component name, or null when no collection has
   * been created for it yet.
   *
   * @implemented
   * @carbon
   * @param {string} componentName The component name.
   * @returns {EveComponentCollection|null} The collection, or null.
   */
  GetComponentCollection(componentName)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveComponentRegistry::GetComponentCollection");
    try
    {
      return this._componentCollections.find(collection => collection.name === componentName) ?? null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Adds an entity to the named component's collection, creating the collection
   * on demand, and throws if the entity is not the component's interface - the
   * fail-closed stand-in for Carbon's compile-time RegisterComponent<T>
   * constraint. Components whose interface has a nominal root are checked with
   * BeClasses.DynamicCast against the interface their REGISTER_COMPONENT_TYPE row
   * binds: ReflectionRenderable (ITr2Renderable.h:58), VolumetricRenderable
   * (ITr2VolumetricRenderable.h:55), PostProcessOwner
   * (PostProcess/ITr2PostProcessOwner.h:15) and FroxelFogSettings
   * (Tr2VolumetricsRenderer.h:59). The rest check their pure-virtual method
   * names (EveComponentRequiredMethods).
   *
   * @adapted JavaScript passes Carbon's compile-time component name explicitly because it
   *   has no C++ template specialization.
   * @carbon
   * @param {string} componentName The EveComponentType name of the component.
   * @param {EveEntity} entity The entity to add; it must implement the component's interface.
   * @returns {boolean} True when the entity was added; false when it was already a member.
   */
  RegisterComponent(componentName, entity)
  {
    if (componentName === EveComponentType.ReflectionRenderable)
    {
      if (!BeClasses.DynamicCast(entity, ITr2Renderable))
      {
        throw new TypeError(
          `EveComponentRegistry.RegisterComponent("${componentName}") expects an ITr2Renderable.`);
      }
    }
    else if (componentName === EveComponentType.VolumetricRenderable)
    {
      if (!BeClasses.DynamicCast(entity, ITr2VolumetricRenderable))
      {
        throw new TypeError(
          `EveComponentRegistry.RegisterComponent("${componentName}") expects an ITr2VolumetricRenderable.`);
      }
    }
    else if (componentName === EveComponentType.PostProcessOwner)
    {
      if (!BeClasses.DynamicCast(entity, ITr2PostProcessOwner))
      {
        throw new TypeError(
          `EveComponentRegistry.RegisterComponent("${componentName}") expects an ITr2PostProcessOwner.`);
      }
    }
    else if (componentName === EveComponentType.FroxelFogSettings)
    {
      if (!BeClasses.DynamicCast(entity, ITr2FroxelFogSettings))
      {
        throw new TypeError(
          `EveComponentRegistry.RegisterComponent("${componentName}") expects an ITr2FroxelFogSettings.`);
      }
    }
    else if (componentName === EveComponentType.InstancedMeshProvider)
    {
      if (!BeClasses.DynamicCast(entity, IEveInstanceMeshProvider))
      {
        throw new TypeError(
          `EveComponentRegistry.RegisterComponent("${componentName}") expects an IEveInstanceMeshProvider.`);
      }
    }
    else if (componentName === EveComponentType.UnboundedRenderable)
    {
      if (!BeClasses.DynamicCast(entity, IEveUnboundedRenderable))
      {
        throw new TypeError(
          `EveComponentRegistry.RegisterComponent("${componentName}") expects an IEveUnboundedRenderable.`);
      }
    }
    // Interfaces without a promoted nominal root still fail closed against
    // their pure-virtual surface. Nominal interfaces are handled above.
    else if (Object.hasOwn(EveComponentRequiredMethods, componentName))
    {
      for (const method of EveComponentRequiredMethods[componentName])
      {
        if (!entity[method])
        {
          throw new TypeError(
            `EveComponentRegistry.RegisterComponent("${componentName}"): entity `
            + `${entity.constructor.name} is missing required method ${method}().`);
        }
      }
    }
    let collection = this.GetComponentCollection(componentName);
    if (!collection)
    {
      collection = this.AddCollection(componentName);
    }
    return this.AddToCollection(collection, entity);
  }

  /**
   * Removes an entity from the named component's collection, returning false
   * when no such collection exists.
   *
   * @adapted JavaScript passes Carbon's compile-time component name explicitly because it
   *   has no C++ template specialization.
   * @carbon
   * @param {string} componentName The EveComponentType name of the component.
   * @param {EveEntity} entity The entity to remove.
   * @returns {boolean} True when the entity was removed; false when it was not a member or no collection exists.
   */
  UnRegisterComponent(componentName, entity)
  {
    const collection = this.GetComponentCollection(componentName);
    return collection ? this.RemoveFromCollection(collection, entity) : false;
  }

  /**
   * Creates a collection for a component name and assigns it the next free bit;
   * throws once 32 collections exist because the entity component mask is 32
   * bits wide.
   *
   * @implemented
   * @carbon
   * @param {string} componentName The component name.
   * @returns {EveComponentCollection} The new collection.
   */
  AddCollection(componentName)
  {
    if (this._componentCollections.length >= 32)
    {
      throw new RangeError("EveComponentRegistry supports at most 32 component collections.");
    }
    const collection = EveComponentCollection.create__IdName(this._componentCollections.length, componentName);
    this._componentCollections.push(collection);
    return collection;
  }

  /**
   * Appends an entity to a collection and stores the resulting index on the
   * entity under the collection's bit, returning false if it is already a
   * member.
   *
   * @implemented
   * @carbon
   * @param {EveComponentCollection} collection The collection to append to.
   * @param {EveEntity} entity The entity to append.
   * @returns {boolean} True when the entity was added; false when it was already a member.
   */
  AddToCollection(collection, entity)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveComponentRegistry::AddToCollection");
    try
    {
      if (entity.GetComponentIndex(collection.GetBit()) !== undefined)
      {
        return false;
      }
      const index = collection.Add(entity);
      entity.SetComponentState(collection.GetBit(), index);
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Removes an entity from a collection by swapping the back element into its
   * slot and fixing up the moved entity's stored index, returning false if it
   * was not a member.
   *
   * @implemented
   * @carbon
   * @param {EveComponentCollection} collection The collection to remove from.
   * @param {EveEntity} entity The entity to remove.
   * @returns {boolean} True when the entity was removed; false when it was not a member.
   */
  RemoveFromCollection(collection, entity)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveComponentRegistry::RemoveFromCollection");
    try
    {
      const bit = collection.GetBit();
      const index = entity.GetComponentIndex(bit);
      if (index === undefined)
      {
        return false;
      }
      const swappedEntity = collection.SwapWithBack(index);
      if (swappedEntity)
      {
        swappedEntity.SetComponentState(bit, index);
      }
      entity.RemoveComponentState(bit);
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Returns the live entity array backing the named component collection, or an
   * empty array when the collection does not exist; the array is borrowed and
   * changes as entities register.
   *
   * @implemented
   * @carbon
   * @param {string} componentName The component name.
   * @returns {Array<EveEntity>} The collection's own entity array, or a new empty array.
   */
  GetComponents(componentName)
  {
    const collection = this.GetComponentCollection(componentName);
    return collection ? collection.collection : [];
  }

  /**
   * Returns how many entities are in the named component collection, or 0 when
   * the collection does not exist.
   *
   * @implemented
   * @carbon
   * @param {string} componentName The component name.
   * @returns {number} The entity count, or 0.
   */
  ComponentCount(componentName)
  {
    const collection = this.GetComponentCollection(componentName);
    return collection ? collection.Size() : 0;
  }

  /**
   * Carbon ProcessComponents (EveComponentRegistry.h:250-267, template
   * header-inline): runs the processor over every entity in the named
   * collection, and no-ops when the collection is absent. Carbon resolves the
   * name from the template type and holds a shared_lock; single-threaded JS
   * takes the name directly and needs no lock.
   *
   * @implemented
   * @carbon
   * @param {string} componentName The component name.
   * @param {function(EveEntity): void} processor Called with each entity in the collection.
   */
  ProcessComponents(componentName, processor)
  {
    const collection = this.GetComponentCollection(componentName);
    if (!collection) return;
    for (let i = 0; i < collection.collection.length; i++)
    {
      const component = collection.collection[i];
      processor(component);
    }
  }

  /**
   * Carbon ProcessComponentsUntil (h:270-290): identical to ProcessComponents
   * except it stops at the first processor call that returns true.
   *
   * @implemented
   * @carbon
   * @param {string} componentName The component name.
   * @param {function(EveEntity): boolean} processor Called with each entity until it returns true.
   */
  ProcessComponentsUntil(componentName, processor)
  {
    const collection = this.GetComponentCollection(componentName);
    if (!collection) return;
    for (let i = 0; i < collection.collection.length; i++)
    {
      const component = collection.collection[i];
      if (processor(component)) return;
    }
  }

  /**
   * Carbon RemoveCollectionFromEntityState (EveComponentRegistry.cpp:147-150):
   * clears the collection's bit from the entity's component mask.
   *
   * @implemented
   * @carbon
   * @param {EveComponentCollection} collection The collection whose bit is cleared.
   * @param {EveEntity} entity The entity whose component mask is changed.
   */
  RemoveCollectionFromEntityState(collection, entity)
  {
    entity.RemoveComponentState(collection.GetBit());
  }

  /**
   * Carbon method GetComponentInfo (MAP_METHOD_AND_WRAP).
   *
   * @adapted Returns Carbon's vector of name/count pairs as JavaScript tuple arrays.
   * @returns {Array<Array>} One [name, count] pair per collection.
   */
  GetComponentInfo()
  {
    return this._componentCollections.map(collection => [collection.name, collection.Size()]);
  }

}
