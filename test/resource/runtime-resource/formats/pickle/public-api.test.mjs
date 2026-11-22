import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsFormat } from "../../../../../npm/dist/resource/format/CjsFormat.js";
import {
  CjsLoadingObject,
  BlueResMan
} from "../../../../../npm/dist/resource/index.js";
import { CjsPickleFormat } from "../../../../../npm/dist/resource/formats/pickle/index.js";
import * as CjsPickleFormatModule from "../../../../../npm/dist/resource/formats/pickle/index.js";
import "../../../../support/frameLoop.js";

test("package subpath exports one public pickle format class", async () =>
{
  const mod = await import("../../../../../npm/dist/resource/formats/pickle/index.js");

  assert.deepEqual(Object.keys(mod).sort(), [ "CjsPickleFormat" ]);
  assert.equal("default" in CjsPickleFormatModule, false);
});

test("pickle facade declares protocol 0 and the standard format vocabulary", () =>
{
  assert.deepEqual(Object.getOwnPropertyNames(CjsPickleFormat.prototype).sort(), [
    "GetConfiguration", "Read", "ReadJSON", "ReadPayload", "ReadRaw", "SetConfiguration",
    "ToJSON", "constructor"
  ].sort());
  assert.equal(CjsFormat.getId(CjsPickleFormat), "CjsPickleFormat");
  assert.deepEqual(CjsPickleFormat.extensions, [ ".pickle" ]);
  assert.deepEqual(CjsPickleFormat.supportedProtocols, [ 0, 1, 2, 3, 4 ]);
  assert.equal(typeof CjsPickleFormat.normalizeValues, "function");
  assert.doesNotThrow(() => CjsFormat.validateContract(CjsPickleFormat));
});

test("default output decodes protocol-0 data into JSON-compatible values", () =>
{
  const result = CjsPickleFormat.read(bytes(
    "(dp0\n"
    + "Vprofile\n"
    + "p1\n"
    + "(dp2\n"
    + "Vcolors\n"
    + "p3\n"
    + "(lp4\n"
    + "(F0.5\nF0.25\nF0.125\nI1\n"
    + "tp5\n"
    + "asVlabel\n"
    + "p6\n"
    + "Vexample\\u0020profile\n"
    + "p7\n"
    + "ss."
  ));

  assert.deepEqual(result, {
    profile: {
      colors: [ [ 0.5, 0.25, 0.125, 1 ] ],
      label: "example profile"
    }
  });
  assert.doesNotThrow(() => JSON.stringify(result));
});

test("payload output preserves memo aliases while JSON rejects cycles", () =>
{
  const shared = bytes(
    "(dp0\n"
    + "Vleft\n"
    + "p1\n"
    + "(lp2\nI1\nas"
    + "Vright\n"
    + "p3\n"
    + "g2\ns."
  );
  const value = CjsPickleFormat.readPayload(shared);

  assert.deepEqual(value, { left: [ 1 ], right: [ 1 ] });
  assert.equal(value.left, value.right);
  assert.equal(CjsPickleFormat.toJSON(value), value);

  const cyclic = bytes("(lp0\ng0\na.");
  const raw = CjsPickleFormat.readRaw(cyclic);
  assert.equal(raw[0], raw);
  assert.throws(
    () => CjsPickleFormat.readJSON(cyclic),
    error => error.code === "CJS_PICKLE_FORMAT_JSON_INVALID"
      && error.protocol === 0
  );
  assert.throws(
    () => CjsPickleFormat.toJSON(raw),
    error => error.code === "CJS_PICKLE_FORMAT_JSON_INVALID"
  );
});

test("pickle reader preserves lossless integers and safe dictionary keys", () =>
{
  assert.equal(
    CjsPickleFormat.read(bytes("L9007199254740993L\n.")),
    "9007199254740993"
  );
  assert.deepEqual(
    CjsPickleFormat.read(bytes("(dp0\nI7\nS'seven'\np1\ns.")),
    { "7": "seven" }
  );

  const prototypeKey = CjsPickleFormat.read(bytes(
    "(dp0\nS'__proto__'\np1\nS'inert'\np2\ns."
  ));
  assert.equal(Object.getPrototypeOf(prototypeKey), Object.prototype);
  assert.equal(Object.hasOwn(prototypeKey, "__proto__"), true);
  assert.equal(prototypeKey.__proto__, "inert");

  assert.throws(
    () => CjsPickleFormat.read(bytes(
      "(dp0\nI0\nS'number'\np1\nsS'0'\np2\nS'text'\np3\ns."
    )),
    error => error.code === "CJS_PICKLE_FORMAT_CONTAINER_INVALID"
  );
});

