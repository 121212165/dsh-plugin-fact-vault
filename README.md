# dsh-plugin-fact-vault

> 🧩 **dsh 插件家族**（22 件）：总目录 **[dsh-plugin-family](https://github.com/121212165/dsh-plugin-family)** ｜ 明星插件：**[ide-hub](https://github.com/121212165/dsh-plugin-ide-hub)** 跨 IDE 统一管理 · **[task-forge](https://github.com/121212165/dsh-plugin-task-forge)** 跨窗口无损交接 · **[quota](https://github.com/121212165/dsh-plugin-quota)** 实时用量仪表


**EN** · Cross-session fact notepad: `/fact save` records a decision with tags, `/fact find` ranks recall by keyword, and the model can call `fact_save` / `fact_find` itself — so what one window learned, the next can retrieve. · 14 `node --test` green · verified in isolated live DSH sessions (200 real model calls: 100 baseline + 100 playA; malformed-line reporting/preservation and blocked-path errors included).

DeepSeek Harness (dsh) 插件：**跨会话事实便签库**。一句话一条，打标签，之后的任何会话都能按关键词召回——人用 `/fact`，模型自己用 `fact_find` 工具。

适合回答："上周我在这个 harness 里定过的口径是什么？"——transcript 记录"发生过什么"，fact-vault 存"结论是什么"。

同系列：[transcript](https://github.com/121212165/dsh-plugin-transcript) · [transcript-search](https://github.com/121212165/dsh-plugin-transcript-search)（全文检索原始转录）· [pinboard](https://github.com/121212165/dsh-plugin-pinboard)（无条件注入系统提示）。区别：本库是**按需召回**，不占系统提示预算。

## 用法

- **`/fact save <文本[#标签]>`**：记一条。`#` 后的部分按 `#` 分割成多个标签，一条可带多标签。空正文返回 `error`。
- **`/fact find <关键词>`**：空格分词，标签命中记 3 分、正文命中记 1 分，同分按时间倒序（新先出）。
- **`/fact list`**：最近 20 条。
- **`/fact rm <id>`**：删除；只删除匹配的有效行，坏行与其它行按原始字节保留，不存在的 id 不重写、不创建文件。
- **`fact_find` 工具**：同 find，供模型在回答"之前说过/定过什么"时自己调用。
- **`fact_save` 工具**：`text` + `tags`，供模型把结论写回同一个库；与命令共用同一把文件锁和自增 id。

存储为单个 JSONL（默认 `~/.dsh/fact-vault/facts.jsonl`），每行 `{v:1,id,text,tags,at}`。读库遇到无法解析的行会跳过并在 `list` / `find` / `rm` 输出末尾追加 `（另跳过 N 行无法解析的记录）`。

## 与其它插件的边界

- 写库是本插件自己的事：读时容错（坏行跳过并在输出末尾报告数量），**永不改写源文件中损坏的行**——`/fact rm` 与原子重写都会把坏行按原始字节保留，`/fact rm` 找不到 id 或库文件不存在时不重写、不创建文件。
- `libraryPath` 指向目录、路径被同名文件占用或权限不足时，命令与工具返回可读的中文错误（例如 `事实库不可用（…）：目标路径是目录，无法作为库文件读取。`），不再透出 `EISDIR` 并提示“重试一次”。
- id 是自增数字字符串（`max(已存 id)+1`），不是哈希，便于 `/fact rm 3` 这种手敲。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | |
| `libraryPath` | `~/.dsh/fact-vault/facts.jsonl` | 库文件路径 |
| `limit` | `10` | find / fact_find 最多返回几条 |

## 安装

三步，实测于 `@deepseek-ai/dsh@0.1.7-alpha.1`（需 `pnpm` 在 PATH 上）：

```sh
# ① 装进 profile：dsh plugin 把参数原样转发给 pnpm，git 包会自动跑 prepare 构建 lib/
dsh plugin --profile web add github:121212165/dsh-plugin-fact-vault
```

② 把本仓库根目录 `cordis.patch.yml` 的内容**并进** `$DSH_HOME/profiles/web/cordis.patch.yml`。
该文件默认是 `[]`，所以要么整份替换，要么把 insert 条目并进同一个数组；**不要直接追加**——
追加会形成两个 YAML 文档，启动即报
`failed to parse overlay ... end of the stream or a document separator is expected`（本机实测踩过）。

③ 重启 dsh。配置层与 client 半都要重启才生效（客户端按 boot 时算出的内容 rev 下发，硬刷新浏览器没用）。

自检挂载：`dsh --profile web --dump-config | grep dsh-plugin-fact-vault`，应看到该条目。
## 验证状态

- 纯函数与命令/工具集成共 **14 个 `node --test` 全绿**（`npm run check` = typecheck + test + build）。
- 隔离环境中用真实 `@deepseek-ai/dsh@0.2.2-rc.1` 执行 **200 次真实模型调用**（`fuli/gpt-6.2-sol`）：100 次基线覆盖最小闭环、主路径参数、坏行保留、跨会话持久化；100 次玩法 A 覆盖 adv 40 / free 30 / chain 20 / fault 10，包括 XSS/围栏/超长正文、坏行与截断行、缺失库、`libraryPath` 为目录、坏配置和锁占用降级保存。
- 真实 DSH smoke 对照：修复前复现坏行无提示且 `/fact rm` 静默删坏行、blocked 路径透出 `EISDIR` + 误导性“重试一次”；修复后坏行提示出现、坏行逐字节保留、blocked 路径返回可读中文错误。
- 未验证：`/fact` 在 web UI 里的手动输入体验（headless 无输入通道）。
