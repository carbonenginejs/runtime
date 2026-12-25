import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:752-760
import { type } from "#schema";

/** Ours: each texture list's map by name (`EveSOFDataTexture.getMapByName`), kept until `clearMaps`. */
let mapsByList = new WeakMap();

/**
 * Stores a named texture binding and supports assignment and composition.
 * Native IRoot-only data with a self-only Blue table. The authored path is a
 * string, not a held resource; empty constructor/destructor need no lifecycle.
 */
@be.define({
  name: "EveSOFDataTexture",
  // EveSOFData.h:94-95: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:754-758, in Carbon's order.
  members: [
    [ be.ATTR, "resFilePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataTexture extends IRoot
{

  /** m_resFilePath (std::string) [READWRITE, PERSIST] */
  @type.path("TriTextureRes")
  resFilePath = "";

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * Writes this resource path into a map under its authored texture name.
   * Custom: existing SOF map-assignment helper; native texture records are data only.
   * @param {object} [out={}] Destination texture map.
   * @returns {object} The supplied map.
   */
  Assign(out = {})
  {
    out[this.name] = this.resFilePath;
    return out;
  }

  /**
   * A texture list as Carbon's data manager keys it, by name, a later texture of a name replacing an earlier one
   * (`textures[m_name] = ...`, EveSOFDataMgr.cpp:625-632).
   *
   * Ours: Carbon's data manager copies the list into this map once (LoadHullAreaData); ours builds it on the first
   * request for a list and keeps it until the data manager is given a record (`clearMaps`). Callers read it and never
   * change it. Carbon keys the map by BlueSharedString, whose operator< compares pooled string pointers
   * (BlueSharedString.h:140-143), so it has no data order; ours sorts by name (localeCompare).
   * @param {ArrayLike<EveSOFDataTexture>} textures A record's texture list.
   * @returns {Map<string, EveSOFDataTexture>} The textures by name.
   */
  static getMapByName(textures)
  {
    const kept = mapsByList.get(textures);
    if (kept !== undefined) return kept;

    const result = new Map();
    for (let index = 0; index < textures.length; index++) result.set(textures[index].name, textures[index]);
    const sorted = new Map([ ...result ].sort(([ left ], [ right ]) => left.localeCompare(right)));
    mapsByList.set(textures, sorted);
    return sorted;
  }

  /**
   * Ours: drops every map `getMapByName` kept. EveSOFDataMgr's SetData and update doors call it, as a record given
   * again may have changed any of its lists.
   */
  static clearMaps()
  {
    mapsByList = new WeakMap();
  }

  /**
   * A texture list as Carbon's data manager keeps it, each texture's TextureData (its resource path) by name, a later
   * texture of a name replacing an earlier one (EveSOFDataMgr.cpp:704-709, :1493-1500).
   *
   * Ours: Carbon's data manager copies the list into this map once; ours reads the record's own list, sorted by name as
   * getMapByName sorts.
   * @param {ArrayLike<EveSOFDataTexture>} textures A record's texture list.
   * @returns {Map<string, {resFilePath: string}>} Each texture's resource path by name.
   */
  static getTextureDataByName(textures)
  {
    const result = new Map();
    for (let index = 0; index < textures.length; index++)
    {
      result.set(textures[index].name, { resFilePath: textures[index].resFilePath });
    }
    return new Map([ ...result ].sort(([ left ], [ right ]) => left.localeCompare(right)));
  }

  /**
   * Synchronizes a reusable list to base texture names and selects each matching
   * override path when truthy.
   * Custom: existing JavaScript SOF composition helper, not a native record method.
   * @param {EveSOFDataTexture[]} [base=[]] Base texture records.
   * @param {EveSOFDataTexture[]|null} [overrides=null] Named overrides.
   * @param {EveSOFDataTexture[]} [out=[]] Reused output records.
   * @returns {EveSOFDataTexture[]} The output list.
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
      result.resFilePath = override && override.resFilePath ? override.resFilePath : value.resFilePath;
    }
    return out;
  }

}

