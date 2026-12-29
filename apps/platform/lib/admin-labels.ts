export const jobStatuses: Record<string, string> = { queued: "排队中", processing: "生成中", succeeded: "已完成", failed: "失败" };
export const mediaTypes: Record<string, string> = { image: "图片", video: "视频", analysis: "分析" };
export const plans: Record<string, string> = { none: "无", free: "免费版", starter: "入门版", plus: "进阶版", pro: "专业版" };
export const ledgerLabels: Record<string, string> = {
  grant: "发放", adjust: "调整", spend: "消费", refund: "退款", expire: "到期", reversal: "冲正",
  topup: "充值", subscription: "订阅", paid: "已支付", pending: "待支付", failed: "失败", refunded: "已退款",
};
export const auditActions: Record<string, string> = {
  deleteProvider: "删除站点", deleteKey: "删除密钥",
  setModel: "调整模型", saveModel: "保存模型", archiveModel: "调整归档状态", deleteModel: "永久删除模型",
  bindModelKey: "绑定模型密钥", unbindModelKey: "解除模型密钥绑定", configureUpstream: "配置上游",
  createProvider: "添加供应商", updateProvider: "更新供应商", addKey: "添加密钥", toggleKey: "切换密钥状态",
  setCreditValue: "设置积分换算率", importModels: "导入模型", adjustCredits: "调整积分",
};

export function adminErrorMessage(message: unknown, fallback: string) {
  return typeof message === "string" && /[\u3400-\u9fff]/u.test(message) ? message : fallback;
}
