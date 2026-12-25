import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { CjsCharacterClothLayout } from "./CjsCharacterClothLayout.js";

/**
 * The CPU cloth solver over a garment's typed arrays (`CjsCharacterClothLayout`): its step, and its joint function,
 * which turns the grid into the helper joints the visible garment is skinned to. It touches no engine object and
 * allocates nothing per call. The joint function serves every setting: with the solver off it runs on the targets.
 *
 * A step is position-based dynamics in the prototype's order: two substeps, each integrating velocity, damping and
 * gravity toward targets eased from last frame's to this frame's, then four sweeps of the links colour by colour
 * (Gauss-Seidel), each particle's tether to its column's waist, its pull toward its target, its maximum distance from
 * it and the capsules, then velocities from the positions.
 *
 * A helper joint is a frame at its particle: across, the direction from the particle before it in its row to the one
 * after (wrapping around); out, that direction crossed with the one from the particle below it in its column to the
 * one above (clamped at the hem and the waist); and up, out crossed with across. Its joint matrix takes a point from the
 * frame at the bind pose to the frame now, so a grid that moves rigidly moves the garment rigidly. The grid steps in
 * world space, as Carbon's actor was handed the object's world transform with the palette; the joints are taken back
 * to the object's space, where the garment is skinned.
 *
 * Ours: Carbon's cloth was stepped inside APEX (`Tr2ApexScene`, removed with APEX in trinity dbc510a98).
 */
@meta.define("CjsCharacterClothSolver")
export class CjsCharacterClothSolver
{
  /** Scratch for the joint function. */
  static scratch = { mat4_0: mat4.create(), mat4_1: mat4.create() };

  /**
   * Puts the particles on their targets, still, and takes the targets as last frame's: the first step, or a teleport.
   * @param {CjsCharacterClothLayout} layout The garment.
   * @returns {void}
   */
  static reset(layout)
  {
    layout.x.set(layout.target);
    layout.v.fill(0);
    layout.prev.set(layout.target);
  }

  /**
   * One step of the garment, `CjsCharacterClothLayout.step` long; this frame's targets then become last frame's.
   * @param {CjsCharacterClothLayout} layout The garment.
   * @returns {void}
   * @see Müller et al. 2007, Position Based Dynamics (REFERENCES.md)
   * @see Kim et al. 2012, Long Range Attachments: A Method to Simulate Inextensible Clothing in Computer Games (REFERENCES.md)
   */
  static step(layout)
  {
    const L = CjsCharacterClothLayout;
    const substeps = L.substeps, sweeps = L.sweeps, h = L.step / substeps;
    const keep = 1 - L.damping, fall = L.gravity * h * h, tetherScale = L.tether, thickness = L.thickness;
    const x = layout.x, v = layout.v, old = layout.old, target = layout.target, prev = layout.prev, sub = layout.sub;
    const pin = layout.pin, tetherLength = layout.tetherLength, returnPull = layout.returnPull, maxDistance = layout.maxDistance;
    const links = layout.links, rest = layout.rest, stiffness = layout.stiffness, colours = layout.colours;
    const capsules = layout.capsules, capsuleCount = layout.capsuleCount;
    const n3 = 3 * layout.count, columns = layout.columns, waist = (layout.rows - 1) * columns;
    const linkCount = colours[colours.length - 1];

    for (let s = 1; s <= substeps; s++)
    {
      // This substep's targets, eased from last frame's to this frame's.
      const f = s / substeps;
      for (let i = 0; i < n3; i++) sub[i] = prev[i] + (target[i] - prev[i]) * f;

      // Integrate: damping, velocity and gravity.
      old.set(x);
      for (let i = 0; i < n3; i += 3)
      {
        v[i] *= keep;
        v[i + 1] *= keep;
        v[i + 2] *= keep;
        x[i] += v[i] * h;
        x[i + 1] += v[i + 1] * h + fall;
        x[i + 2] += v[i + 2] * h;
      }

      for (let sweep = 0; sweep < sweeps; sweep++)
      {
        // The links, colour by colour, each moving its two ends by their freedom.
        for (let l = 0; l < linkCount; l++)
        {
          const a = links[2 * l], b = links[2 * l + 1], oa = 3 * a, ob = 3 * b;
          const wa = 1 - pin[a], wb = 1 - pin[b], ws = wa + wb;
          if (ws === 0) continue;
          const dx = x[ob] - x[oa], dy = x[ob + 1] - x[oa + 1], dz = x[ob + 2] - x[oa + 2];
          const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
          // Ends that meet give no direction to correct along.
          if (length === 0) continue;
          const c = stiffness[l] * (length - rest[l]) / length / ws;
          x[oa] += wa * c * dx;
          x[oa + 1] += wa * c * dy;
          x[oa + 2] += wa * c * dz;
          x[ob] -= wb * c * dx;
          x[ob + 1] -= wb * c * dy;
          x[ob + 2] -= wb * c * dz;
        }

        for (let p = 0, o = 0; o < n3; p++, o += 3)
        {
          // The tether: no farther from its column's waist target than its length down the column allows.
          if (p < waist)
          {
            const w = 3 * (waist + p % columns);
            const dx = x[o] - sub[w], dy = x[o + 1] - sub[w + 1], dz = x[o + 2] - sub[w + 2];
            const length = Math.sqrt(dx * dx + dy * dy + dz * dz), most = tetherLength[p] * tetherScale;
            if (length > most)
            {
              const k = most / length;
              x[o] = sub[w] + dx * k;
              x[o + 1] = sub[w + 1] + dy * k;
              x[o + 2] = sub[w + 2] + dz * k;
            }
          }

          // The pull toward its target, a pinned particle all the way.
          const pull = pin[p] + (1 - pin[p]) * returnPull[p] / sweeps;
          x[o] += pull * (sub[o] - x[o]);
          x[o + 1] += pull * (sub[o + 1] - x[o + 1]);
          x[o + 2] += pull * (sub[o + 2] - x[o + 2]);

          // The maximum distance from its target.
          const tx = x[o] - sub[o], ty = x[o + 1] - sub[o + 1], tz = x[o + 2] - sub[o + 2];
          const off = Math.sqrt(tx * tx + ty * ty + tz * tz);
          if (off > maxDistance[p])
          {
            const k = maxDistance[p] / off;
            x[o] = sub[o] + tx * k;
            x[o + 1] = sub[o + 1] + ty * k;
            x[o + 2] = sub[o + 2] + tz * k;
          }

          if (pin[p] < 1) CjsCharacterClothSolver.pushOut(x, o, capsules, capsuleCount, thickness);
        }
      }

      // Velocities from the positions.
      for (let i = 0; i < n3; i++) v[i] = (x[i] - old[i]) / h;
    }
    prev.set(target);
  }

