import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256, walkUrls, bodyText, safeName } from '../skill/boss-recruiting/scripts/lib/util.mjs';

test('walkUrls traverses nested message bodies and deduplicates',()=>{
  assert.deepEqual(walkUrls({a:'https://x/a.png',b:[{u:'https://x/a.png'},'https://x/b.pdf']}),['https://x/a.png','https://x/b.pdf']);
});
test('hash and safe filename are deterministic',()=>{
  assert.equal(sha256(Buffer.from('a')).length,64);assert.equal(safeName('a/b:c'),'a_b_c');
});
test('bodyText excludes URLs',()=>assert.equal(bodyText({text:'岗位要求',url:'https://x/jd'}),'岗位要求'));
