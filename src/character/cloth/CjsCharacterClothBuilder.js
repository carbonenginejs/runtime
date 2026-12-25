import { meta } from "#schema";
import { CjsClothFormat } from "#resource/formats/cloth";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { CjsCharacterClothLayout } from "./CjsCharacterClothLayout.js";

/**
 * A garment's cloth mesh as the builder takes it: its base positions, three floats a vertex; its skin, four bone
 * indices and weights a vertex into `boneNames`; the bind position of the bone the grid stands about; and the bind
 * position of each bone the capsules name, by name.
 * @typedef {{ positions: ArrayLike<number>, boneNames: string[], boneIndices: ArrayLike<number>,
 *   boneWeights: ArrayLike<number>, axis: ArrayLike<number>, bindPositions: Object<string, number[]> }} CjsCharacterClothSource
 */

/**
 * A capsule the cloth collides with: the bones at its two ends, by name, their bind positions (six floats), and its
 * radius at each.
 * @typedef {{ bones: string[], ends: number[], radii: number[] }} CjsCharacterClothCapsule
 */

/**
 * A garment's cloth document, `carbonenginejs.cloth` version 1 (`CjsClothFormat`), which `Tr2ClothingRes` holds. The grid is `columns`
 * around by `rows` down, particle `row * columns + column`, row 0 the hem and the last row the waist. Each particle has
 * its bind position, its skin (four bones and weights into `skinBones`), its pin (1 held to its target), its tether
 * length down its column from the waist, and its follow (how far its target leans toward `followBone` from its skin).
 * The links are particle pairs with their rest length and stiffness, in colour order: colour c is links
 * `colours[c]` to `colours[c + 1] - 1`, and no two links of a colour share a particle. The helper joints are particles;
 * each cloth vertex has four helper indices and weights.
 * @typedef {{ type: string, version: number, columns: number, rows: number, positions: number[], skinBones: string[],
 *   skinIndices: number[], skinWeights: number[], pins: number[], tether: number[], follow: number[], followBone: string,
 *   links: number[], rest: number[], stiffness: number[], colours: number[], capsules: CjsCharacterClothCapsule[],
 *   helpers: number[], vertexCount: number, helperIndices: number[], helperWeights: number[] }} CjsCharacterClothDocument
 */

/**
 * Builds a garment's cloth document from its mesh: the grid the solvers step, its links coloured once, its pins,
 * follow and capsules, and the helper joints the visible garment is skinned to, with each vertex's weights. The
 * weights are guessed from the mesh: the grid is fitted around the vertical through a bone, from the mesh's top (the
 * waist) to its bottom (the hem), and each vertex is weighted to the helpers around its place on that grid. The follow
 * is guessed from how far the hem flares out from the hips, and each capsule is narrowed until the garment clears it. It runs on
 * plain data and returns plain data, so the document can be built in the browser, handed in or read from a file.
 *
 * Ours: Carbon's cloth assets were APEX's (`Tr2ClothingRes`, removed with APEX in trinity dbc510a98), built outside
 * Carbon by APEX's tools.
 */
@meta.define("CjsCharacterClothBuilder")
export class CjsCharacterClothBuilder
{
  /**
   * The library's cloth numbers, which a garment's catalogue row may override: the grid's size; each link kind's
   * stiffness (stretch, shear, bend); the pins of the top rows, waist first; how far the targets of a flared garment
   * lean toward `followBone` below `followFrom` of the height, easing to none at the waist (`flare` scales it); the
   * bones where the legs leave the hips, whose height the flare is measured at; the capsules, at their widest
   * (`capsuleScale` narrows them to the garment); and the helper joints' columns and rows.
   */
  static defaults = {
    columns: 24,
    rows: 12,
    stretch: 1,
    shear: 0.5,
    bend: 0.2,
    pins: [ 1, 0.7, 0.35 ],
    followBone: "Hips",
    follow: 0.35,
    followFrom: 0.55,
    hipBones: [ "LeftUpLeg", "RightUpLeg" ],
    capsules: [
      { bones: [ "Hips", "Spine1" ], radii: [ 0.125, 0.11 ] },
      { bones: [ "LeftUpLeg", "LeftLeg" ], radii: [ 0.085, 0.06 ] },
      { bones: [ "LeftLeg", "LeftFoot" ], radii: [ 0.058, 0.045 ] },
      { bones: [ "RightUpLeg", "RightLeg" ], radii: [ 0.085, 0.06 ] },
      { bones: [ "RightLeg", "RightFoot" ], radii: [ 0.058, 0.045 ] }
    ],
    helperColumns: [ 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22 ],
    helperRows: [ 0, 3, 6, 8, 11 ]
  };

