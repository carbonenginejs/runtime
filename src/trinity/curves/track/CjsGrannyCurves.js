import { num } from "#math/num";
import { quat } from "#math/quat";
import { meta } from "#schema";
import { curves } from "../../../resource/formats/gr2/core/curves.js";
import { CjsCmfFormat } from "#resource/formats/cmf";

const { decodeCurve, sampleDecodedCurve, sampleDecodedCurveAtKnot, findKnotIndexFrom } = curves;

/** Sampling options, shared so a per-frame sample allocates nothing. */
const SAMPLE_KEYFRAMED = { keyframed: true };
const SAMPLE_CURVE = { keyframed: false };

/**
 * A decoded file's derived animation data (CjsGrannyCurves.getFileRecord).
 *
 * @typedef {object} CjsGrannyFileRecord
 * @property {number} tolerance The curve tolerance its tracks compile with, in millimetres at 1 m from the joint: its
 *   TriGrannyRes's `?tolerance=N` (TriGrannyRes._DoLoad), else 0.
 * @property {WeakMap<object, object>} tracks Each transform track's compiled curves, by the track (getCompiledTrack).
 * @property {WeakMap<object, ?object>} curves Each morph or CMF bone curve decoded, by the curve (getDecodedCurve).
 * @property {WeakMap<object, Array<object>>} morphTracks Each clip's morph tracks, by the clip
 *   (Tr2GrannyAnimationLayer._RegisterMorphTracks).
 * @property {WeakMap<object, WeakMap<object, CjsGrannyRigEntry>>} rigs What an animation derives from a clip on a rig,
 *   by the clip, then the rig's decoded model (getRigEntry).
 */

/**
 * What an animation derives from one clip on one rig (CjsGrannyCurves.getRigEntry), shared by every animation on it.
 *
 * @typedef {object} CjsGrannyRigEntry
 * @property {?Array<object>} channels The clip's curves by bone on the rig (Tr2GrannyAnimation._getGrannyRigEntry,
 *   _getCmfChannels); null until made.
 * @property {boolean} still Whether every compiled curve the clip writes on the rig is constant (Tr2GrannyAnimation._getGrannyRigEntry).
 */

// Each decoded file's record, by the file: the one object every source of clips has (a TriGrannyRes's read, a geometry
// resource's shared projection, CMF data, data handed in). Each clip's file record, so a clip finds it.
const FILE_RECORDS = new WeakMap();
const CLIP_RECORDS = new WeakMap();

/**
 * Finds Granny animations, track groups and tracks in a loaded GR2 source,
 * decodes their curves and samples them at a time. The curve formats are
 * decoded and sampled by the GR2 format's curve decoder
 * (`CjsGr2Format.curves`), the one implementation; this class adds the
 * track lookup, the Carbon keyframe read and the null-on-error wrapper the
 * Trinity tracks use.
 */
export class CjsGrannyCurves
{

  /**
   * Sample a decoded Granny curve into caller-provided output, through the GR2
   * format's `sampleDecodedCurve`.
   *
   * @param {ArrayLike<number>} out Caller-owned output, at least the curve dimension long.
   * @param {object} curve A decoded curve: knots, controls, degree, dimension.
   * @param {number} time Curve-local time in seconds.
   * @param {boolean} [cycle=false] Whether the curve loops.
   * @param {number} [duration=0] The track duration; 0 takes the last knot.
   * @param {boolean} [keyframed=false] Whether the curve holds uniform keyframes (DaKeyframes32f).
   * @returns {ArrayLike<number>} out.
   */
  static sampleDecodedCurve(out, curve, time, cycle = false, duration = 0, keyframed = false)
  {
    return sampleDecodedCurve(out, curve, time, cycle, duration, keyframed ? SAMPLE_KEYFRAMED : SAMPLE_CURVE);
  }

  /**
   * Unwraps an arbitrary loader result down to the object that actually carries
   * an `animations` array, searching nested json/data/value/source/fileInfo keys
   * up to eight levels deep.
   *
   * @param {*} value A loader result.
   * @returns {object|null} The object carrying the animations array, or null.
   */
  static getTrackSource(value)
  {
    return CjsGrannyCurves._findTrackSource(value, 0);
  }

  /**
   * Gets a source's animation list, accepting either the camel-case or
   * Pascal-case key and returning an empty array when absent.
   *
   * @param {object} source A Granny source.
   * @returns {object[]} The source's animations, or an empty array.
   */
  static getAnimations(source)
  {
    return CjsGrannyCurves._getArray(source, "animations", "Animations");
  }

