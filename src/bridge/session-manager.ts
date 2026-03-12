import type { createOpencodeClient } from "@opencode-ai/sdk";
import type { FeishuMessage } from "../feishu/connection.js";

export interface TaskInfo {
  sessionId: string;
  senderId: string;
  chatId: string;
  messageId: string;
  directory: string;
  startTime: number;
  text: string;
}

type OpencodeClient = ReturnType<typeof createOpencodeClient>;

export class SessionManager {
  private tasks = new Map<string, TaskInfo>();
  private userDirs = new Map<string, string>();
  private client: OpencodeClient;
  private defaultDirectory: string;

  constructor(client: OpencodeClient, defaultDirectory: string) {
    this.client = client;
    this.defaultDirectory = defaultDirectory;
  }

  getUserDir(userId: string): string {
    return this.userDirs.get(userId) || this.defaultDirectory;
  }

  setUserDir(userId: string, dir: string): void {
    this.userDirs.set(userId, dir);
  }

  getTask(sessionId: string): TaskInfo | undefined {
    return this.tasks.get(sessionId);
  }

  getActiveSessionForUser(userId: string): TaskInfo | undefined {
    for (const task of this.tasks.values()) {
      if (task.senderId === userId) return task;
    }
    return undefined;
  }

  getAllTasks(): TaskInfo[] {
    return Array.from(this.tasks.values());
  }

  removeTask(sessionId: string): void {
    this.tasks.delete(sessionId);
  }

  async createTask(msg: FeishuMessage): Promise<TaskInfo> {
    const directory = this.getUserDir(msg.senderId);
    const title = msg.text.slice(0, 50);

    const result = await this.client.session.create({
      body: { title },
      query: { directory },
    });

    const session = result.data as any;
    const sessionId: string = session.id;

    const task: TaskInfo = {
      sessionId,
      senderId: msg.senderId,
      chatId: msg.chatId,
      messageId: msg.messageId,
      directory,
      startTime: Date.now(),
      text: msg.text,
    };

    this.tasks.set(sessionId, task);
    return task;
  }

  /** 发送 prompt，支持可选的图片附件 */
  async sendPrompt(
    sessionId: string,
    text: string,
    files?: Array<{ type: "file"; mime: string; url: string; filename?: string }>,
  ): Promise<void> {
    const parts: Array<{ type: string; text?: string; mime?: string; url?: string; filename?: string }> = [
      { type: "text", text },
    ];
    if (files) {
      for (const f of files) {
        parts.push(f);
      }
    }
    await this.client.session.promptAsync({
      path: { id: sessionId },
      body: { parts } as any,
    });
  }

  async sendCommand(sessionId: string, command: string, args: string): Promise<void> {
    await this.client.session.command({
      path: { id: sessionId },
      body: { command, arguments: args },
    });
  }

  async abortSession(sessionId: string): Promise<void> {
    await this.client.session.abort({
      path: { id: sessionId },
    });
  }

  async getSessionMessages(sessionId: string, limit = 5): Promise<any> {
    const result = await this.client.session.messages({
      path: { id: sessionId },
      query: { limit },
    });
    return result.data;
  }

  async getSessionDiff(sessionId: string): Promise<any> {
    const result = await this.client.session.diff({
      path: { id: sessionId },
    });
    return result.data;
  }

  /** 列出所有 opencode sessions */
  async listSessions(): Promise<Array<{ id: string; title: string; created: number; updated: number }>> {
    const result = await this.client.session.list();
    const sessions = (result.data ?? []) as any[];
    return sessions.map((s: any) => ({
      id: s.id,
      title: s.title || '(无标题)',
      created: s.time?.created ?? 0,
      updated: s.time?.updated ?? 0,
    })).sort((a, b) => b.updated - a.updated);
  }

  /** 将指定 session 设为用户当前活跃 session */
  switchSession(userId: string, sessionId: string, chatId: string, messageId: string): TaskInfo {
    // 移除旧的追踪
    const old = this.getActiveSessionForUser(userId);
    if (old) this.tasks.delete(old.sessionId);

    const task: TaskInfo = {
      sessionId,
      senderId: userId,
      chatId,
      messageId,
      directory: this.getUserDir(userId),
      startTime: Date.now(),
      text: '(已切换会话)',
    };
    this.tasks.set(sessionId, task);
    return task;
  }

  /** 列出所有可用模型 */
  async listModels(): Promise<Array<{ providerID: string; modelID: string; name: string }>> {
    const result = await this.client.provider.list();
    const data = result.data as any;
    const models: Array<{ providerID: string; modelID: string; name: string }> = [];
    const providers = data?.all ?? [];
    for (const p of providers) {
      if (!p.models) continue;
      for (const [modelKey, modelInfo] of Object.entries(p.models) as any) {
        models.push({
          providerID: p.id,
          modelID: modelKey,
          name: modelInfo.name || modelKey,
        });
      }
    }
    return models;
  }

  /** 获取当前模型 */
  async getCurrentModel(): Promise<{ providerID: string; modelID: string } | null> {
    const result = await this.client.app.agents();
    const agents = (result.data ?? []) as any[];
    const primary = agents.find((a: any) => a.mode === 'primary' && a.model);
    return primary?.model ?? null;
  }

  /** 切换模型（更新 config） */
  async switchModel(providerID: string, modelID: string): Promise<void> {
    await this.client.config.update({
      body: {
        model: `${providerID}/${modelID}`,
      } as any,
    });
  }
}
