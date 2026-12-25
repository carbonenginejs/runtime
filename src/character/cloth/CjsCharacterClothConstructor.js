import { IBlueDynamicResourceConstructor } from "#blue";
import { meta } from "#schema";
import { GeometryIO } from "#geometryio";
import { CjsCharacterClothBuilder } from "./CjsCharacterClothBuilder.js";
import { Tr2ClothingRes } from "../trinity/resources/Tr2ClothingRes.js";

/**
 * `dynamic:/cloth/<mesh>/<source>`: a garment's cloth data built in the browser from one mesh of a `.gr2` file, such as
 * `dynamic:/cloth/SkirtShape/res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2`. The
 * resource reads the source through resMan, and its load has the document built here (`build`), so a garment needs
 * no cloth file; a `.json` document requested with `cloth` is the file form.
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
   * A cloth document built from one mesh of a `.gr2` file's bytes (`CjsCharacterClothBuilder`), grid about the
   * skeleton's follow bone.
   * @param {Uint8Array} bytes The file's bytes.
   * @param {string} meshName The cloth mesh's name.
   * @returns {object|null} The document, or null when geometryio has no gr2 reader, the file has no mesh of that name
   *   or its skeleton no follow bone.
   */
  static build(bytes, meshName)
  {
    const Gr2 = GeometryIO.getGeometryHandler("gr2");
    if (Gr2 === null) return null;
    const source = CjsCharacterClothBuilder.sourceFromGranny(Gr2.read(Gr2.readRaw(bytes), { emit: "json" }), meshName);
    return source === null ? null : CjsCharacterClothBuilder.build(source);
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