test("pickle reader rejects executable and unsupported protocol opcodes", () =>
{
  // The reason this reader exists. `os.system` is refused at the GLOBAL, before
  // any argument is read and long before REDUCE could call anything.
  assert.throws(
    () => CjsPickleFormat.read(bytes("cos\nsystem\n(S'unsafe'\ntR.")),
    error => error.code === "CJS_PICKLE_FORMAT_GLOBAL_UNSUPPORTED"
      && error.protocol === 0
      && error.offset === 0
      && /"os\.system"/u.test(error.message)
  );
  // A binary protocol declares itself with PROTO, so an opcode outside the data
  // subset is refused at its own offset rather than at the header. NEWOBJ is the
  // binary protocols' object construction, which is exactly what stays out.
  assert.throws(
    () => CjsPickleFormat.read(new Uint8Array([ 0x80, 0x04, 0x81, 0x2e ])),
    error => error.code === "CJS_PICKLE_FORMAT_OPCODE_UNSUPPORTED"
      && error.protocol === 4
      && error.offset === 2
  );
  assert.throws(
    () => CjsPickleFormat.read(new Uint8Array([ 0x80, 0x05, 0x4e, 0x2e ])),
    error => error.code === "CJS_PICKLE_FORMAT_PROTOCOL_UNSUPPORTED"
  );
  assert.throws(
    () => CjsPickleFormat.read(bytes("(tI1\na.")),
    error => error.code === "CJS_PICKLE_FORMAT_CONTAINER_INVALID"
      && /APPEND target must be a list/u.test(error.message)
  );
  assert.throws(
    () => CjsPickleFormat.readRaw(bytes("(p0\ng0\nl.")),
    error => error.code === "CJS_PICKLE_FORMAT_MARK_INVALID"
      && /MARK cannot be stored/u.test(error.message)
  );
});

test("pickle profiles strictly validate options and resource limits", () =>
{
  const format = new CjsPickleFormat({
    emit: "payload",
    limits: { maxInputBytes: 8 }
  });

  assert.equal(format.GetConfiguration().emit, "payload");
  assert.equal(format.GetConfiguration().limits.maxInputBytes, 8);
  assert.equal(format.SetConfiguration({ emit: "json" }), format);
  assert.equal(format.Read(bytes("N.")), null);

  assert.throws(
    () => format.Read(bytes("S'larger'\n.")),
    error => error.code === "CJS_PICKLE_FORMAT_LIMIT_EXCEEDED"
  );
  assert.throws(
    () => new CjsPickleFormat({ emit: "runtime" }),
    /unknown emit value/u
  );
  assert.throws(
    () => new CjsPickleFormat({ protocol: 0 }),
    /unknown option/u
  );
  assert.throws(
    () => new CjsPickleFormat({ limits: { maxInputBytes: 0 } }).Read(bytes("N.")),
    error => error.code === "CJS_PICKLE_FORMAT_LIMIT_INVALID"
  );
  assert.throws(
    () => new CjsPickleFormat({ limits: { unknown: 1 } }).Read(bytes("N.")),
    error => error.code === "CJS_PICKLE_FORMAT_LIMIT_INVALID"
  );
});

test("ResMan routes lowercase pickle resource context without domain coupling", async t =>
{
  const { blue } = await import("../../../../../npm/dist/blue/blue.js");
  const previous = blue.resMan;
  t.after(() => { blue.resMan = previous; });
  const input = bytes("(dp0\nVvalue\np1\nI7\ns.");
  let identifyContext = null;
  class PickleProfile
  {
    static from(values) { return Object.assign(new PickleProfile(), values); }
  }
  const resMan = new BlueResMan({
    source: {
      Read()
      {
        return input;
      }
    },
    extensions: {
      pickle: {
        Handler: CjsLoadingObject,
        Format: CjsPickleFormat,
        Identify(value, context)
        {
          assert.deepEqual(value, { value: 7 });
          identifyContext = context;
          return PickleProfile;
        }
      }
    }
  });

  blue.resMan = resMan;

  // Identify names the class the decoded values build: LoadObject returns it.
  const profile = await resMan.LoadObject(" RES:\\Data\\Profile.PICKLE ");
  assert.equal(profile instanceof PickleProfile, true);
  assert.equal(profile.value, 7);
  assert.equal(identifyContext.resFilePath, "res:/data/profile.pickle");
  assert.equal(identifyContext.ext, "pickle");
  assert.equal(identifyContext.fileName, "profile.pickle");
  assert.equal(identifyContext.url, null);
});