  /**
   * A cloth mesh as the builder takes it, from a decoded Granny file (`CjsGr2Format`, `emit: "json"`): the named
   * mesh's base positions and skin, and the bind positions of `axisBone` and of the default capsules' bones in the file's
   * first skeleton.
   * @param {object} json The decoded file.
   * @param {string} meshName The cloth mesh's name.
   * @param {string} [axisBone] The bone the grid stands about; the follow bone by default.
   * @returns {CjsCharacterClothSource|null} The source, or null when the file has no mesh of that name or its skeleton
   *   lacks one of those bones.
   */
  static sourceFromGranny(json, meshName, axisBone = CjsCharacterClothBuilder.defaults.followBone)
  {
    const mesh = json.meshes.find(candidate => candidate.name === meshName);
    if (mesh === undefined) return null;
    const bones = json.models[0].skeleton.bones;
    const axis = CjsCharacterClothBuilder.bindPosition(bones, axisBone);
    if (axis === null) return null;
    const bindPositions = {}, defaults = CjsCharacterClothBuilder.defaults;
    for (const name of defaults.hipBones.concat(...defaults.capsules.map(capsule => capsule.bones)))
    {
      const position = CjsCharacterClothBuilder.bindPosition(bones, name);
      if (position === null) return null;
      bindPositions[name] = position;
    }
    return {
      positions: mesh.vertex.position,
      boneNames: mesh.boneBindings.map(binding => binding.name),
      boneIndices: mesh.vertex.blendIndice,
      boneWeights: mesh.vertex.blendWeight,
      axis,
      bindPositions
    };
  }

  /**
   * A bone's bind position in its skeleton's space: its local transforms composed up to the root. Granny leaves out a
   * position or orientation its flags mark as identity.
   * @param {Array<{ name: string, parentIndex: number, position?: number[], orientation?: number[] }>} bones The
   *   skeleton's bones.
   * @param {string} name The bone.
   * @returns {number[]|null} Its position, or null when the skeleton has no such bone.
   */
  static bindPosition(bones, name)
  {
    const first = bones.findIndex(bone => bone.name === name);
    if (first === -1) return null;
    const world = mat4.create(), local = mat4.create(), rotation = quat.create(); // alloc: once a garment
    for (let i = first; i !== -1; i = bones[i].parentIndex)
    {
      const bone = bones[i], orientation = bone.orientation ?? [ 0, 0, 0, 1 ];
      quat.set(rotation, orientation[0], orientation[1], orientation[2], orientation[3]);
      mat4.fromRotationTranslation(local, rotation, bone.position ?? [ 0, 0, 0 ]);
      // Carbon row-vector order: the bone's local transform first, then its parent's.
      mat4.multiply(world, local, world);
    }
    return [ world[12], world[13], world[14] ];
  }

