import type { SessionManager, TaskInfo } from "./session-manager.js";
import type { FeishuSender } from "../feishu/sender.js";

export class ResultReporter {
  private sessionMgr: SessionManager;
  private sender: FeishuSender;

  constructor(sessionMgr: SessionManager, sender: FeishuSender) {
    this.sessionMgr = sessionMgr;
    this.sender = sender;
  }

  async reportCompletion(sessionId: string): Promise<void> {
    const task = this.sessionMgr.getTask(sessionId);
    if (!task) return;

    try {
      const summary = await this.buildSummary(task);
      const diff = await this.getDiffStats(sessionId);
      const durationStr = formatDuration(Date.now() - task.startTime);

      let text = `🎉 任务已完成\n\n耗时: ${durationStr}`;
      if (diff) {
        text += ` | 文件变更: ${diff.files} | +${diff.additions} / -${diff.deletions}`;
      }
      text += `\n\n${summary}`;

      await this.sender.sendText(task.chatId, text);
    } catch (err) {
      console.error("[opencode-feishu] 报告任务结果失败:", err);
      await this.sender.sendText(task.chatId, `❌ 任务结果获取失败: ${err}`);
    } finally {
      // 不删除 task 追踪，保持 session 可复用
      // 用户发 /new 时才清除
    }
  }

  async reportError(sessionId: string, error: string): Promise<void> {
    const task = this.sessionMgr.getTask(sessionId);
    if (!task) return;
    await this.sender.sendText(task.chatId, `❌ 任务出错\n\nSession: ${sessionId}\n${error}`);
    this.sessionMgr.removeTask(sessionId);
  }

  private async buildSummary(task: TaskInfo): Promise<string> {
    try {
      const messages = await this.sessionMgr.getSessionMessages(task.sessionId, 3);
      if (!messages) return "任务已完成（无详细信息）";

      const parts: string[] = [];
      const msgList = Array.isArray(messages) ? messages : (messages as any)?.messages || [];

      for (const msg of msgList) {
        if (msg.role === "assistant" && msg.content) {
          parts.push(msg.content);
        }
        // 兼容 parts 结构
        if (msg.parts && Array.isArray(msg.parts)) {
          for (const part of msg.parts) {
            if (part.type === "text" && part.text) {
              parts.push(part.text);
            }
          }
        }
      }

      if (parts.length === 0) return "任务已完成";

      // 取最后一条 assistant 回复作为摘要
      return parts[parts.length - 1];
    } catch {
      return "任务已完成（获取摘要失败）";
    }
  }

  private async getDiffStats(sessionId: string): Promise<{
    files: number;
    additions: number;
    deletions: number;
  } | null> {
    try {
      const diff = await this.sessionMgr.getSessionDiff(sessionId);
      if (!diff) return null;

      // opencode session.diff 返回的结构
      const summary = (diff as any)?.summary;
      if (summary) {
        return {
          files: summary.files ?? 0,
          additions: summary.additions ?? 0,
          deletions: summary.deletions ?? 0,
        };
      }
      return null;
    } catch {
      return null;
    }
  }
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
