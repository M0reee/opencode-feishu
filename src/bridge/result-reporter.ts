import type { SessionManager, TaskInfo } from "./session-manager.js";
import { FeishuSender, buildTaskResultCard, buildErrorCard } from "../feishu/sender.js";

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

      const card = buildTaskResultCard({
        sessionId,
        directory: task.directory,
        duration: Date.now() - task.startTime,
        summary,
        filesChanged: diff?.files,
        additions: diff?.additions,
        deletions: diff?.deletions,
      });

      await this.sender.sendCard(task.chatId, card);
    } catch (err) {
      console.error("[opencode-feishu] 报告任务结果失败:", err);
      const errorCard = buildErrorCard(sessionId, String(err));
      await this.sender.sendCard(task.chatId, errorCard);
    } finally {
      this.sessionMgr.removeTask(sessionId);
    }
  }

  async reportError(sessionId: string, error: string): Promise<void> {
    const task = this.sessionMgr.getTask(sessionId);
    if (!task) return;

    const card = buildErrorCard(sessionId, error);
    await this.sender.sendCard(task.chatId, card);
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
