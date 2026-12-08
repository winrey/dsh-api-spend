# dsh-api-spend

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%E2%89%A50.2.2--rc.5-4d6bfe)](https://github.com/winrey/dsh-api-spend)
[![npm](https://img.shields.io/npm/v/dsh-api-spend)](https://www.npmjs.com/package/dsh-api-spend)

DeepSeek API spend for the [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/en/guide/quickstart) web client. See what the current
session has cost so far — per model, per step, and per message — priced from the
provider-reported token usage of the durable session log.

中文说明见下方 [中文](#中文)。

## What it shows

- **Composer pill** — the session total next to the built-in token and context
  read-outs, e.g. `¥1.98`.
- **Hover chart** — moving the pointer over the pill opens a cumulative cost
  curve; switch it between *by step* and *active time*. Active time sums each
  step's `step/start`…`step/end` span, so idle gaps while you are away do not
  stretch the axis. Point at any round's slice to highlight it and read its
  question, request count, running time, and cost.
- **Details dialog** — click the pill for the per-model breakdown (cache hit,
  cache miss, output), the price editor, and a button that opens the panel in
  the right sidebar.
- **Per-message estimate** — every assistant reply carries `≈¥0.0050` in its
  action strip.
- **Per-question estimate** — the question's own action row shows *本轮 ¥0.12*
  on hosts with the `conversation.chat.user-actions` seat (DSH newer than
  0.2.2-rc.5); the turn tail shows *This round ¥0.12 · 2m14s*, growing live and
  final once the turn ends, and while the round runs a **本轮 ¥0.12** pill sits
  in the composer statistics row.
- **Right-sidebar panel** — the same total, curve, breakdown, and prices in the
  sidebar (`+` guide → *API spend*).
- **Header chip** — the session total sits in the conversation header, so it is
  visible from Trajectory and the other views too; clicking it opens the panel.
- **Running line** — while a round runs, `本轮 ¥0.12` appears above the composer
  next to the running status.
- **Spend view** — a *Spend* tab beside Chat and Trajectory, one row per model
  call: time, round·step, provider/model, tokens, and price.
- **Hover card rounds** — the hover card lists each question-and-answer round
  with its prompt, request count, and cost.

## Install

### From the plugin index (recommended)

The repository publishes its own plugin-market index:

```
https://cdn.jsdelivr.net/gh/winrey/dsh-api-spend@main/index.json
```

1. Open **Plugins → Discover** (enable **Custom plugin indexes** under
   Experimental plugins if the tab is missing).
2. **Add index source**, paste that URL.
3. Install **API spend**, then reload the page.

The raw GitHub URL
(`https://raw.githubusercontent.com/winrey/dsh-api-spend/main/index.json`)
works too; the jsDelivr one is CDN-cached and serves `application/json`.

### From this checkout

**Plugins → Add plugin** and pick this directory, or install it through the
`plugin_manager` tool with `install_bundle` and this absolute path as the target.

### From npm

Published as [`dsh-api-spend`](https://www.npmjs.com/package/dsh-api-spend).

Installing the package on its own does not register it with DSH: either add this
repository's index (it now points at the published tarball and installs through
the normal plugin flow), or install the package spec with the plugin manager
(`dsh-api-spend@1.10.0`), then reload the page.

### From this checkout

**Plugins → Add plugin** and pick this directory, or install it through the
`plugin_manager` tool with `install_bundle` and this absolute path as the target.

### From npm

The package is prepared for the public registry (`npm publish`); once a release
exists, any index can list `dsh-api-spend@<version>` and install it by spec.

## Prices and currency

Prices are keyed by **provider and model** (`provider/model`), because the same
model name can be billed differently by different vendors. Edit them in
**Settings → Models**; the composer dialog carries a compact copy.

The table starts from published list prices per 1M tokens, peak rates:

| Provider | Models | Currency | Source |
|---|---|---|---|
| `deepseek-official`, `deepseek-account` | `deepseek-flash`, `deepseek-v4-pro` | CNY and USD | DeepSeek's official price page |
| `anthropic` | `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-haiku-5-5`, `claude-fable-5-2` | USD | Anthropic's pricing docs |
| `openai` | `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-sol`, `gpt-6-luna`, `gpt-5.4`, `gpt-5.2`, `gpt-5` | USD | OpenAI's API pricing docs |

Anthropic's and OpenAI's entries are **standard short-context list prices**;
long-context, batch, fast, or Foundry/Bedrock uplifts are not modelled. Their
CNY values are a reference conversion at 7.2 CNY/USD; DeepSeek's CNY values are
its published CNY list.

These are peak rates. Every request is priced at its own tier: peak is
01:00–04:00 and 06:00–10:00 UTC, Monday through Friday, and everything else is
off-peak at `offPeakFactor` (default `0.5`) of the peak rate.

Any other provider or model — Bedrock, Vertex, Kimi, custom routes — is added in
the Models page with **Provider** and **Model** fields; a model without a price
keeps its tokens but contributes zero cost and is listed as unpriced. **Restore
defaults** resets the active currency's table.

Settings live in the browser's `localStorage` under
`dsh.api-spend.settings.v2`, so they are per browser profile and survive reloads.

## How it works

The Host half registers one session projection, `apiSpend`. It folds the durable
session log: each `assistant/message`/`assistant/attempt` settlement with
provider usage becomes one step carrying its model (from the latest
`request/header`), its pricing tier (from the event time), its token buckets, and
its `messageId`. Replacement inside one `(turn, step)` and retry boundaries
follow the token meter's semantics, so the numbers match the built-in usage
read-out.

The projection publishes **tokens only**; the client applies the price table.
That makes a price edit instant, keeps currency switching local, and means the
session log stays the only source of truth.

## Limitations

- **An estimate, not the invoice.** It prices provider-reported tokens at list
  rates. It does not read the account balance, does not include separately
  billed products (file parsing, speech), and cannot know discounts, coupons, or
  the final bill. The Platform usage page is authoritative.
- **Chinese public holidays are not modelled.** A holiday weekday is priced at
  peak rates.
- **Unknown models are free.** A model missing from the price table keeps its
  tokens but contributes zero cost, and the dialog lists it as unpriced.
- **Prices are not synced.** They are the 2026-12-07 list; edit them when
  DeepSeek changes them.
- **Per-browser settings.** Another browser profile starts from the defaults.
- **Prices live in the Spend view, not in Trajectory.** The Trajectory tab
  exposes only an image slot, so a per-record price is contributed as the
  separate *Spend* view instead of an extra Trajectory column.

## Development

```
dsh-api-spend/
├── index.js            # Host: session projection (no imports)
├── client.js           # Browser: pill, chart, dialog, panel, message labels
├── cordis.patch.yml    # bundle patch: inserts the api-spend row
├── locale/             # plugin title and description for the Plugins page
├── icon.svg
├── CHANGELOG.md
└── README.md
```

`index.js` and `client.js` are plain JavaScript with no dependencies; the Host
half uses no imports at all, and the client half requires only `react` from the
browser module table. After editing, reload the page (the profile links this
directory, so no reinstall is needed for source changes; restart the app if the
Host half changes).

## 中文

DeepSeek Harness 网页客户端的 API 花销插件：按服务端上报的 token 用量，展示当前
会话已经花了多少钱——可以按模型、按步、按条回复看。

- **输入框下方的胶囊**：会话累计花销，例如 `¥1.98`。
- **悬停曲线**：鼠标移到胶囊上，弹出累计花费曲线，可在「按步」「按运行时间」之间切换；
  运行时间按每步 `step/start`…`step/end` 累计，你离开时的空闲时间不计入横轴。
  把鼠标放在某一轮的横断面上，会高亮该轮并浮出它的花费、运行时长与问题。
- **明细弹窗**：点击胶囊，查看按模型的缓存命中 / 未命中 / 输出明细，并编辑价目；
  弹窗里可以把面板放到右侧边栏。
- **每条回复的估算**：助手消息操作栏里显示 `≈¥0.0050`。
- **每个问题的估算**：较新的 DSH（带 `conversation.chat.user-actions` 扩展位，
  0.2.2-rc.5 之后）会在问题本身的动作栏显示 `本轮 ¥0.12`；每轮结尾另有
  `本轮 ¥0.12 · 2m14s`，运行期间输入框统计行也会显示 `本轮 ¥0.12`。
- **花费视图**：Chat / Trajectory 旁边的「花费」页签，每次模型调用一行——时间、轮·步、
  供应商/模型、token、金额。
- **悬停卡片列出每一轮**：每轮的问题（悬停看全文）、请求数、该轮花费。
- **右侧面板**：右侧边栏的 `+` →「API 花销」，显示同样的总额、曲线、明细和价目。
- **标题栏芯片**：会话标题右侧常驻总额，在轨迹等页面也可见，点开即右侧面板。
- **运行行**：回答进行中，输入框上方显示 `本轮 ¥0.12`。

安装：Plugins → Discover，添加索引源 `https://cdn.jsdelivr.net/gh/winrey/dsh-api-spend@main/index.json`，安装后刷新；也可以 Plugins → Add plugin 直接选本目录。

价目按「供应商/模型」分开配置，在**设置 → 模型**里改（弹窗里也有一份精简版）。
默认值：DeepSeek 官方（人民币、美元两套官方价）、Anthropic 与 OpenAI（官方美元
标准价，人民币按 7.2 参考汇率折算，请按实际账单修改）。高峰时段为 UTC 周一至周五
01:00–04:00、06:00–10:00，其余时段按「空闲倍率」（默认 0.5）折算。其他供应商
（Bedrock、Vertex、Kimi、自定义路由等）在设置里用「供应商 + 模型」自行添加。设置保存在
浏览器 `localStorage` 的 `dsh.api-spend.settings.v2` 下。

这是**估算**：按上报 token 数乘刊例价计算，不含余额、不含单独计费的产品、
不知道折扣，最终以平台账单为准；法定节假日未单独建模（节假日工作日按高峰价计）。
未在价目表里的模型会计 token 但不计费，弹窗里会标为「未定价模型」。

## License

MIT — see [LICENSE](LICENSE).
