import { meta } from "#schema";

/**
 * One garment's simulation state as flat typed arrays, which both solvers read and write: each particle's position,
 * velocity, last position and target (three floats a particle), its previous frame's target and this substep's; its pin,
 * tether length, return pull and maximum distance from its target; the links (particle pairs, colour order), their rest
 * lengths, stiffness and each colour's first link; and the capsules (their two ends and radii). The step's constants are
 * here too, so the CPU solver and the GPU kernel read the same values. Its own class because the builder's document
 * and the scene use it without the solver.
 *
 * The constants are the cloth prototype's: two substeps of four sweeps at a fixed 1/60 s step, gravity at a tenth of
 * Earth's, and each row's return pull and maximum distance easing from the hem to the waist. Departure: Carbon took one
 * variable step of the time passed (`Tr2ApexScene::Simulate`, Apex/Tr2ApexScene.cpp:242-279 at trinity dbc510a98~1);
 * a kicking knee outruns a capsule in one step at that size.
 *
 * Ours: Carbon's cloth state lived inside APEX.
 */
@meta.define("CjsCharacterClothLayout")
export class CjsCharacterClothLayout
{
  /** Substeps a step takes. */
  static substeps = 2;

  /** Sweeps over the links and constraints a substep takes. */
  static sweeps = 4;

  /** The step, in seconds: fixed, whatever time passed (see the class). */
  static step = 1 / 60;

  /** How much of its velocity a particle loses each substep. */
  static damping = 0.05;

  /** Gravity along y, in metres a second squared: a tenth of Earth's. */
  static gravity = -0.981;

  /** How far outside a capsule a particle is kept, in metres. */
  static thickness = 0.012;

  /** How far past its tether length a particle may stray from the waist, as a scale. */
  static tether = 1.04;

  /** The hem's and the waist's return pull toward the target, per step. */
  static returnHem = 0.15;
  static returnTop = 0.35;

  /** The hem's and the waist's maximum distance from the target, in metres. */
  static maxHem = 0.35;
  static maxTop = 0.02;

  /** Particles around and down. */
  columns = 0;
  rows = 0;

  /** Particle count. */
  count = 0;

  /** Positions, velocities and positions at the substep's start, three floats a particle. */
  x = null;
  v = null;
  old = null;

  /** This frame's targets, the last frame's, and this substep's, three floats a particle. */
  target = null;
  prev = null;
  sub = null;

  /** Each particle's pin (1 held to its target), tether length, return pull and maximum distance. */
  pin = null;
  tetherLength = null;
  returnPull = null;
  maxDistance = null;

  /** The links: particle pairs in colour order, rest lengths, stiffness, and each colour's first link then the count. */
  links = null;
  rest = null;
  stiffness = null;
  colours = null;

  /** The capsules: each end's position and radius, eight floats a capsule (a.xyz, r0, b.xyz, r1). */
  capsules = null;
  capsuleCount = 0;

  /**
   * The layout for a cloth document: its grid, links and capsules, the particles at the bind positions and still.
   * @param {object} asset A `carbonenginejs.cloth` document.
   * @returns {CjsCharacterClothLayout}
   */
  static fromAsset(asset)
  {
    const layout = new CjsCharacterClothLayout();
    const { columns, rows } = asset, count = columns * rows;
    layout.columns = columns;
    layout.rows = rows;
    layout.count = count;

    layout.x = Float32Array.from(asset.positions); // alloc: once a garment
    layout.v = new Float32Array(3 * count); // alloc: once a garment
    layout.old = new Float32Array(3 * count); // alloc: once a garment
    layout.target = Float32Array.from(asset.positions); // alloc: once a garment
    layout.prev = Float32Array.from(asset.positions); // alloc: once a garment
    layout.sub = new Float32Array(3 * count); // alloc: once a garment
    layout.pin = Float32Array.from(asset.pins); // alloc: once a garment
    layout.tetherLength = Float32Array.from(asset.tether); // alloc: once a garment
    layout.returnPull = new Float32Array(count); // alloc: once a garment
    layout.maxDistance = new Float32Array(count); // alloc: once a garment
    layout.links = Uint32Array.from(asset.links); // alloc: once a garment
    layout.rest = Float32Array.from(asset.rest); // alloc: once a garment
    layout.stiffness = Float32Array.from(asset.stiffness); // alloc: once a garment
    layout.colours = Uint32Array.from(asset.colours); // alloc: once a garment
    layout.capsuleCount = asset.capsules.length;
    layout.capsules = new Float32Array(8 * asset.capsules.length); // alloc: once a garment

    // Each row's return pull eases from the hem's to the waist's with the square of the height, its maximum distance
    // from the hem's to the waist's with the remaining height to the power 1.5 (the prototype's).
    const L = CjsCharacterClothLayout;
    for (let row = 0; row < rows; row++)
    {
      const t = row / (rows - 1);
      const pull = L.returnHem + (L.returnTop - L.returnHem) * t * t;
      const reach = L.maxTop + (L.maxHem - L.maxTop) * Math.pow(1 - t, 1.5);
      for (let column = 0; column < columns; column++)
      {
        layout.returnPull[row * columns + column] = pull;
        layout.maxDistance[row * columns + column] = reach;
      }
    }
    return layout;
  }
}
