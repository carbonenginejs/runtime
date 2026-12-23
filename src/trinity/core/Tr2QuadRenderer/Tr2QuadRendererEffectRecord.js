// Source: trinity/trinity/Tr2QuadRenderer.h
//   trinity/trinity/Tr2QuadRenderer.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
// This record holds one effect's quad data and its per-frame accumulation.


/** One registered quad effect (Carbon Tr2QuadRenderer::EffectRecord). */
export class Tr2QuadRendererEffectRecord
{

  /** effect (Tr2MaterialPtr): the renderer's own copy of the effect registered, ended by `UnregisterEffect`. */
  effect = null;

  /** batchType (TriBatchType) */
  batchType = 0;

  /** Size of one instance vertex in BYTES. */
  instanceSize = 0;

  /** Number of quads to render per instance. */
  quadCount = 0;

  /** vertexDeclHandle - Tr2EffectStateManager.Unknown until OnPrepareResources. */
  vertexDeclHandle = 0xFFFFFFFF;

  /** Vertex definition the declaration is made from. */
  definition = null;

  /** Byte offset of this record's instances in the merged buffer. */
  bufferOffset = 0;

  /** Number of instances merged this frame. */
  count = 0;

  /** PerThreadData::buffer: the instance bytes added this frame (Carbon's per-thread copies collapse to one), grown as Carbon's AddQuads grows it. */
  buffer = new Uint8Array(0); // alloc: kept, replaced only when the quads outgrow it.

  /** PerThreadData::addedSize: bytes accumulated in buffer. */
  addedSize = 0;

}
