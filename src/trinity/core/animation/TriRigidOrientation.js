// Source: trinity/trinity/TriRigidOrientation.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { ITriFunction, ITriQuaternionFunction, CcpTime, BlueList } from "#blue";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { TriTorque } from "./TriTorque.js";

/**
 * Integrates torque into an orientation over time using relative seconds.
 * Native ITriQuaternionFunction base and exact query order are retained.
 * The existing JS API implements the double-time overloads, not Be::Time
 * conversion/subtraction of start. GetValueDotAt is the Vector3 overload;
 * native quaternion first/second derivative overloads return their input
 * unchanged and remain unimplemented here (the inherited second-derivative
 * declaration returns undefined). No initialization contract sorts
 * the states automatically: callers explicitly invoke Sort.
 * Existing arrays adapt native PTriTorqueVector ownership/admission; TriTorque
 * has no native query mapping for BlueList admission. Number arithmetic,
 * Float32Array intermediates and module scratch retain the JS numeric path.
 */
@be.define({
  name: "TriRigidOrientation",
  // TriRigidOrientation.h:29: the C++ base list, in Carbon's order.
  inherit: [ ITriQuaternionFunction ],
  // TriRigidOrientation_Blue.cpp:23-77, in Carbon's order.
  interfaces: [ ITriFunction, ITriQuaternionFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "I", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "drag", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "start", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "states", be.READ | be.PERSIST ],
    [ be.METHOD, "Sort", be.WRAP ]
  ]
})
@meta.ui({
  deprecated: true
})
export class TriRigidOrientation extends ITriQuaternionFunction
{

  /**
   * Human-readable identifier for this orientation curve; changing it does
   * not alter key selection or the torque integration.
   * @type {string}
   */
  @type.wstring
  name = "";

  /**
   * Scalar moment of inertia shared by all torque intervals. Together with
   * drag it controls exponential decay of the integration rate through drag / I.
   * @type {number}
   */
  @type.float32
  I = 1;

  /**
   * Angular drag coefficient shared by all torque intervals. The integration
   * rate approaches torque / drag with exponential decay set by drag / I.
   * @type {number}
   */
  @type.float32
  drag = 1;

  /**
   * Retained [x, y, z, w] orientation quaternion, updated by curve sampling
   * and seeded from the first key by Sort. Returned before the first key or with no keys.
   * @type {Float32Array|Float64Array|number[]}
   */
  @type.quat
  value = quat.create();

  /**
   * mStart - the Be::Time origin the ...Ticks methods subtract (TriRigidOrientation.cpp:55-60, 91-96); the
   * seconds methods take time already relative to it.
   * @type {number}
   */
  @type.int64
  start = 0;

  /**
   * Mutable array of torque-key references owned by this curve. Call Sort
   * after edits to order the keys and propagate later keys' initial states.
   * @type {TriTorque[]}
   */
  @type.list("TriTorque")
  states = new BlueList();

  /**
   * Carbon TriRigidOrientation::Sort (cpp:182-221): sorts the torque keys, resets the sampling cursor and extrapolates
   * each later key's initial velocity and orientation from the key before it.
   *
   * @adapted TriVectorExponentialDecay and TriVectorExponentialDecayInteger (TriMath.cpp:153-176) wait for the
   *   math-carbon cutover: until then their sums are written inline per axis, in doubles with Math.exp where Carbon
   *   calls powf(TRI_E, ...) on floats
   */
  Sort()
  {
    this.states.sort((a, b) => a.time - b.time);
    this._currentKey = 0;

    for (let i = 1; i < this.states.length; i++)
    {
      const cs = this.states[i];
      const cs_1 = this.states[i - 1];
      const time = cs.time - cs_1.time;
      const decay = Math.exp(-this.drag * time / this.I);
      for (let axis = 0; axis < 3; axis++)
      {
        const a = cs_1.torque[axis];
        const v = cs_1.omega0[axis];
        // TriVectorExponentialDecay( &cs->mOmega0, &cs_1->mOmega0, &cs_1->mTorque, mI, mDrag, time ).
        cs.omega0[axis] = a / this.drag + (v - a / this.drag) * decay;
        // TriVectorExponentialDecayInteger( &mTauVector, &ZeroVec, &cs_1->mOmega0, &cs_1->mTorque, mI, mDrag, time ).
        this._tauVector[axis] = a * time / this.drag + this.I * (v * this.drag - a) / (this.drag * this.drag) * (1 - decay);
      }
      quat.set(this._tauConverter, this._tauVector[0], this._tauVector[1], this._tauVector[2], 0);
      quat.exp(this._tauConverter, this._tauConverter);
      // Carbon (row-vector): cs->mRot0 = cs_1->mRot0 * mTauConverter - the previous key's orientation first.
      quat.multiply(cs.rot0, this._tauConverter, cs_1.rot0);
    }
    if (this.states.length) quat.copy(this.value, this.states[0].rot0);
  }

