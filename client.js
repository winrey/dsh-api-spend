// SPDX-License-Identifier: MIT
/**
 * API spend — client half.
 *
 * Reads the Host `apiSpend` projection (provider-reported tokens per model
 * call), prices it with a user-editable table, and shows it in four places:
 * the composer pill, a hover chart, a details dialog, and a right-sidebar
 * panel. Every assistant message also carries its own estimate.
 */

window.__ModuleLoader__.load({
  id: 'dsh-api-spend',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef } = React

    const NS = 'dsh-api-spend'
    const VERSION = '1.11.0'
    const STORAGE_KEY = 'dsh.api-spend.settings.v2'
    const LEGACY_KEY = 'dsh.api-spend.settings.v1'

    // Published list prices per 1M tokens. DeepSeek carries its official USD and
    // CNY tables; third-party vendors carry their official USD list prices, and
    // the CNY column is a reference conversion meant to be edited.
    const CNY_PER_USD = 7.2
    const r4 = value => Math.round(value * 10000) / 10000

    // DeepSeek exposes two provider ids: `deepseek-official` for API-key routes
    // and `deepseek-account` for a signed-in DeepSeek account. Both bill at the
    // same list prices.
    const DEEPSEEK_USD = {
      'deepseek-official/deepseek-flash': { hit: 0.006, miss: 0.3, out: 1.2 },
      'deepseek-official/deepseek-v4-pro': { hit: 0.044, miss: 1.32, out: 3.96 },
      'deepseek-account/deepseek-flash': { hit: 0.006, miss: 0.3, out: 1.2 },
      'deepseek-account/deepseek-v4-pro': { hit: 0.044, miss: 1.32, out: 3.96 },
    }
    const DEEPSEEK_CNY = {
      'deepseek-official/deepseek-flash': { hit: 0.04, miss: 2, out: 8 },
      'deepseek-official/deepseek-v4-pro': { hit: 0.3, miss: 9, out: 27 },
      'deepseek-account/deepseek-flash': { hit: 0.04, miss: 2, out: 8 },
      'deepseek-account/deepseek-v4-pro': { hit: 0.3, miss: 9, out: 27 },
    }
    // Anthropic and OpenAI standard (short-context) list prices, USD.
    const REFERENCE_USD = {
      'anthropic/claude-sonnet-5-5': { hit: 0.1, miss: 2, out: 10 },
      'anthropic/claude-opus-5-5': { hit: 0.2, miss: 4, out: 20 },
      'anthropic/claude-haiku-5-5': { hit: 0.01, miss: 0.1, out: 0.5 },
      'anthropic/claude-fable-5-2': { hit: 0.2, miss: 8, out: 40 },
      'openai/gpt-6.2-sol': { hit: 0.1, miss: 2, out: 10 },
      'openai/gpt-6.2-astra': { hit: 0.4, miss: 8, out: 40 },
      'openai/gpt-6.1-sol': { hit: 0.1, miss: 2, out: 10 },
      'openai/gpt-6-luna': { hit: 0.01, miss: 0.1, out: 0.5 },
      'openai/gpt-5.4': { hit: 0.25, miss: 2.5, out: 15 },
      'openai/gpt-5.2': { hit: 0.175, miss: 1.75, out: 14 },
      'openai/gpt-5': { hit: 0.125, miss: 1.25, out: 10 },
    }

    const DEFAULT_USD = { ...DEEPSEEK_USD, ...REFERENCE_USD }
    const DEFAULT_CNY = (() => {
      const table = { ...DEEPSEEK_CNY }
      for (const [key, price] of Object.entries(REFERENCE_USD)) {
        table[key] = {
          hit: r4(price.hit * CNY_PER_USD),
          miss: r4(price.miss * CNY_PER_USD),
          out: r4(price.out * CNY_PER_USD),
        }
      }
      return table
    })()

    const DICT = {
      en: {
        pill: 'API spend',
        pillHint: 'API spend (estimate) — hover for the curve, click for details',
        title: 'API spend',
        subtitle: 'This session · estimate',
        requests: 'requests',
        chartByStep: 'By step',
        chartByTime: 'Active time',
        chartByTimeHint: 'Cumulative running time; vertical lines separate question-and-answer rounds, idle gaps are excluded.',
        chartEmpty: 'No model calls yet',
        chartCaption: 'Cumulative estimate',
        cacheHit: 'Cache hit',
        cacheMiss: 'Cache miss',
        output: 'Output',
        unpriced: 'No price for',
        settings: 'Prices',
        pricesTitle: 'API spend prices',
        cardPricesTitle: 'Prices',
        cardNoPrices: 'No prices yet — add the models you use.',
        thisRound: 'This round',
        turnCostHint: 'Estimated API cost of this question so far',
        pricesNote: 'Prices live in each provider card above; set the currency and the off-peak factor here. Defaults are published list prices (third-party USD, CNY converted at 7.2) — adjust them to your bill.',
        addProvider: 'Provider',
        addModel: 'Model',
        add: 'Add',
        settingsNote: 'List price per 1M tokens, peak hours. Off-peak is multiplied by the off-peak factor.',
        currency: 'Currency',
        offPeakFactor: 'Off-peak factor',
        reset: 'Restore defaults',
        openSidebar: 'Show in right sidebar',
        close: 'Close',
        sidebarTitle: 'API spend',
        guideTitle: 'API spend',
        guideDescription: 'Estimated cost of this session, by step over time.',
        messageCostHint: 'Estimated API cost of this message',
        viewTitle: 'Spend',
        colTime: 'Time',
        colRound: 'Round',
        colModel: 'Model',
        colCost: 'Cost',
        ledgerEmpty: 'No model calls yet',
        ledgerTruncated: 'Showing the latest 500 requests',
        note: 'Estimate: provider-reported tokens × your price table, peak and off-peak by request time. The Platform bill is authoritative.',
        unavailable: 'The session projection is unavailable in this panel.',
      },
      zh: {
        pill: 'API 花销',
        pillHint: 'API 花销（估算）— 悬停看曲线，点击看明细',
        title: 'API 花销',
        subtitle: '当前会话 · 估算',
        requests: '次请求',
        chartByStep: '按步',
        chartByTime: '按运行时间',
        chartByTimeHint: '按有效运行时间累计；竖线分隔每一轮问答，等待你的空闲时间不计入。',
        chartEmpty: '还没有模型调用',
        chartCaption: '累计估算',
        cacheHit: '缓存命中',
        cacheMiss: '未命中缓存',
        output: '输出',
        unpriced: '未定价模型',
        settings: '价目',
        pricesTitle: 'API 花销价目',
        cardPricesTitle: '价目',
        cardNoPrices: '还没有价目，添加你用的模型。',
        thisRound: '本轮',
        turnCostHint: '这个问题到目前为止的 API 花费估算',
        pricesNote: '价目在上方每个供应商卡片里改；这里设置货币与空闲倍率。默认值是官方刊例价（第三方为美元原价，人民币按 7.2 折算），请按实际账单修改。',
        addProvider: '供应商',
        addModel: '模型',
        add: '添加',
        settingsNote: '每百万 tokens 的高峰价；空闲时段按空闲倍率折算。',
        currency: '货币',
        offPeakFactor: '空闲倍率',
        reset: '恢复默认',
        openSidebar: '在右侧面板显示',
        close: '关闭',
        sidebarTitle: 'API 花销',
        guideTitle: 'API 花销',
        guideDescription: '本会话的花费估算，按步或按时间累计。',
        messageCostHint: '这条回复的 API 花费估算',
        viewTitle: '花费',
        colTime: '时间',
        colRound: '轮·步',
        colModel: '模型',
        colCost: '金额',
        ledgerEmpty: '还没有模型调用',
        ledgerTruncated: '只显示最近 500 次请求',
        note: '估算方式：服务端上报的 token 数 × 你设置的价目，按请求时间区分峰谷。最终以平台账单为准。',
        unavailable: '此面板读不到会话投影。',
      },
    }

    const CSS = `
.dsh-api-spend-anchor{display:inline-flex;align-items:center;min-width:0;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}
.dsh-api-spend-pill{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;max-width:100%;padding:1px 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#6b7280);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;cursor:pointer}
@media (hover:hover){.dsh-api-spend-pill:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-secondary,#4b5563)}}
.dsh-api-spend-pill svg{width:14px;height:14px;flex:none;opacity:.85}
.dsh-api-spend-amount{font-variant-numeric:tabular-nums}
.dsh-api-spend-pop{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:min(340px,calc(100vw - 24px));padding:12px;border:0;border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));backdrop-filter:var(--dsw-menu-backdrop-filter,none);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent,0 8px 32px rgba(0,0,0,.18));color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:12px;line-height:18px}
.dsh-api-spend-pop::backdrop{background:transparent}
.dsh-api-spend-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.dsh-api-spend-title{margin:0;color:var(--dsw-alias-label-primary,#111);font-size:13px;font-weight:500;line-height:20px}
.dsh-api-spend-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px;line-height:16px}
.dsh-api-spend-total{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#111);font-size:20px;font-weight:600;line-height:24px;white-space:nowrap}
.dsh-api-spend-close{border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#6b7280);font:inherit;border-radius:var(--dsw-radius-sm,6px);cursor:pointer;padding:2px 6px;margin:-2px -6px 0 0}
.dsh-api-spend-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-secondary,#4b5563)}
.dsh-api-spend-rule{border-top:.5px solid var(--dsw-alias-border-l2,#e5e7eb);margin:12px 0}
.dsh-api-spend-toggle{display:inline-flex;padding:1px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-1,rgba(0,0,0,.04))}
.dsh-api-spend-toggle button{border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#6b7280);font:inherit;font-size:11px;line-height:18px;padding:1px 8px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer}
.dsh-api-spend-toggle button[aria-pressed='true']{background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-label-primary,#111);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.dsh-api-spend-chart{display:block;width:100%;height:auto;margin:8px 0 2px;overflow:visible}
.dsh-api-spend-caption{display:flex;justify-content:space-between;gap:12px;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px;line-height:16px}
.dsh-api-spend-table{display:flex;flex-direction:column;gap:8px}
.dsh-api-spend-model{display:flex;flex-direction:column;gap:2px}
.dsh-api-spend-modelhead{display:flex;justify-content:space-between;align-items:baseline;gap:12px;color:var(--dsw-alias-label-primary,#111)}
.dsh-api-spend-modelname{font-family:var(--dsw-font-family-monospace,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;overflow-wrap:anywhere}
.dsh-api-spend-modelcost{font-variant-numeric:tabular-nums;white-space:nowrap}
.dsh-api-spend-row{display:grid;grid-template-columns:minmax(72px,auto) minmax(0,1fr) minmax(64px,auto);gap:0 12px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.dsh-api-spend-num{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.dsh-api-spend-field{display:grid;grid-template-columns:minmax(96px,auto) repeat(3,minmax(0,1fr));gap:6px 8px;align-items:center}
.dsh-api-spend-label{color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px}
.dsh-api-spend-input{box-sizing:border-box;width:100%;height:24px;padding:0 6px;border:.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#111);font:inherit;font-size:12px;font-variant-numeric:tabular-nums;text-align:right}
.dsh-api-spend-input:focus{outline:none;border-color:var(--dsw-alias-border-selected,#4d6bfe)}
.dsh-api-spend-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.dsh-api-spend-button{border:.5px solid var(--dsw-alias-border-l2,#e5e7eb);background:transparent;color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:11px;line-height:18px;padding:2px 8px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer}
.dsh-api-spend-button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#111)}
.dsh-api-spend-note{margin:12px 0 0;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2,#e5e7eb);color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px;line-height:16px}
.dsh-api-spend-warn{margin:8px 0 0;color:var(--dsw-alias-label-warning,#b45309);font-size:11px;line-height:16px}
.dsh-api-spend-version{margin:6px 0 0;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:10px;line-height:14px}
.dsh-api-spend-dialog{margin:auto;width:min(520px,calc(100vw - 24px));max-height:min(84vh,760px);overflow:auto;box-sizing:border-box;padding:16px;border:0;border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));backdrop-filter:var(--dsw-menu-backdrop-filter,none);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary,#4b5563);box-shadow:var(--dsw-elevation-prominent,0 8px 32px rgba(0,0,0,.18));font:inherit;font-size:12px;line-height:18px}
.dsh-api-spend-dialog::backdrop{background:rgba(0,0,0,.28)}
.dsh-api-spend-cost{display:inline-flex;align-items:center;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(24px + var(--dsh-content-font-delta,0px));white-space:nowrap}
.dsh-api-spend-group{border:.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-sm,6px);padding:4px 10px}
.dsh-api-spend-summary{cursor:pointer;color:var(--dsw-alias-label-primary,#111);font-size:12px;line-height:22px;font-family:var(--dsw-font-family-monospace,ui-monospace,SFMono-Regular,Menlo,monospace)}
.dsh-api-spend-group .dsh-api-spend-field{padding:2px 0}
.dsh-api-spend-text{box-sizing:border-box;min-width:0;flex:1;height:24px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#111);font:inherit;font-size:12px}
.dsh-api-spend-text:focus{outline:none;border-color:var(--dsw-alias-border-selected,#4d6bfe)}
.dsh-api-spend-runningline{display:flex;align-items:baseline;gap:8px;padding:2px 6px;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:18px;font-variant-numeric:tabular-nums}
.dsh-api-spend-runningline .dsh-api-spend-amount{color:var(--dsw-alias-label-secondary,#4b5563)}
.dsh-api-spend-header{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#6b7280);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer}
.dsh-api-spend-header:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-secondary,#4b5563)}
.dsh-api-spend-header svg{width:14px;height:14px;flex:none;opacity:.85}
.dsh-api-spend-turnpill{display:inline-flex;align-items:center;gap:6px;padding:1px 8px;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-tertiary,#6b7280);font:inherit;font-variant-numeric:tabular-nums;white-space:nowrap}
.dsh-api-spend-turncost{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(24px + var(--dsh-content-font-delta,0px));font-variant-numeric:tabular-nums;white-space:nowrap}
.dsh-api-spend-card{display:flex;flex-direction:column;gap:4px;margin-top:10px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2,#e5e7eb)}
.dsh-api-spend-cardhead{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:2px}
.dsh-api-spend-models{display:flex;flex-direction:column;gap:8px;margin-top:20px;padding-top:16px;border-top:.5px solid var(--dsw-alias-border-l2,#e5e7eb)}
.dsh-api-spend-chartwrap{position:relative}
.dsh-api-spend-charttip{position:absolute;bottom:calc(100% + 6px);transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:236px;padding:6px 8px;border:.5px solid var(--dsw-alias-border-l1,#d9dde3);border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));box-shadow:var(--dsw-elevation-prominent,0 4px 16px rgba(0,0,0,.12));color:var(--dsw-alias-label-secondary,#4b5563);font-size:11px;line-height:15px;pointer-events:none;z-index:2}
.dsh-api-spend-charttiphead{color:var(--dsw-alias-label-primary,#111);font-variant-numeric:tabular-nums;white-space:nowrap;margin-bottom:2px}
.dsh-api-spend-charttipprompt{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:normal;overflow-wrap:anywhere;color:var(--dsw-alias-label-tertiary,#6b7280)}
.dsh-api-spend-ledger{display:flex;flex-direction:column;gap:2px;height:100%;box-sizing:border-box;padding:12px 16px;overflow:auto;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#4b5563);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2)}
.dsh-api-spend-ledgerhead{display:flex;align-items:baseline;gap:12px;margin-bottom:8px}
.dsh-api-spend-ledgerhead .dsh-api-spend-title{flex:1;min-width:0}
.dsh-api-spend-ledgerrow{display:grid;grid-template-columns:64px 60px minmax(120px,1fr) 72px 72px 64px 76px;gap:12px;align-items:baseline;padding:3px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,#e5e7eb)}
.dsh-api-spend-ledgerheadrow{border-bottom:.5px solid var(--dsw-alias-border-l3,#d1d5db);color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px;position:sticky;top:0;background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-api-spend-ledgerrow .dsh-api-spend-modelname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-api-spend-ledgertime,.dsh-api-spend-ledgerround{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#6b7280);white-space:nowrap}
.dsh-api-spend-panel{display:flex;flex-direction:column;gap:12px;padding:12px;height:100%;box-sizing:border-box;overflow:auto;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#4b5563)}
`

    const clone = (value) => JSON.parse(JSON.stringify(value))

    /** Default settings for one currency. */
    function defaultTable(currency) {
      return currency === 'CNY' ? clone(DEFAULT_CNY) : clone(DEFAULT_USD)
    }

    function freshSettings(currency = 'CNY') {
      return {
        v: 2,
        currency,
        offPeakFactor: 0.5,
        tables: { USD: defaultTable('USD'), CNY: defaultTable('CNY') },
      }
    }

    /** Repair a persisted settings object; anything malformed falls back to defaults. */
    function normalizeSettings(raw) {
      const base = freshSettings()
      if (raw === null || typeof raw !== 'object') return base
      const currency = raw.currency === 'USD' || raw.currency === 'CNY' ? raw.currency : base.currency
      const factor = Number(raw.offPeakFactor)
      const tables = { USD: defaultTable('USD'), CNY: defaultTable('CNY') }
      if (raw.tables !== null && typeof raw.tables === 'object') {
        for (const key of ['USD', 'CNY']) {
          const table = raw.tables[key]
          if (table === null || typeof table !== 'object') continue
          for (const [model, price] of Object.entries(table)) {
            if (price === null || typeof price !== 'object') continue
            const hit = Number(price.hit)
            const miss = Number(price.miss)
            const out = Number(price.out)
            if (![hit, miss, out].every(Number.isFinite) || [hit, miss, out].some(value => value < 0)) continue
            tables[key][model] = { hit, miss, out }
          }
        }
      }
      return {
        v: 2,
        currency,
        offPeakFactor: Number.isFinite(factor) && factor >= 0 && factor <= 1 ? factor : base.offPeakFactor,
        tables,
      }
    }

    /** Rename v1 model-only price keys to provider/model keys. */
    function migrateLegacy(raw) {
      if (raw === null || typeof raw !== 'object') return undefined
      const tables = { USD: {}, CNY: {} }
      for (const currency of ['USD', 'CNY']) {
        const table = raw.tables !== null && typeof raw.tables === 'object' ? raw.tables[currency] : undefined
        if (table === null || typeof table !== 'object') continue
        for (const [key, price] of Object.entries(table)) {
          tables[currency][key.includes('/') ? key : `deepseek-official/${key}`] = price
        }
      }
      return { v: 2, currency: raw.currency, offPeakFactor: raw.offPeakFactor, tables }
    }

    function readSettings() {
      try {
        const text = window.localStorage.getItem(STORAGE_KEY)
        if (text !== null) return normalizeSettings(JSON.parse(text))
        const legacy = window.localStorage.getItem(LEGACY_KEY)
        if (legacy !== null) {
          const migrated = normalizeSettings(migrateLegacy(JSON.parse(legacy)))
          persistSettings(migrated)
          return migrated
        }
        return freshSettings()
      } catch {
        return freshSettings()
      }
    }

    function persistSettings(settings) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
      } catch {
        // A blocked storage write leaves the in-memory settings in force.
      }
    }

    let settings = readSettings()
    const settingsListeners = new Set()

    function updateSettings(mutate) {
      settings = normalizeSettings(mutate(settings))
      persistSettings(settings)
      for (const listener of settingsListeners) listener()
    }

    function useSettings() {
      const [, bump] = useState(0)
      useEffect(() => {
        const listener = () => bump(value => value + 1)
        settingsListeners.add(listener)
        return () => { settingsListeners.delete(listener) }
      }, [])
      return settings
    }

    const symbolOf = currency => (currency === 'CNY' ? '¥' : '$')

    /** Compact money for the pill: never claims more precision than cents. */
    function money(value, currency) {
      const symbol = symbolOf(currency)
      if (!(value > 0)) return `${symbol}0.00`
      if (value < 0.01) return `<${symbol}0.01`
      if (value < 1) return `${symbol}${value.toFixed(3)}`
      return `${symbol}${value.toFixed(2)}`
    }

    /** Money for one detail line. */
    function exactMoney(value, currency) {
      const symbol = symbolOf(currency)
      if (!(value > 0)) return `${symbol}0.00`
      if (value < 0.0001) return `<${symbol}0.0001`
      if (value < 1) return `${symbol}${value.toFixed(4)}`
      return `${symbol}${value.toFixed(2)}`
    }

    /** Money for a per-message label: small amounts keep four decimals. */
    function preciseMoney(value, currency) {
      const symbol = symbolOf(currency)
      if (!(value > 0)) return `${symbol}0.00`
      if (value < 0.0001) return `<${symbol}0.0001`
      if (value < 1) return `${symbol}${value.toFixed(4)}`
      return `${symbol}${value.toFixed(2)}`
    }

    /** Compact duration: 850ms, 12.3s, 2m42s. */
    function durationText(ms) {
      if (!(ms > 0)) return '0s'
      if (ms < 1000) return `${Math.round(ms)}ms`
      const seconds = ms / 1000
      if (seconds < 60) return `${seconds.toFixed(1)}s`
      const whole = Math.round(seconds)
      return `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}s`
    }

    /** Grouped token count. */
    function tokensText(value) {
      return typeof value === 'number' && Number.isFinite(value)
        ? Math.round(value).toLocaleString('en-US')
        : '0'
    }

    const EMPTY_STEP = { hit: 0, miss: 0, out: 0, write: 0 }

    /** Cost of one model call under one price table. */
    /** The price-table key of one step: provider/model. */
    function priceKeyOf(step) {
      const provider = typeof step.provider === 'string' && step.provider !== '' ? step.provider : 'unknown'
      return `${provider}/${step.model}`
    }

    /** Price for a step: the exact provider/model entry, else a legacy model-only match. */
    function resolvePrice(step, table) {
      const direct = table[priceKeyOf(step)]
      if (direct !== undefined) return direct
      if (step.provider === undefined || step.provider === 'unknown' || step.provider === null) {
        const suffix = `/${step.model}`
        for (const [key, price] of Object.entries(table)) {
          if (key.endsWith(suffix)) return price
        }
      }
      return undefined
    }

    function stepCost(step, table, offPeakFactor) {
      const price = resolvePrice(step, table)
      if (price === undefined) return null
      const factor = step.tier === 'peak' ? 1 : offPeakFactor
      return ((step.hit ?? 0) / 1e6) * price.hit * factor
        + (((step.miss ?? 0) + (step.write ?? 0)) / 1e6) * price.miss * factor
        + ((step.out ?? 0) / 1e6) * price.out * factor
    }

    /**
     * Price a projection view: per-model rows, per-step costs, and the total.
     * Unpriced models keep their tokens but contribute zero cost.
     */
    function priceView(view, current) {
      const table = current.tables[current.currency] ?? {}
      const rows = new Map()
      const steps = []
      let total = 0
      for (const step of Array.isArray(view?.steps) ? view.steps : []) {
        const key = priceKeyOf(step)
        const cost = stepCost(step, table, current.offPeakFactor)
        const row = rows.get(key) ?? {
          key,
          provider: step.provider ?? 'unknown',
          model: step.model,
          priced: resolvePrice(step, table) !== undefined,
          cost: 0,
          hit: { tokens: 0, cost: 0 },
          miss: { tokens: 0, cost: 0 },
          out: { tokens: 0, cost: 0 },
        }
        const hit = step.hit ?? 0
        const miss = (step.miss ?? 0) + (step.write ?? 0)
        const out = step.out ?? 0
        const price = resolvePrice(step, table)
        const factor = step.tier === 'peak' ? 1 : current.offPeakFactor
        row.hit.tokens += hit
        row.miss.tokens += miss
        row.out.tokens += out
        if (price !== undefined) {
          row.hit.cost += (hit / 1e6) * price.hit * factor
          row.miss.cost += (miss / 1e6) * price.miss * factor
          row.out.cost += (out / 1e6) * price.out * factor
        }
        row.cost += cost ?? 0
        rows.set(key, row)
        if (cost !== null) total += cost
        steps.push({
          turn: step.turn ?? 0,
          step: step.step ?? 0,
          time: step.time ?? 0,
          start: step.start,
          end: step.end,
          provider: step.provider ?? 'unknown',
          model: step.model,
          hit,
          miss,
          out,
          cost: cost ?? 0,
        })
      }
      const turns = []
      let activeMs = 0
      for (const step of steps) {
        const start = typeof step.start === 'number' && step.start > 0 ? step.start : step.time
        const finish = typeof step.end === 'number' && step.end > start ? step.end : step.time
        const span = Math.max(0, finish - start)
        activeMs += span
        let row = turns[turns.length - 1]
        if (row === undefined || row.turn !== step.turn) {
          row = { turn: step.turn, cost: 0, calls: 0, prompt: '', prompts: 0, ms: 0 }
          turns.push(row)
        }
        row.cost += step.cost
        row.calls += 1
        row.ms += span
      }
      const prompts = view !== null && typeof view === 'object' && view.prompts !== null && typeof view.prompts === 'object'
        ? view.prompts
        : {}
      for (const row of turns) {
        const prompt = prompts[row.turn]
        row.prompt = prompt !== null && typeof prompt === 'object' && typeof prompt.text === 'string' ? prompt.text : ''
        row.prompts = prompt !== null && typeof prompt === 'object' ? prompt.count ?? 1 : 1
      }
      return {
        total,
        steps,
        turns,
        activeMs,
        models: [...rows.values()].sort((left, right) => right.cost - left.cost),
        unpriced: [...rows.values()].filter(row => !row.priced).map(row => row.key),
      }
    }

    /** The message a spend step belongs to, or undefined. */
    function stepOfMessage(view, messageId) {
      if (messageId === undefined || messageId === null) return undefined
      const steps = Array.isArray(view?.steps) ? view.steps : []
      for (let index = steps.length - 1; index >= 0; index -= 1) {
        if (steps[index].messageId === messageId) return steps[index]
      }
      return undefined
    }

    /**
     * Translation seat. The framework `t` wins when the slot supplies one; the
     * local dictionary keeps the widget readable if that seat is absent.
     */
    function translator(seat) {
      const tag = (typeof document !== 'undefined' && document.documentElement.lang)
        || (typeof navigator !== 'undefined' && navigator.language)
        || 'en'
      const dict = tag.toLowerCase().startsWith('zh') ? DICT.zh : DICT.en
      return (key) => {
        if (typeof seat === 'function') {
          try {
            const value = seat(key)
            if (typeof value === 'string' && value !== key) return value
          } catch {
            // A missing namespace must not blank the widget.
          }
        }
        return dict[key] !== undefined ? dict[key] : key
      }
    }

    function CoinIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true },
        h('rect', {
          x: 1.75, y: 4.25, width: 12.5, height: 8.5, rx: 2,
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.3,
        }),
        h('circle', { cx: 10.9, cy: 8.5, r: 1.15, fill: 'currentColor' }),
      )
    }

    /** Cumulative-cost curve, by step index or by wall-clock time. */
    function SpendChart({ steps, dimension, currency, labels, turns }) {
      const width = 320
      const height = 84
      const pad = 6
      const [hover, setHover] = useState(null)
      if (steps.length === 0) return h('p', { className: 'dsh-api-spend-caption' }, labels.empty)

      let total = 0
      const points = steps.map((step, index) => {
        total += step.cost
        return { index, time: step.time, total }
      })
      const max = total > 0 ? total : 1
      // The time axis counts only the agent's running time: each step spans
      // step/start..step/end, so an idle gap between turns adds no width.
      const activeAt = []
      let active = 0
      for (const step of steps) {
        const start = typeof step.start === 'number' && step.start > 0 ? step.start : step.time
        const settle = typeof step.time === 'number' ? step.time : start
        activeAt.push(active + Math.max(0, settle - start))
        const finish = typeof step.end === 'number' && step.end > start ? step.end : settle
        active += Math.max(0, finish - start)
      }
      const activeSpan = activeAt.length > 0 ? activeAt[activeAt.length - 1] : 0
      const indexRatio = point => (steps.length > 1 ? point.index / (steps.length - 1) : 1)
      const position = (point) => {
        const ratio = dimension === 'time'
          ? (activeSpan > 0 ? activeAt[point.index] / activeSpan : indexRatio(point))
          : indexRatio(point)
        return [
          pad + (width - pad * 2) * ratio,
          height - pad - (height - pad * 2) * (point.total / max),
        ]
      }
      const coords = points.map(position)

      // Each question-and-answer round owns one horizontal slice of the plot;
      // hovering that slice reads its question.
      const info = new Map((Array.isArray(turns) ? turns : []).map(row => [row.turn, row]))
      const bands = []
      for (let index = 0; index < steps.length; index += 1) {
        let band = bands[bands.length - 1]
        if (band === undefined || band.turn !== steps[index].turn) {
          if (band !== undefined) band.endX = coords[index][0]
          const meta = info.get(steps[index].turn)
          band = {
            turn: steps[index].turn,
            startX: coords[index][0],
            endX: width - pad,
            cost: meta !== undefined && typeof meta.cost === 'number' ? meta.cost : 0,
            ms: meta !== undefined && typeof meta.ms === 'number' ? meta.ms : 0,
            prompt: meta !== undefined && typeof meta.prompt === 'string' ? meta.prompt : '',
            prompts: meta !== undefined && typeof meta.prompts === 'number' ? meta.prompts : 1,
          }
          bands.push(band)
        }
      }

      const dividers = []
      if (dimension === 'time') {
        for (let index = 1; index < steps.length; index += 1) {
          if (steps[index].turn !== steps[index - 1].turn) dividers.push(coords[index][0])
        }
      }

      const line = coords.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')
      const area = `M ${pad.toFixed(1)} ${(height - pad).toFixed(1)} L ${line} L ${(width - pad).toFixed(1)} ${(height - pad).toFixed(1)} Z`
      const last = coords[coords.length - 1]
      const hoverBand = hover === null ? null : hover.band
      const pointerX = hover === null ? 0 : hover.x
      const pointerY = (() => {
        if (hover === null) return height - pad
        let best = coords[0]
        for (const coord of coords) {
          if (Math.abs(coord[0] - pointerX) < Math.abs(best[0] - pointerX)) best = coord
        }
        return best[1]
      })()

      const onPointerMove = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (rect.width <= 0) return
        const x = Math.min(width - pad, Math.max(pad, ((event.clientX - rect.left) / rect.width) * width))
        const band = bands.find(candidate => x >= candidate.startX && x <= candidate.endX) ?? bands[bands.length - 1]
        const left = Math.min(Math.max(112, event.clientX - rect.left), Math.max(112, rect.width - 112))
        setHover({ band, x, left })
      }

      return h('div', { className: 'dsh-api-spend-chartwrap' },
        h('svg', {
          className: 'dsh-api-spend-chart',
          viewBox: `0 0 ${width} ${height}`,
          role: 'img',
          'aria-label': `${labels.caption} ${exactMoney(total, currency)}`,
          onPointerMove,
          onPointerLeave: () => setHover(null),
        },
        h('line', {
          x1: pad, y1: height - pad, x2: width - pad, y2: height - pad,
          stroke: 'var(--dsw-alias-border-l2, #e5e7eb)', strokeWidth: 1,
        }),
        ...dividers.map((x, index) => h('line', {
          key: `divider-${index}`,
          x1: x, x2: x, y1: pad, y2: height - pad,
          stroke: 'var(--dsw-alias-border-l2, #e5e7eb)', strokeWidth: 1, opacity: 0.8,
        })),
        hoverBand === null ? null : h('rect', {
          x: hoverBand.startX,
          y: pad,
          width: Math.max(1, hoverBand.endX - hoverBand.startX),
          height: height - pad * 2,
          fill: 'var(--dsw-alias-brand-primary, #4d6bfe)',
          opacity: 0.08,
        }),
        h('path', { d: area, fill: 'var(--dsw-alias-brand-primary, #4d6bfe)', opacity: 0.12 }),
        h('path', {
          d: `M ${line}`, fill: 'none', stroke: 'var(--dsw-alias-brand-primary, #4d6bfe)',
          strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round',
        }),
        hover === null ? null : h('line', {
          x1: pointerX, x2: pointerX, y1: pad, y2: height - pad,
          stroke: 'var(--dsw-alias-label-tertiary, #6b7280)', strokeWidth: 1, strokeDasharray: '2 2',
        }),
        hover === null ? null : h('circle', {
          cx: pointerX, cy: pointerY, r: 2.6,
          fill: 'var(--dsw-alias-brand-primary, #4d6bfe)',
          stroke: 'var(--dsw-specific-menu, #fff)', strokeWidth: 1,
        }),
        h('circle', {
          cx: last[0], cy: last[1], r: 2.4,
          fill: 'var(--dsw-alias-brand-primary, #4d6bfe)',
        }),
        ),
        hoverBand === null ? null : h('div', {
          className: 'dsh-api-spend-charttip',
          style: { left: `${hover.left}px` },
        },
        h('div', { className: 'dsh-api-spend-charttiphead' },
          `#${hoverBand.turn}`,
          ' · ',
          exactMoney(hoverBand.cost, currency),
          ' · ',
          durationText(hoverBand.ms),
          h('span', { className: 'dsh-api-spend-label' }, ` · ${hoverBand.prompts} ${labels.requests}`),
        ),
        h('div', { className: 'dsh-api-spend-charttipprompt' }, hoverBand.prompt === '' ? '—' : hoverBand.prompt),
        ),
        h('div', { className: 'dsh-api-spend-caption' },
          h('span', null, labels.caption),
          h('span', null, exactMoney(total, currency)),
        ),
      )
    }

    /** Per-model token and cost table. */
    function ModelTable({ plan, labels }) {
      const current = useSettings()
      return h('div', { className: 'dsh-api-spend-table' },
        ...plan.models.map(model => h('div', { className: 'dsh-api-spend-model', key: model.key },
          h('div', { className: 'dsh-api-spend-modelhead' },
            h('span', { className: 'dsh-api-spend-modelname' }, model.key),
            h('span', { className: 'dsh-api-spend-modelcost' },
              model.priced ? exactMoney(model.cost, current.currency) : '—'),
          ),
          h('div', { className: 'dsh-api-spend-row' },
            h('span', null, labels.cacheHit),
            h('span', { className: 'dsh-api-spend-num' }, tokensText(model.hit.tokens)),
            h('span', { className: 'dsh-api-spend-num' }, exactMoney(model.hit.cost, current.currency)),
          ),
          h('div', { className: 'dsh-api-spend-row' },
            h('span', null, labels.cacheMiss),
            h('span', { className: 'dsh-api-spend-num' }, tokensText(model.miss.tokens)),
            h('span', { className: 'dsh-api-spend-num' }, exactMoney(model.miss.cost, current.currency)),
          ),
          h('div', { className: 'dsh-api-spend-row' },
            h('span', null, labels.output),
            h('span', { className: 'dsh-api-spend-num' }, tokensText(model.out.tokens)),
            h('span', { className: 'dsh-api-spend-num' }, exactMoney(model.out.cost, current.currency)),
          ),
        )),
      )
    }

    /** One editable price field. */
    function PriceInput({ value, onChange }) {
      const [draft, setDraft] = useState(String(value))
      useEffect(() => {
        if (Number(draft) !== value) setDraft(String(value))
      }, [value])
      return h('input', {
        className: 'dsh-api-spend-input',
        type: 'number',
        min: 0,
        step: 0.001,
        inputMode: 'decimal',
        value: draft,
        onChange: (event) => {
          const raw = event.target.value
          setDraft(raw)
          const parsed = Number(raw)
          if (raw !== '' && Number.isFinite(parsed) && parsed >= 0) onChange(parsed)
        },
        onBlur: () => setDraft(String(value)),
      })
    }

    /** Currency, off-peak factor, and per-model list prices. */
    /** Column head of the price grid. */
    function PriceHead({ labels }) {
      return h('div', { className: 'dsh-api-spend-field' },
        h('span', { className: 'dsh-api-spend-label' }, ''),
        h('span', { className: 'dsh-api-spend-label', style: { textAlign: 'right' } }, labels.cacheHit),
        h('span', { className: 'dsh-api-spend-label', style: { textAlign: 'right' } }, labels.cacheMiss),
        h('span', { className: 'dsh-api-spend-label', style: { textAlign: 'right' } }, labels.output),
      )
    }

    /** Currency, off-peak factor, and per-model list prices grouped by provider. */
    function PriceSettings({ labels, unpriced, allowAdd, globalOnly }) {
      const current = useSettings()
      const table = current.tables[current.currency]
      const [draftProvider, setDraftProvider] = useState('')
      const [draftModel, setDraftModel] = useState('')
      const setCurrency = (currency) => updateSettings(next => ({ ...next, currency }))
      const setFactor = (factor) => updateSettings(next => ({ ...next, offPeakFactor: factor }))
      const addPrice = (key) => updateSettings(next => {
        if (key === '' || key.includes('//')) return next
        const tables = { ...next.tables, [next.currency]: { ...next.tables[next.currency] } }
        if (tables[next.currency][key] === undefined) tables[next.currency][key] = { hit: 0, miss: 0, out: 0 }
        return { ...next, tables }
      })
      const setPrice = (key, field, value) => updateSettings(next => {
        const tables = { ...next.tables, [next.currency]: { ...next.tables[next.currency] } }
        tables[next.currency][key] = { ...tables[next.currency][key], [field]: value }
        return { ...next, tables }
      })

      const groups = []
      for (const key of Object.keys(table)) {
        const slash = key.indexOf('/')
        const provider = slash === -1 ? 'unknown' : key.slice(0, slash)
        const model = slash === -1 ? key : key.slice(slash + 1)
        let group = groups.find(candidate => candidate.provider === provider)
        if (group === undefined) {
          group = { provider, rows: [] }
          groups.push(group)
        }
        group.rows.push({ key, model })
      }
      groups.sort((left, right) => {
        if (left.provider === 'deepseek-official') return -1
        if (right.provider === 'deepseek-official') return 1
        return left.provider.localeCompare(right.provider)
      })

      const headNode = globalOnly === true ? null : h(PriceHead, { labels })
      const groupNodes = globalOnly === true ? [] : groups.map((group, index) => h('details', {
        key: group.provider,
        className: 'dsh-api-spend-group',
        open: index === 0 || group.provider === 'deepseek-official',
      },
      h('summary', { className: 'dsh-api-spend-summary' },
        group.provider,
        h('span', { className: 'dsh-api-spend-label' }, ` · ${group.rows.length}`),
      ),
      ...group.rows.map(row => h('div', { className: 'dsh-api-spend-field', key: row.key },
        h('span', { className: 'dsh-api-spend-modelname' }, row.model),
        h(PriceInput, { value: table[row.key].hit, onChange: value => setPrice(row.key, 'hit', value) }),
        h(PriceInput, { value: table[row.key].miss, onChange: value => setPrice(row.key, 'miss', value) }),
        h(PriceInput, { value: table[row.key].out, onChange: value => setPrice(row.key, 'out', value) }),
      )),
      ))
      const unpricedNodes = globalOnly === true
        ? []
        : (Array.isArray(unpriced) ? unpriced : [])
          .filter(key => table[key] === undefined)
          .map(key => h('button', {
            key,
            type: 'button',
            className: 'dsh-api-spend-button',
            style: { justifySelf: 'start', width: 'auto' },
            onClick: () => addPrice(key),
          }, `+ ${key}`))

      return h('div', { className: 'dsh-api-spend-table' },
        h('div', { className: 'dsh-api-spend-actions' },
          h('div', { className: 'dsh-api-spend-toggle', role: 'group', 'aria-label': labels.currency },
            h('button', {
              type: 'button', 'aria-pressed': current.currency === 'CNY', onClick: () => setCurrency('CNY'),
            }, '¥ CNY'),
            h('button', {
              type: 'button', 'aria-pressed': current.currency === 'USD', onClick: () => setCurrency('USD'),
            }, '$ USD'),
          ),
          h('label', { className: 'dsh-api-spend-label' },
            labels.offPeakFactor, ' ',
            h('span', { style: { display: 'inline-block', width: 64, verticalAlign: 'middle' } },
              h(PriceInput, { value: current.offPeakFactor, onChange: setFactor }),
            ),
          ),
        ),
        headNode,
        ...groupNodes,
        ...unpricedNodes,
        allowAdd === true
          ? h('div', { className: 'dsh-api-spend-actions' },
            h('input', {
              className: 'dsh-api-spend-text',
              placeholder: labels.addProvider,
              'aria-label': labels.addProvider,
              value: draftProvider,
              onChange: event => setDraftProvider(event.target.value),
            }),
            h('input', {
              className: 'dsh-api-spend-text',
              placeholder: labels.addModel,
              'aria-label': labels.addModel,
              value: draftModel,
              onChange: event => setDraftModel(event.target.value),
            }),
            h('button', {
              type: 'button',
              className: 'dsh-api-spend-button',
              onClick: () => {
                const provider = draftProvider.trim()
                const model = draftModel.trim()
                if (provider === '' || model === '') return
                addPrice(`${provider}/${model}`)
                setDraftProvider('')
                setDraftModel('')
              },
            }, labels.add),
          )
          : null,
        h('div', { className: 'dsh-api-spend-actions' },
          h('span', { className: 'dsh-api-spend-label' }, labels.settingsNote),
          h('button', {
            type: 'button',
            className: 'dsh-api-spend-button',
            onClick: () => updateSettings(next => ({
              ...next,
              offPeakFactor: 0.5,
              tables: { ...next.tables, [next.currency]: defaultTable(next.currency) },
            })),
          }, labels.reset),
        ),
      )
    }

    /** Per-provider price editor shown inside a Models-page provider card. */
    function ProviderPrices(props) {
      const current = useSettings()
      const t = translator(props.t)
      const entry = props.provider
      const id = entry !== null && typeof entry === 'object' && typeof entry.provider === 'string'
        ? entry.provider
        : ''
      const [draft, setDraft] = useState('')
      if (id === '') return null
      const table = current.tables[current.currency]
      const prefix = `${id}/`
      const rows = Object.keys(table)
        .filter(key => key.startsWith(prefix))
        .map(key => ({ key, model: key.slice(prefix.length) }))
      const add = () => {
        const model = draft.trim()
        if (model === '') return
        updateSettings(next => {
          const tables = { ...next.tables, [next.currency]: { ...next.tables[next.currency] } }
          const key = `${id}/${model}`
          if (tables[next.currency][key] === undefined) tables[next.currency][key] = { hit: 0, miss: 0, out: 0 }
          return { ...next, tables }
        })
        setDraft('')
      }
      const setPrice = (key, field, value) => updateSettings(next => {
        const tables = { ...next.tables, [next.currency]: { ...next.tables[next.currency] } }
        tables[next.currency][key] = { ...tables[next.currency][key], [field]: value }
        return { ...next, tables }
      })
      return h('div', { className: 'dsh-api-spend-card' },
        h('div', { className: 'dsh-api-spend-cardhead' },
          h('span', { className: 'dsh-api-spend-title' }, t('cardPricesTitle')),
          h('span', { className: 'dsh-api-spend-label' }, current.currency === 'CNY' ? '¥ / 1M' : '$ / 1M'),
        ),
        rows.length === 0
          ? h('p', { className: 'dsh-api-spend-label' }, t('cardNoPrices'))
          : h(React.Fragment, null,
            h(PriceHead, { labels: {
              cacheHit: t('cacheHit'), cacheMiss: t('cacheMiss'), output: t('output'),
            } }),
            ...rows.map(row => h('div', { className: 'dsh-api-spend-field', key: row.key },
              h('span', { className: 'dsh-api-spend-modelname' }, row.model),
              h(PriceInput, { value: table[row.key].hit, onChange: value => setPrice(row.key, 'hit', value) }),
              h(PriceInput, { value: table[row.key].miss, onChange: value => setPrice(row.key, 'miss', value) }),
              h(PriceInput, { value: table[row.key].out, onChange: value => setPrice(row.key, 'out', value) }),
            )),
          ),
        h('div', { className: 'dsh-api-spend-actions' },
          h('input', {
            className: 'dsh-api-spend-text',
            placeholder: t('addModel'),
            'aria-label': t('addModel'),
            value: draft,
            onChange: event => setDraft(event.target.value),
            onKeyDown: event => { if (event.key === 'Enter') add() },
          }),
          h('button', { type: 'button', className: 'dsh-api-spend-button', onClick: add }, t('add')),
        ),
      )
    }

    /** Shared label bundle for the price editor. */
    function priceLabels(t) {
      return {
        currency: t('currency'),
        offPeakFactor: t('offPeakFactor'),
        settingsNote: t('settingsNote'),
        reset: t('reset'),
        cacheHit: t('cacheHit'),
        cacheMiss: t('cacheMiss'),
        output: t('output'),
        addProvider: t('addProvider'),
        addModel: t('addModel'),
        add: t('add'),
      }
    }

    /** The Models settings page block: price table plus provider/model add row. */
    function ModelsPrices(props) {
      const t = translator(props.t)
      return h('section', { className: 'dsh-api-spend-models' },
        h('h3', { className: 'dsh-api-spend-title' }, t('pricesTitle')),
        h('p', { className: 'dsh-api-spend-sub' }, t('pricesNote')),
        h(PriceSettings, { globalOnly: true, labels: priceLabels(t) }),
        h('p', { className: 'dsh-api-spend-version' }, `dsh-api-spend v${VERSION}`),
      )
    }

    /** The composer pill with its hover chart. */
    function SpendPill(props) {
      const current = useSettings()
      const t = translator(props.t)
      const view = typeof props.useProjection === 'function' ? props.useProjection('apiSpend') : undefined
      const [dimension, setDimension] = useState('time')
      const dialog = useRef(null)
      const pop = useRef(null)
      const anchor = useRef(null)
      const closeTimer = useRef(null)

      const plan = view === undefined || view === null
        ? { total: 0, steps: [], turns: [], models: [], unpriced: [] }
        : priceView(view, current)

      if (view === undefined || view === null || plan.steps.length === 0) return null

      const openDetails = () => {
        hidePopover()
        const element = dialog.current
        if (element !== null && typeof element.showModal === 'function' && !element.open) element.showModal()
      }
      const hidePopover = () => {
        if (closeTimer.current !== null) { clearTimeout(closeTimer.current); closeTimer.current = null }
        const element = pop.current
        if (element !== null && typeof element.hidePopover === 'function' && element.matches(':popover-open')) {
          element.hidePopover()
        }
      }
      const showPopover = () => {
        if (closeTimer.current !== null) { clearTimeout(closeTimer.current); closeTimer.current = null }
        const element = pop.current
        const trigger = anchor.current
        if (element === null || trigger === null || typeof element.showPopover !== 'function') return
        const rect = trigger.getBoundingClientRect()
        element.style.left = `${Math.min(Math.max(12, rect.left), window.innerWidth - 12 - 340)}px`
        element.style.top = 'auto'
        element.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`
        if (!element.matches(':popover-open')) element.showPopover()
      }
      const scheduleHide = () => {
        if (closeTimer.current !== null) clearTimeout(closeTimer.current)
        closeTimer.current = setTimeout(() => { closeTimer.current = null; hidePopover() }, 140)
      }

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('span', {
          className: 'dsh-api-spend-anchor',
          ref: anchor,
          onPointerEnter: showPopover,
          onPointerLeave: scheduleHide,
        },
        h('button', {
          type: 'button',
          className: 'dsh-api-spend-pill',
          title: `${t('pillHint')} · ${exactMoney(plan.total, current.currency)}${plan.unpriced.length > 0 ? ` · ${t('unpriced')}: ${plan.unpriced.join(', ')}` : ''}`,
          'aria-label': t('pill'),
          'aria-haspopup': 'dialog',
          onClick: openDetails,
        },
        h(CoinIcon),
        h('span', { className: 'dsh-api-spend-amount' }, money(plan.total, current.currency)),
        ),
        h('div', {
          className: 'dsh-api-spend-pop',
          ref: pop,
          popover: 'manual',
          onClick: event => event.stopPropagation(),
        },
        h('div', { className: 'dsh-api-spend-head' },
          h('div', null,
            h('h2', { className: 'dsh-api-spend-title' }, t('title')),
            h('p', { className: 'dsh-api-spend-sub' }, t('subtitle'), ' · ', String(view.requests ?? plan.steps.length), ' ', t('requests')),
          ),
          h('div', { className: 'dsh-api-spend-total' }, money(plan.total, current.currency)),
        ),
        h('div', { className: 'dsh-api-spend-rule' }),
        h('div', { className: 'dsh-api-spend-toggle', role: 'group' },
          h('button', {
            type: 'button', 'aria-pressed': dimension === 'step', onClick: () => setDimension('step'),
          }, t('chartByStep')),
          h('button', {
            type: 'button', 'aria-pressed': dimension === 'time',
            title: t('chartByTimeHint'), onClick: () => setDimension('time'),
          }, t('chartByTime')),
        ),
        h(SpendChart, {
          steps: plan.steps,
          dimension,
          currency: current.currency,
          labels: { caption: t('chartCaption'), empty: t('chartEmpty'), requests: t('requests') },
          turns: plan.turns,
        }),
        ),
        ),
        h('dialog', {
          ref: dialog,
          className: 'dsh-api-spend-dialog',
          'aria-label': t('title'),
          onClick: (event) => {
            if (event.target === event.currentTarget && dialog.current !== null) dialog.current.close()
          },
        },
        h('div', { className: 'dsh-api-spend-head' },
          h('div', null,
            h('h2', { className: 'dsh-api-spend-title' }, t('title')),
            h('p', { className: 'dsh-api-spend-sub' }, t('subtitle'), ' · ', String(view.requests ?? plan.steps.length), ' ', t('requests')),
          ),
          h('div', { className: 'dsh-api-spend-total' }, exactMoney(plan.total, current.currency)),
        ),
        h('div', { className: 'dsh-api-spend-rule' }),
        h('div', { className: 'dsh-api-spend-toggle', role: 'group' },
          h('button', {
            type: 'button', 'aria-pressed': dimension === 'step', onClick: () => setDimension('step'),
          }, t('chartByStep')),
          h('button', {
            type: 'button', 'aria-pressed': dimension === 'time',
            title: t('chartByTimeHint'), onClick: () => setDimension('time'),
          }, t('chartByTime')),
        ),
        h(SpendChart, {
          steps: plan.steps,
          dimension,
          currency: current.currency,
          labels: { caption: t('chartCaption'), empty: t('chartEmpty'), requests: t('requests') },
          turns: plan.turns,
        }),
        h('div', { className: 'dsh-api-spend-rule' }),
        h(ModelTable, { plan, labels: { cacheHit: t('cacheHit'), cacheMiss: t('cacheMiss'), output: t('output') } }),
        plan.unpriced.length > 0
          ? h('p', { className: 'dsh-api-spend-warn' }, `${t('unpriced')}: ${plan.unpriced.join(', ')}`)
          : null,
        h('div', { className: 'dsh-api-spend-rule' }),
        h('h3', { className: 'dsh-api-spend-title', style: { marginBottom: 8 } }, t('settings')),
        h(PriceSettings, { unpriced: plan.unpriced, labels: priceLabels(t) }),
        h('div', { className: 'dsh-api-spend-rule' }),
        h('p', { className: 'dsh-api-spend-note' }, t('note')),
        h('div', { className: 'dsh-api-spend-actions', style: { marginTop: 10 } },
          h('button', {
            type: 'button',
            className: 'dsh-api-spend-button',
            onClick: () => {
              if (dialog.current !== null) dialog.current.close()
              if (typeof props.openSidebar === 'function') props.openSidebar()
            },
          }, t('openSidebar')),
          h('button', {
            type: 'button',
            className: 'dsh-api-spend-close',
            autoFocus: true,
            onClick: () => { if (dialog.current !== null) dialog.current.close() },
          }, t('close')),
        ),
        h('p', { className: 'dsh-api-spend-version' }, `dsh-api-spend v${VERSION}`),
        ),
      )
    }

    /** Right-sidebar panel body: the same numbers, roomier. */
    function SpendPanel(props) {
      const current = useSettings()
      const t = translator(props.t)
      const [dimension, setDimension] = useState('time')
      if (typeof props.useProjection !== 'function') {
        return h('div', { className: 'dsh-api-spend-panel' }, h('p', null, t('unavailable')))
      }
      const view = props.useProjection('apiSpend')
      if (view === undefined || view === null) {
        return h('div', { className: 'dsh-api-spend-panel' }, h('p', null, t('chartEmpty')))
      }
      const plan = priceView(view, current)
      return h('div', { className: 'dsh-api-spend-panel' },
        h('div', { className: 'dsh-api-spend-head' },
          h('div', null,
            h('h2', { className: 'dsh-api-spend-title' }, t('title')),
            h('p', { className: 'dsh-api-spend-sub' }, t('subtitle'), ' · ', String(view.requests ?? plan.steps.length), ' ', t('requests')),
          ),
          h('div', { className: 'dsh-api-spend-total' }, exactMoney(plan.total, current.currency)),
        ),
        h('div', { className: 'dsh-api-spend-toggle', role: 'group' },
          h('button', { type: 'button', 'aria-pressed': dimension === 'step', onClick: () => setDimension('step') }, t('chartByStep')),
          h('button', {
            type: 'button', 'aria-pressed': dimension === 'time',
            title: t('chartByTimeHint'), onClick: () => setDimension('time'),
          }, t('chartByTime')),
        ),
        h(SpendChart, {
          steps: plan.steps,
          dimension,
          currency: current.currency,
          labels: { caption: t('chartCaption'), empty: t('chartEmpty'), requests: t('requests') },
          turns: plan.turns,
        }),
        h('div', { className: 'dsh-api-spend-rule' }),
        h(ModelTable, { plan, labels: { cacheHit: t('cacheHit'), cacheMiss: t('cacheMiss'), output: t('output') } }),
        plan.unpriced.length > 0
          ? h('p', { className: 'dsh-api-spend-warn' }, `${t('unpriced')}: ${plan.unpriced.join(', ')}`)
          : null,
        h('div', { className: 'dsh-api-spend-rule' }),
        h('h3', { className: 'dsh-api-spend-title', style: { marginBottom: 8 } }, t('settings')),
        h(PriceSettings, { unpriced: plan.unpriced, labels: priceLabels(t) }),
        h('p', { className: 'dsh-api-spend-note' }, t('note')),
        h('p', { className: 'dsh-api-spend-version' }, `dsh-api-spend v${VERSION}`),
      )
    }

    /** Per-request ledger view (the Spend tab). */
    function SpendView(props) {
      const current = useSettings()
      const t = translator(props.t)
      if (typeof props.useProjection !== 'function') {
        return h('div', { className: 'dsh-api-spend-ledger' }, h('p', null, t('unavailable')))
      }
      const view = props.useProjection('apiSpend')
      const plan = view === undefined || view === null
        ? { total: 0, steps: [], turns: [], models: [], unpriced: [] }
        : priceView(view, current)
      if (plan.steps.length === 0) {
        return h('div', { className: 'dsh-api-spend-ledger' }, h('p', null, t('ledgerEmpty')))
      }
      const rows = plan.steps.slice(-500).reverse()
      const timeText = (ms) => {
        const date = new Date(ms)
        return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('zh-CN', { hour12: false })
      }
      return h('div', { className: 'dsh-api-spend-ledger' },
        h('div', { className: 'dsh-api-spend-ledgerhead' },
          h('h2', { className: 'dsh-api-spend-title' }, t('viewTitle')),
          h('span', { className: 'dsh-api-spend-label' },
            `${view.requests ?? plan.steps.length} ${t('requests')} · ${durationText(plan.activeMs)}`),
          h('span', { className: 'dsh-api-spend-total' }, exactMoney(plan.total, current.currency)),
        ),
        h('div', { className: 'dsh-api-spend-ledgerrow dsh-api-spend-ledgerheadrow' },
          h('span', null, t('colTime')),
          h('span', null, t('colRound')),
          h('span', null, t('colModel')),
          h('span', { className: 'dsh-api-spend-num' }, t('cacheHit')),
          h('span', { className: 'dsh-api-spend-num' }, t('cacheMiss')),
          h('span', { className: 'dsh-api-spend-num' }, t('output')),
          h('span', { className: 'dsh-api-spend-num' }, t('colCost')),
        ),
        ...rows.map((step, index) => h('div', { className: 'dsh-api-spend-ledgerrow', key: index },
          h('span', { className: 'dsh-api-spend-ledgertime' }, timeText(step.time)),
          h('span', { className: 'dsh-api-spend-ledgerround' }, `#${step.turn}.${step.step}`),
          h('span', { className: 'dsh-api-spend-modelname' }, `${step.provider}/${step.model}`),
          h('span', { className: 'dsh-api-spend-num' }, tokensText(step.hit)),
          h('span', { className: 'dsh-api-spend-num' }, tokensText(step.miss)),
          h('span', { className: 'dsh-api-spend-num' }, tokensText(step.out)),
          h('span', { className: 'dsh-api-spend-num' }, exactMoney(step.cost, current.currency)),
        )),
        plan.steps.length > 500
          ? h('p', { className: 'dsh-api-spend-version' }, t('ledgerTruncated'))
          : null,
      )
    }

    /** Session spend chip in the conversation header, visible from every view including Trajectory. */
    function HeaderSpend(props) {
      const current = useSettings()
      const t = translator(props.t)
      if (typeof props.useProjection !== 'function') return null
      const view = props.useProjection('apiSpend')
      if (view === undefined || view === null) return null
      const plan = priceView(view, current)
      if (!(plan.total > 0)) return null
      return h('button', {
        type: 'button',
        className: 'dsh-api-spend-header',
        title: `${t('pill')} · ${exactMoney(plan.total, current.currency)}`,
        'aria-label': t('pill'),
        onClick: () => {
          if (typeof props.openSpend === 'function') props.openSpend()
        },
      },
      h(CoinIcon),
      h('span', null, money(plan.total, current.currency)),
      )
    }

    /** Live round estimate on its own line above the composer, next to the running status. */
    function RunningLine(props) {
      const current = useSettings()
      const t = translator(props.t)
      const running = typeof props.useSession === 'function'
        ? props.useSession(snapshot => snapshot.running)
        : undefined
      if (running !== true || typeof props.useProjection !== 'function') return null
      const view = props.useProjection('apiSpend')
      if (view === undefined || view === null) return null
      const plan = priceView(view, current)
      const row = plan.turns[plan.turns.length - 1]
      if (row === undefined || !(row.cost > 0)) return null
      return h('div', { className: 'dsh-api-spend-runningline' },
        h('span', null, t('thisRound')),
        h('span', { className: 'dsh-api-spend-amount' }, money(row.cost, current.currency)),
        row.prompts > 1
          ? h('span', { className: 'dsh-api-spend-label' }, `${row.prompts} ${t('requests')}`)
          : null,
      )
    }

    /** Live estimate of the round that is currently running, beside the session pill. */
    function TurnPill(props) {
      const current = useSettings()
      const t = translator(props.t)
      const running = typeof props.useSession === 'function'
        ? props.useSession(snapshot => snapshot.running)
        : undefined
      if (running !== true || typeof props.useProjection !== 'function') return null
      const view = props.useProjection('apiSpend')
      if (view === undefined || view === null) return null
      const plan = priceView(view, current)
      const row = plan.turns[plan.turns.length - 1]
      if (row === undefined || !(row.cost > 0)) return null
      return h('span', { className: 'dsh-api-spend-turnpill', title: t('turnCostHint') },
        t('thisRound'), ' ', money(row.cost, current.currency),
      )
    }

    /** Per-question estimate on the user message's own action row (newer hosts only). */
    function UserCost(props) {
      const current = useSettings()
      const t = translator(props.t)
      if (typeof props.useProjection !== 'function') return null
      const view = props.useProjection('apiSpend')
      const map = view !== null && typeof view === 'object' ? view.userMessages : undefined
      const turn = map !== null && typeof map === 'object' ? map[props.messageId] : undefined
      if (turn === undefined) return null
      const plan = priceView(view, current)
      const row = plan.turns.find(candidate => candidate.turn === turn)
      if (row === undefined || !(row.cost > 0)) return null
      return h('span', { className: 'dsh-api-spend-cost', title: t('turnCostHint') },
        t('thisRound'), ' ', money(row.cost, current.currency),
      )
    }

    /** Running and final estimate for one question, shown at the turn tail. */
    function TurnTailSpend(props) {
      const current = useSettings()
      const t = translator(props.t)
      if (typeof props.useProjection !== 'function') return null
      const view = props.useProjection('apiSpend')
      if (view === undefined || view === null) return null
      const plan = priceView(view, current)
      const target = Number(props.turn)
      const row = plan.turns.find(candidate => candidate.turn === target)
      if (row === undefined || !(row.cost > 0)) return null
      return h('span', { className: 'dsh-api-spend-turncost', title: t('turnCostHint') },
        t('thisRound'), ' ',
        money(row.cost, current.currency),
        row.ms > 0 ? ` · ${durationText(row.ms)}` : '',
      )
    }

    /** Per-message estimate inside the message action strip. */
    function MessageCost(props) {
      const current = useSettings()
      const t = translator(props.t)
      if (typeof props.useProjection !== 'function') return null
      const view = props.useProjection('apiSpend')
      const step = stepOfMessage(view, props.messageId)
      if (step === undefined) return null
      const cost = stepCost(step, current.tables[current.currency] ?? {}, current.offPeakFactor)
      if (cost === null || !(cost > 0)) return null
      return h('span', {
        className: 'dsh-api-spend-cost',
        title: t('messageCostHint'),
      }, `≈${preciseMoney(cost, current.currency)}`)
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { en: DICT.en, zh: DICT.zh }), 'api-spend: dictionaries')

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: NS,
          kind: 'api-spend',
          multiple: false,
          priority: 'extension',
          title: () => t('sidebarTitle'),
          guide: [{
            id: 'open',
            order: 40,
            title: () => t('guideTitle'),
            description: () => t('guideDescription'),
            icon: CoinIcon,
          }],
        }), 'api-spend: sidebar tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: NS,
          locale: NS,
        }, SpendPanel)), 'api-spend: sidebar body')

        ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'api-spend',
          order: 2,
          locale: NS,
          inject: () => ({
            openSidebar: () => ctx.sidebarRight.openTab('api-spend'),
          }),
        }, SpendPill)), 'api-spend: composer pill')

        ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'api-spend',
          order: 40,
          locale: NS,
        }, MessageCost)), 'api-spend: message cost')

        ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'api-spend-running',
          order: 20,
          locale: NS,
        }, RunningLine)), 'api-spend: running line')

        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'api-spend',
          order: 20,
          locale: NS,
          inject: () => ({ openSpend: () => ctx.sidebarRight.openTab('api-spend') }),
        }, HeaderSpend)), 'api-spend: header chip')

        ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'api-spend-turn',
          order: 3,
          locale: NS,
        }, TurnPill)), 'api-spend: running round pill')

        // Hosts before 0.2.2-rc.6 have no user-actions seat; keep this optional so
        // the rest of the plugin still loads there.
        try {
          ctx.effect(() => ctx.slots.inject('conversation.chat.user-actions', () => ctx.slots.register({
            name: 'conversation.chat.user-actions',
            id: 'api-spend',
            order: 30,
            locale: NS,
          }, UserCost)), 'api-spend: user message cost')
        } catch (error) {
          console.warn('[api-spend] conversation.chat.user-actions is unavailable in this host', error)
        }

        ctx.effect(() => ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'api-spend',
          order: 20,
          locale: NS,
        }, TurnTailSpend)), 'api-spend: turn cost')

        for (const namespace of ['llm-deepseek', 'llm-deepseek-account', 'llm-pi-ai']) {
          ctx.effect(() => ctx.slots.inject('settings.models.provider-card', () => ctx.slots.register({
            name: 'settings.models.provider-card',
            key: namespace,
            locale: NS,
          }, ProviderPrices)), `api-spend: provider card prices (${namespace})`)
        }

        ctx.effect(() => ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'api-spend',
          order: 12,
          locale: NS,
          label: () => t('viewTitle'),
        }, SpendView)), 'api-spend: spend view')

        ctx.effect(() => ctx.slots.inject('settings.models.footer', () => ctx.slots.register({
          name: 'settings.models.footer',
          id: 'api-spend',
          order: 50,
          locale: NS,
        }, ModelsPrices)), 'api-spend: models page prices')
      },
    }
  },
})
