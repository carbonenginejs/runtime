import { toHalfFloat } from "#math/num";


/** Carbon byte size for EveChildQuad::Quad and EveSmartLightQuad::SimplifiedQuad. */
export const QUAD_INSTANCE_SIZE = 108;

/** The six float4 transform rows: 24 floats from byte 0. */
export const QUAD_INSTANCE_FLOATS = 6 * 4;

/** The half4 color and half2 brightness: 6 halves from byte 96. */
export const QUAD_INSTANCE_HALVES = 4 + 2;

/** The byte offset of the halves, after the transform rows. */
export const QUAD_INSTANCE_HALF_OFFSET = QUAD_INSTANCE_FLOATS * 4;


/**
 * Packs the shared Carbon quad instance shape into the views an owner keeps over its QUAD_INSTANCE_SIZE bytes.
 *
 * The six transform rows are float32, followed by a half4 color and half2 brightness. The quad renderer copies the
 * bytes without interpreting them.
 *
 * @param {object} record The quad record: six float4 transform rows, a color and a brightness pair.
 * @param {Float32Array} floats QUAD_INSTANCE_FLOATS floats over the owner's bytes, from byte 0.
 * @param {Uint16Array} halves QUAD_INSTANCE_HALVES halves over the owner's bytes, from QUAD_INSTANCE_HALF_OFFSET.
 */
export function packQuadInstanceData(record, floats, halves)
{
  WriteRow(floats, 0, record.parentTransform0);
  WriteRow(floats, 4, record.parentTransform1);
  WriteRow(floats, 8, record.parentTransform2);
  WriteRow(floats, 12, record.localTransform0);
  WriteRow(floats, 16, record.localTransform1);
  WriteRow(floats, 20, record.localTransform2);

  const color = record.color, brightness = record.brightness;
  halves[0] = toHalfFloat(color[0]);
  halves[1] = toHalfFloat(color[1]);
  halves[2] = toHalfFloat(color[2]);
  halves[3] = toHalfFloat(color[3]);
  halves[4] = toHalfFloat(brightness[0]);
  halves[5] = toHalfFloat(brightness[1]);
}

/**
 * Writes one float4 row.
 *
 * @param {Float32Array} floats The transform floats.
 * @param {number} at The row's first float.
 * @param {ArrayLike<number>} row The row.
 */
function WriteRow(floats, at, row)
{
  floats[at] = row[0];
  floats[at + 1] = row[1];
  floats[at + 2] = row[2];
  floats[at + 3] = row[3];
}