  /**
   * Builds the document for a cloth mesh.
   * @param {CjsCharacterClothSource} source The cloth mesh.
   * @param {object} [overrides] Numbers that replace the library's (`CjsCharacterClothBuilder.defaults`).
   * @returns {CjsCharacterClothDocument} The document.
   */
  static build(source, overrides = {})
  {
    const options = { ...CjsCharacterClothBuilder.defaults, ...overrides };
    const { columns, rows } = options;
    const vertexCount = source.positions.length / 3;

    // The grid's height and the vertices' places on it.
    const frame = CjsCharacterClothBuilder.fitFrame(source);
    const places = CjsCharacterClothBuilder.placeVertices(source, frame, columns, rows);

    // The particles: bind positions, skin, pins, tether and follow. A garment whose hem stands no further out than its
    // hips follows its skin; the more it flares, the more its lower rows lean toward the follow bone.
    const positions = CjsCharacterClothBuilder.fitGrid(source, frame, places, columns, rows);
    const skin = CjsCharacterClothBuilder.skinGrid(source, positions);
    const flare = CjsCharacterClothBuilder.flare(source, frame, positions, columns, rows, options.hipBones);
    const follows = options.follow * CjsCharacterClothBuilder.smoothstep(flare, 1, 1.5);
    const pins = [], follow = [];
    for (let row = 0; row < rows; row++)
    {
      const fromTop = rows - 1 - row;
      const pin = fromTop < options.pins.length ? options.pins[fromTop] : 0;
      const lean = follows * (1 - CjsCharacterClothBuilder.smoothstep(row / (rows - 1), options.followFrom, 1));
      for (let column = 0; column < columns; column++)
      {
        pins.push(pin);
        follow.push(lean);
      }
    }

    // The links, coloured; then the tethers, from the vertical rest lengths.
    const links = CjsCharacterClothBuilder.makeLinks(positions, columns, rows, options);
    const tether = CjsCharacterClothBuilder.tetherLengths(positions, columns, rows);

    // The helper joints and each vertex's weights to them.
    const helpers = [];
    for (const row of options.helperRows)
    {
      for (const column of options.helperColumns) helpers.push(row * columns + column);
    }
    const weights = CjsCharacterClothBuilder.weightVertices(places, vertexCount, columns, options.helperColumns, options.helperRows);

    return {
      type: CjsClothFormat.documentType,
      version: CjsClothFormat.documentVersion,
      columns,
      rows,
      positions,
      skinBones: skin.bones,
      skinIndices: skin.indices,
      skinWeights: skin.weights,
      pins,
      tether,
      follow,
      followBone: options.followBone,
      links: links.pairs,
      rest: links.rest,
      stiffness: links.stiffness,
      colours: links.colours,
      capsules: options.capsules.map(capsule =>
      {
        const ends = [ ...source.bindPositions[capsule.bones[0]], ...source.bindPositions[capsule.bones[1]] ];
        const scale = CjsCharacterClothBuilder.capsuleScale(positions, pins, ends, capsule.radii, CjsCharacterClothLayout.thickness);
        return { bones: capsule.bones.slice(), ends, radii: capsule.radii.map(radius => radius * scale) };
      }),
      helpers,
      vertexCount,
      helperIndices: weights.indices,
      helperWeights: weights.weights
    };
  }

  /**
   * How far the garment's hem stands out from its hips: the hem row's mean distance from the grid's axis over the
   * grid's at the hip bones' mean bind height (between rows, clamped to the grid). Under 1 for a skirt narrower at the
   * hem than at the hips, 1 for a straight one, more for a flared one.
   * @param {CjsCharacterClothSource} source The cloth mesh.
   * @param {{ x: number, z: number, hem: number, waist: number }} frame The grid's frame.
   * @param {number[]} positions The particles' bind positions.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @param {string[]} hipBones The bones where the legs leave the hips.
   * @returns {number} The hem's distance over the hips'.
   */
  static flare(source, frame, positions, columns, rows, hipBones)
  {
    const rowRadius = row =>
    {
      let sum = 0;
      for (let column = 0; column < columns; column++)
      {
        const o = 3 * (row * columns + column);
        sum += Math.hypot(positions[o] - frame.x, positions[o + 2] - frame.z);
      }
      return sum / columns;
    };
    let hipY = 0;
    for (const name of hipBones) hipY += source.bindPositions[name][1] / hipBones.length;
    const at = Math.min(Math.max((hipY - frame.hem) / (frame.waist - frame.hem) * (rows - 1), 0), rows - 1);
    const below = Math.floor(at), above = Math.min(below + 1, rows - 1);
    const hips = rowRadius(below) + (rowRadius(above) - rowRadius(below)) * (at - below);
    return rowRadius(0) / hips;
  }

  /**
   * How much a capsule's radii shrink so that no particle the capsules move (pin under 1) sits inside it at the bind
   * pose: the smallest of each such particle's distance from the capsule's axis, less the thickness kept, over the
   * capsule's radius there; 1 when the garment clears it.
   * @param {number[]} positions The particles' bind positions.
   * @param {number[]} pins Each particle's pin.
   * @param {number[]} ends The capsule's two ends' bind positions, six floats.
   * @param {number[]} radii Its radius at each end.
   * @param {number} thickness How far outside a capsule a particle is kept.
   * @returns {number} The scale, 0 to 1.
   */
  static capsuleScale(positions, pins, ends, radii, thickness)
  {
    const ux = ends[3] - ends[0], uy = ends[4] - ends[1], uz = ends[5] - ends[2], uu = ux * ux + uy * uy + uz * uz;
    let scale = 1;
    for (let p = 0; p < pins.length; p++)
    {
      if (pins[p] >= 1) continue;
      const o = 3 * p, dx = positions[o] - ends[0], dy = positions[o + 1] - ends[1], dz = positions[o + 2] - ends[2];
      const t = Math.min(Math.max((dx * ux + dy * uy + dz * uz) / uu, 0), 1);
      const d = Math.hypot(dx - t * ux, dy - t * uy, dz - t * uz), radius = radii[0] + (radii[1] - radii[0]) * t;
      if (d - thickness < radius * scale) scale = Math.max(d - thickness, 0) / radius;
    }
    return scale;
  }

