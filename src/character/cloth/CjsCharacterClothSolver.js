import { meta } from "#schema";
import { mat4 } from "#math/mat4";

/**
 * The cloth solver over typed arrays: here its joint function, which turns a garment's grid into the helper joints
 * the visible garment is skinned to. It touches no engine object and allocates nothing per call. The joint function
 * serves every setting: with the solver off it runs on the targets alone.
 *
 * A helper joint is a frame at its particle: across, the direction from the particle before it in its row to the one
 * after (wrapping around); out, that direction crossed with the one from the particle below it in its column to the
 * one above (clamped at the hem and the waist); and up, out crossed with across. Its joint matrix takes a point from the
 * frame at the bind pose to the frame now, so a grid that moves rigidly moves the garment rigidly.
 *
 * Ours: Carbon's cloth was stepped inside APEX (`Tr2ApexScene`, removed with APEX in trinity dbc510a98).
 */
@meta.define("CjsCharacterClothSolver")
export class CjsCharacterClothSolver
{
  /** Scratch for the joint function. */
  static scratch = { mat4_0: mat4.create(), mat4_1: mat4.create() };

  /**
   * A helper joint's frame at a particle, from the grid's positions.
   * @param {ArrayLike<number>} positions Three floats a particle.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @param {number} particle The particle.
   * @param {mat4} out Receives the frame: across, up and out as its x, y and z axes, the particle as its translation.
   * @returns {mat4} out.
   */
  static jointFrame(positions, columns, rows, particle, out)
  {
    const row = Math.floor(particle / columns), column = particle - row * columns;
    const left = 3 * (row * columns + (column + columns - 1) % columns);
    const right = 3 * (row * columns + (column + 1) % columns);
    const below = 3 * (Math.max(row - 1, 0) * columns + column);
    const above = 3 * (Math.min(row + 1, rows - 1) * columns + column);

    // Across, normalized.
    let ux = positions[right] - positions[left], uy = positions[right + 1] - positions[left + 1], uz = positions[right + 2] - positions[left + 2];
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
    ux /= ul; uy /= ul; uz /= ul;

    // Out: across crossed with the column's direction, normalized.
    const dx = positions[above] - positions[below], dy = positions[above + 1] - positions[below + 1], dz = positions[above + 2] - positions[below + 2];
    let nx = uy * dz - uz * dy, ny = uz * dx - ux * dz, nz = ux * dy - uy * dx;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx /= nl; ny /= nl; nz /= nl;

    // Up: out crossed with across.
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;

    const p = 3 * particle;
    return mat4.set(out, ux, uy, uz, 0, vx, vy, vz, 0, nx, ny, nz, 0, positions[p], positions[p + 1], positions[p + 2], 1);
  }

  /**
   * Each helper joint's inverse bind frame, from the grid's bind positions.
   * @param {ArrayLike<number>} positions The grid's bind positions.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @param {number[]} helpers Each helper joint's particle.
   * @param {mat4[]} out Receives one matrix a helper.
   * @returns {mat4[]} out.
   */
  static bindInverses(positions, columns, rows, helpers, out)
  {
    for (let h = 0; h < helpers.length; h++)
    {
      CjsCharacterClothSolver.jointFrame(positions, columns, rows, helpers[h], out[h]);
      mat4.invert(out[h], out[h]);
    }
    return out;
  }

  /**
   * The helper joints' matrices from the grid's positions, packed as a skinning palette: three rows of four floats a
   * joint, as the skinned objects' palettes are.
   * @param {ArrayLike<number>} positions Three floats a particle.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @param {number[]} helpers Each helper joint's particle.
   * @param {mat4[]} bindInverse Each helper joint's inverse bind frame (`bindInverses`).
   * @param {Float32Array} out Receives twelve floats a helper joint.
   * @returns {Float32Array} out.
   */
  static jointsFromParticles(positions, columns, rows, helpers, bindInverse, out)
  {
    const mat4_0 = CjsCharacterClothSolver.scratch.mat4_0, mat4_1 = CjsCharacterClothSolver.scratch.mat4_1;
    for (let h = 0; h < helpers.length; h++)
    {
      // Carbon row-vector order: the inverse bind frame first, then the frame now.
      CjsCharacterClothSolver.jointFrame(positions, columns, rows, helpers[h], mat4_0);
      mat4.multiply(mat4_1, mat4_0, bindInverse[h]);

      const o = 12 * h, m = mat4_1;
      out[o] = m[0]; out[o + 1] = m[4]; out[o + 2] = m[8]; out[o + 3] = m[12];
      out[o + 4] = m[1]; out[o + 5] = m[5]; out[o + 6] = m[9]; out[o + 7] = m[13];
      out[o + 8] = m[2]; out[o + 9] = m[6]; out[o + 10] = m[10]; out[o + 11] = m[14];
    }
    return out;
  }
}
