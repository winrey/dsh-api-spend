# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
