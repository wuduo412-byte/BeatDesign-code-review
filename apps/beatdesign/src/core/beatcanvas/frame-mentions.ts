// Indices refer only to images, in the same order as buildCanvasReferenceMentions.
export function canvasFrames(prompt:string, count:number, roles:readonly string[]) {
  const fail=(error:string)=>({error,start:0,end:0});
  const unclear='请明确指定图片，例如「@Image1 作首帧，@Image2 作尾帧」。';
  let start=0,end=0;
  if(/@RemovedImage|@Image(?![1-9]\d*(?![\w]))/i.test(prompt))return fail(unclear);
  for(const match of prompt.matchAll(/@Image(\d+)/gi)){
    if(Number(match[1])>count)return fail('引用的图片不存在，请检查连线和图片编号。');
  }
  if (/@Image\d+\s*(?:和|与|或|、|以及|及|&)\s*@Image\d+[^，。\n]*[首尾]帧/i.test(prompt)) return fail(unclear);
  const rest=prompt.replace(/@Image(\d+)\s*(?:用作|作为|作|做|设为|是|为|[:：]|as\s+(?:the\s+)?)?\s*(首帧|尾帧|first\s+frame|last\s+frame)/gi,
    (_,n:string,kind:string)=>{
      if(/首|first/i.test(kind)) start=start?-1:Number(n);
      else end=end?-1:Number(n);
      return '';
    });
  if(/首帧|尾帧|首尾帧|(?:first|last)\s+frame/i.test(rest)||start<0||end<0||(end&&(!start||end===start)))return fail(unclear);
  if((start&&!roles.includes('start'))||(end&&!roles.includes('end')))return fail('该线路不支持所选首帧或尾帧，请改选模型或移除素材。');
  if(count>Number(!!start)+Number(!!end)&&!roles.includes('reference'))return fail('该线路不支持普通参考图，请明确指定帧角色或改选模型。');
  return {start,end,error:''};
}

export type VideoInput = {
  mode: 'text' | 'reference' | 'first' | 'pair';
  first?: string;
  last?: string;
};

export type VideoFrameSlot = 'first' | 'last';

export function supportsCanvasFrameSlot(input: VideoInput | undefined, roles: readonly string[], slot: VideoFrameSlot) {
  if (input?.mode === 'pair') return roles.includes('start') && roles.includes('end');
  return input?.mode === 'first' && slot === 'first' && roles.includes('start');
}

export function canvasImageInputLimit(limit: number | undefined, input: VideoInput | undefined, roles: readonly string[]) {
  const referenceLimit = limit ?? 0;
  if (supportsCanvasFrameSlot(input, roles, 'last')) return referenceLimit + 2;
  if (supportsCanvasFrameSlot(input, roles, 'first')) return referenceLimit + 1;
  return referenceLimit;
}

export function videoModes(roles: readonly string[], requiresImage=false) {
  const labels: Partial<Record<VideoInput['mode'],string>> = {};
  if (!requiresImage) labels.text = '文生视频';
  if (roles.includes('reference')) labels.reference = '参考图模式';
  if (roles.includes('start')) {
    labels.first = '首帧模式';
    if (roles.includes('end')) labels.pair = '首尾帧模式';
  }
  return labels;
}

// Resolve against the reviewed, ordered project links, never client-supplied URLs.
export function resolveVideoInput(selection: VideoInput | undefined, images: string[], roles: readonly string[], prompt:string, legacy=false) {
  const fail=(error:string)=>({start:0,end:0,error});
  if (legacy) {
    if(selection) return fail('旧节点已有帧素材，请保留原节点并新建视频节点。');
    return canvasFrames(prompt,images.length,roles);
  }
  if (!selection) return canvasFrames(prompt,images.length,roles);
  const {mode,first,last}=selection;
  if (!videoModes(roles)[mode]) return fail('当前线路不支持所选模式，请更换模型或调整模式。');
  if (mode==='text' || mode==='reference') {
    if (mode==='reference' && /首帧|尾帧|首尾帧|(?:first|last)\s+frame/i.test(prompt)) return fail('提示词中有帧指令，请选择对应的帧模式或移除指令。');
    if (first || last) return fail('已保留帧指定，请恢复原模式或主动清除帧指定。');
    if (mode==='text' && images.length) return fail('文生视频不能使用已连图片，请切换模式或移除连线。');
    if (mode==='reference' && !images.length) return fail('请先连接参考图。');
    return {start:0,end:0,error:''};
  }
  if(mode==='first' && last) return fail('已保留尾帧，请恢复首尾帧模式或清除尾帧指定。');
  const start = images.indexOf(first ?? '')+1;
  const end = images.indexOf(last ?? '')+1;
  if(!start) return fail('请从已连接的图片中指定首帧。');
  if(mode==='pair' && !end) return fail('请从已连接的图片中指定尾帧。');
  if(start===end) return fail('首帧与尾帧请选择不同的图片。');
  if(images.length>(end?2:1) && !roles.includes('reference')) return fail('该线路不支持额外参考图，请调整连线。');
  return {start,end,error:''};
}
