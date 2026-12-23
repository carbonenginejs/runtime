import { exposure as be } from "#be";
import { BlueAsyncRes, IBlueResource, ICacheable, blue } from "#blue";
import { meta, type } from "#schema";
import { CjsClothFormat } from "#resource/formats/cloth";
import { CjsGr2Format } from "#resource/formats/gr2";
import { CjsCharacterClothBuilder } from "../../cloth/CjsCharacterClothBuilder.js";
import { CjsCharacterClothConstructor } from "../../cloth/CjsCharacterClothConstructor.js";

/**
 * A garment's cloth data: the grid, its links in colour order, pins, follow, capsules and the helper joints with each
 * vertex's weights, from a cloth document (`CjsClothFormat`) that `CjsCharacterClothBuilder` writes, or
 * built from a garment's mesh when its path is `dynamic:/cloth/` (`CjsCharacterClothConstructor`). A `Tr2ClothingActor`
 * holds one and binds it to its object's rig by bone name.
 *
 * Carbon removed the class with APEX in trinity dbc510a98. Its members and methods are those of
 * `Apex/Tr2ClothingRes.h` (:15-60), `.cpp` and `_Blue.cpp` (:16-50) at dbc510a98~1, where it held an APEX clothing
 * asset. Ours holds a document of ours. Not ported: the asset's graphical LODs, simulation budget, biggest maximum
 * distance and `SafeReload`, which were APEX's, and the `numBones` property (`GetNumBones` is here).
 */
export class Tr2ClothingRes extends BlueAsyncRes
{
  /** Carbon's class name; never Function.name. */
  static className = "Tr2ClothingRes";

  /** m_dataSize [READ]: the document's size in bytes (Carbon: the APEX asset's). */
  dataSize = 0;

  /** The document, or null until loaded. Carbon holds the APEX asset (`m_asset`). */
  _asset = null;

  /**
   * The bones the document names, each once: its skin bones, its follow bone, then its capsules' bones. Carbon asks
   * the APEX asset for its used bones (`getNumUsedBones`, `getBoneName`).
   */
  _bones = [];

  /**
   * Carbon IsMemoryUsageKnown (Apex/Tr2ClothingRes.cpp:33-36 at trinity dbc510a98~1): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon GetMemoryUsage (Apex/Tr2ClothingRes.cpp:38-41 at trinity dbc510a98~1): the data's size.
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this.dataSize;
  }

  /**
   * Opens the resource's bytes: for a `dynamic:/cloth/` path, the source `.gr2` file's, read through resMan; else the
   * base class's.
   *
   * Ours: Carbon has no dynamic cloth path.
   * @returns {Promise<boolean>} True once the bytes are read.
   */
  async _DoOpenStream()
  {
    const prefix = CjsCharacterClothConstructor.prefix;
    if (!this.GetPath().startsWith(prefix)) return super._DoOpenStream();

    const request = CjsCharacterClothConstructor.parseQuery(this.GetPath().slice(prefix.length));
    if (request === null) throw new Error("Invalid dynamic cloth path: " + this.GetPath());
    const attempt = blue.resMan._GetResourceLoad(this);
    const data = await blue.resMan.ReadResource(request.path);
    blue.resMan._AssertResourceLoad(this, attempt);
    this._dataStream = { form: "bytes", data };
    return true;
  }

