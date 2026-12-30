// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp
//
// The model-values predicates and the literal-$ref marker, shared by EveSOF
// and SofValuesBuilder. They live here rather than on either of them so that
// splitting the builder out does not put the two modules in an import cycle.


// A model-values record may legitimately own a `$ref` field: only `_ref` is
// reserved by that format. Mark such records while they sit in the builder's
// node table so its reference walker does not reinterpret their data. Symbols
// never appear in the JSON output.
export const VALUES_LITERAL_DOLLAR_REF = Symbol("values-literal-dollar-ref");

/**
 * Tests whether a value is an object with a nonempty model type tag.
 *
 * @param {*} value The value to test.
 * @returns {boolean} True for a non-array object with an own, non-empty string `_type`.
 */
export function IsModelValuesRoot(value)
{
  return Boolean(value)
    && typeof value === "object"
    && !Array.isArray(value)
    && Object.hasOwn(value, "_type")
    && typeof value._type === "string"
    && value._type.length > 0;
}

/**
 * Tests whether a value is an object with a model reference tag.
 *
 * @param {*} value The value to test.
 * @returns {boolean} True for a non-array object with an own `_ref`.
 */
export function IsModelValuesReference(value)
{
  return Boolean(value)
    && typeof value === "object"
    && !Array.isArray(value)
    && Object.hasOwn(value, "_ref");
}

/** The SOF lists that hold space-object children: `EveSpaceObject2.effectChildren` and `EveChildContainer.objects`. */
/**
 * A loaded file's values as plain values for a build: each `{ _ref }` becomes the object that carries its `_id`, and
 * the `_id` labels go, so the build's ToValues numbers them with the rest. Each call makes new objects, so every
 * call is a separate copy.
 *
 * Ours: Carbon copies the loaded object and shares by pointer (EveSOF.cpp:2040-2046); values share by object identity.
 * An alias resolves by _ref alone. Its session _guid is ignored.
 *
 * @param {object} values A values root carrying `_type`, with fragment-local `_id`/`_ref` labels.
 * @returns {object} The plain values, sharing by identity.
 * @throws {TypeError} For an `_id` without `_type`, a repeated `_id`, a reference with keys beyond `_ref` and
 *   optional `_guid`, or a `_ref` with no `_id`.
 */
export function ResolveValuesIdentity(values)
{
  const byId = new Map();
  // Each `{ _ref }` met before the object it names, as holder, key and `_ref`: patched once the copy is made.
  const forward = [];
  const copy = (value, holder, key) =>
  {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value))
    {
      const result = [];
      for (let i = 0; i < value.length; i++) result.push(copy(value[i], result, i));
      return result;
    }
    const keys = Object.keys(value);
    if (Object.hasOwn(value, "_ref"))
    {
      for (let i = 0; i < keys.length; i++)
      {
        if (keys[i] !== "_ref" && keys[i] !== "_guid")
        {
          throw new TypeError("EveSOF values fragment reference must contain only _ref and an optional _guid");
        }
      }
      const target = byId.get(value._ref);
      if (target !== undefined) return target;
      forward.push(holder, key, value._ref);
      return null;
    }

    const result = {};
    for (let i = 0; i < keys.length; i++)
    {
      const name = keys[i];
      if (name !== "_id") result[name] = copy(value[name], result, name);
    }
    if (Object.hasOwn(value, "$ref")) result[VALUES_LITERAL_DOLLAR_REF] = true;
    if (value._id !== undefined && value._id !== null)
    {
      if (!Object.hasOwn(value, "_type")) throw new TypeError("EveSOF values fragment requires _type on every identified model");
      if (byId.has(value._id)) throw new TypeError(`EveSOF values fragment contains duplicate _id ${JSON.stringify(value._id)}`);
      byId.set(value._id, result);
    }
    return result;
  };
  const resolved = copy(values, null, null);

  for (let i = 0; i < forward.length; i += 3)
  {
    const target = byId.get(forward[i + 2]);
    if (target === undefined) throw new TypeError(`EveSOF values fragment _ref ${JSON.stringify(forward[i + 2])} does not exist`);
    forward[i][forward[i + 1]] = target;
  }
  return resolved;
}

const CHILD_LIST_KEYS = Object.freeze([ "effectChildren", "objects" ]);

/**
 * A copy of SOF values without the children's `partTag`, which no reader takes (Carbon's row is READONLY);
 * `ApplyChildPartTags` sets it by call once the object exists. Interim, until values can force a write through a setter.
 *
 * @param {object} values The SOF values.
 * @returns {object} A shallow copy without `partTag`, its `effectChildren` and `objects` children copied the same
 *   way.
 */
