import type { FeishuMessage } from "../feishu/connection.js";

export interface ParsedCommand {
  type: "dir" | "new" | "status" | "abort" | "help" | "model" | "sessions" | "session" | "opencode_command";
  args: string;
}

export interface ParsedPrompt {
  type: "prompt";
  text: string;
}

export type ParsedInput = ParsedCommand | ParsedPrompt;

const COMMAND_MAP: Record<string, ParsedCommand["type"]> = {
  "/dir": "dir",
  "/new": "new",
  "/status": "status",
  "/abort": "abort",
  "/help": "help",
  "/model": "model",
  "/sessions": "sessions",
  "/session": "session",
};

// opencode 原生命令，透传给 session.command()
const OPENCODE_COMMANDS = [
  "/compact", "/init-deep", "/ulw-loop", "/ralph-loop",
  "/cancel-ralph", "/refactor", "/start-work", "/stop-continuation",
  "/handoff",
];

export function parseInput(msg: FeishuMessage): ParsedInput {
  const text = msg.text.trim();

  // 检查是否是插件内置命令
  for (const [prefix, type] of Object.entries(COMMAND_MAP)) {
    if (text === prefix || text.startsWith(prefix + " ")) {
      return {
        type,
        args: text.slice(prefix.length).trim(),
      };
    }
  }

  // 检查是否是 opencode 原生命令
  for (const cmd of OPENCODE_COMMANDS) {
    if (text === cmd || text.startsWith(cmd + " ")) {
      return {
        type: "opencode_command",
        args: text,
      };
    }
  }

  // 普通文本 → 作为 prompt
  return { type: "prompt", text };
}
