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

  async sendPrompt(sessionId: string, text: string): Promise<void> {
    await this.client.session.promptAsync({
      path: { id: sessionId },
      body: {
        parts: [{ type: "text", text }],
      },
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
}
