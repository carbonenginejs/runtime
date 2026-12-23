import assert from "node:assert/strict";
import test from "node:test";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { YamlWriter, BlueList } from "../../npm/dist/blue/index.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { CjsByteWriter } from "../../npm/dist/resource/format/CjsByteWriter.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { bindListMember } from "../support/listMembers.js";

// Writers create comparison instances per written object (IRootWriter.cpp:25-30), including when defaults are
// written. ClassInfo.getDefaults remains a separate values-service cache.

function register(Constructor, fields)
{
  for (const [key, declaration] of Object.entries(fields)) meta.decorateField(Constructor, key, declaration);
  be.define({ name: Constructor.name, inherit: [ IRoot ],
    members: Object.keys(fields).map(key => [ be.ATTR, key, be.READWRITE | be.PERSIST ]) })(Constructor);
}

function writeBlack(root, writer = new BlackWriter())
{
  const out = new CjsByteWriter();
  writer.WriteObjectToStream(root, { Write(bytes, size) { out.bytes(bytes.subarray(0, size)); return size; } });
  return out.toBytes();
}

/** A root holding `count` items of the given class. */
function rootOf(Item, Root, count)
{
  const root = new Root();
  for (let i = 0; i < count; i++) root.items.push(Object.assign(new Item(), { value: i % 2 }));
  return root;
}

test("writers construct one comparison default per object, independently of the values cache", () =>
{
  class CachedDefaultsLeaf extends IRoot { value = 1; }
  register(CachedDefaultsLeaf, { value: type.int32 });
  class CachedDefaultsItem extends IRoot
  {
    static made = 0;
    value = 0;
    leaf = new CachedDefaultsLeaf();

    constructor()
    {
      super();
      CachedDefaultsItem.made++;
    }
  }
  register(CachedDefaultsItem, { value: type.int32, leaf: type.object.embed("CachedDefaultsLeaf") });
  class CachedDefaultsRoot extends IRoot { items = new BlueList(); constructor() { super(); bindListMember(this.items, CachedDefaultsRoot, "items"); } }
  register(CachedDefaultsRoot, { items: type.list("IRoot") });

  const root = rootOf(CachedDefaultsItem, CachedDefaultsRoot, 100);
  let before = CachedDefaultsItem.made;
  writeBlack(root);
  assert.equal(CachedDefaultsItem.made - before, 100, "Black: one comparison default per item");

  before = CachedDefaultsItem.made;
  new YamlWriter().WriteObjectToString(root);
  assert.equal(CachedDefaultsItem.made - before, 100, "Red: one comparison default per item again");

  const defaults = ClassInfo.getDefaults(CachedDefaultsItem);
  assert.equal(defaults.value, 0);
  assert.equal(defaults.leaf.value, 1, "the embedded default is read, never written");
});

test("writers still construct comparison defaults when all members are written", () =>
{
  class UncachedDefaultsItem extends IRoot
  {
    static made = 0;
    value = 0;

    constructor()
    {
      super();
      UncachedDefaultsItem.made++;
    }
  }
  register(UncachedDefaultsItem, { value: type.int32 });
  class UncachedDefaultsRoot extends IRoot { items = new BlueList(); constructor() { super(); bindListMember(this.items, UncachedDefaultsRoot, "items"); } }
  register(UncachedDefaultsRoot, { items: type.list("IRoot") });

  const root = rootOf(UncachedDefaultsItem, UncachedDefaultsRoot, 10);
  const before = UncachedDefaultsItem.made;
  const black = new BlackWriter();
  black.skipDefaults = false;
  writeBlack(root, black);
  const red = new YamlWriter();
  red.skipDefaults = false;
  red.WriteObjectToString(root);
  assert.equal(UncachedDefaultsItem.made - before, 20);
});