  /**
   * The grid's frame: the axis it stands about, the axis bone's bind x and z, and the mesh's lowest and highest y, the
   * hem and the waist.
   * @param {CjsCharacterClothSource} source The cloth mesh.
   * @returns {{ x: number, z: number, hem: number, waist: number }} The frame.
   */
  static fitFrame(source)
  {
    const p = source.positions;
    let hem = Infinity, waist = -Infinity;
    for (let i = 1; i < p.length; i += 3)
    {
      if (p[i] < hem) hem = p[i];
      if (p[i] > waist) waist = p[i];
    }
    return { x: source.axis[0], z: source.axis[2], hem, waist };
  }

  /**
   * Each vertex's place on the grid: its column, 0 up to `columns` around from the front (+z) toward +x, and its row,
   * 0 at the hem up to `rows - 1` at the waist, both continuous; and its distance from the axis.
   * @param {CjsCharacterClothSource} source The cloth mesh.
   * @param {{ x: number, z: number, hem: number, waist: number }} frame The grid's frame.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @returns {{ column: number[], row: number[], radius: number[] }} The places, by vertex.
   */
  static placeVertices(source, frame, columns, rows)
  {
    const p = source.positions, column = [], row = [], radius = [];
    const height = frame.waist - frame.hem;
    for (let i = 0; i < p.length; i += 3)
    {
      const dx = p[i] - frame.x, dz = p[i + 2] - frame.z;
      let angle = Math.atan2(dx, dz);
      if (angle < 0) angle += 2 * Math.PI;
      column.push(angle / (2 * Math.PI) * columns);
      row.push((p[i + 1] - frame.hem) / height * (rows - 1));
      radius.push(Math.sqrt(dx * dx + dz * dz));
    }
    return { column, row, radius };
  }

  /**
   * The particles' bind positions: each stands at its row's height, on its column's direction from the axis, at the
   * outermost vertex's distance in its cell (half a column and half a row about it). A cell with no vertex takes the
   * mean of the nearest filled cells in its row, then in its column.
   * @param {CjsCharacterClothSource} source The cloth mesh.
   * @param {{ x: number, z: number, hem: number, waist: number }} frame The grid's frame.
   * @param {{ column: number[], row: number[], radius: number[] }} places The vertices' places.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @returns {number[]} Three floats a particle.
   */
  static fitGrid(source, frame, places, columns, rows)
  {
    const radius = new Array(columns * rows).fill(-1);
    for (let v = 0; v < places.column.length; v++)
    {
      const column = Math.round(places.column[v]) % columns;
      const row = Math.round(places.row[v]);
      const cell = row * columns + column;
      if (places.radius[v] > radius[cell]) radius[cell] = places.radius[v];
    }

    // Gaps: from the nearest filled cells around the row, then down the column.
    for (let row = 0; row < rows; row++)
    {
      for (let column = 0; column < columns; column++)
      {
        if (radius[row * columns + column] >= 0) continue;
        radius[row * columns + column] = CjsCharacterClothBuilder.nearestRadius(radius, row, column, columns, rows);
      }
    }

    const positions = [];
    for (let row = 0; row < rows; row++)
    {
      const y = frame.hem + (frame.waist - frame.hem) * row / (rows - 1);
      for (let column = 0; column < columns; column++)
      {
        const angle = column / columns * 2 * Math.PI, r = radius[row * columns + column];
        positions.push(frame.x + r * Math.sin(angle), y, frame.z + r * Math.cos(angle));
      }
    }
    return positions;
  }

  /**
   * An empty cell's distance from the axis: the mean of the nearest filled cells either way around its row, else of
   * the nearest filled cells up and down its column; a mesh fills at least one cell.
   * @param {number[]} radius Each cell's distance, -1 where empty.
   * @param {number} row The cell's row.
   * @param {number} column The cell's column.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @returns {number} The distance.
   */
  static nearestRadius(radius, row, column, columns, rows)
  {
    for (let step = 1; step < columns / 2; step++)
    {
      const left = radius[row * columns + (column - step + columns) % columns];
      const right = radius[row * columns + (column + step) % columns];
      if (left >= 0 && right >= 0) return (left + right) / 2;
      if (left >= 0) return left;
      if (right >= 0) return right;
    }
    for (let step = 1; step < rows; step++)
    {
      const below = row - step >= 0 ? radius[(row - step) * columns + column] : -1;
      const above = row + step < rows ? radius[(row + step) * columns + column] : -1;
      if (below >= 0 && above >= 0) return (below + above) / 2;
      if (below >= 0) return below;
      if (above >= 0) return above;
    }
  }