  /**
   * Gets an animation's track group list, accepting either the camel-case or
   * Pascal-case key and returning an empty array when absent.
   *
   * @param {object} animation A Granny animation.
   * @returns {object[]} The animation's track groups, or an empty array.
   */
  static getTrackGroups(animation)
  {
    return CjsGrannyCurves._getArray(animation, "trackGroups", "TrackGroups");
  }

  /**
   * Gets an animation's duration in seconds, or 0 when it is absent or
   * non-numeric.
   *
   * @param {object} animation A Granny animation.
   * @returns {number} The duration in seconds, or 0.
   */
  static getAnimationDuration(animation)
  {
    return Number(animation.duration ?? animation.Duration) || 0;
  }

  /**
   * Gets an animation's authored time step in seconds, or 0 when it is absent or
   * non-numeric.
   *
   * @param {object} animation A Granny animation.
   * @returns {number} The time step in seconds, or 0.
   */
  static getAnimationTimeStep(animation)
  {
    return Number(animation.timeStep ?? animation.TimeStep) || 0;
  }

  /**
   * Finds a named transform track in a track group and returns it with its
   * orientation, position and scaleShear curves normalized to camel-case keys.
   *
   * @param {object} group The track group to search.
   * @param {string} name The track's name.
   * @returns {object|null} A copy of the track with camel-case keys, or null when the group or track is missing.
   */
  static findTransformTrack(group, name)
  {
    const trackGroup = CjsGrannyCurves._asTrackGroup(group);
    if (!trackGroup)
    {
      return null;
    }
    const tracks = CjsGrannyCurves._getArray(trackGroup, "transformTracks", "TransformTracks");
    const track = tracks.find(item => CjsGrannyCurves._getName(item) === name);
    return track ? CjsGrannyCurves._normalizeTransformTrack(track) : null;
  }

  /**
   * Finds a named vector track in a track group and returns it with its
   * valueCurve normalized to a camel-case key.
   *
   * @param {object} group The track group to search.
   * @param {string} name The track's name.
   * @returns {object|null} A copy of the track with camel-case keys, or null when the group or track is missing.
   */
  static findVectorTrack(group, name)
  {
    const trackGroup = CjsGrannyCurves._asTrackGroup(group);
    if (!trackGroup)
    {
      return null;
    }
    const tracks = CjsGrannyCurves._getArray(trackGroup, "vectorTracks", "VectorTracks");
    const track = tracks.find(item => CjsGrannyCurves._getName(item) === name);
    return track ? CjsGrannyCurves._normalizeVectorTrack(track) : null;
  }

  /**
   * Finds a named text (event) track in a track group, or null.
   *
   * @param {object} group The track group to search.
   * @param {string} name The track's name.
   * @returns {object|null} The text track, or null when the group or track is missing.
   */
  static findTextTrack(group, name)
  {
    const trackGroup = CjsGrannyCurves._asTrackGroup(group);
    if (!trackGroup)
    {
      return null;
    }
    const textTracks = CjsGrannyCurves._getArray(trackGroup, "textTracks", "TextTracks");
    return textTracks.find(track => CjsGrannyCurves._getName(track) === name) ?? null;
  }

  /**
   * Flattens a text track into `{ time, text }` records in source order, every
   * entry kept, as Carbon walks every entry of the track (Tr2GrannyEventTrack.cpp:20-35).
   *
   * @param {object} track A text track.
   * @returns {{time: number, text: string}[]} The track's entries.
   */
  static getTextTrackEntries(track)
  {
    const entries = CjsGrannyCurves._getArray(track, "entries", "Entries");
    const out = [];
    for (let i = 0; i < entries.length; i++)
    {
      const entry = entries[i];
      out.push({ time: CjsGrannyCurves._getEntryTime(entry), text: String(entry.text ?? entry.Text ?? "") });
    }
    return out;
  }