function bytes(value)
{
  return new TextEncoder().encode(value);
}

test("rebuilds collections.OrderedDict, and nothing else", () =>
{
  // The one global this reader will name. It is a dictionary that remembers
  // insertion order, which a JavaScript object already is, so rebuilding it is
  // pure data - nothing is imported, resolved or called. Measured across every
  // self-describing container CCP ships, it is also the only global any of them
  // uses: 25 files, this name, once each. They need it because a schema's
  // attribute order is its field order.
  const ordered = CjsPickleFormat.read(bytes(
    "ccollections\nOrderedDict\np1\n((lp2\n(lp3\nS'zulu'\np4\naI1\naa(lp5\nS'alpha'\np6\naI2\naatRp7\n."
  ));

  assert.deepEqual(ordered, { zulu: 1, alpha: 2 });
  // Order is the point, so it is asserted rather than assumed.
  assert.deepEqual(Object.keys(ordered), [ "zulu", "alpha" ]);

  // A different global is still refused, including one that looks harmless.
  assert.throws(
    () => CjsPickleFormat.read(bytes("ccollections\ndefaultdict\np1\n((lp2\ntRp3\n.")),
    error => error.code === "CJS_PICKLE_FORMAT_GLOBAL_UNSUPPORTED"
  );
  assert.throws(
    () => CjsPickleFormat.read(bytes("c__builtin__\neval\np1\n((lp2\ntRp3\n.")),
    error => error.code === "CJS_PICKLE_FORMAT_GLOBAL_UNSUPPORTED"
  );
});

test("REDUCE cannot be pointed at anything that is not a rebuildable global", () =>
{
  // Without this, REDUCE on an ordinary value would be a way past the GLOBAL
  // check rather than a use of it.
  assert.throws(
    () => CjsPickleFormat.read(bytes("(lp1\n(tR.")),
    error => error.code === "CJS_PICKLE_FORMAT_REDUCE_INVALID"
  );

  // An integer-like key would not keep its order in a JavaScript object - those
  // sort ahead of everything else - so it is refused rather than reordered.
  assert.throws(
    () => CjsPickleFormat.read(bytes(
      "ccollections\nOrderedDict\np1\n((lp2\n(lp3\nS'2'\np4\naI1\naa(lp5\nS'1'\np6\naI2\naatRp7\n."
    )),
    error => error.code === "CJS_PICKLE_FORMAT_REDUCE_INVALID" && /order/u.test(error.message)
  );
});

test("a rebuilt key is defined, so __proto__ cannot be lost or become a prototype", () =>
{
  // A plain assignment to `__proto__` sets the object's prototype instead of
  // storing a property, so the field vanishes from the decoded record with no
  // error at all - and if its value is an object it becomes a phantom that
  // reads through `in` and dot access while JSON shows nothing. The dictionary
  // path already defended this with defineProperty; this one did not.
  const lost = CjsPickleFormat.read(bytes(
    "ccollections\nOrderedDict\n((l(lS'__proto__'\naS'hello'\naa(lS'kept'\naI7\naatR."
  ));

  assert.deepEqual(Object.keys(lost), [ "__proto__", "kept" ]);
  assert.equal(Object.hasOwn(lost, "__proto__"), true);
  assert.equal(Object.getPrototypeOf(lost), Object.prototype);

  const injected = CjsPickleFormat.readPayload(bytes(
    "ccollections\nOrderedDict\n((l(lS'__proto__'\na(dS'injected'\nI1\nsaa(lS'kept'\naI7\naatR."
  ));

  assert.equal(Object.getPrototypeOf(injected), Object.prototype);
  assert.equal(injected.injected, undefined);
  assert.equal(({}).injected, undefined, "Object.prototype is untouched either way");
});