  /**
   * Moves a particle out of every capsule it is inside, to the capsule's radius there plus the thickness.
   * @param {Float32Array} x Positions.
   * @param {number} o The particle's first float.
   * @param {Float32Array} capsules Eight floats a capsule: a.xyz, r0, b.xyz, r1.
   * @param {number} count Capsules.
   * @param {number} thickness Kept outside, in metres.
   * @returns {void}
   */
  static pushOut(x, o, capsules, count, thickness)
  {
    for (let c = 0; c < count; c++)
    {
      const k = 8 * c;
      const ax = capsules[k], ay = capsules[k + 1], az = capsules[k + 2], r0 = capsules[k + 3];
      const bx = capsules[k + 4], by = capsules[k + 5], bz = capsules[k + 6], r1 = capsules[k + 7];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      let t = ((x[o] - ax) * ux + (x[o + 1] - ay) * uy + (x[o + 2] - az) * uz) / (ux * ux + uy * uy + uz * uz);
      t = Math.min(Math.max(t, 0), 1);
      const qx = ax + t * ux, qy = ay + t * uy, qz = az + t * uz;
      const dx = x[o] - qx, dy = x[o + 1] - qy, dz = x[o + 2] - qz;
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz), radius = r0 + (r1 - r0) * t + thickness;
      // A particle on the axis has no direction out.
      if (length < radius && length > 1e-6)
      {
        const s = radius / length;
        x[o] = qx + dx * s;
        x[o + 1] = qy + dy * s;
        x[o + 2] = qz + dz * s;
      }
    }
  }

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
   * joint, as the skinned objects' palettes are. The grid is in world space and the palette in the object's, so each
   * joint ends with the world-to-object transform.
   * @param {ArrayLike<number>} positions Three floats a particle, in world space.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @param {number[]} helpers Each helper joint's particle.
   * @param {mat4[]} bindInverse Each helper joint's inverse bind frame (`bindInverses`).
   * @param {mat4} objectFromWorld The inverse of the object's world transform.
   * @param {Float32Array} out Receives twelve floats a helper joint.
   * @returns {Float32Array} out.
   */
  static jointsFromParticles(positions, columns, rows, helpers, bindInverse, objectFromWorld, out)
  {
    const mat4_0 = CjsCharacterClothSolver.scratch.mat4_0, mat4_1 = CjsCharacterClothSolver.scratch.mat4_1;
    for (let h = 0; h < helpers.length; h++)
    {
      // Carbon row-vector order: the inverse bind frame first, then the frame now, then world to object.
      CjsCharacterClothSolver.jointFrame(positions, columns, rows, helpers[h], mat4_0);
      mat4.multiply(mat4_1, mat4_0, bindInverse[h]);
      mat4.multiply(mat4_1, objectFromWorld, mat4_1);

      const o = 12 * h, m = mat4_1;
      out[o] = m[0]; out[o + 1] = m[4]; out[o + 2] = m[8]; out[o + 3] = m[12];
      out[o + 4] = m[1]; out[o + 5] = m[5]; out[o + 6] = m[9]; out[o + 7] = m[13];
      out[o + 8] = m[2]; out[o + 9] = m[6]; out[o + 10] = m[10]; out[o + 11] = m[14];
    }
    return out;
  }
}