  // Carbon TriRigidOrientation.cpp:36-172. Sort precomputes each key's start
  // state; these sample BETWEEN keys, integrating the active key's torque
  // forward by the elapsed time with the same closed-form drag solution
  // (TriMath.cpp:153-176):
  //
  //   angle    = a*t/k + I*(v*k - a)/k^2 * (1 - e^(-k*t/I))
  //   velocity = a/k + (v - a/k) * e^(-k*t/I)
  //
  // where a is torque, v the angular velocity at the key, I the moment of
  // inertia and k the drag. The integrated angle becomes a pure quaternion
  // whose exponential is the rotation accumulated since the key.

  /**
   * Selects the key covering a time, matching Carbon's cursor reuse: the
   * cached key is kept when it still brackets the time, and only a miss walks
   * the list. The JS helper returns the cursor (native returns void). Callers
   * exclude an empty list before calling, as Carbon's do (TriRigidOrientation.cpp:67, 102).
   * Carbon declaration: TriRigidOrientation::Seek (trinity/trinity/TriRigidOrientation.h:108).
   *
   * @param {number} time Seconds from the start.
   * @returns {number} The index of the key covering the time.
   * @adapted
   * @carbon
   */
  Seek(time)
  {
    const count = this.states.length;

    if (time >= this.states[count - 1].time)
    {
      this._currentKey = count - 1;
      return this._currentKey;
    }

    if (this._currentKey === count - 1) this._currentKey = 0;

    const key = this.states[this._currentKey];

    if (time < key.time || time >= this.states[this._currentKey + 1].time)
    {
      for (this._currentKey = 0; this._currentKey < count - 1; this._currentKey++)
      {
        if (time >= this.states[this._currentKey].time
          && time < this.states[this._currentKey + 1].time) break;
      }
    }

    return this._currentKey;
  }

  /**
   * The orientation at a time measured from the start, written into `out`;
   * before the first key it is the retained value. Time first and output last, as the rest of the curve family;
   * GetValueAt__Ticks is the Be::Time overload.
   *
   * @param {number} time Seconds from the start.
   * @param {quat} out Receives the orientation.
   * @returns {quat} `out`.
   * @adapted time comes first and the output last, where Carbon takes the output first: a departure of the JavaScript
   *   curve interface, not a JavaScript limit; TriVectorExponentialDecayInteger (TriMath.cpp:153-164) waits for the
   *   math-carbon cutover, so until then its sum is written inline per axis, in doubles with Math.exp where Carbon
   *   calls powf(TRI_E, ...) on floats
   * @carbon
   */
  GetValueAt(time, out)
  {
    if (!this.states.length || time < 0 || time < this.states[0].time)
    {
      return quat.copy(out, this.value);
    }

    const key = this.states[this.Seek(time)];
    const elapsed = time - key.time;
    const decay = Math.exp(-this.drag * elapsed / this.I);

    // TriVectorExponentialDecayInteger( &mTauVector, &ZeroVec, &mOmega0, &mTorque, mI, mDrag, elapsed ) (cpp:74-81).
    for (let axis = 0; axis < 3; axis++)
    {
      const acceleration = key.torque[axis];
      const velocity = key.omega0[axis];

      this._tauVector[axis] = acceleration * elapsed / this.drag
        + this.I * (velocity * this.drag - acceleration) / (this.drag * this.drag) * (1 - decay);
    }

    quat.set(this._tauConverter, this._tauVector[0], this._tauVector[1], this._tauVector[2], 0);
    quat.exp(this._tauConverter, this._tauConverter);

    // Carbon (row-vector): rot0 * converter, the key's orientation first.
    return quat.multiply(out, this._tauConverter, key.rot0);
  }

