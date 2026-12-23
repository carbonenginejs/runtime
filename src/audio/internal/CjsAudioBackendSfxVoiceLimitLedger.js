import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart). Internal admission-token
// owner for CjsWebAudioSoundEngine's qualified authored-SFX Sound caps.

/** Owns backend SFX voice-limit reservations and their owner/key invariants. */
export class CjsAudioBackendSfxVoiceLimitLedger
{
    /** Answers whether a reservation's owner is still playing, given at construction. */
    _isOwnerActive = null;

    /** Each owner's reservation ids. */
    _ownerReservations = new WeakMap();

    /** Each reservation key's reservation id, so a key is reserved once. */
    _reservationKeys = new Map();

    /** The reservations by id. */
    _reservations = new Map();

    /** The id the next reservation takes. */
    _nextReservationID = 1;

    /**
     * Creates one ledger against the backend's active-owner identity check.
     *
     * @param {object} options Ledger inputs.
     * @param {function(object): boolean} options.isOwnerActive Returns whether a playing record is still the live owner of its playing id.
     */
    constructor({ isOwnerActive })
    {
        this._isOwnerActive = isOwnerActive;
    }

    /**
     * Reserves one object-scoped counter or returns null when already held.
     *
     * The reservation key is the owner's game object and the counter id, so
     * one game object holds each counter at most once.
     *
     * @param {{gameObjID: number}} owner Playing record that takes the reservation.
     * @param {string|number} counterId Voice-limit counter id.
     * @returns {number|null} The new reservation id, or null when the key is already reserved.
     */
    Reserve(owner, counterId)
    {
        const key = `o:${String(owner.gameObjID)}\0${String(counterId)}`;

        if (this._reservationKeys.has(key))
        {
            return null;
        }

        const id = this._nextReservationID++;
        const reservation = {
            id,
            key,
            owner,
            voice: null,
        };
        let ownerReservations = this._ownerReservations.get(owner);

        if (!ownerReservations)
        {
            ownerReservations = new Set();
            this._ownerReservations.set(owner, ownerReservations);
        }
        this._reservations.set(id, reservation);
        this._reservationKeys.set(key, id);
        ownerReservations.add(id);
        return id;
    }

    /**
     * Binds one pending reservation to its realized physical voice.
     *
     * An undefined id does nothing. A missing or already bound reservation,
     * a game object mismatch or an inactive owner throws.
     *
     * @param {{gameObjID: number}} voice Realized voice.
     * @param {number|undefined} reservationID Reservation id.
     */
    Bind(voice, reservationID)
    {
        if (reservationID === undefined)
        {
            return;
        }
        const reservation = this._reservations.get(Number(reservationID));

        if (!reservation
            || reservation.voice
            || reservation.owner.gameObjID !== voice.gameObjID
            || !this._isOwnerActive(reservation.owner))
        {
            throw new Error("SFX voice-limit reservation is no longer active");
        }
        reservation.voice = voice;
    }

    /**
     * Releases one reservation owned by the expected playing record.
     *
     * @param {object} owner Playing record expected to own the reservation.
     * @param {number|string} reservationID Reservation id.
     * @returns {boolean} True when the reservation existed under this owner and was released.
     */
    Release(owner, reservationID)
    {
        const id = Number(reservationID);
        const reservation = this._reservations.get(id);

        if (!reservation || reservation.owner !== owner)
        {
            return false;
        }
        this._reservations.delete(id);
        if (this._reservationKeys.get(reservation.key) === id)
        {
            this._reservationKeys.delete(reservation.key);
        }
        const ownerReservations = this._ownerReservations.get(owner);

        ownerReservations.delete(id);
        if (ownerReservations.size === 0)
        {
            this._ownerReservations.delete(owner);
        }
        return true;
    }

    /**
     * Releases every unbound reservation referenced by selected metadata.
     *
     * @param {object} owner Playing record that owns the reservations.
     * @param {Iterable<{voiceLimitReservationId?: number}>|null|undefined} selections Selection metadata; entries without a reservation, or whose reservation is bound to a voice, are skipped.
     */
    ReleasePending(owner, selections)
    {
        for (const selection of selections ?? [])
        {
            const id = selection.voiceLimitReservationId;
            const reservation = this._reservations.get(Number(id));

            if (id !== undefined
                && reservation !== undefined
                && reservation.owner === owner
                && !reservation.voice)
            {
                this.Release(owner, id);
            }
        }
    }

    /**
     * Releases every reservation still owned by one playing record.
     *
     * @param {object} owner Playing record whose reservations are released.
     */
    ReleaseAll(owner)
    {
        for (const id of [ ...(this._ownerReservations.get(owner) ?? []) ])
        {
            this.Release(owner, id);
        }
    }
}

meta.define("CjsAudioBackendSfxVoiceLimitLedger")(CjsAudioBackendSfxVoiceLimitLedger);