test("a global no REDUCE consumes is refused rather than decoding as an empty object", () =>
{
  // It would otherwise reach the caller as {}, indistinguishable from an empty
  // dictionary, and it can be memoized and buried anywhere in the graph.
  for (const source of [
    "ccollections\nOrderedDict\n.",
    "(lccollections\nOrderedDict\na.",
    "(dS'k'\nccollections\nOrderedDict\ns."
  ])
  {
    assert.throws(
      () => CjsPickleFormat.read(bytes(source)),
      error => error.code === "CJS_PICKLE_FORMAT_GLOBAL_UNSUPPORTED",
      source
    );
  }
});

test("rebuilt items are budgeted across the whole decode, not per container", () =>
{
  // REDUCE is the only path that builds N properties for a constant number of
  // opcodes, so a memoized pair list rebuilt in a loop multiplies maxOperations
  // by maxContainerItems rather than being bounded by either. Checking each
  // rebuild in isolation is satisfied every time; a 1 MB input built 3e8
  // properties and aborted the process.
  const craft = (pairs, rebuilds) =>
  {
    // The marker stays on the stack and in the memo, which is the only place a
    // global is allowed to be - appending it to the list is refused in its own
    // right, by the test above.
    let source = "(l(l";

    for (let index = 0; index < pairs; index += 1) source += `(lS'k${index}'\naI${index}\naa`;

    source += "p1\na(g1\ntp2\naccollections\nOrderedDict\np0\n";
    source += "g2\nRa" + "g0\ng2\nRa".repeat(rebuilds - 1) + ".";

    return bytes(source);
  };

  assert.throws(
    () => CjsPickleFormat.read(craft(2000, 15000)),
    error => error.code === "CJS_PICKLE_FORMAT_LIMIT_EXCEEDED" && /across the decode/u.test(error.message)
  );

  // A rebuild count a real schema could plausibly reach still decodes.
  const small = CjsPickleFormat.read(craft(50, 100));

  // The outer list holds the pair list, the argument tuple and 100 rebuilds.
  assert.equal(small.length, 102);
  assert.equal(Object.keys(small[small.length - 1]).length, 50);
});

/**
 * Assemble one binary-protocol pickle. Numbers are opcode or argument bytes;
 * a string is its UTF-8 bytes, which is how every length-prefixed value in the
 * binary protocols spells its payload.
 */