  /**
   * Each particle's skin: its four nearest vertices' bone weights, each weighed by the inverse of its distance, summed
   * by bone; the four heaviest bones kept and their weights scaled to sum to 1.
   * @param {CjsCharacterClothSource} source The cloth mesh.
   * @param {number[]} positions The particles' bind positions.
   * @returns {{ bones: string[], indices: number[], weights: number[] }} The bones used, and four indices into them and
   *   four weights a particle.
   */
  static skinGrid(source, positions)
  {
    const p = source.positions, vertexCount = p.length / 3;
    const bones = [], boneIndex = new Map(), indices = [], weights = [];
    const nearest = [ -1, -1, -1, -1 ], distance = [ Infinity, Infinity, Infinity, Infinity ];

    for (let i = 0; i < positions.length; i += 3)
    {
      // The four nearest vertices.
      nearest.fill(-1);
      distance.fill(Infinity);
      for (let v = 0; v < vertexCount; v++)
      {
        const dx = p[3 * v] - positions[i], dy = p[3 * v + 1] - positions[i + 1], dz = p[3 * v + 2] - positions[i + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d >= distance[3]) continue;
        let slot = 3;
        while (slot > 0 && distance[slot - 1] > d)
        {
          distance[slot] = distance[slot - 1];
          nearest[slot] = nearest[slot - 1];
          slot--;
        }
        distance[slot] = d;
        nearest[slot] = v;
      }

      // Their bones, summed.
      const sum = new Map();
      for (let n = 0; n < 4; n++)
      {
        const v = nearest[n];
        if (v === -1) continue;
        const near = 1 / (Math.sqrt(distance[n]) + 1e-4);
        for (let c = 0; c < 4; c++)
        {
          const weight = source.boneWeights[4 * v + c];
          if (weight === 0) continue;
          const name = source.boneNames[source.boneIndices[4 * v + c]];
          sum.set(name, (sum.get(name) || 0) + weight * near);
        }
      }

      const heaviest = [ ...sum ].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = heaviest.reduce((s, [ , weight ]) => s + weight, 0);
      for (let c = 0; c < 4; c++)
      {
        if (c >= heaviest.length)
        {
          indices.push(0);
          weights.push(0);
          continue;
        }
        const [ name, weight ] = heaviest[c];
        if (!boneIndex.has(name))
        {
          boneIndex.set(name, bones.length);
          bones.push(name);
        }
        indices.push(boneIndex.get(name));
        weights.push(weight / total);
      }
    }
    return { bones, indices, weights };
  }

  /**
   * The grid's links, coloured: stretch to the next column and the next row, shear on both diagonals, bend to the
   * column and the row after next, each with its rest length from the bind positions and its kind's stiffness. Each
   * link takes the first colour none of whose links shares a particle with it; the links are then ordered by colour.
   * @param {number[]} positions The particles' bind positions.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @param {{ stretch: number, shear: number, bend: number }} options The stiffness by kind.
   * @returns {{ pairs: number[], rest: number[], stiffness: number[], colours: number[] }} The links in colour order,
   *   and each colour's first link, with the link count last.
   */
  static makeLinks(positions, columns, rows, options)
  {
    const at = (row, column) => row * columns + (column + columns) % columns;
    const links = [];
    for (let row = 0; row < rows; row++)
    {
      for (let column = 0; column < columns; column++)
      {
        links.push([ at(row, column), at(row, column + 1), options.stretch ]);
        if (row + 1 < rows)
        {
          links.push([ at(row, column), at(row + 1, column), options.stretch ]);
          links.push([ at(row, column), at(row + 1, column + 1), options.shear ]);
          links.push([ at(row, column + 1), at(row + 1, column), options.shear ]);
        }
        links.push([ at(row, column), at(row, column + 2), options.bend ]);
        if (row + 2 < rows) links.push([ at(row, column), at(row + 2, column), options.bend ]);
      }
    }

    // Greedy colouring: each colour holds the particles its links touch.
    const colourOf = [], touched = [];
    for (const [ a, b ] of links)
    {
      let colour = 0;
      while (colour < touched.length && (touched[colour].has(a) || touched[colour].has(b))) colour++;
      if (colour === touched.length) touched.push(new Set());
      touched[colour].add(a);
      touched[colour].add(b);
      colourOf.push(colour);
    }

    const pairs = [], rest = [], stiffness = [], colours = [];
    for (let colour = 0; colour < touched.length; colour++)
    {
      colours.push(stiffness.length);
      for (let i = 0; i < links.length; i++)
      {
        if (colourOf[i] !== colour) continue;
        const [ a, b, k ] = links[i];
        pairs.push(a, b);
        rest.push(CjsCharacterClothBuilder.distance(positions, a, b));
        stiffness.push(k);
      }
    }
    colours.push(stiffness.length);
    return { pairs, rest, stiffness, colours };
  }

