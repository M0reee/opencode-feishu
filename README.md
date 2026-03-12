# opencode-feishu

OpenCode 飞书插件 — 通过飞书消息给 OpenCode 布置任务，任务完成后自动总结并回复结果。

使用飞书 WebSocket 长连接，**无需公网 IP、无需内网穿透**。

## 功能

- 📱 通过飞书私聊/群聊向 OpenCode 发送任务
- 📊 任务完成后自动发送结果卡片（包含文件变更统计）
- 📁 支持 `/dir` 动态切换项目目录
- 🔧 支持所有 OpenCode 原生命令（`/new`、`/compact` 等）
- 🔔 AI 执行过程中可通过 `feishu_notify` 工具推送进度
- 👥 可配置用户白名单

## 安装

在 `opencode.json` 中添加插件：

```json
{
  "plugin": ["opencode-feishu"],
  "feishu": {
    "appId": "cli_xxxxxxxxxx",
    "appSecret": "xxxxxxxxxxxxxxxxxx"
  }
}
```

安装依赖：

```bash
npm install opencode-feishu
```

## 飞书应用创建

1. 打开 [飞书开放平台](https://open.feishu.cn/app)，创建企业自建应用
2. 进入应用的 **事件订阅** 页面：
   - 请求方式选择 **使用长连接接收事件**（WebSocket 模式）
3. 添加事件订阅：
   - `im.message.receive_v1` — 接收消息
4. 进入 **权限管理**，开通以下权限：
   - `im:message` — 获取与发送消息
   - `im:message:send_as_bot` — 以应用身份发消息
   - `im:resource` — 读取消息中的资源
5. 发布应用版本，等待管理员审批
6. 获取 App ID 和 App Secret 填入配置

## 配置参考

在 `opencode.json` 的顶层添加 `feishu` 字段：

```json
{
  "feishu": {
    "appId": "cli_xxxxxxxxxx",
    "appSecret": "xxxxxxxxxxxxxxxxxx",
    "domain": "feishu",
    "defaultDirectory": "/path/to/your/project",
    "allowedUsers": ["ou_xxxxxxxxxxxx"],
    "notifyOnProgress": false,
    "connectionMode": "websocket"
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `appId` | string | ✅ | 飞书应用 App ID |
| `appSecret` | string | ✅ | 飞书应用 App Secret |
| `domain` | string | | `"feishu"`（国内，默认）/ `"lark"`（国际）/ 自定义域名 |
| `defaultDirectory` | string | | 默认工作目录，不设则使用 opencode 当前目录 |
| `allowedUsers` | string[] | | 允许使用的用户 open_id 列表，空数组 = 所有人可用 |
| `notifyOnProgress` | boolean | | 是否在进度变化时推送通知（默认 `false`） |
| `connectionMode` | string | | `"websocket"`（默认，推荐）/ `"webhook"`（暂未实现） |

## 使用方式

在飞书中向机器人发送消息：

| 消息 | 说明 |
|------|------|
| 任意文本 | 作为任务 prompt 发送给 OpenCode 执行 |
| `/dir <路径>` | 切换工作目录 |
| `/dir` | 查看当前工作目录 |
| `/new` | 在当前 session 执行 /new 命令 |
| `/status` | 查看进行中的任务 |
| `/abort` | 中止当前任务 |
| `/help` | 显示帮助 |
| `/compact` 等 | 透传给 OpenCode 的原生命令 |

## 工作原理

```
飞书用户 → 飞书消息 → [WebSocket 长连接] → opencode-feishu 插件
                                                   ↓
                                            创建 OpenCode Session
                                            发送 prompt / 执行命令
                                                   ↓
                                            OpenCode 执行任务...
                                                   ↓
                                            session.idle 事件触发
                                                   ↓
                                            收集结果 + 文件变更
                                                   ↓
飞书用户 ← 结果卡片 ← [REST API] ← opencode-feishu 插件
```

## 开发

```bash
# 类型检查
npm run typecheck

# 构建
npm run build

# 清理
npm run clean
```

## License

MIT