export function WithoutChildPartTags(values)
{
  const copy = { ...values };
  delete copy.partTag;
  for (let i = 0; i < CHILD_LIST_KEYS.length; i++)
  {
    const key = CHILD_LIST_KEYS[i];
    if (Array.isArray(copy[key])) copy[key] = copy[key].map(WithoutChildPartTags);
  }
  return copy;
}

/**
 * Takes SetupAudio's requests out of the reader's copy (WithoutChildPartTags). Until values can force a
 * setter call, the applied factor must start at one (AudGameObjResource.cpp:30,551-569).
 * @param {object} values Copied SOF holders, whose observer records may still be shared.
 * @param {number} [firstChild] For BuildChild, the first new effect child. Skip the owner's own observers.
 * @returns {Array<{path: Array<string|number>, scalingFactor: number}>} New observers and their requested factors.
 */
export function TakeSofEmitterScaling(values, firstChild)
{
  const requests = [];
  function visit(holder, path)
  {
    if (holder.observers)
    {
      holder.observers = holder.observers.map((local, index) =>
      {
        const emitter = local.observer;
        if (!emitter || emitter._type !== "AudEmitter") return local;
        const { scalingFactor, ...observer } = emitter;
        requests.push({ path: path.concat("observers", index), scalingFactor });
        return { ...local, observer };
      });
    }
    visitChildren(holder, path, 0);
  }

  function visitChildren(holder, path, start)
  {
    for (let j = 0; j < CHILD_LIST_KEYS.length; j++)
    {
      const key = CHILD_LIST_KEYS[j];
      const children = holder[key];
      if (!children) continue;
      for (let i = start; i < children.length; i++)
      {
        const child = children[i];
        if (child._type !== "EveChildContainer") continue;
        // Loaded children are stamped SOF (EveSOF.cpp:2060,2224). Only the generated placement roots
        // also carry that stamp (:226-228,282-283). Leave loaded subtrees' persisted factors alone
        // (AudGameObjResource_Blue.cpp:22), including their nested observers.
        if (child.origin === 1 && !child.isPlacementRoot) continue;
        visit(child, path.concat(key, i));
      }
    }
  }

  if (firstChild === undefined) visit(values, []);
  else visitChildren(values, [], firstChild);
  return requests;
}

/**
 * Sets each built child's part tag from its values with Carbon's SetPartTag, as Carbon's SOF does
 * (EveSOF.cpp:370, :396, :4006). The object's child lists hold the values' children in the same order.
 *
 * @param {object} values The values the object was built from.
 * @param {object} object The built object, whose child lists hold the values' children in the same order.
 */
export function ApplyChildPartTags(values, object)
{
  for (let j = 0; j < CHILD_LIST_KEYS.length; j++)
  {
    const key = CHILD_LIST_KEYS[j];
    const items = values[key];
    if (!Array.isArray(items)) continue;
    for (let i = 0; i < items.length; i++)
    {
      const child = object[key].GetAt(i);
      if (Object.hasOwn(items[i], "partTag")) child.SetPartTag(items[i].partTag);
      ApplyChildPartTags(items[i], child);
    }
  }
}

/**
 * Hands each mesh record a build made to the shared meshes' `AddMesh`, as Carbon's SOF does (EveSOF.cpp:462-476,
 * 4113-4125). It loads the geometry, sets the flags the passes ask for and joins a mesh like one already there. The
 * values hold the records as data, so the object build takes the new ones off and adds them by call.
 * @param {object} values The values the object was built from.
 * @param {object} object The object, whose effect children are the values' in the same order.
 * @param {object|null} [before=null] The object's values before the build, whose records are already added; null for a
 *   new object.
 */
export function AddSharedMeshes(values, object, before = null)
{
  if (!Array.isArray(values.effectChildren)) return;

  for (let i = 0; i < values.effectChildren.length; i++)
  {
    if (values.effectChildren[i]._type !== "EveChildInstancedMeshes") continue;

    const held = before !== null && i < before.effectChildren.length ? before.effectChildren[i].meshes.length : 0;
    const child = object.effectChildren.GetAt(i);
    const removed = child.meshes.splice(held);
    for (let j = 0; j < removed.length; j++)
    {
      const mesh = removed[j];
      child.AddMesh(mesh.geometryPath, mesh.castsShadow, mesh.reflectionMode, mesh.meshIndex, mesh.areas,
        mesh.instances.map(instance => instance.transform), mesh.sofHullName, mesh.sofLocatorSetName,
        mesh.partTags[0] ?? 0, mesh.ownedLocatorSets, mesh.armorDamageShader);
    }
  }
}

