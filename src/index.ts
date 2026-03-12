import type { Plugin } from "@opencode-ai/plugin";
import { parseFeishuConfig } from "./config.js";
import { FeishuConnection } from "./feishu/connection.js";
import { FeishuSender, buildTaskAcceptedCard } from "./feishu/sender.js";
import { SessionManager } from "./bridge/session-manager.js";
import { ResultReporter } from "./bridge/result-reporter.js";
import { parseInput } from "./bridge/dispatcher.js";
import { createFeishuNotifyTool } from "./tools/feishu-notify.js";

const HELP_TEXT = `opencode-feishu 命令列表:

直接发送文本 → 作为任务 prompt 执行
/dir <路径>   → 切换工作目录
/new          → 开始新会话
/status       → 查看当前任务状态
/abort        → 中止当前任务
/help         → 显示此帮助

opencode 原生命令（/compact /init-deep 等）也可直接使用。`;

export const FeishuPlugin: Plugin = async ({ client, project, directory }) => {
  const rawConfig = (await client.config.get()).data as any;
  const config = parseFeishuConfig(rawConfig ?? {});

  if (!config) {
    console.log("[opencode-feishu] 未找到飞书配置，插件未启用。请在 opencode.json 中配置 feishu 字段。");
    return {};
  }

  const defaultDir = config.defaultDirectory || directory || process.cwd();
  const connection = new FeishuConnection(config);
  const sender = new FeishuSender(connection.getLarkClient());
  const sessionMgr = new SessionManager(client, defaultDir);
  const reporter = new ResultReporter(sessionMgr, sender);

  connection.onMessage(async (msg) => {
    const input = parseInput(msg);

    switch (input.type) {
      case "dir": {
        if (!input.args) {
          const currentDir = sessionMgr.getUserDir(msg.senderId);
          await sender.replyText(msg.messageId, `当前目录: ${currentDir}`);
          return;
        }
        sessionMgr.setUserDir(msg.senderId, input.args);
        await sender.replyText(msg.messageId, `📁 已切换目录: ${input.args}`);
        return;
      }

      case "new": {
        const existingTask = sessionMgr.getActiveSessionForUser(msg.senderId);
        if (existingTask) {
          await sessionMgr.sendCommand(existingTask.sessionId, "/new", "");
          await sender.replyText(msg.messageId, "🔄 已在当前 session 执行 /new");
        } else {
          await sender.replyText(msg.messageId, "没有活跃的 session，直接发送消息即可创建新任务");
        }
        return;
      }

      case "status": {
        const tasks = sessionMgr.getAllTasks();
        if (tasks.length === 0) {
          await sender.replyText(msg.messageId, "当前没有进行中的任务");
          return;
        }
        const lines = tasks.map((t) => {
          const elapsed = Math.floor((Date.now() - t.startTime) / 1000);
          return `• Session \`${t.sessionId.slice(0, 8)}...\` | ${t.directory} | ${elapsed}s | ${t.text.slice(0, 30)}`;
        });
        await sender.replyText(msg.messageId, `进行中的任务:\n${lines.join("\n")}`);
        return;
      }

      case "abort": {
        const activeTask = sessionMgr.getActiveSessionForUser(msg.senderId);
        if (!activeTask) {
          await sender.replyText(msg.messageId, "当前没有可中止的任务");
          return;
        }
        try {
          await sessionMgr.abortSession(activeTask.sessionId);
          sessionMgr.removeTask(activeTask.sessionId);
          await sender.replyText(msg.messageId, `⛔ 已中止任务 ${activeTask.sessionId.slice(0, 8)}...`);
        } catch (err) {
          await sender.replyText(msg.messageId, `中止失败: ${err}`);
        }
        return;
      }

      case "help": {
        await sender.replyText(msg.messageId, HELP_TEXT);
        return;
      }

      case "opencode_command": {
        const activeTask = sessionMgr.getActiveSessionForUser(msg.senderId);
        if (!activeTask) {
          await sender.replyText(msg.messageId, "没有活跃的 session，请先发送任务");
          return;
        }
        const parts = input.args.split(" ");
        const cmd = parts[0];
        const cmdArgs = parts.slice(1).join(" ");
        try {
          await sessionMgr.sendCommand(activeTask.sessionId, cmd, cmdArgs);
          await sender.replyText(msg.messageId, `已执行: ${cmd}`);
        } catch (err) {
          await sender.replyText(msg.messageId, `命令执行失败: ${err}`);
        }
        return;
      }

      case "prompt": {
        try {
          const task = await sessionMgr.createTask(msg);
          await sessionMgr.sendPrompt(task.sessionId, input.text);

          const card = buildTaskAcceptedCard(task.sessionId, task.directory);
          await sender.replyCard(msg.messageId, card);
        } catch (err) {
          console.error("[opencode-feishu] 创建任务失败:", err);
          await sender.replyText(msg.messageId, `❌ 任务创建失败: ${err}`);
        }
        return;
      }
    }
  });

  try {
    await connection.start();
  } catch (err) {
    console.error("[opencode-feishu] 启动飞书连接失败:", err);
    return {};
  }

  return {
    event: async ({ event }) => {
      const evt = event as any;

      if (evt.type === "session.idle") {
        const sessionId: string = evt.properties?.sessionID;
        if (sessionId) {
          await reporter.reportCompletion(sessionId);
        }
      }

      if (evt.type === "session.error") {
        const sessionId: string = evt.properties?.sessionID;
        const error: string = evt.properties?.error || "未知错误";
        if (sessionId) {
          await reporter.reportError(sessionId, error);
        }
      }
    },

    tool: {
      feishu_notify: createFeishuNotifyTool(sender, sessionMgr),
    },
  };
};

export default FeishuPlugin;
