/**
 * 飞书 WebSocket 长连接客户端
 * 使用 @larksuiteoapi/node-sdk 的 WSClient 接收消息事件
 */
import * as Lark from "@larksuiteoapi/node-sdk";
import type { FeishuConfig } from "../config.js";

/** 解析后的飞书消息 */
export interface FeishuMessage {
  /** 消息 ID */
  messageId: string;
  /** 消息文本内容 */
  text: string;
  /** 发送者 open_id */
  senderId: string;
  /** 会话 ID（私聊/群聊） */
  chatId: string;
  /** 会话类型 */
  chatType: "p2p" | "group";
  /** 消息中提到的用户（@） */
  mentions?: Array<{ id: string; name: string }>;
}

/** 消息事件处理回调 */
export type MessageHandler = (msg: FeishuMessage) => Promise<void>;

/** 解析 domain 配置为 Lark.Domain 枚举 */
function resolveDomain(domain?: string): Lark.Domain {
  if (domain === "lark") return Lark.Domain.Lark;
  if (!domain || domain === "feishu") return Lark.Domain.Feishu;
  return domain as unknown as Lark.Domain; // 自定义域名 URL
}

/**
 * 飞书连接管理器
 * 封装 WSClient 长连接和事件分发
 */
export class FeishuConnection {
  private larkClient: Lark.Client;
  private wsClient: Lark.WSClient | null = null;
  private messageHandler: MessageHandler | null = null;
  private config: FeishuConfig;

  constructor(config: FeishuConfig) {
    this.config = config;
    this.larkClient = new Lark.Client({
      appId: config.appId,
      appSecret: config.appSecret,
      domain: resolveDomain(config.domain),
      appType: Lark.AppType.SelfBuild,
    });
  }

  /** 获取 Lark REST API 客户端（用于发消息等） */
  getLarkClient(): Lark.Client {
    return this.larkClient;
  }

  /** 注册消息处理函数 */
  onMessage(handler: MessageHandler): void {
    this.messageHandler = handler;
  }

  /** 启动连接 */
  async start(): Promise<void> {
    const eventDispatcher = new Lark.EventDispatcher({}).register({
      "im.message.receive_v1": async (data: any) => {
        if (!this.messageHandler) return;

        try {
          const msg = this.parseMessageEvent(data);
          if (!msg) return;

          // 用户白名单检查
          if (
            this.config.allowedUsers &&
            this.config.allowedUsers.length > 0 &&
            !this.config.allowedUsers.includes(msg.senderId)
          ) {
            console.log(`[opencode-feishu] 用户 ${msg.senderId} 不在白名单中，忽略消息`);
            return;
          }

          await this.messageHandler(msg);
        } catch (err) {
          console.error("[opencode-feishu] 处理消息事件出错:", err);
        }
      },
    });

    if (this.config.connectionMode === "webhook") {
      console.log(`[opencode-feishu] Webhook 模式暂未实现，请使用 websocket 模式`);
      return;
    }

    this.wsClient = new Lark.WSClient({
      appId: this.config.appId,
      appSecret: this.config.appSecret,
      domain: resolveDomain(this.config.domain),
      loggerLevel: Lark.LoggerLevel.info,
    });

    await this.wsClient.start({ eventDispatcher });
    console.log("[opencode-feishu] WebSocket 长连接已建立");
  }

  /** 停止连接 */
  async stop(): Promise<void> {
    // WSClient 目前没有暴露显式的 stop 方法，连接随进程结束
    this.wsClient = null;
    console.log("[opencode-feishu] 连接已关闭");
  }

  /** 解析飞书消息事件数据 */
  private parseMessageEvent(data: any): FeishuMessage | null {
    const message = data?.message;
    const sender = data?.sender;
    if (!message || !sender) return null;

    const messageId: string = message.message_id || "";
    const chatId: string = message.chat_id || "";
    const chatType: "p2p" | "group" = message.chat_type === "group" ? "group" : "p2p";
    const senderId: string = sender.sender_id?.open_id || "";

    // 解析消息内容
    let text = "";
    const msgType: string = message.message_type || "";

    if (msgType === "text") {
      try {
        const content = JSON.parse(message.content || "{}");
        text = content.text || "";
      } catch {
        text = message.content || "";
      }
    } else {
      // 暂时只处理文本消息
      console.log(`[opencode-feishu] 暂不支持的消息类型: ${msgType}`);
      return null;
    }

    // 去掉 @机器人 的文本
    text = text.replace(/@_user_\d+/g, "").trim();

    if (!text) return null;

    // 解析 mentions
    const mentions: Array<{ id: string; name: string }> = [];
    if (message.mentions && Array.isArray(message.mentions)) {
      for (const m of message.mentions) {
        if (m.id?.open_id && m.name) {
          mentions.push({ id: m.id.open_id, name: m.name });
        }
      }
    }

    return {
      messageId,
      text,
      senderId,
      chatId,
      chatType,
      mentions: mentions.length > 0 ? mentions : undefined,
    };
  }
}
