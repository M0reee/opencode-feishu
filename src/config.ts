/**
 * opencode-feishu 配置类型定义与校验
 *
 * 配置优先级：环境变量 > opencode.json 顶层 feishu 字段
 *
 * 环境变量：
 *   FEISHU_PLUGIN_APP_ID       - 飞书应用 App ID（必填）
 *   FEISHU_PLUGIN_APP_SECRET   - 飞书应用 App Secret（必填）
 *   FEISHU_PLUGIN_DOMAIN       - "feishu" | "lark" | 自定义域名
 *   FEISHU_PLUGIN_DEFAULT_DIR  - 默认工作目录
 *   FEISHU_PLUGIN_ALLOWED_USERS - 允许的用户 open_id，逗号分隔
 *   FEISHU_PLUGIN_NOTIFY       - 是否推送进度通知 "true"/"false"
 *   FEISHU_PLUGIN_MODE         - "websocket" | "webhook"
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

/** 从环境变量构造配置 */
export function parseFromEnv(): FeishuConfig | null {
  const appId = process.env.FEISHU_PLUGIN_APP_ID;
  const appSecret = process.env.FEISHU_PLUGIN_APP_SECRET;

  if (!appId || !appSecret) return null;

  const allowedRaw = process.env.FEISHU_PLUGIN_ALLOWED_USERS;
  return {
    appId,
    appSecret,
    domain: process.env.FEISHU_PLUGIN_DOMAIN || "feishu",
    defaultDirectory: process.env.FEISHU_PLUGIN_DEFAULT_DIR || undefined,
    allowedUsers: allowedRaw ? allowedRaw.split(",").map((s) => s.trim()) : [],
    notifyOnProgress: process.env.FEISHU_PLUGIN_NOTIFY === "true",
    connectionMode:
      (process.env.FEISHU_PLUGIN_MODE as "websocket" | "webhook") ||
      "websocket",
  };
}

/** 从 opencode config 顶层 feishu 字段构造配置（向后兼容） */
function parseFromConfig(
  raw: Record<string, unknown>
): FeishuConfig | null {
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
    connectionMode:
      (feishu["connectionMode"] as "websocket" | "webhook") || "websocket",
    webhookPort: (feishu["webhookPort"] as number) || 3000,
    verificationToken: (feishu["verificationToken"] as string) || undefined,
    encryptKey: (feishu["encryptKey"] as string) || undefined,
  };
}

/**
 * 解析飞书插件配置。
 * 优先级：环境变量 > opencode.json 顶层 feishu 字段
 */
export function parseFeishuConfig(
  raw: Record<string, unknown>
): FeishuConfig | null {
  // 优先环境变量（不受 opencode.json schema 校验限制）
  const envConfig = parseFromEnv();
  if (envConfig) {
    console.log("[opencode-feishu] 使用环境变量配置");
    return envConfig;
  }

  // 回退到 opencode.json 顶层字段（需 opencode 允许该 key）
  const jsonConfig = parseFromConfig(raw);
  if (jsonConfig) {
    console.log("[opencode-feishu] 使用 opencode.json feishu 字段配置");
    return jsonConfig;
  }

  return null;
}
