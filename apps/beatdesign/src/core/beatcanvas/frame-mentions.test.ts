import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasFrames, resolveVideoInput, videoModes } from './frame-mentions';
const both = ['start','end','reference'];
test('frame assignment follows explicit mentions, not edge order',()=>{
  assert.deepEqual(canvasFrames('@Image2 作首帧，@Image1 作尾帧',2,both),{start:2,end:1,error:''});
  assert.deepEqual(canvasFrames('@Image1 参考色彩',2,both),{start:0,end:0,error:''});
});
test('missing, ambiguous and unsupported roles block submission',()=>{
  for(const prompt of ['@Image1 和 @Image2 作首帧','@Image2 作尾帧','@Image3 作首帧','@Image1 作首帧，@Image1 作尾帧','两图作首尾帧']) assert.ok(canvasFrames(prompt,2,both).error);
  for(const roles of [[],['start'],['reference']]) assert.ok(canvasFrames('@Image1 作首帧，@Image2 作尾帧',2,roles).error);
});
test('explicit canvas input follows saved node IDs and checks current route',()=>{
  const pair = {mode:'pair', first:'b', last:'a'} as const;
  assert.deepEqual(resolveVideoInput(pair,['a','b'],both,'镜头推进'),{start:2,end:1,error:''});
  assert.deepEqual(resolveVideoInput(pair,['b','a'],both,'镜头推进'),{start:1,end:2,error:''});
  for(const roles of [[],['start'],['reference']]){
    assert.equal(videoModes(roles).pair,undefined);
    assert.ok(resolveVideoInput(pair,['a','b'],roles,'').error);
  }
  assert.ok(resolveVideoInput(pair,['a'],both,'').error);
  assert.ok(resolveVideoInput({...pair,mode:'first'},['a','b'],both,'').error);
  assert.ok(resolveVideoInput({...pair,mode:'reference'},['a','b'],both,'').error);
  assert.ok(resolveVideoInput({mode:'reference'},['a','b'],both,'@Image2 作首帧').error);
  assert.deepEqual(resolveVideoInput(undefined,['a','b'],both,'@Image2 作首帧，@Image1 作尾帧'),{start:2,end:1,error:''});
});