function binary(...parts)
{
  const chunks = parts.map(part => typeof part === "string" ? bytes(part) : Uint8Array.from([ part ]));
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks)
  {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

test("protocol 4 is chosen by its PROTO header, not by a caller-supplied option", () =>
{
  // Protocol 0 has no header and cannot begin with 0x80, so the first byte
  // separates the two families without guessing.
  const value = CjsPickleFormat.read(binary(
    0x80, 0x04,
    0x7d, 0x94, // EMPTY_DICT, MEMOIZE
    0x28, // MARK
    0x8c, 0x04, "name", 0x94,
    0x8c, 0x05, "Ragna", 0x94,
    0x4b, 0x07, // BININT1 7
    0x88, // NEWTRUE
    0x75, // SETITEMS
    0x2e
  ));

  assert.deepEqual(value, { name: "Ragna", 7: true });
  assert.equal(CjsPickleFormat.inspect(binary(0x80, 0x04, 0x4e, 0x2e)).protocol, 4);
  assert.equal(CjsPickleFormat.inspect(bytes("N.")).protocol, 0);
});

test("protocol 4 decodes the tuple-of-language shape CCP localization ships", () =>
{
  // The real file is `("en-us", {messageID: (text, None, None)})`, memoized
  // throughout, in one frame. This is that shape at two entries.
  const body = binary(
    0x8c, 0x05, "en-us", 0x94,
    0x7d, 0x94,
    0x28,
    0x4a, 0x01, 0x00, 0x00, 0x00, // BININT 1
    0x8c, 0x07, "Passive", 0x94, 0x4e, 0x4e, 0x87, 0x94, // TUPLE3, MEMOIZE
    0x4d, 0x10, 0x27, // BININT2 10000
    0x8c, 0x06, "Strong", 0x94, 0x4e, 0x4e, 0x87, 0x94,
    0x75, // SETITEMS
    0x86, 0x94, // TUPLE2, MEMOIZE
    0x2e
  );
  const frame = new Uint8Array(8);
  new DataView(frame.buffer).setBigUint64(0, BigInt(body.length), true);

  const decoded = CjsPickleFormat.read(binary(
    0x80, 0x04, 0x95,
    ...Array.from(frame),
    ...Array.from(body)
  ));

  assert.deepEqual(decoded, [ "en-us", { 1: [ "Passive", null, null ], 10000: [ "Strong", null, null ] } ]);
});

test("protocol 4 rebuilds only the same closed set of globals", () =>
{
  // STACK_GLOBAL is protocol 4's spelling of GLOBAL: the name arrives as two
  // strings on the stack rather than as two lines. The set it may name is the
  // one protocol 0 uses, because it is literally the same table.
  const ordered = CjsPickleFormat.read(binary(
    0x80, 0x04,
    0x8c, 0x0b, "collections", 0x94,
    0x8c, 0x0b, "OrderedDict", 0x94,
    0x93, 0x94, // STACK_GLOBAL, MEMOIZE
    0x5d, 0x94, // EMPTY_LIST, MEMOIZE
    0x28,
    0x8c, 0x04, "zulu", 0x94, 0x4b, 0x01, 0x86, 0x94,
    0x8c, 0x05, "alpha", 0x94, 0x4b, 0x02, 0x86, 0x94,
    0x65, // APPENDS
    0x85, 0x94, // TUPLE1, MEMOIZE
    0x52, 0x94, // REDUCE, MEMOIZE
    0x2e
  ));

  assert.deepEqual(Object.keys(ordered), [ "zulu", "alpha" ]);

  assert.throws(
    () => CjsPickleFormat.read(binary(
      0x80, 0x04,
      0x8c, 0x02, "os", 0x94,
      0x8c, 0x06, "system", 0x94,
      0x93, 0x94,
      0x29, 0x52, 0x2e
    )),
    error => error.code === "CJS_PICKLE_FORMAT_GLOBAL_UNSUPPORTED"
      && /"os\.system"/u.test(error.message)
  );
});

test("protocol 4 bytes decode as bytes, and the JSON emit says so", () =>
{
  // Python bytes have no JSON spelling. Inventing one - an array of numbers, a
  // base64 string - would be indistinguishable in the output from data that
  // really was that, so the payload carries the bytes and the JSON emit refuses.
  const source = binary(0x80, 0x04, 0x43, 0x03, 0x01, 0x02, 0x03, 0x2e);
  const payload = CjsPickleFormat.readPayload(source);

  assert.ok(payload instanceof Uint8Array);
  assert.deepEqual(Array.from(payload), [ 1, 2, 3 ]);
  assert.throws(
    () => CjsPickleFormat.readJSON(source),
    error => error.code === "CJS_PICKLE_FORMAT_JSON_INVALID"
  );
});

test("protocol 4 integers keep protocol 0's safe-integer fallback", () =>
{
  // LONG1 is arbitrary width, so the same rule applies as to protocol 0's LONG:
  // a value outside the safe range becomes its decimal string rather than a
  // silently rounded number.
  assert.equal(CjsPickleFormat.read(binary(0x80, 0x04, 0x8a, 0x01, 0xff, 0x2e)), -1);
  assert.equal(
    CjsPickleFormat.read(binary(
      0x80, 0x04, 0x8a, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x40, 0x2e
    )),
    "4611686018427387904"
  );
  assert.equal(CjsPickleFormat.read(binary(0x80, 0x04, 0x4a, 0xff, 0xff, 0xff, 0xff, 0x2e)), -1);
});

test("a truncated frame or argument fails at its own offset", () =>
{
  assert.throws(
    () => CjsPickleFormat.read(binary(
      0x80, 0x04, 0x95, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x4e, 0x2e
    )),
    error => error.code === "CJS_PICKLE_FORMAT_EOF" && error.offset === 2
  );
  assert.throws(
    () => CjsPickleFormat.read(binary(0x80, 0x04, 0x8c, 0x09, "short", 0x2e)),
    error => error.code === "CJS_PICKLE_FORMAT_EOF"
  );
});