  /**
   * Carbon DoLoad (Apex/Tr2ClothingRes.cpp:157-164 at trinity dbc510a98~1): reads the document with the cloth reader,
   * which refuses another type or version; the load then fails. For a `dynamic:/cloth/` path it builds the document
   * from the named mesh of the source file instead, failing when the file has no such mesh.
   *
   * @adapted reads here, where the resource holds its bytes; Carbon read in DoPrepare unless its
   *   `clothingResAsyncLoad` setting, off by default, moved the read here (cpp:11-12, 166-173).
   * @returns {number} Native LoadingResult.
   */
  _DoLoad()
  {
    const data = this._dataStream.data, prefix = CjsCharacterClothConstructor.prefix;
    let asset;
    if (this.GetPath().startsWith(prefix))
    {
      const request = CjsCharacterClothConstructor.parseQuery(this.GetPath().slice(prefix.length));
      const source = CjsCharacterClothBuilder.sourceFromGranny(CjsGr2Format.read(CjsGr2Format.readRaw(data), { emit: "json" }), request.mesh);
      asset = source === null ? null : CjsCharacterClothBuilder.build(source);
    }
    else
    {
      asset = CjsClothFormat.read(data);
    }
    if (asset === null) return BlueAsyncRes.LoadingResult.LR_FAILED;

    this.dataSize = data.byteLength;
    this._asset = asset;
    this._bones = [];
    for (const name of [ ...asset.skinBones, asset.followBone, ...asset.capsules.flatMap(capsule => capsule.bones) ])
    {
      if (!this._bones.includes(name)) this._bones.push(name);
    }
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Carbon DoPrepare (Apex/Tr2ClothingRes.cpp:166-173 at trinity dbc510a98~1): nothing left to prepare once read.
   *
   * @implemented
   * @returns {boolean} True.
   */
  _DoPrepare()
  {
    return true;
  }

  /**
   * The cloth document, or null until loaded.
   * Carbon GetAsset (Apex/Tr2ClothingRes.cpp:225-228 at trinity dbc510a98~1).
   *
   * @adapted returns the document, where Carbon returns its APEX asset.
   * @returns {object|null}
   */
  GetAsset()
  {
    return this._asset;
  }

  /**
   * How many bones the document names.
   * Carbon GetNumBones (Apex/Tr2ClothingRes.cpp:215-223 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {number} 0 until loaded.
   */
  GetNumBones()
  {
    return this._asset !== null ? this._bones.length : 0;
  }

  /**
   * A bone the document names, by its index.
   * Carbon GetBoneName (Apex/Tr2ClothingRes.cpp:290-303 at trinity dbc510a98~1).
   *
   * @implemented
   * @param {number} ix The bone's index.
   * @returns {string} Its name, or "" until loaded or past the last.
   */
  GetBoneName(ix)
  {
    if (this._asset === null || ix >= this._bones.length) return "";
    return this._bones[ix];
  }

  /**
   * Maps each bone the document names to its index in the animation's bone list. A bone the list lacks stays at 0, as
   * Carbon resizes the map with zeros (Apex/Tr2ClothingRes.cpp:276-278).
   * Carbon BindToRig (Apex/Tr2ClothingRes.cpp:269-288 at trinity dbc510a98~1).
   *
   * @implemented
   * @param {string[]|null} boneList The animation's bone names.
   * @param {number} numBones How many there are.
   * @param {number[]} boneMap Receives, by the document's bone index, the animation bone index.
   * @returns {void}
   */
  BindToRig(boneList, numBones, boneMap)
  {
    if (this._asset === null || boneList === null) return;

    boneMap.length = this._bones.length;
    boneMap.fill(0);
    for (let i = 0; i < numBones; i++)
    {
      const ix = this._bones.indexOf(boneList[i]);
      if (ix !== -1) boneMap[ix] = i;
    }
  }
}

meta.decorateField(Tr2ClothingRes, "dataSize", type.uint32);

be.define({
  name: "Tr2ClothingRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.ICACHEABLE_METHODS ],
    [ be.ATTR, "dataSize", be.READ ],
    [ be.METHOD, "GetBoneName", be.WRAP ]
  ],
  inherit: [ BlueAsyncRes, ICacheable ]
})(Tr2ClothingRes);
// Carbon: Tr2ClothingRes::ExposeToBlue (Apex/Tr2ClothingRes_Blue.cpp:18-50 at trinity dbc510a98~1).
