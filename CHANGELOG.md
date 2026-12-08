# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.11.0] - 2026-12-08

### Added

- **Per-question cost on the question itself**: on hosts that expose the
  `conversation.chat.user-actions` seat, the user message's action row shows
  `本轮 ¥0.12` (growing live, final after the turn ends). The Host projection
  records which turn each user message started (state version 6).
- The registration is optional: hosts without that seat keep every other
  surface and log nothing.

## [1.10.1] - 2026-12-08

### Fixed

- Price defaults now cover the signed-in account provider (`deepseek-account`)
  as well as the API-key provider (`deepseek-official`). Sessions started from a
  DeepSeek account login were priced at zero, which hid every per-round figure
  because those parts render only when a price matches.
- The composer pill's tooltip names any unpriced models instead of only showing
  a zero total.

## [1.10.0] - 2026-12-08

### Added

- **Session spend chip in the conversation header**: visible from every view,
  including Trajectory; clicking it opens the API spend panel in the right
  sidebar.
- **Live round line above the composer**: while a round runs, `本轮 ¥0.12`
  appears next to the running status; it disappears when the round settles.

## [1.9.0] - 2026-12-07

### Added

- A live **本轮 ¥0.12** pill in the composer statistics row while a round is
  running; it disappears when the round settles, leaving the final figure at the
  turn tail. The host's *深度求索中* status line is a fixed component with no
  extension seat, so the live figure sits beside it rather than inside it.

## [1.8.0] - 2026-12-07

### Added

- **Per-question estimate in the transcript**: the turn tail shows `本轮 ¥0.12 ·
  2m14s` — live while the answer is still being written (it grows with every
  model call) and final once the turn ends.

### Changed

- Prices are edited **inside each provider card** on Settings → Models, next to
  that provider's models, instead of one shared table below. The Models page
  block now only carries the currency, the off-peak factor, and the reset.

## [1.6.0] - 2026-12-07

### Added

- The round hint also reports the round's running time (the sum of its
  `step/start`…`step/end` spans), e.g. `#2 · ¥0.03 · 8.0s · 2 requests`.
- The Spend view header shows the session's total running time beside the
  request count.

## [1.5.0] - 2026-12-07

### Changed

- The chart now answers the hover directly: moving over a round's slice dims the
  other rounds, draws a crosshair at the pointer, and floats a hint with the
  round number, its cost, its request count, and its question. The static round
  list under the chart is gone.

## [1.4.1] - 2026-12-07

### Fixed

- Steps recorded before the provider field existed (or by a Host build without
  it) fall back to a model-name match in the price table, so a session is not
  suddenly priced at zero.

## [1.4.0] - 2026-12-07

### Added

- **Spend view** (`花费`) beside Chat and Trajectory: one row per model call with
  time, round·step, provider/model, cache-hit, cache-miss, output tokens, and
  the request's cost.
- **Hover card lists rounds**: each question-and-answer round shows its prompt
  (truncated, full text on hover), its request count, and its cost. The Host
  projection records the human prompt per turn.

## [1.3.0] - 2026-12-07

### Added

- **Price table keyed by provider and model** (`provider/model`), so routes with
  the same model name but different vendors price independently.
- **Prices on the Models settings page** (`Settings → Models`): a grouped price
  editor with a provider/model add row. The composer dialog keeps a compact copy
  for convenience.
- **Published defaults for common vendors**: DeepSeek official (CNY and USD),
  Anthropic and OpenAI (USD list prices; CNY shown as a reference conversion at
  7.2).
- **Turn separators on the chart**: vertical lines mark each question-and-answer
  round, and the default view is the active-time chart.

### Changed

- Storage key moves to `dsh.api-spend.settings.v2`; version-1 settings migrate by
  prefixing model keys with `deepseek-official/`.
- Price groups collapse per provider in the editor.

## [1.2.0] - 2026-12-07

### Changed

- The chart's time axis is now the agent's **active running time**: each step
  spans `step/start`…`step/end`, so idle gaps while the user is away no longer
  stretch the curve. The toggle is labelled *Active time* / 按运行时间, with a
  tooltip explaining the span.
- The Host projection records each step's start and end and bumps its state
  version to 3 (older checkpoints refold).

### Fixed

- The hover card and the details dialog use the menu surface with its backdrop
  blur and elevation stroke, so the page behind no longer reads through them.

## [1.1.1] - 2026-12-07

### Fixed

- The composer pill inherited the dock's default type size, so its amount read
  larger than the neighbouring token and context read-outs. It now uses the same
  secondary-minus-one size and line height as those pills.
- The per-message estimate uses the message action strip's size and line height.

## [1.1.0] - 2026-12-07

### Added

- Currency switch between CNY (`¥`) and USD (`$`), each with its own editable
  price table and DeepSeek list-price defaults.
- Price editor in the details dialog: per-model cache-hit, cache-miss, and output
  rates, an off-peak factor, and **Restore defaults**; settings persist in
  `localStorage`.
- Hover chart on the composer pill showing the cumulative estimate, switchable
  between the step dimension and the wall-clock time dimension.
- Per-message estimate (`≈¥0.0050`) in the assistant message action strip.
- Right-sidebar panel (`+` guide → *API spend*) with the total, curve,
  breakdown, and prices.
- Host projection now publishes one step per model call (`steps`), including
  each step's `messageId`, and stays out of session-summary checkpoints.

### Changed

- Package renamed from `@local/api-spend` to `dsh-api-spend`.
- The projection publishes tokens only; the client owns currency and pricing.
- Pill and dialog redesigned: coin glyph, cleaner typography, grouped settings.

## [1.0.0] - 2026-12-07

### Added

- First local build: a `apiSpend` session projection pricing provider-reported
  token usage with DeepSeek's peak/off-peak list rates, and a composer pill with
  a per-model breakdown dialog.