  /**
   * Decodes one Granny curve to the shared sampler shape for the expected
   * dimension, first reusing already-explicit knots and controls when present
   * and otherwise running the format decoder; returns null instead of throwing
   * for an errored, malformed or unsupported curve.
   *
   * @param {object|null} curve A Granny curve from the decoded source.
   * @param {number} dimension The number of values per sample the track expects.
   * @returns {object|null} The decoded curve (format, knots, controls, degree, dimension, keyframed), or null.
   */
  static decodeGrannyCurve(curve, dimension)
  {
    if (!curve || curve.error || curve.Error)
    {
      return null;
    }
    const normalized = CjsGrannyCurves._normalizeCurve(curve);
    const decodedDirect = CjsGrannyCurves._getDecodedCurve(normalized, dimension);
    if (decodedDirect)
    {
      return decodedDirect;
    }
    if (typeof normalized.format !== "number" || typeof normalized.degree !== "number")
    {
      return null;
    }
    try
    {
      const decoded = decodeCurve(normalized, dimension);
      return {
        format: normalized.format,
        knots: decoded.knots,
        controls: decoded.controls,
        degree: decoded.degree,
        dimension: decoded.dimension,
        keyframed: normalized.format === 0
      };
    }
    catch
    {
      return null;
    }
  }

  /**
   * Decodes an already-materialized Carbon animation curve into the shared sampler shape.
   *
   * @param {object|null} curve The animation curve, with its value dimension, knot count, knots, values and their
   *   element types, and its interpolation.
   * @param {number} dimension The number of values per sample the caller expects.
   * @returns {object|null} The decoded curve (knots, controls, degree, dimension, keyframed), or null when it is
   *   missing, its dimension does not match, its knot count is not a positive integer or it fails to decode.
   */
  static decodeAnimationCurve(curve, dimension)
  {
    if (!curve)
    {
      return null;
    }

    const valueDimension = Number(curve.valueDimension ?? curve.ValueDimension);
    const knotCount = Number(curve.knotCount ?? curve.KnotCount);
    if (valueDimension !== dimension || !Number.isSafeInteger(knotCount) || knotCount <= 0)
    {
      return null;
    }

    try
    {
      const knots = decodeElements(
        curve.knots ?? curve.Knots,
        curve.knotType ?? curve.KnotType,
        knotCount
      );
      const controls = decodeElements(
        curve.values ?? curve.Values,
        curve.valueType ?? curve.ValueType,
        knotCount * valueDimension
      );
      const interpolation = curve.interpolation ?? curve.Interpolation;

      return {
        knots,
        controls,
        degree: interpolation === "Step" || interpolation === 0 ? 0 : 1,
        dimension: valueDimension,
        keyframed: false
      };
    }
    catch
    {
      return null;
    }
  }

  /**
   * Samples a decoded curve into the caller-owned `out` array, taking the
   * keyframed flag from the curve itself; `out` must hold at least the curve's
   * dimension.
   *
   * @param {ArrayLike<number>} out Caller-owned output, at least the curve dimension long.
   * @param {object} curve A decoded curve.
   * @param {number} time Curve-local time in seconds.
   * @param {boolean} cycle Whether the curve loops.
   * @param {number} duration The track duration; 0 takes the last knot.
   * @returns {ArrayLike<number>} out.
   */
  static sampleGrannyCurve(out, curve, time, cycle, duration)
  {
    CjsGrannyCurves.sampleDecodedCurve(out, curve, time, cycle, duration, curve.keyframed);
    return out;
  }

  /**
   * Ours: a decoded file's record of derived animation data, made on its first request, which files each of its clips
   * under it (getClipRecord). It holds the curve tolerance its tracks compile with (0 until its TriGrannyRes sets its
   * `?tolerance=N` as its load finishes), each track's compiled curves (getCompiledTrack), each morph or CMF bone curve
   * decoded (getDecodedCurve), each clip's morph tracks, and what an animation derives from each clip on each rig
   * (getRigEntry). Every source of clips has the decoded file, so one record serves them all,
   * and every animation playing the file reads it; a reload brings a new file and a new record.
   *
   * @param {object} file A decoded gr2 read or CMF data.
   * @returns {CjsGrannyFileRecord} The record.
   */
  static getFileRecord(file)
  {
    let record = FILE_RECORDS.get(file);
    if (record === undefined)
    {
      record = { tolerance: 0, tracks: new WeakMap(), curves: new WeakMap(), morphTracks: new WeakMap(), rigs: new WeakMap() }; // alloc: once per file.
      FILE_RECORDS.set(file, record);
      const animations = CjsGrannyCurves.getAnimations(file);
      for (let i = 0; i < animations.length; i++) CLIP_RECORDS.set(animations[i], record);
    }
    return record;
  }

