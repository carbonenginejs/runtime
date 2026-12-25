import { exposure as be } from "#be";
import { BlueAsyncRes, IBlueResource, ICacheable } from "#blue";
import { meta, type } from "#schema";

/**
 * A garment's APEX clothing asset, which a `Tr2ClothingActor` holds and binds to its object's rig by bone name.
 *
 * Carbon removed the class with APEX in trinity dbc510a98. Its members and methods are those of
 * `Apex/Tr2ClothingRes.h` (:15-60), `.cpp` and `_Blue.cpp` (:16-50) at dbc510a98~1, as a build without APEX's SDK
 * runs them: 64-bit builds never initialize APEX (`Tr2Apex::InitializeApex`, Apex/Apex.cpp:367-370), so the asset
 * never loads (`InternalLoadFunction`, Apex/Tr2ClothingRes.cpp:43-51, fails with no `g_Tr2Apex`) and every door
 * answers as for no asset. Not ported: the asset's graphical LODs, simulation budget, biggest maximum distance and
 * `SafeReload`, which only read the asset.
 */
export class Tr2ClothingRes extends BlueAsyncRes
{
  /** Carbon's class name; never Function.name. */
  static className = "Tr2ClothingRes";

  /** m_dataSize [READ]: the asset's size in bytes. */
  dataSize = 0;

  /** Carbon's `numBones` [READ]: how many bones the asset names, 0 with no asset (`GetNumBones`). */
  numBones = 0;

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
   * Carbon DoLoad (Apex/Tr2ClothingRes.cpp:157-164 at trinity dbc510a98~1): with `clothingResAsyncLoad` off, its
   * default (cpp:11-12), the load succeeds and the asset is read in DoPrepare.
   *
   * @implemented
   * @returns {number} Native LoadingResult.
   */
  _DoLoad()
  {
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Carbon DoPrepare (Apex/Tr2ClothingRes.cpp:166-173 at trinity dbc510a98~1): reads the asset, which fails with no
   * APEX (`InternalLoadFunction`, cpp:43-51).
   *
   * @adapted no APEX: the read fails, as Carbon's does when APEX is not initialized
   * @returns {boolean} False.
   */
  _DoPrepare()
  {
    return false;
  }

  /**
   * The APEX asset: none without APEX.
   * Carbon GetAsset (Apex/Tr2ClothingRes.cpp:225-228 at trinity dbc510a98~1).
   *
   * @adapted no APEX: there is never an asset
   * @returns {null}
   */
  GetAsset()
  {
    return null;
  }

  /**
   * How many bones the asset names: 0 with no asset.
   * Carbon GetNumBones (Apex/Tr2ClothingRes.cpp:215-223 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {number}
   */
  GetNumBones()
  {
    return this.numBones;
  }

  /**
   * A bone the asset names, by its index: "" with no asset.
   * Carbon GetBoneName (Apex/Tr2ClothingRes.cpp:290-303 at trinity dbc510a98~1).
   *
   * @adapted no APEX: there is never an asset, so the name is always ""
   * @param {number} _ix The bone's index.
   * @returns {string}
   */
  GetBoneName(_ix)
  {
    return "";
  }

  /**
   * Maps each bone the asset names to its index in the animation's bone list; nothing with no asset.
   * Carbon BindToRig (Apex/Tr2ClothingRes.cpp:269-288 at trinity dbc510a98~1).
   *
   * @adapted no APEX: there is never an asset, so it maps nothing
   * @param {string[]|null} _boneList The animation's bone names.
   * @param {number} _numBones How many there are.
   * @param {number[]} _boneMap Receives, by the asset's bone index, the animation bone index.
   * @returns {void}
   */
  BindToRig(_boneList, _numBones, _boneMap)
  {
  }
}

meta.decorateField(Tr2ClothingRes, "dataSize", type.uint32);
meta.decorateField(Tr2ClothingRes, "numBones", type.int32);

be.define({
  name: "Tr2ClothingRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.ICACHEABLE_METHODS ],
    [ be.ATTR, "dataSize", be.READ ],
    [ be.PROP_RO, "numBones" ],
    [ be.METHOD, "GetBoneName", be.WRAP ]
  ],
  inherit: [ BlueAsyncRes, ICacheable ]
})(Tr2ClothingRes);
// Carbon: Tr2ClothingRes::ExposeToBlue (Apex/Tr2ClothingRes_Blue.cpp:18-50 at trinity dbc510a98~1).
