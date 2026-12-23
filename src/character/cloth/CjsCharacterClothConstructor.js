import { IBlueDynamicResourceConstructor } from "#blue";
import { meta } from "#schema";
import { Tr2ClothingRes } from "../trinity/resources/Tr2ClothingRes.js";

/**
 * `dynamic:/cloth/<mesh>/<source>`: a garment's cloth data built in the browser from one mesh of a `.gr2` file, such as
 * `dynamic:/cloth/SkirtShape/res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2`. The
 * resource reads the source through resMan and builds its document with `CjsCharacterClothBuilder`, so a garment
 * needs no cloth file; a `.json` document requested with `cloth` is the file form.
 *
 * Kept in the cache after release: rebuilding means reading the source and building again.
 *
 * Ours, in the shape of Carbon's dynamic resource constructors (`IBlueDynamicResourceConstructor`), as
 * `dynamic:/mesh/` is `CjsMeshConstructor`'s.
 */
export class CjsCharacterClothConstructor extends IBlueDynamicResourceConstructor
{
  /** The prefix a cloth path starts with. */
  static prefix = "dynamic:/cloth/";

  /**
   * Built cloth data costs a read and a build to make again, so it is kept.
   *
   * @implemented
   * @returns {boolean} Always true.
   */
  IsCacheable()
  {
    return true;
  }

  /**
   * Makes the resource; its load reads the source and builds the document.
   *
   * @implemented
   * @param {string} query The mesh's name and the source's path, after the prefix.
   * @returns {Tr2ClothingRes} The resource.
   */
  GetResource(query)
  {
    const resource = new Tr2ClothingRes();
    resource.Initialize(CjsCharacterClothConstructor.prefix + query, "");
    return resource;
  }

  /**
   * A cloth path's mesh name and source path.
   * @param {string} query The path after the prefix.
   * @returns {{ mesh: string, path: string }|null} Null unless it is `<mesh>/<a .gr2 path>`.
   */
  static parseQuery(query)
  {
    const match = /^([^/]+)\/(.+\.gr2)$/iu.exec(String(query).trim());
    return match === null ? null : { mesh: match[1], path: match[2] };
  }

  /**
   * The cloth path for one mesh of a `.gr2` file.
   * @param {string} meshName The mesh's name.
   * @param {string} sourcePath The file's path.
   * @returns {string} The path.
   */
  static clothPath(meshName, sourcePath)
  {
    return `${CjsCharacterClothConstructor.prefix}${meshName}/${sourcePath}`;
  }
}

meta.define({
  name: "CjsCharacterClothConstructor",
  interfaces: [ IBlueDynamicResourceConstructor ]
})(CjsCharacterClothConstructor);
