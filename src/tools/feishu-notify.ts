import { tool } from "@opencode-ai/plugin";
import type { FeishuSender } from "../feishu/sender.js";
import type { SessionManager } from "../bridge/session-manager.js";

export function createFeishuNotifyTool(sender: FeishuSender, sessionMgr: SessionManager) {
  return tool({
    description: "发送飞书消息通知任务布置者。当你需要向用户报告中间进度或询问确认时使用此工具。",
    args: {
      message: tool.schema.string().describe("要发送的消息内容"),
    },
    async execute(args, context) {
      const task = sessionMgr.getTask(context.sessionID);
      if (!task) {
        return "未找到关联的飞书任务，此 session 不是通过飞书发起的";
      }

      await sender.sendText(task.chatId, `💬 进度通知:\n${args.message}`);
      return "已发送飞书通知";
    },
  });
}
