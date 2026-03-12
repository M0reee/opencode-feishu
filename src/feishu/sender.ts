/**
 * 飞书消息发送客户端
 * 封装 REST API 用于发送文本消息
 */
import type * as Lark from "@larksuiteoapi/node-sdk";

/** 消息发送器 */
export class FeishuSender {
  private client: Lark.Client;

  constructor(client: Lark.Client) {
    this.client = client;
  }

  /** 发送文本消息到指定会话 */
  async sendText(chatId: string, text: string): Promise<void> {
    try {
      await this.client.im.message.create({
        params: { receive_id_type: "chat_id" },
        data: {
          receive_id: chatId,
          msg_type: "text",
          content: JSON.stringify({ text }),
        },
      });
    } catch (err) {
      console.error("[opencode-feishu] 发送文本消息失败:", err);
    }
  }

  /** 回复指定消息 */
  async replyText(messageId: string, text: string): Promise<void> {
    try {
      await this.client.im.message.reply({
        path: { message_id: messageId },
        data: {
          msg_type: "text",
          content: JSON.stringify({ text }),
        },
      });
    } catch (err) {
      console.error("[opencode-feishu] 回复消息失败:", err);
    }
  }

  }