  /**
   * Ours: the record of the file a clip belongs to, once that file's record is made (getFileRecord).
   *
   * @param {object} animation A decoded clip.
   * @returns {CjsGrannyFileRecord} The record.
   */
  static getClipRecord(animation)
  {
    return CLIP_RECORDS.get(animation);
  }

  /**
   * Ours: a transform track of a file compiled at the file's tolerance (compileTrack), once, and kept on its record.
   *
   * @param {CjsGrannyFileRecord} record The record of the file the track belongs to.
   * @param {object} track A decoded transform track.
   * @returns {{position: ?object, orientation: ?object, scaleShear: ?object}}
   */
  static getCompiledTrack(record, track)
  {
    let compiled = record.tracks.get(track);
    if (compiled === undefined)
    {
      compiled = CjsGrannyCurves.compileTrack(track, record.tolerance);
      record.tracks.set(track, compiled);
    }
    return compiled;
  }

  /**
   * Ours: a morph or CMF bone curve of a file decoded once and kept on its record: a CMF curve through the cmf curve
   * decoder, a Granny value curve through the Granny one as one dimension (null when it does not decode).
   *
   * @param {CjsGrannyFileRecord} record The record of the file the curve belongs to.
   * @param {object} curve A CMF AnimationCurve or a Granny value curve.
   * @param {boolean} cmf Whether the curve is a CMF one.
   * @returns {?object} The decoded curve.
   */
  static getDecodedCurve(record, curve, cmf)
  {
    let decoded = record.curves.get(curve);
    if (decoded === undefined)
    {
      decoded = cmf ? CjsCmfFormat.decodeAnimationCurve(curve) : CjsGrannyCurves.decodeGrannyCurve(curve, 1);
      record.curves.set(curve, decoded);
    }
    return decoded;
  }

  /**
   * Ours: what an animation derives from a clip on a rig, kept on the clip's file record and made empty on its first
   * request: it depends on the clip and the rig, so every animation on the same pair shares it.
   *
   * @param {CjsGrannyFileRecord} record The record of the clip's file.
   * @param {object} animation The decoded clip.
   * @param {object} model The rig's decoded model.
   * @returns {CjsGrannyRigEntry} The entry.
   */
  static getRigEntry(record, animation, model)
  {
    let byRig = record.rigs.get(animation);
    if (byRig === undefined) record.rigs.set(animation, byRig = new WeakMap()); // alloc: once per clip.
    let entry = byRig.get(model);
    if (entry === undefined) byRig.set(model, entry = { channels: null, still: false }); // alloc: once per clip and rig.
    return entry;
  }

  /**
   * A transform track's position, orientation and scale-shear curves decoded and compiled for sampling; a file's
   * record keeps one compile per track (getCompiledTrack). Each curve is null when it does not decode, else
   * `{ curve, constant, keyed }`:
   * - `constant`, the float32 value of a curve whose every sample copies its first control (one knot or one
   *   control, not keyframed), or whose every control equals its first exactly (_isFlat), already normalized for an
   *   orientation as the per-frame sample normalizes it;
   * - `keyed`, a non-keyframed curve with knots and controls, sampled with a resumed knot search;
   * - otherwise the generic sample.
   *
   * Ours: with a tolerance above 0 (TriGrannyRes.GetCurveTolerance, the resource's `?tolerance=N`), a curve whose
   * every control lies within N of its first control is constant too, at its first control (_isWithinTolerance). A
   * sample blends controls with weights that sum to 1, so it lies within N of that value as well. At 0 the compile
   * is the one above, which samples exactly what the per-curve sampler does.
   *
   * @param {object} track A decoded transform track.
   * @param {number} [tolerance=0] The curve tolerance: the largest error allowed, in millimetres at 1 m from the joint.
   * @returns {{position: ?object, orientation: ?object, scaleShear: ?object}}
   */
  static compileTrack(track, tolerance = 0)
  {
    return {
      position: CjsGrannyCurves._compileCurve(CjsGrannyCurves.decodeGrannyCurve(track.position ?? track.Position, 3), false, tolerance),
      orientation: CjsGrannyCurves._compileCurve(CjsGrannyCurves.decodeGrannyCurve(track.orientation ?? track.Orientation, 4), true, tolerance),
      scaleShear: CjsGrannyCurves._compileCurve(CjsGrannyCurves.decodeGrannyCurve(track.scaleShear ?? track.ScaleShear, 9), false, tolerance)
    };
  }

