import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollContactList } from '../skill/boss-recruiting/scripts/lib/cdp.mjs';

test('contact scrolling survives an old bottom while the next batch loads asynchronously',async()=>{
  const states=[
    {before:0,after:400,max:900,scrollHeight:1400},
    {before:400,after:900,max:900,scrollHeight:1400},
    {before:900,after:900,max:900,scrollHeight:1400},
    {before:900,after:1300,max:1800,scrollHeight:2300},
    {before:1300,after:1800,max:1800,scrollHeight:2300},
  ];
  let calls=0;
  const cdp={evaluate:async()=>states[Math.min(calls++,states.length-1)]};
  const counts=[104,104,104,200,223];
  let countCall=0;
  const result=await scrollContactList(cdp,{
    expectedCount:223,
    getObservedCount:()=>counts[Math.min(countCall++,counts.length-1)],
    wait:async()=>{},
    maxRounds:20,
    idleLimit:4,
  });
  assert.equal(result.observedCount,223);
  assert.ok(result.rounds>=4,'must continue after the first unchanged scrollTop');
});
