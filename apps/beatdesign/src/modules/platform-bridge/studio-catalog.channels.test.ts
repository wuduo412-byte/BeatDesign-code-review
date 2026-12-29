import assert from 'node:assert/strict';
import test from 'node:test';
import {mergeStudioCatalog,type StudioCatalogModel} from './studio-catalog';
import {getWorkspaceModelsByType} from '@/core/effects/workspace-models';

test('channel catalog keeps keys separate and uses only the server options, including 8K',()=>{
  const templates=getWorkspaceModelsByType('ai-image');
  const a:StudioCatalogModel={key:'channel-a',type:'image',label:'first',beatTemplate:'nano-banana-2',
    channelModel:true,creditsPerUnit:10,allowed:{aspect_ratio:['1:1'],resolution:['8K'],count:[1]},maxReferenceImages:2};
  const b={...a,key:'channel-b',creditsPerUnit:35,allowed:{aspect_ratio:['9:16'],resolution:['1K']}};
  const rows=mergeStudioCatalog(templates,[a,b,a],'image');
  assert.deepEqual(rows.map(m=>[m.id,m.supportedOutputQualities,m.creditPrice?.amount,m.supportedAspectRatios]),
    [['channel-a',['8k'],10,['1:1']],['channel-b',['1k'],35,['9:16']]]);
  assert.deepEqual(mergeStudioCatalog(templates,[],'image'),[]);
  assert.deepEqual(mergeStudioCatalog(templates,undefined,'image'),[]);
});
test('video template cannot add extra durations, reference slots or frame support',()=>{
  const entry:StudioCatalogModel={key:'film',type:'video',label:'film',beatTemplate:'seedance-2-fast',channelModel:true,
    creditsPerUnit:3,allowed:{seconds:[5,10],resolution:['720p']},inputRoles:[]};
  const video=(roles:string[])=>mergeStudioCatalog(getWorkspaceModelsByType('ai-video'),[{...entry,inputRoles:roles}],'video')[0]!;
  const plain=video([]);
  assert.deepEqual(plain.supportedDurations,['5s','10s']);
  assert.equal(plain.maxReferenceImages,0);
  assert.equal(plain.supportsFramePair,false);
  assert.equal(video(['start']).supportsFramePair,false);
  assert.equal(video(['start','end']).supportsFramePair,true);
});