  /**
   * Samples a compiled curve (`compileTrack`) into a float32 `out`, writing what `sampleGrannyCurve` writes: a
   * constant copies its stored value, a keyed curve resumes its knot search from `cursors[slot]` and stores the
   * knot back, anything else takes the generic sample. A constant orientation is stored normalized, so the caller
   * normalizes only a non-constant one.
   *
   * @param {Float32Array} out Caller-owned output, the curve dimension long.
   * @param {{curve: object, constant: ?Float32Array, keyed: boolean}} compiled The compiled curve.
   * @param {number} time Track-local time in seconds.
   * @param {number} duration The track duration.
   * @param {Int32Array} cursors The player's knot cursors for this channel.
   * @param {number} slot This curve's cursor.
   * @returns {Float32Array} out.
   */
  static sampleCompiledCurve(out, compiled, time, duration, cursors, slot)
  {
    if (compiled.constant !== null)
    {
      // A loop: for 3, 4 or 9 floats it measured about twice as fast as TypedArray.set.
      const value = compiled.constant;
      for (let i = 0; i < value.length; i++) out[i] = value[i];
      return out;
    }

    const curve = compiled.curve;
    if (!compiled.keyed) return CjsGrannyCurves.sampleDecodedCurve(out, curve, time, false, duration, curve.keyframed);

    const knot = findKnotIndexFrom(curve.knots, time, cursors[slot]);
    cursors[slot] = knot;
    return sampleDecodedCurveAtKnot(out, curve, time, false, duration, knot);
  }

  /**
   * Compiles one decoded curve for `sampleCompiledCurve`; null stays null.
   *
   * @param {object|null} curve A decoded curve.
   * @param {boolean} normalize Whether a constant value is normalized as a quaternion.
   * @param {number} tolerance The curve tolerance, in millimetres at 1 m; 0 collapses only a single-control curve.
   * @returns {{curve: object, constant: ?Float32Array, keyed: boolean}|null} The compiled curve, or null.
   */
  static _compileCurve(curve, normalize, tolerance)
  {
    if (curve === null) return null;

    const usable = !!curve.knots && !!curve.controls && !!curve.dimension && curve.knots.length > 0 && curve.controls.length >= curve.dimension;
    const single = usable && !curve.keyframed && (curve.knots.length === 1 || curve.controls.length === curve.dimension);
    let constant = null;
    if (single || (usable && (CjsGrannyCurves._isFlat(curve)
      || tolerance > 0 && CjsGrannyCurves._isWithinTolerance(curve, normalize, tolerance))))
    {
      constant = new Float32Array(curve.dimension);
      CjsGrannyCurves._copyControl(constant, curve, 0);
      if (normalize) quat.normalize(constant, constant);
    }
    return { curve, constant, keyed: usable && constant === null && !curve.keyframed };
  }

