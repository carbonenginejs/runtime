import assert from "node:assert/strict";
import test from "node:test";
import {CjsFormatResourceCache} from "../../npm/dist/resource/format/CjsFormatResourceCache.js";
import {CjsFormat} from "../../npm/dist/resource/format/CjsFormat.js";
import {CjsBnkFormat} from "../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";

test("format cache preserves supplied identity with lowercase path lookup",()=>
{
  const cache=new CjsFormatResourceCache();
  const index={media:[{id:7,offset:4,length:12}],dataOffset:80};
  assert.equal(cache.Has("res:/bank.bnk"),false);
  assert.equal(cache.Get("res:/bank.bnk"),undefined);
  cache.Set("RES:/BANK.BNK",index);
  assert.equal(cache.Has("res:/Bank.bnk"),true);
  assert.equal(cache.Get("res:/bank.bnk"),index);
});

test("Set replaces only its path and Clear empties the format cache",()=>
{
  const cache=new CjsFormatResourceCache();
  const first={media:[]},second={media:[{id:1,offset:0,length:4}]},other={media:[]};
  cache.Set("res:/a.bnk",first);cache.Set("res:/b.bnk",other);
  cache.Set("RES:/A.BNK",second);
  assert.equal(cache.Get("res:/a.bnk"),second);
  assert.equal(cache.Get("res:/b.bnk"),other);
  cache.Clear();cache.Clear();
  assert.equal(cache.Has("res:/a.bnk"),false);
  assert.equal(cache.Has("res:/b.bnk"),false);
});

test("the concrete BNK cache does not share another cache or the base slot",t=>
{
  t.after(()=>CjsBnkFormat.resCache.Clear());
  const other=new CjsFormatResourceCache();
  const value={media:[]};
  CjsBnkFormat.resCache.Set("res:/a.bnk",value);
  assert.equal(Object.hasOwn(CjsBnkFormat,"resCache"),true);
  assert.equal(CjsFormat.resCache,null);
  assert.equal(other.Has("res:/a.bnk"),false);
});

