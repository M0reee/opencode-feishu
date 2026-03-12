import type { Plugin } from "@opencode-ai/plugin";
import { parseFeishuConfig, parseFromEnv } from "./config.js";
import { FeishuConnection } from "./feishu/connection.js";
import { FeishuSender } from "./feishu/sender.js";
import { SessionManager } from "./bridge/session-manager.js";
import { ResultReporter } from "./bridge/result-reporter.js";
import { parseInput } from "./bridge/dispatcher.js";
import { createFeishuNotifyTool } from "./tools/feishu-notify.js";
import { downloadImage } from "./feishu/image-downloader.js";

const HELP_TEXT = `opencode-feishu 命令列表:
/dir <路径>       → 切换工作目录
/new              → 开始新会话
/sessions         → 列出所有会话
/session <ID>     → 切换到指定会话
/model            → 查看/切换模型
/status           → 查看当前任务状态
/abort            → 中止当前任务
/help             → 显示此帮助`;

export const FeishuPlugin: Plugin = async ({ client, project, directory }) => {
  // 先同步检查环境变量，避免在插件加载阶段调用 client API 导致死锁
  let config = parseFromEnv();

  if (!config) {
    // 环境变量不可用时，尝试从 opencode config 获取（带超时保护）
    try {
      const configPromise = client.config.get();
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('config.get() timeout')), 3000)
      );
      const rawConfig = (await Promise.race([configPromise, timeoutPromise])).data as any;
      config = parseFeishuConfig(rawConfig ?? {});
    } catch (err) {
      console.error('[opencode-feishu] 获取配置失败或超时:', err);
      config = null;
    }
  } else {
    console.log('[opencode-feishu] 使用环境变量配置');
  }

  if (!config) {
    console.log("[opencode-feishu] 未找到飞书配置，插件未启用。请设置环境变量 FEISHU_PLUGIN_APP_ID / FEISHU_PLUGIN_APP_SECRET。");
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
          sessionMgr.removeTask(existingTask.sessionId);
        }
        await sender.replyText(msg.messageId, "🔄 已清除当前会话，下次发消息将创建新会话");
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

      case "model": {
        try {
          if (!input.args) {
            // /model —— 列出所有模型 + 当前模型
            const [models, current] = await Promise.all([
              sessionMgr.listModels(),
              sessionMgr.getCurrentModel(),
            ]);
            const currentStr = current ? `${current.providerID}/${current.modelID}` : '未知';
            const lines = models.map((m) => {
              const id = `${m.providerID}/${m.modelID}`;
              const marker = (current && id === currentStr) ? ' ← 当前' : '';
              return `• ${id}${marker}`;
            });
            await sender.replyText(msg.messageId, `当前模型: ${currentStr}\n\n可用模型:\n${lines.join('\n')}\n\n切换: /model <provider/model>`);
          } else {
            // /model provider/model —— 切换模型
            const parts = input.args.split('/');
            if (parts.length !== 2) {
              await sender.replyText(msg.messageId, '格式错误。用法: /model provider/model');
              return;
            }
            await sessionMgr.switchModel(parts[0], parts[1]);
            await sender.replyText(msg.messageId, `✅ 已切换模型为: ${input.args}`);
          }
        } catch (err) {
          await sender.replyText(msg.messageId, `模型操作失败: ${err}`);
        }
        return;
      }

      case "sessions": {
        try {
          const sessions = await sessionMgr.listSessions();
          if (sessions.length === 0) {
            await sender.replyText(msg.messageId, '没有任何会话');
            return;
          }
          const activeTask = sessionMgr.getActiveSessionForUser(msg.senderId);
          const lines = sessions.slice(0, 15).map((s) => {
            const date = new Date(s.updated).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
            const marker = (activeTask && activeTask.sessionId === s.id) ? ' ← 当前' : '';
            return `• \`${s.id.slice(0, 12)}\` | ${s.title.slice(0, 30)} | ${date}${marker}`;
          });
          await sender.replyText(msg.messageId, `最近会话 (共${sessions.length}个):\n${lines.join('\n')}\n\n切换: /session <ID前缀>`);
        } catch (err) {
          await sender.replyText(msg.messageId, `获取会话列表失败: ${err}`);
        }
        return;
      }

      case "session": {
        if (!input.args) {
          await sender.replyText(msg.messageId, '用法: /session <ID> —— 使用 /sessions 查看可用会话');
          return;
        }
        try {
          const sessions = await sessionMgr.listSessions();
          const target = sessions.find((s) => s.id.startsWith(input.args));
          if (!target) {
            await sender.replyText(msg.messageId, `未找到匹配 "${input.args}" 的会话。使用 /sessions 查看列表。`);
            return;
          }
          sessionMgr.switchSession(msg.senderId, target.id, msg.chatId, msg.messageId);
          await sender.replyText(msg.messageId, `✅ 已切换到会话: ${target.title} (${target.id.slice(0, 12)})`);
        } catch (err) {
          await sender.replyText(msg.messageId, `切换会话失败: ${err}`);
        }
        return;
      }

      case "prompt": {
        try {
          // 复用已有 session，只有首次或 /new 后才新建
          let task = sessionMgr.getActiveSessionForUser(msg.senderId);
          const isNewSession = !task;
          if (!task) {
            task = await sessionMgr.createTask(msg);
          } else {
            // 更新追踪信息
            task.messageId = msg.messageId;
            task.chatId = msg.chatId;
            task.text = msg.text;
          }

          // 处理图片：下载并转为 FilePartInput
          let fileParts: Array<{ type: "file"; mime: string; url: string; filename?: string }> | undefined;
          if (msg.images && msg.images.length > 0) {
            const larkClient = connection.getLarkClient();
            const downloaded = await Promise.all(
              msg.images.map((img, i) =>
                downloadImage(larkClient, msg.messageId, img.imageKey, i)
                  .catch((err) => {
                    console.error(`[opencode-feishu] 下载图片失败 (${img.imageKey}):`, err);
                    return null;
                  })
              )
            );
            const validImages = downloaded.filter((d): d is NonNullable<typeof d> => d !== null);
            if (validImages.length > 0) {
              fileParts = validImages.map((d) => ({
                type: "file" as const,
                mime: d.mime,
                url: d.dataUrl,
                filename: d.filename,
              }));
            }
          }

          await sessionMgr.sendPrompt(task.sessionId, input.text, fileParts);
          if (isNewSession) {
            await sender.replyText(msg.messageId, `✅ 任务已接收\n\nSession: ${task.sessionId}\n目录: ${task.directory}\n状态: 处理中...`);
          }
        } catch (err) {
          console.error("[opencode-feishu] 任务失败:", err);
          await sender.replyText(msg.messageId, `❌ 任务失败: ${err}`);
        }
        return;
      }
    }
  });

  connection.start().then(() => {
    console.log('[opencode-feishu] 飞书连接就绪');
  }).catch((err) => {
    console.error('[opencode-feishu] 启动飞书连接失败:', err);
  });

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
