import { meta } from "#schema";


/**
 * Nominal composition boundary that resolves Trinity CPU batch references for
 * a concrete renderer. Implementations may return promises.
 */
@meta.define("CjsTrinityBatchResolver")
export class CjsTrinityBatchResolver
{

  /**
   * Resolves a canonical batch's material into renderer-owned pipeline inputs.
   *
   * @param {*} _material The batch's material.
   * @param {Tr2RenderBatch} _batch The batch being resolved.
   * @param {*} _context The renderer's resolve context.
   * @abstract
   */
  @meta.abstract
  ResolveMaterial(_material, _batch, _context)
  {
  }

  /**
   * Resolves a canonical batch's geometry source into renderer-owned geometry.
   *
   * @param {*} _geometrySource The batch's geometry source.
   * @param {Tr2RenderBatch} _batch The batch being resolved.
   * @param {*} _context The renderer's resolve context.
   * @abstract
   */
  @meta.abstract
  ResolveGeometry(_geometrySource, _batch, _context)
  {
  }

  /**
   * Resolves a canonical batch's object data into renderer-owned bindings.
   *
   * @param {Tr2RenderBatch} _batch The batch being resolved.
   * @param {*} _objectData The batch's per-object data.
   * @param {*} _context The renderer's resolve context.
   * @abstract
   */
  @meta.abstract
  ResolveBindings(_batch, _objectData, _context)
  {
  }

}
