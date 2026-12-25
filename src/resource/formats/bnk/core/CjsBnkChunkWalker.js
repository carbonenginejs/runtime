import { readFourCc } from "../../../format/bytes.js";
import { readMediaIndex, readU32 } from "./helpers.js";

/**
 * One thing the walker found, in the order the bank's bytes hold it.
 *
 * - `header`: BKHD read; `bankVersion`, `bankId`, `languageId`.
 * - `mediaIndex`: DIDX read; `entries` of `{ id, offset, length }`, offsets relative to the DATA body.
 * - `data`: the DATA chunk began; `dataOffset` (absolute offset of its body) and `size`.
 * - `member`: one embedded media file complete; `id`, `offset` (relative to DATA), `bytes` in a buffer of its own.
 * - `chunk`: any other chunk complete (HIRC, STID, STMG, INIT, ...); `id`, `dataOffset`, `size`, `bytes` of its body
 *   in a buffer of its own.
 *
 * @typedef {object} CjsBnkChunkWalkerEvent
 * @property {string} type The event type, as above.
 */

/**
 * A Wwise soundbank (`.bnk`) read as its bytes arrive.
 *
 * `Push` takes the bank's bytes in order, in pieces of any size, and returns what each piece completed. Each embedded
 * media file is copied into a buffer of its own as soon as its last byte arrives, and the padding between files is
 * dropped, so a whole bank never has to be held as one buffer. DATA's members are found through DIDX, which precedes
 * DATA in every bank that has media; DATA met before DIDX is skipped, with its `data` event reporting `indexed: false`.
 *
 * A bank is a sequence of chunks, each a four-character id, a little-endian u32 body size and the body, as
 * `inspectBNK` walks a whole bank (`helpers.js:262-316`).
 */
export class CjsBnkChunkWalker
{
    /** Absolute offset of the next byte `Push` will read. */
    _position = 0;

    /** The chunk being read: `{ id, dataOffset, size }`, or null between chunks. */
    _chunk = null;

    /** The chunk header's bytes while it is incomplete (8 bytes). */
    _headerBytes = new Uint8Array(8); // alloc: kept by the walker

    /** How many header bytes are held. */
    _headerFilled = 0;

    /** The body of a non-DATA chunk while it is incomplete, or null. */
    _body = null;

    /** How many body bytes are held. */
    _bodyFilled = 0;

    /** The DIDX entries, sorted by offset, or null before DIDX. */
    _members = null;

    /** Index into `_members` of the first member not yet complete. */
    _nextMember = 0;

    /** The member being filled: `{ entry, bytes, filled }`, or null. */
    _member = null;

    /**
     * Reads the next piece of the bank.
     *
     * @param {Uint8Array} bytes The bytes that follow those already pushed.
     * @returns {CjsBnkChunkWalkerEvent[]} What this piece completed, in bank order.
     */
    Push(bytes)
    {
        const events = [];
        let at = 0;

        while (at < bytes.byteLength)
        {
            if (this._chunk === null)
            {
                at = this._ReadHeader(bytes, at, events);
                continue;
            }

            const remaining = this._chunk.dataOffset + this._chunk.size - this._position;
            const take = Math.min(remaining, bytes.byteLength - at);

            if (this._chunk.id === "DATA") this._ReadData(bytes.subarray(at, at + take), events);
            else
            {
                this._body.set(bytes.subarray(at, at + take), this._bodyFilled);
                this._bodyFilled += take;
            }

            at += take;
            this._position += take;

            if (this._position === this._chunk.dataOffset + this._chunk.size) this._EndChunk(events);
        }

        return events;
    }

    /**
     * The absolute offset of the next byte `Push` expects.
     *
     * @returns {number} Bytes read so far.
     */
    GetPosition()
    {
        return this._position;
    }

    /**
     * Whether the walker stands between chunks, so the bytes read so far end on a chunk boundary.
     *
     * @returns {boolean} True between chunks.
     */
    IsBetweenChunks()
    {
        return this._chunk === null && this._headerFilled === 0;
    }

    /**
     * Reads chunk-header bytes; starts the chunk once all eight are held.
     *
     * @param {Uint8Array} bytes The piece being pushed.
     * @param {number} at Offset in `bytes` of the first header byte still to read.
     * @param {CjsBnkChunkWalkerEvent[]} events Receives a `data` event for a DATA chunk, and what an empty chunk completes.
     * @returns {number} Offset in `bytes` just past the header bytes read.
     */
    _ReadHeader(bytes, at, events)
    {
        const take = Math.min(8 - this._headerFilled, bytes.byteLength - at);
        this._headerBytes.set(bytes.subarray(at, at + take), this._headerFilled);
        this._headerFilled += take;
        this._position += take;
        if (this._headerFilled < 8) return at + take;

        const id = readFourCc(this._headerBytes, 0);
        const size = readU32(this._headerBytes, 4);
        this._headerFilled = 0;
        this._chunk = { id, dataOffset: this._position, size };

        if (id === "DATA")
        {
            events.push({ type: "data", dataOffset: this._position, size, indexed: this._members !== null });
        }
        else
        {
            this._body = new Uint8Array(size); // alloc: the returned chunk body
            this._bodyFilled = 0;
        }

        if (size === 0) this._EndChunk(events);
        return at + take;
    }

    /**
     * Copies DATA bytes into the members they belong to; bytes between members are dropped.
     * Does nothing when no DIDX chunk came first.
     *
     * @param {Uint8Array} bytes The DATA chunk's next bytes, starting at the walker's position.
     * @param {CjsBnkChunkWalkerEvent[]} events Receives a `member` event for each member these bytes complete.
     */
    _ReadData(bytes, events)
    {
        if (this._members === null) return;

        const base = this._position - this._chunk.dataOffset;
        const end = base + bytes.byteLength;

        while (this._nextMember < this._members.length)
        {
            const entry = this._members[this._nextMember];
            if (entry.offset >= end) return;

            if (this._member === null)
            {
                const memberBytes = new Uint8Array(entry.length); // alloc: the returned media file
                this._member = { entry, bytes: memberBytes, filled: 0 };
            }

            const from = Math.max(entry.offset + this._member.filled, base);
            const to = Math.min(entry.offset + entry.length, end);
            if (to > from)
            {
                this._member.bytes.set(bytes.subarray(from - base, to - base), from - entry.offset);
                this._member.filled = to - entry.offset;
            }

            if (this._member.filled < entry.length) return;

            events.push({ type: "member", id: entry.id, offset: entry.offset, bytes: this._member.bytes });
            this._member = null;
            this._nextMember++;
        }
    }

    /**
     * Reports the finished chunk and returns to reading headers.
     *
     * @param {CjsBnkChunkWalkerEvent[]} events Receives a `header`, `mediaIndex` or `chunk` event; a finished DATA chunk adds none.
     */
    _EndChunk(events)
    {
        const { id, dataOffset, size } = this._chunk;
        this._chunk = null;

        if (id === "DATA") return;

        const body = this._body;
        this._body = null;

        if (id === "BKHD")
        {
            events.push({ type: "header", bankVersion: readU32(body, 0), bankId: readU32(body, 4), languageId: readU32(body, 8) });
            return;
        }

        if (id === "DIDX")
        {
            const entries = readMediaIndex(body, 0, size);
            this._members = entries.slice().sort((a, b) => a.offset - b.offset);
            this._nextMember = 0;
            events.push({ type: "mediaIndex", entries });
            return;
        }

        events.push({ type: "chunk", id, dataOffset, size, bytes: body });
    }
}
