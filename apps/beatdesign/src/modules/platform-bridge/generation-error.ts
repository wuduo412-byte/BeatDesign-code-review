const unavailable = '该模型暂时不可用，请稍后再试或联系客服';
const credits = '积分余额不足，请充值后再试';
const forbidden = '素材或任务不存在，或你没有访问权限';
const parameters = '模型不支持当前参数或素材组合，请调整后重试';
const timeout = '上游生成超时，请稍后重试';
const signIn = '请先登录后再生成';
const consent = '请先确认素材上传协议';
const generic = '生成暂时未完成，请查看任务状态或稍后重试。';

const knownMessages = new Set([
  "预计积分已变化，请重新确认后再生成。", "暂时无法可靠预估积分，请稍后重试。",
  "该线路不支持所选首帧或尾帧，请改选模型或移除素材。",
  "当前线路不支持参考图，请切换模型或移除图片。","图片模型仅支持普通参考图","该图片线路仅支持单张 1K，请检查比例与参数。",
  unavailable, credits, forbidden, parameters, timeout, signIn, consent,
  "暂时无法读取模型目录，请稍后重试。", "该模型已不可用，请重新选择模型。",
  '当前套餐不支持此模型或参数。可激活 Plus 套餐，或换用可用模型。',
  '请输入提示词', '视频分析暂未接入 Platform 体验版。',
  '视频/音频参考暂未接入 Platform，请改用图片参考。',
  '此模型暂不支持含真人的参考素材，请更换模型或素材。',
  '模型不支持当前参数或素材组合，请调整后重试。',
]);

// These messages describe dispatched jobs only. Quotes never spend credits.
const jobFailures = new Set([
  '生成失败，已扣积分会退回。请重试或换一个模型。',
  '内容未通过审核，请调整提示词或参考素材。已扣积分会退回。',
  '生成服务暂时繁忙，请稍后重试。已扣积分会退回。',
  '上游生成超时，请稍后重试。已扣积分会退回。',
]);
export function workspaceGenerationError(value: unknown, status?: number, phase: 'job' | 'quote' = 'job') {
  const raw = value instanceof Error ? value.message : typeof value === 'string' ? value.trim() : '';
  if (knownMessages.has(raw) || /^(当前|该)线路最多支持 \d+ 张参考图，请(调整素材|移除多余图片)。$/.test(raw)) return raw;
  if (jobFailures.has(raw) && phase === 'job') return raw;
  if (status === 402 || /insufficient credits/i.test(raw)) return credits;
  if (/no enabled key|key.+(?:deleted|invalid)|invalid api key|model.+(?:not available|disabled)|unknown model|provider.+\b(?:401|403)\b/i.test(raw)) return unavailable;
  if (status === 404 || /not found|forbidden|does not belong|not yours|不是项目内文件|不属于当前客户/i.test(raw)) return forbidden;
  if (status === 401 || /not signed in|先登录/i.test(raw)) return signIn;
  if (status === 429) return '当前生成任务较多，请稍后再试';
  if (/abort|time.?out|timed out|超时/i.test(raw)) return timeout;
  if (/consent|上传协议/i.test(raw)) return consent;
  if (/prompt is required|enter a prompt/i.test(raw)) return '请输入提示词';
  if (/unsupported|does not support|unsupported|invalid|too large/i.test(raw)) return parameters;
  return phase === 'quote' ? '暂时无法可靠预估积分，请稍后重试。' : generic;
}