  /**
   * Ours: whether every control of a curve lies within the tolerance of its first control. The tolerance is the
   * largest error in millimetres at 1 m from the joint, one unit for the three channels: a position's distance in
   * metres, an orientation's rotation angle in radians (2·acos of the two unit quaternions' dot product, its sign
   * kept, as the curve blends the controls as stored) and a scale-shear's largest component change, each × 1000.
   *
   * @param {{controls: ArrayLike<number>, dimension: number}} curve A decoded curve.
   * @param {boolean} orientation Whether the controls are quaternions.
   * @param {number} tolerance The curve tolerance, above 0.
   * @returns {boolean} Whether the curve can be held at its first control.
   */
  static _isWithinTolerance(curve, orientation, tolerance)
  {
    const { controls, dimension } = curve;
    const limit = tolerance / 1000;
    const count = Math.floor(controls.length / dimension);

    for (let index = 1; index < count; index++)
    {
      const at = index * dimension;
      let error = 0;

      if (orientation)
      {
        let dot = 0, first = 0, other = 0;
        for (let k = 0; k < 4; k++)
        {
          dot += controls[k] * controls[at + k];
          first += controls[k] * controls[k];
          other += controls[at + k] * controls[at + k];
        }
        error = 2 * Math.acos(Math.max(-1, Math.min(1, dot / Math.sqrt(first * other))));
      }
      else if (dimension === 3)
      {
        const dx = controls[at] - controls[0], dy = controls[at + 1] - controls[1], dz = controls[at + 2] - controls[2];
        error = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      else
      {
        for (let k = 0; k < dimension; k++) error = Math.max(error, Math.abs(controls[at + k] - controls[k]));
      }

      // Written so a NaN (a zero-length quaternion) fails.
      if (!(error <= limit)) return false;
    }
    return true;
  }

  /**
   * Ours: whether every control of a curve equals its first control exactly (`Object.is`, so -0 and 0 differ). Its
   * sample at any time blends equal controls with weights that sum to 1, which rounds back to that control when
   * written to the float32 `out`, so holding it at its first control writes the same values. Most of a character
   * clip's scale-shear curves, and many of its position and orientation curves, are flat.
   *
   * @param {{controls: ArrayLike<number>, dimension: number}} curve A decoded curve with at least one control.
   * @returns {boolean} Whether the curve can be held at its first control.
   */
  static _isFlat(curve)
  {
    const { controls, dimension } = curve;
    for (let index = dimension; index < controls.length; index++)
    {
      if (!Object.is(controls[index], controls[index % dimension])) return false;
    }
    return true;
  }

  /**
   * Ports `GetKeyFrameAtT` (Utilities/GrannyCurveHelpers.h:10-21), Carbon's own
   * read of a keyframed (DaKeyframes32f) curve, which Tr2GrannyTransformTrack
   * and Tr2GrannyVectorTrack use in place of Granny's evaluator
   * (Tr2GrannyTransformTrack.cpp:30-46, Tr2GrannyVectorTrack.cpp:24-31).
   * The frame is `int(float(numFrames) * time / duration)` with numFrames the
   * control count over the dimension, read with no bounds check.
   *
   * Fixes CE-194: Carbon reads one frame past the end at `time == duration`,
   * which its caller admits (Tr2GrannyTrack.cpp:37), and indexes with an
   * undefined int(NaN) for a zero-duration track (GrannyCurveHelpers.h:17-19);
   * ours clamps the end time to the last frame and reads frame 0 for a zero
   * duration.
   *
   * Adapted: any other frame outside the controls (a negative time) throws a
   * RangeError instead of reading undefined.
   *
   * @param {number[]|Float32Array} out Caller-owned output, at least the curve dimension long.
   * @param {{controls: ArrayLike<number>, dimension: number}} curve Decoded keyframed curve.
   * @param {number} time Track-local time in seconds.
   * @param {number} duration Track duration in seconds.
   * @returns {number[]|Float32Array} out.
   * @throws {RangeError} When the computed frame is outside the stored frames.
   */
  static getKeyFrameAtT(out, curve, time, duration)
  {
    const numFrames = Math.trunc(curve.controls.length / curve.dimension);
    // Fixes CE-194: the end time clamps to the last frame, a zero duration reads frame 0.
    const frame = duration === 0 ? 0 : Math.min(Math.trunc(Math.fround(numFrames) * time / duration), numFrames - 1);

    if (!(frame >= 0 && frame < numFrames))
    {
      throw new RangeError(`GetKeyFrameAtT: frame ${frame} out of range, frame count is ${numFrames}.`);
    }
    return CjsGrannyCurves._copyControl(out, curve, frame);
  }

  /**
   * Narrows a value to a non-null object, otherwise null.
   *
   * @param {*} value The value.
   * @returns {object|null} The value when it is a non-null object, otherwise null.
   */
  static _asRecord(value)
  {
    return value !== null && typeof value === "object" ? value : null;
  }

  /**
   * Accepts a value as a Granny source only if it carries an animations array
   * under either casing.
   *
   * @param {*} value The value.
   * @returns {object|null} The value when it carries an animations array, otherwise null.
   */
  static _asTrackSource(value)
  {
    const record = CjsGrannyCurves._asRecord(value);
    return CjsGrannyCurves._hasArrayValue(record, "animations", "Animations") ? record : null;
  }

  /**
   * Narrows a value to a non-null object usable as a track group.
   *
   * @param {*} value The value.
   * @returns {object|null} The value when it is a non-null object, otherwise null.
   */
  static _asTrackGroup(value)
  {
    return CjsGrannyCurves._asRecord(value);
  }

  /**
   * Recursively searches the common wrapper keys for the object carrying the
   * animations array, stopping past depth 8 to bound cyclic or deeply nested
   * loader results.
   *
   * @param {*} value The value to search.
   * @param {number} depth The current nesting depth.
   * @returns {object|null} The object carrying the animations array, or null.
   */
  static _findTrackSource(value, depth)
  {
    const direct = CjsGrannyCurves._asTrackSource(value);
    if (direct)
    {
      return direct;
    }
    const record = CjsGrannyCurves._asRecord(value);
    if (!record || depth > 8)
    {
      return null;
    }
    const wrapperKeys = ["json", "Json", "data", "Data", "value", "Value", "source", "Source", "fileInfo", "FileInfo"];
    for (let i = 0; i < wrapperKeys.length; i++)
    {
      const key = wrapperKeys[i];
      const nested = CjsGrannyCurves._findTrackSource(record[key], depth + 1);
      if (nested)
      {
        return nested;
      }
    }
    return null;
  }

  /**
   * Reads an array property under either the camel-case or Pascal-case key,
   * returning an empty array when neither holds one.
   *
   * @param {object} value The object to read.
   * @param {string} lowerKey The camel-case key.
   * @param {string} upperKey The Pascal-case key.
   * @returns {Array} The array under either key, or an empty array.
   */
  static _getArray(value, lowerKey, upperKey)
  {
    const lower = value[lowerKey];
    if (Array.isArray(lower))
    {
      return lower;
    }
    const upper = value[upperKey];
    return Array.isArray(upper) ? upper : [];
  }

  /**
   * Checks whether either the camel-case or Pascal-case key holds an array.
   *
   * @param {object|null} value The object to read.
   * @param {string} lowerKey The camel-case key.
   * @param {string} upperKey The Pascal-case key.
   * @returns {boolean} Whether either key holds an array.
   */
  static _hasArrayValue(value, lowerKey, upperKey)
  {
    return !!value && (Array.isArray(value[lowerKey]) || Array.isArray(value[upperKey]));
  }

  /**
   * Reads a name under either the camel-case or Pascal-case key.
   *
   * @param {object} value The object to read.
   * @returns {string|undefined} The name.
   */
  static _getName(value)
  {
    return value.name ?? value.Name;
  }

  /**
   * Reads a text-track entry's time from timeStamp, TimeStamp, timestamp or
   * time, returning NaN when none is numeric.
   *
   * @param {object} entry A text-track entry.
   * @returns {number} The entry's time, or NaN.
   */
  static _getEntryTime(entry)
  {
    const value = entry.timeStamp ?? entry.TimeStamp ?? entry.timestamp ?? entry.time;
    return typeof value === "number" ? value : Number.NaN;
  }

  /**
   * Copies a transform track with its name and its orientation, position and
   * scaleShear curves exposed under camel-case keys.
   *
   * @param {object} track A transform track.
   * @returns {object} The copy.
   */
  static _normalizeTransformTrack(track)
  {
    return {
      ...track,
      name: CjsGrannyCurves._getName(track),
      orientation: track.orientation ?? track.Orientation,
      position: track.position ?? track.Position,
      scaleShear: track.scaleShear ?? track.ScaleShear
    };
  }

  /**
   * Copies a vector track with its name and valueCurve exposed under camel-case
   * keys.
   *
   * @param {object} track A vector track.
   * @returns {object} The copy.
   */
  static _normalizeVectorTrack(track)
  {
    return {
      ...track,
      name: CjsGrannyCurves._getName(track),
      valueCurve: track.valueCurve ?? track.ValueCurve
    };
  }

  /**
   * Copies a curve object with every Pascal-case key also exposed camel-case, so
   * the format decoders can read one casing regardless of how the source was
   * produced.
   *
   * @param {object} curve A Granny curve.
   * @returns {object} The copy.
   */
  static _normalizeCurve(curve)
  {
    const normalized = { ...curve };
    const curveEntries = Object.entries(curve);
    for (let i = 0; i < curveEntries.length; i++)
    {
      const entry = curveEntries[i], key = entry[0], value = entry[1];
      const lowerKey = CjsGrannyCurves._lowerFirst(key);
      if (!(lowerKey in normalized))
      {
        normalized[lowerKey] = value;
      }
    }
    normalized.format = curve.format ?? curve.Format;
    normalized.degree = curve.degree ?? curve.Degree;
    normalized.knots = curve.knots ?? curve.Knots;
    normalized.controls = curve.controls ?? curve.Controls;
    normalized.dimension = curve.dimension ?? curve.Dimension;
    normalized.error = curve.error ?? curve.Error;
    return normalized;
  }

  /**
   * Reuses a curve that already carries explicit knot and control arrays,
   * rejecting it when the dimension does not match the track or the control
   * count is not a whole number of samples.
   *
   * @param {object} curve A normalized curve.
   * @param {number} dimension The number of values per sample the track expects.
   * @returns {object|null} The curve in the shared sampler shape, or null.
   */
  static _getDecodedCurve(curve, dimension)
  {
    const knots = curve.knots;
    const controls = curve.controls;
    const curveDimension = Number(curve.dimension) || dimension;
    if (!Array.isArray(knots) || !Array.isArray(controls) || curveDimension !== dimension || controls.length % curveDimension !== 0)
    {
      return null;
    }
    return {
      format: curve.format,
      knots,
      controls,
      degree: Number(curve.degree) || 0,
      dimension: curveDimension,
      keyframed: curve.format === 0
    };
  }

  /**
   * Lower-cases the first character of a key name.
   *
   * @param {string} value The key name.
   * @returns {string} The key name with its first character lower-cased.
   */
  static _lowerFirst(value)
  {
    return value ? value[0].toLowerCase() + value.slice(1) : value;
  }

  /**
   * Copies one whole control sample into the caller-owned `out` array.
   *
   * @param {ArrayLike<number>} out Caller-owned output, at least the curve dimension long.
   * @param {{controls: ArrayLike<number>, dimension: number}} curve A decoded curve.
   * @param {number} index The sample's index.
   * @returns {ArrayLike<number>} out.
   */
  static _copyControl(out, curve, index)
  {
    const offset = index * curve.dimension;
    for (let i = 0; i < curve.dimension; i++)
    {
      out[i] = curve.controls[offset + i];
    }
    return out;
  }

}

const ANIMATION_ELEMENT_TYPES = Object.freeze([
  "Float32",
  "Float16",
  "UInt16Norm",
  "UInt16",
  "Int16Norm",
  "Int16",
  "UInt8Norm",
  "UInt8",
  "Int8Norm",
  "Int8"
]);

function decodeElements(value, typeValue, count)
{
  const type = typeof typeValue === "number" ? ANIMATION_ELEMENT_TYPES[typeValue] : typeValue;
  const size = elementTypeSize(type);

  if (ArrayBuffer.isView(value) && !(value instanceof Uint8Array) && value.length === count)
  {
    return Array.from(value, Number);
  }
  if (Array.isArray(value) && size > 1 && value.length === count)
  {
    return value.map(Number);
  }

  const bytes = asByteView(value);
  if (!bytes || bytes.byteLength < count * size)
  {
    throw new TypeError("Animation curve data is incomplete");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: count }, (_, index) => readElement(view, index * size, type));
}

