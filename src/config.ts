/**
 * opencode-feishu 配置类型定义与校验
 */

/** 插件配置接口 */
export interface FeishuConfig {
  /** 飞书应用 App ID */
  appId: string;
  /** 飞书应用 App Secret */
  appSecret: string;
  /** 飞书域名: "feishu"(国内) | "lark"(国际) | 自定义 URL */
  domain?: "feishu" | "lark" | string;
  /** 默认工作目录 */
  defaultDirectory?: string;
  /** 允许使用的用户 open_id 列表，空数组 = 所有人 */
  allowedUsers?: string[];
  /** 是否在 TODO 变化时推送飞书进度通知 */
  notifyOnProgress?: boolean;
  /** 连接模式: "websocket"(推荐) | "webhook" */
  connectionMode?: "websocket" | "webhook";
  /** webhook 模式下的端口（仅 webhook 模式需要） */
  webhookPort?: number;
  /** webhook 模式下的验证 token（仅 webhook 模式需要） */
  verificationToken?: string;
  /** webhook 模式下的加密 key（仅 webhook 模式需要） */
  encryptKey?: string;
}

/** 从 opencode config 中提取飞书配置 */
export function parseFeishuConfig(raw: Record<string, unknown>): FeishuConfig | null {
  const feishu = raw["feishu"] as Record<string, unknown> | undefined;
  if (!feishu) return null;

  const appId = feishu["appId"];
  const appSecret = feishu["appSecret"];

  if (typeof appId !== "string" || !appId) {
    console.error("[opencode-feishu] 缺少 feishu.appId 配置");
    return null;
  }
  if (typeof appSecret !== "string" || !appSecret) {
    console.error("[opencode-feishu] 缺少 feishu.appSecret 配置");
    return null;
  }

  return {
    appId,
    appSecret,
    domain: (feishu["domain"] as string) || "feishu",
    defaultDirectory: (feishu["defaultDirectory"] as string) || undefined,
    allowedUsers: (feishu["allowedUsers"] as string[]) || [],
    notifyOnProgress: (feishu["notifyOnProgress"] as boolean) ?? false,
    connectionMode: (feishu["connectionMode"] as "websocket" | "webhook") || "websocket",
    webhookPort: (feishu["webhookPort"] as number) || 3000,
    verificationToken: (feishu["verificationToken"] as string) || undefined,
    encryptKey: (feishu["encryptKey"] as string) || undefined,
  };
}