  /**
   * The angular velocity at a time measured from the start, written into
   * `out`; before the first key it is zero.
   *
   * @param {number} time Seconds from the start.
   * @param {vec3} out Receives the angular velocity.
   * @returns {vec3} `out`.
   * @adapted
   * @carbon
   */
  GetValueDotAt(time, out)
  {
    if (!this.states.length || time < 0 || time < this.states[0].time)
    {
      return vec3.set(out, 0, 0, 0);
    }

    const key = this.states[this.Seek(time)];
    const decay = Math.exp(-this.drag * (time - key.time) / this.I);

    for (let axis = 0; axis < 3; axis++)
    {
      const terminal = key.torque[axis] / this.drag;
      out[axis] = terminal + (key.omega0[axis] - terminal) * decay;
    }

    return out;
  }

  /**
   * Samples the orientation at a time and retains it as the current value,
   * which is what a curve consumer reads back.
   *
   * @param {number} time Seconds from the start.
   * @param {quat} out Receives a copy of the new current value.
   * @returns {quat} `out`.
   * @implemented
   * @carbon
   */
  Update(time, out)
  {
    this.GetValueAt(time, this.value);
    return quat.copy(out, this.value);
  }

  /**
   * Samples and retains orientation for the curve-set update interface.
   * Reuses value as the ignored output instead of native stack-local storage.
   *
   * @adapted JavaScript has no stack values: this.value is the discarded output where Carbon uses a local
   * @param {number} time Seconds relative to the curve start.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.Update(time, this.value);
  }

  /**
   * Carbon's GetValueAt(Be::Time): samples at the ticks since start, in seconds (cpp:55-60). JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted JavaScript has no overloads: the Be::Time form has its own name; time comes first and the output last,
   *   where Carbon takes the output first
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned quaternion.
   * @returns {Float32Array} out
   * @carbon
   */
  GetValueAt__Ticks(time, out)
  {
    return this.GetValueAt(CcpTime.timeAsDouble(time - this.start), out);
  }

  /**
   * Carbon's Update(Be::Time): samples the Be::Time overload into the retained value (cpp:37-43). JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted JavaScript has no overloads: the Be::Time form has its own name; time comes first and the output last,
   *   where Carbon takes the output first
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned quaternion.
   * @returns {Float32Array} out
   * @carbon
   */
  Update__Ticks(time, out)
  {
    this.GetValueAt__Ticks(time, this.value);
    return quat.copy(out, this.value);
  }

  /**
   * Carbon's Vector3 GetValueDotAt(Be::Time): the angular velocity at the ticks since start, in seconds
   * (cpp:91-96). JavaScript cannot overload on argument type, so the Be::Time overload has its own name.
   *
   * @adapted JavaScript has no overloads: the Be::Time form has its own name; time comes first and the output last,
   *   where Carbon takes the output first
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned vector.
   * @returns {Float32Array} out
   * @carbon
   */
  GetValueDotAt__Ticks(time, out)
  {
    return this.GetValueDotAt(CcpTime.timeAsDouble(time - this.start), out);
  }

  /** The index of the state key in use. */
  _currentKey = 0;

  /**
   * Carbon `Vector3 mTauVector` (TriRigidOrientation.h:106): the integrated angle Sort and GetValueAt write.
   *
   * @carbon
   */
  _tauVector = vec3.create();

  /**
   * Carbon `Quaternion mTauConverter` (TriRigidOrientation.h:107): the pure quaternion of that angle, then its
   * exponential.
   *
   * @carbon
   */
  _tauConverter = quat.create();

}

