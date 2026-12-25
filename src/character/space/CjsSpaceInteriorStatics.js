import { EveChildMesh } from "../../trinity/eve/child/EveChildMesh.js";
import { CjsInteriorStaticReader } from "../formats/CjsInteriorStaticReader.js";

/**
 * Builds an Incarna static's detail meshes as space `EveChildMesh` children, for a host to append to a
 * `CjsSpaceInteriorCell`'s `objects`: one per detail mesh, placed in the cell's space, its colour areas on the space
 * entries for their Incarna material (`res:/graphics/effect/cjs/interior/`). An opaque area takes its matching
 * normal-depth area's inputs too, as its entry draws Depth itself; the authored Main inputs win where both name one.
 * Texture parameters become the effect's resources, the rest its parameters, each kept as authored.
 *
 * Ours: Carbon draws Incarna statics only in its interior scene; in a space scene they are Eve children.
 *
 * Modelled on: EveSOF::FillMeshAreaVector (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:778-901)
 */
export class CjsSpaceInteriorStatics
{
  /** The space entry each opaque Incarna material draws with. */
  static opaqueEntries = new Map([
    [ "IncarnaDetailed", "incarnadetailed" ],
    [ "IncarnaSimple", "incarnasimple" ],
    [ "Simple", "incarnascreen" ]
  ]);

  /** The space entry each transparent Incarna material draws with. */
  static glassEntries = new Map([
    [ "IncarnaDetailedTransparent", "incarnadetailedtransparent" ],
    [ "IncarnaSimpleTransparent", "incarnasimpletransparent" ]
  ]);

  /** The folder the space entries are served from. */
  static entryFolder = "res:/graphics/effect/cjs/interior/";

  /**
   * Reads a static's Black file through Blue's paths into its record (`CjsInteriorStaticReader`, through
   * `BlackReader.CreateObjectFromFile`).
   *
   * @param {string} path The static's `res:` path.
   * @returns {Promise<object>} The `Tr2InteriorStatic` record.
   * @throws {Error} When the file cannot be opened or read.
   */
  static load(path)
  {
    return new CjsInteriorStaticReader().CreateObjectFromFile(path);
  }

  /**
   * The static's detail meshes as `EveChildMesh` children, each placed by the translation and rotation in its cell's
   * space, and each casting shadows as the one flag it is given says, as `EveSOF` sets each child mesh's from its DNA's
   * one flag (EveSOF.cpp:384, :2528). The host passes its interior's `castShadow`; a later change of it reaches the
   * statics when they are built again, as a DNA change does.
   *
   * @param {object} record The `Tr2InteriorStatic` record (`load`).
   * @param {ArrayLike<number>} translation The static's position in its cell.
   * @param {ArrayLike<number>} rotation The static's rotation in its cell, a unit quaternion.
   * @param {boolean} castShadow Whether each mesh casts shadows.
   * @returns {EveChildMesh[]} The meshes.
   * @throws {Error} For a material without a space entry, a situation its entry does not draw, or a colour area with
   *   no matching normal-depth area.
   */
  static buildMeshes(record, translation, rotation, castShadow)
  {
    return record.detailMeshes.map(mesh =>
    {
      const normals = new Map();
      for (const area of mesh.depthNormalAreas ?? []) normals.set(area.index ?? 0, area);
      const opaqueAreas = (mesh.opaquePrepassAreas ?? []).map(area =>
      {
        const normal = normals.get(area.index ?? 0);
        if (!normal || (normal.count ?? 1) !== (area.count ?? 1)) throw new Error("No matching normal-depth area for " + area.name);
        return CjsSpaceInteriorStatics.areaValues(area, normal);
      });
      const transparentAreas = (mesh.transparentAreas ?? []).map(area => CjsSpaceInteriorStatics.areaValues(area, null));
      return EveChildMesh.from({
        name: mesh.name,
        castShadow,
        translation: Array.from(translation),
        rotation: Array.from(rotation),
        mesh: { _type: "Tr2Mesh", name: mesh.name, geometryResPath: mesh.geometryResPath, meshIndex: mesh.meshIndex, opaqueAreas, transparentAreas }
      });
    });
  }

  /**
   * One colour area's values on its space entry: the authored area, its effect the entry with the material's inputs,
   * and for an opaque area its normal-depth area's inputs first.
   *
   * @param {object} area The colour area record.
   * @param {object|null} normal The matching normal-depth area, or null for a transparent area.
   * @returns {object} The area's values.
   * @throws {Error} For a material without a space entry, or a situation its entry does not draw.
   */
  static areaValues(area, normal)
  {
    const material = area.effect, name = material.highLevelShaderName, situation = material.defaultSituation ?? "";
    const entry = (normal ? CjsSpaceInteriorStatics.opaqueEntries : CjsSpaceInteriorStatics.glassEntries).get(name);
    if (!entry) throw new Error("No space entry for the Incarna material " + name);

    // The situations each entry draws: the screen's animated glow, an opaque material's plain row or the simple
    // material's oil film, and the glass's two-sided flat-normal row.
    const drawn = normal
      ? (name === "Simple" ? situation === "ReflectionGlow AnimatedGlow" : situation === "" || (name === "IncarnaSimple" && situation === "Prepass OilFilm"))
      : situation === "TwoSided SHLighting FlatNormal";
    if (!drawn) throw new Error(`The ${name} entry does not draw the situation "${situation}"`);

    const parameters = [], resources = [];
    const inputs = normal ? { ...normal.effect.parameters, ...material.parameters } : material.parameters;
    for (const parameter of Object.values(inputs))
    {
      if (parameter._type === "TriTextureParameter") { if (parameter.resourcePath) resources.push(parameter); }
      else parameters.push(parameter);
    }
    return { ...area, effect: { _type: "Tr2Effect", name, effectFilePath: CjsSpaceInteriorStatics.entryFolder + entry + ".fx", parameters, resources } };
  }
}