/**
 * Copies each child's `partTag` from SOF values onto the same child in other values of the same graph, such as
 * `GetValues` output, which leaves the READONLY row out.
 *
 * @param {object} source The SOF values carrying the part tags.
 * @param {object} target Values of the same graph, written in place.
 */
export function CopyChildPartTags(source, target)
{
  for (let j = 0; j < CHILD_LIST_KEYS.length; j++)
  {
    const key = CHILD_LIST_KEYS[j];
    const items = source[key];
    if (!Array.isArray(items)) continue;
    for (let i = 0; i < items.length; i++)
    {
      if (Object.hasOwn(items[i], "partTag")) target[key][i].partTag = items[i].partTag;
      CopyChildPartTags(items[i], target[key][i]);
    }
  }
}

/**
 * A copy of SOF values without the `layout` and `rows` the SOF stores on each `Tr2RuntimeInstanceData`, and where
 * each came from. Carbon fills instance data by call (EveSOF.cpp:2334-2339: SetLayout, GetData, UpdateData) and has
 * no member for either, so the values hold them for now (interim) and the object build
 * makes the calls (`ApplyInstanceData`). The copy shares every node it does not change.
 * @param {object} values SOF values.
 * @returns {{ values: object, taken: Array<{ path: Array<string|number>, layout: object[], rows: Array }> }}
 */
export function TakeInstanceData(values)
{
  const taken = [];
  return { values: takeInstanceData(values, [], taken), taken };
}

// `path` is one stack the walk pushes and pops; a taken entry keeps a copy.
function takeInstanceData(value, path, taken)
{
  if (Array.isArray(value))
  {
    let copy = null;
    for (let index = 0; index < value.length; index++)
    {
      const item = value[index];
      if (item === null || typeof item !== "object") continue;
      path.push(index);
      const next = takeInstanceData(item, path, taken);
      path.pop();
      if (next === item) continue;
      copy ??= value.slice();
      copy[index] = next;
    }
    return copy ?? value;
  }
  if (value === null || typeof value !== "object") return value;

  let copy = null;
  if (value._type === "Tr2RuntimeInstanceData" && Object.hasOwn(value, "rows"))
  {
    const { layout, rows, ...rest } = value;
    taken.push({ path: path.slice(), layout, rows });
    copy = rest;
  }
  const source = copy ?? value;
  const sourceKeys = Object.keys(source);
  for (let i = 0; i < sourceKeys.length; i++)
  {
    const key = sourceKeys[i];
    const child = source[key];
    if (child === null || typeof child !== "object") continue;
    path.push(key);
    const next = takeInstanceData(child, path, taken);
    path.pop();
    if (next === child) continue;
    copy ??= { ...value };
    copy[key] = next;
  }
  return copy ?? value;
}

/**
 * Fills each built `Tr2RuntimeInstanceData` from what `TakeInstanceData` took, with Carbon's exposed calls in
 * Carbon's order: the layout, the rows, then UpdateData (EveSOF.cpp:2334-2339; SetElementLayout and SetData are the
 * Python forms of SetLayout and the GetData copy, Tr2RuntimeInstanceData_Blue.cpp:424-480). A path's names are the
 * values' exposed names; a number is a list index.
 * @param {object} object The object built from the values.
 * @param {Array<{ path: Array<string|number>, layout: object[], rows: Array }>} taken What TakeInstanceData took.
 */
export function ApplyInstanceData(object, taken)
{
  for (let i = 0; i < taken.length; i++)
  {
    const entry = taken[i];
    const path = entry.path, layout = entry.layout, rows = entry.rows;
    let target = object;
    for (let j = 0; j < path.length; j++)
    {
      const step = path[j];
      target = typeof step === "number" ? target.GetAt(step) : target[step];
    }
    target.SetElementLayout(layout);
    target.SetData(rows);
    target.UpdateData();
  }
}

/**
 * Puts what `TakeInstanceData` took back into other values of the same graph, such as `GetValues` output.
 * @param {object} values The values.
 * @param {Array<{ path: Array<string|number>, layout: object[], rows: Array }>} taken What TakeInstanceData took.
 */
export function PutInstanceData(values, taken)
{
  for (let i = 0; i < taken.length; i++)
  {
    const entry = taken[i];
    const path = entry.path, layout = entry.layout, rows = entry.rows;
    let target = values;
    for (let j = 0; j < path.length; j++)
    {
      const step = path[j];
      target = target[step];
    }
    target.layout = layout;
    target.rows = rows;
  }
}