  /**
   * Each particle's tether length: the sum of the rest lengths down its column from the waist row to it.
   * @param {number[]} positions The particles' bind positions.
   * @param {number} columns The grid's columns.
   * @param {number} rows The grid's rows.
   * @returns {number[]} One a particle.
   * @see Kim et al. 2012, Long Range Attachments: A Method to Simulate Inextensible Clothing in Computer Games (REFERENCES.md)
   */
  static tetherLengths(positions, columns, rows)
  {
    const tether = new Array(columns * rows).fill(0);
    for (let column = 0; column < columns; column++)
    {
      let length = 0;
      for (let row = rows - 2; row >= 0; row--)
      {
        length += CjsCharacterClothBuilder.distance(positions, row * columns + column, (row + 1) * columns + column);
        tether[row * columns + column] = length;
      }
    }
    return tether;
  }

  /**
   * Each vertex's helper weights: bilinear between the helper columns either side of its column, wrapping around, and
   * the helper rows either side of its row, clamped to the first and last; four helpers a vertex, summing to 1.
   * @param {{ column: number[], row: number[] }} places The vertices' places.
   * @param {number} vertexCount The vertex count.
   * @param {number} columns The grid's columns.
   * @param {number[]} helperColumns The helper joints' columns, rising.
   * @param {number[]} helperRows The helper joints' rows, rising.
   * @returns {{ indices: number[], weights: number[] }} Four helper indices and weights a vertex.
   */
  static weightVertices(places, vertexCount, columns, helperColumns, helperRows)
  {
    const indices = [], weights = [];
    const across = helperColumns.length;
    for (let v = 0; v < vertexCount; v++)
    {
      // The helper columns either side, wrapping past the last back to the first.
      const column = places.column[v];
      let c0 = across - 1;
      for (let c = 0; c < across; c++) if (helperColumns[c] <= column) c0 = c;
      const c1 = (c0 + 1) % across;
      const end = c1 === 0 ? helperColumns[0] + columns : helperColumns[c1];
      const start = helperColumns[c0] > column ? helperColumns[c0] - columns : helperColumns[c0];
      const u = (column - start) / (end - start);

      // The helper rows either side, clamped.
      const row = Math.min(Math.max(places.row[v], helperRows[0]), helperRows[helperRows.length - 1]);
      let r0 = 0;
      for (let r = 0; r < helperRows.length - 1; r++) if (helperRows[r] <= row) r0 = r;
      const r1 = r0 + 1;
      const t = (row - helperRows[r0]) / (helperRows[r1] - helperRows[r0]);

      indices.push(r0 * across + c0, r0 * across + c1, r1 * across + c0, r1 * across + c1);
      weights.push((1 - u) * (1 - t), u * (1 - t), (1 - u) * t, u * t);
    }
    return { indices, weights };
  }

  /**
   * The distance between two particles' bind positions.
   * @param {number[]} positions Three floats a particle.
   * @param {number} a The first particle.
   * @param {number} b The second.
   * @returns {number} The distance.
   */
  static distance(positions, a, b)
  {
    const dx = positions[3 * b] - positions[3 * a];
    const dy = positions[3 * b + 1] - positions[3 * a + 1];
    const dz = positions[3 * b + 2] - positions[3 * a + 2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /**
   * Hermite smoothstep: 0 at or below `from`, 1 at or above `to`.
   * @param {number} x The value.
   * @param {number} from Where it starts rising.
   * @param {number} to Where it reaches 1.
   * @returns {number} 0 to 1.
   */
  static smoothstep(x, from, to)
  {
    const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
    return t * t * (3 - 2 * t);
  }
}
