import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.cpp (GetValue rules)
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:10-18
//
// The six typed parameter subclasses live in sibling files (Carbon SOF_PARAM_DECLARE,
// EveSOFData.h:41-60; GetValue rules EveSOFData.cpp:85-102). All persist
// under the same {name, value} attribute names - only the class name and the
// value payload type distinguish them on the wire, so newly authored SOF data
// can carry these node types. Bool/Int/Float broadcast the scalar to all four
// components; Vector2 zero-pads z and w; Vector3 zero-pads w (0, not 1);
// Color passes through unchanged.
import { type } from "#schema";
import { vec4 } from "#math/vec4";

/** Ours: each parameter list's map by name (`EveSOFDataParameter.getMapByName`), kept until `clearMaps`. */
let mapsByList = new WeakMap();

/** Stores a named vector parameter and supports assignment and composition; the typed subclasses flatten to a shader vec4 through `GetValue()`.
 * Native IRoot-only data with a self-only Blue table. Defaults retain native
 * construction; the empty destructor needs no resource or update lifecycle.
 */
@be.define({
  name: "EveSOFDataParameter",
  // EveSOFData.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:12-16, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataParameter extends IRoot
{

  /**
   * Authored shader parameter binding name, also used as the key by Assign; native m_name
   * (BlueSharedString).
   * @type {string}
   */
  @type.sharedString
  name = "";

  /**
   * Owned four-component shader parameter value; GetValue returns an independent copy. Native
   * m_value (Vector4); typed subclasses provide their own value representation.
   * @type {Float32Array}
   */
  @type.vec4
  value = vec4.create();

  /**
   * The parameter as a shader vec4; the typed subclasses override this with
   * their broadcast/zero-pad rules (Carbon virtual GetValue, EveSOFData.h:27).
   *
   * @implemented
   * @returns {Float32Array} Independent vector, matching native return-by-value.
   * @carbon
   */
  GetValue()
  {
    return vec4.clone(this.value);
  }

  /**
   * A parameter list as Carbon's data manager keys it, by name, each as its `GetValue()`, a later parameter of a name
   * replacing an earlier one (`parameters[m_name] = GetValue()`, EveSOFDataMgr.cpp:633-637).
   *
   * Ours: Carbon's data manager copies the list into this map once (LoadHullAreaData); ours builds it on the first
   * request for a list and keeps it until the data manager is given a record (`clearMaps`). Callers read it and never
   * change it. Carbon keys the map by BlueSharedString, whose operator< compares pooled string pointers
   * (BlueSharedString.h:140-143), so it has no data order; ours sorts by name (localeCompare).
   * @param {ArrayLike<EveSOFDataParameter>} parameters A record's parameter list.
   * @returns {Map<string, number[]>} Each parameter's value by name.
   */
  static getMapByName(parameters)
  {
    const kept = mapsByList.get(parameters);
    if (kept !== undefined) return kept;

    const result = new Map();
    for (let index = 0; index < parameters.length; index++)
    {
      result.set(parameters[index].name, Array.from(parameters[index].GetValue()));
    }
    const sorted = new Map([ ...result ].sort(([ left ], [ right ]) => left.localeCompare(right)));
    mapsByList.set(parameters, sorted);
    return sorted;
  }

  /**
   * Ours: drops every map `getMapByName` kept. EveSOFDataMgr's SetData and update doors call it, as a record given
   * again may have changed any of its lists, as Carbon's data manager generates its maps again from the record.
   */
  static clearMaps()
  {
    mapsByList = new WeakMap();
  }

  /**
   * Copies this value into a map under its authored name with an optional
   * prefix.
   * Custom: existing JavaScript SOF map-assignment convenience.
   * @param {object} [out={}] Destination parameter map.
   * @param {string} [prefix=""] Optional authored name prefix.
   * @returns {object} The destination map.
   */
  Assign(out = {}, prefix = "")
  {
    out[prefix ? prefix + this.name : this.name] = Array.from(this.GetValue());
    return out;
  }

  /**
   * Synchronizes a reusable list to base parameter names and copies matching
   * override vectors where present.
   * Custom: existing vector-record composition helper; typed scalar records
   * use their virtual GetValue through Assign instead of this raw-vector path.
   * @param {EveSOFDataParameter[]} [base=[]] Base vector records.
   * @param {EveSOFDataParameter[]|null} [overrides=null] Named overrides.
   * @param {EveSOFDataParameter[]} [out=[]] Reused destination records.
   * @returns {EveSOFDataParameter[]} The destination list.
   */
  static combineArrays(base = [], overrides = null, out = [])
  {
    const validNames = new Set(base.map(value => value.name));
    for (let index = out.length - 1; index >= 0; index--)
    {
      if (!validNames.has(out[index].name)) out.splice(index, 1);
    }
    for (let i = 0; i < base.length; i++)
    {
      const value = base[i];
      let result = out.find(candidate => candidate.name === value.name);
      if (!result)
      {
        result = new this();
        result.name = value.name;
        out.push(result);
      }
      const override = overrides ? overrides.find(candidate => candidate.name === value.name) : undefined;
      vec4.copy(result.value, override ? override.value : value.value);
    }
    return out;
  }

}

