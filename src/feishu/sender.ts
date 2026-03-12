/**
 * 飞书消息发送客户端
 * 封装 REST API 用于发送文本、卡片消息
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

  /** 发送富文本卡片消息 */
  async sendCard(chatId: string, card: FeishuCard): Promise<void> {
    try {
      await this.client.im.message.create({
        params: { receive_id_type: "chat_id" },
        data: {
          receive_id: chatId,
          msg_type: "interactive",
          content: JSON.stringify(card),
        },
      });
    } catch (err) {
      console.error("[opencode-feishu] 发送卡片消息失败:", err);
    }
  }

  /** 回复富文本卡片消息 */
  async replyCard(messageId: string, card: FeishuCard): Promise<void> {
    try {
      await this.client.im.message.reply({
        path: { message_id: messageId },
        data: {
          msg_type: "interactive",
          content: JSON.stringify(card),
        },
      });
    } catch (err) {
      console.error("[opencode-feishu] 回复卡片消息失败:", err);
    }
  }
}

/** 飞书消息卡片类型 */
export interface FeishuCard {
  header: {
    title: {
      tag: "plain_text";
      content: string;
    };
    template?: string;
  };
  elements: Array<FeishuCardElement>;
}

export type FeishuCardElement =
  | { tag: "div"; text: { tag: "lark_md"; content: string } }
  | { tag: "hr" }
  | { tag: "note"; elements: Array<{ tag: "plain_text"; content: string }> };

/** 构建任务接收确认卡片 */
export function buildTaskAcceptedCard(sessionId: string, directory: string): FeishuCard {
  return {
    header: {
      title: { tag: "plain_text", content: "✅ 任务已接收" },
      template: "blue",
    },
    elements: [
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: `**Session**: \`${sessionId}\`\n**目录**: \`${directory}\`\n**状态**: 处理中...`,
        },
      },
    ],
  };
}

/** 构建任务完成结果卡片 */
export function buildTaskResultCard(input: {
  sessionId: string;
  directory: string;
  duration: number;
  summary: string;
  filesChanged?: number;
  additions?: number;
  deletions?: number;
}): FeishuCard {
  const durationStr = formatDuration(input.duration);

  let statsLine = `**耗时**: ${durationStr}`;
  if (input.filesChanged !== undefined) {
    statsLine += ` | **文件变更**: ${input.filesChanged}`;
  }
  if (input.additions !== undefined || input.deletions !== undefined) {
    statsLine += ` | **+${input.additions ?? 0} / -${input.deletions ?? 0}**`;
  }

  // 截断摘要，飞书卡片内容有长度限制
  const summary = input.summary.length > 2000
    ? input.summary.slice(0, 2000) + "\n\n... (内容已截断)"
    : input.summary;

  return {
    header: {
      title: { tag: "plain_text", content: "🎉 任务已完成" },
      template: "green",
    },
    elements: [
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: statsLine,
        },
      },
      { tag: "hr" },
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: summary,
        },
      },
      { tag: "hr" },
      {
        tag: "note",
        elements: [
          { tag: "plain_text", content: `Session: ${input.sessionId}` },
        ],
      },
    ],
  };
}

/** 构建错误通知卡片 */
export function buildErrorCard(sessionId: string, error: string): FeishuCard {
  return {
    header: {
      title: { tag: "plain_text", content: "❌ 任务出错" },
      template: "red",
    },
    elements: [
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: `**Session**: \`${sessionId}\`\n\n${error}`,
        },
      },
    ],
  };
}

/** 格式化时长 */
function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainSeconds = seconds % 60;
  if (minutes < 60) return `${minutes}m ${remainSeconds}s`;
  const hours = Math.floor(minutes / 60);
  const remainMinutes = minutes % 60;
  return `${hours}h ${remainMinutes}m`;
}