function asByteView(value)
{
  if (value instanceof Uint8Array)
  {
    return value;
  }
  if (ArrayBuffer.isView(value))
  {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer)
  {
    return new Uint8Array(value);
  }
  return Array.isArray(value) ? Uint8Array.from(value) : null;
}

function elementTypeSize(type)
{
  switch (type)
  {
    case "Float32":
      return 4;
    case "Float16":
    case "UInt16Norm":
    case "UInt16":
    case "Int16Norm":
    case "Int16":
      return 2;
    case "UInt8Norm":
    case "UInt8":
    case "Int8Norm":
    case "Int8":
      return 1;
    default:
      throw new TypeError(`Unsupported animation curve element type "${type}"`);
  }
}

function readElement(view, offset, type)
{
  switch (type)
  {
    case "Float32":
      return view.getFloat32(offset, true);
    case "Float16":
      // Granny's real16 is an IEEE 754 half.
      return num.fromHalfFloatIEEE(view.getUint16(offset, true));
    case "UInt16Norm":
      return view.getUint16(offset, true) / 65535;
    case "UInt16":
      return view.getUint16(offset, true);
    case "Int16Norm":
      return Math.max(view.getInt16(offset, true) / 32767, -1);
    case "Int16":
      return view.getInt16(offset, true);
    case "UInt8Norm":
      return view.getUint8(offset) / 255;
    case "UInt8":
      return view.getUint8(offset);
    case "Int8Norm":
      return Math.max(view.getInt8(offset) / 127, -1);
    case "Int8":
      return view.getInt8(offset);
    default:
      throw new TypeError(`Unsupported animation curve element type "${type}"`);
  }
}

meta.define("CjsGrannyCurves")(CjsGrannyCurves);
