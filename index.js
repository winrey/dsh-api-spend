// SPDX-License-Identifier: MIT
/**
 * API spend — a session projection that publishes the provider-reported token
 * usage of the whole durable session log, one entry per model call.
 *
 * The plugin prices nothing itself: it publishes tokens, and the client applies
 * the user's currency and price table. That keeps a price edit instant and
 * local, while every token figure stays a replay of the committed log.
 *
 * The fold mirrors the token meter's replacement semantics: within one
 * (turn, step) a later usage sample replaces the previous one, and an
 * `llm/retry-started` closes the slot so a retried attempt bills separately.
 *
 * Each entry also carries the step's `step/start`…`step/end` span, so the client
 * can chart spend against the agent's active running time instead of wall-clock
 * time, which would stretch over every idle gap.
 */

/** A non-negative integer token count from an untrusted usage field. */
function tokens(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0
}

/** The four disjoint provider usage buckets of one assistant settlement. */
function bucketsOf(usage) {
  return {
    hit: tokens(usage.cacheReadTokens),
    miss: tokens(usage.inputTokens),
    out: tokens(usage.outputTokens),
    write: tokens(usage.cacheWriteTokens),
  }
}

/** Structural equality of two token buckets. */
function sameBuckets(left, right) {
  return left.hit === right.hit
    && left.miss === right.miss
    && left.out === right.out
    && left.write === right.write
}

/** Provider usage reported by one durable Assistant settlement, if any. */
function usageOf(event) {
  const data = event.data
  if (data === null || typeof data !== 'object') return undefined
  if (data.usage !== null && typeof data.usage === 'object') return data.usage
  const stream = data.stream
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const chunk = stream[index] !== null && typeof stream[index] === 'object'
      ? stream[index].chunk
      : undefined
    if (chunk !== null && typeof chunk === 'object'
      && chunk.type === 'usage' && chunk.usage !== null && typeof chunk.usage === 'object') {
      return chunk.usage
    }
  }
  return undefined
}

/**
 * Pricing tier of one settlement: peak on a weekday between 01:00–04:00 or
 * 06:00–10:00 UTC, otherwise off-peak. Chinese public holidays are not
 * modelled, so a holiday weekday is recorded at peak rates.
 */
function tierOf(time) {
  const date = typeof time === 'number' && Number.isFinite(time) ? new Date(time) : new Date(0)
  const day = date.getUTCDay()
  if (day === 0 || day === 6) return 'offPeak'
  const hour = date.getUTCHours()
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10) ? 'peak' : 'offPeak'
}

/** The durable assistant message id of one settlement, when it carries one. */
function messageIdOf(event) {
  const data = event.data
  if (data === null || typeof data !== 'object') return undefined
  const message = data.message
  if (message === null || typeof message !== 'object') return undefined
  return typeof message.id === 'string' && message.id !== '' ? message.id : undefined
}

/** Turn and step coordinates of a step-lifecycle event. */
function stepOf(event) {
  const data = event.data
  if (data === null || typeof data !== 'object') return undefined
  return { turn: tokens(data.turn), step: tokens(data.step) }
}

/** The prompt text of one human message, collapsed and bounded. */
function promptTextOf(event) {
  const data = event.data
  if (data === null || typeof data !== 'object' || !Array.isArray(data.content)) return ''
  const parts = []
  for (const block of data.content) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  const text = parts.join(' ').replace(/\s+/g, ' ').trim()
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

/** The projection's initial state. */
function init() {
  return { route: null, steps: [], last: null, open: null, turn: null, prompts: {}, userMessages: {} }
}

/** Normalize one persisted step, dropping anything malformed. */
function parseStep(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  if (typeof raw.model !== 'string' || raw.model === '') return undefined
  const buckets = bucketsOf({
    cacheReadTokens: raw.hit,
    inputTokens: raw.miss,
    outputTokens: raw.out,
    cacheWriteTokens: raw.write,
  })
  return {
    turn: tokens(raw.turn),
    step: tokens(raw.step),
    time: tokens(raw.time),
    start: tokens(raw.start),
    end: raw.end === undefined ? undefined : tokens(raw.end),
    provider: typeof raw.provider === 'string' && raw.provider !== '' ? raw.provider : 'unknown',
    model: raw.model,
    tier: raw.tier === 'peak' ? 'peak' : 'offPeak',
    messageId: typeof raw.messageId === 'string' && raw.messageId !== '' ? raw.messageId : undefined,
    ...buckets,
  }
}

/**
 * Normalize a persisted state row before it is used. State is plain JSON, so
 * a checkpoint written by an older or damaged row is repaired rather than
 * trusted.
 */
function parseState(raw) {
  if (raw === null || typeof raw !== 'object') return init()
  const steps = []
  for (const candidate of Array.isArray(raw.steps) ? raw.steps : []) {
    const step = parseStep(candidate)
    if (step !== undefined) steps.push(step)
  }
  const last = raw.last !== null && typeof raw.last === 'object'
    && Number.isInteger(raw.last.index)
    && raw.last.index >= 0
    && raw.last.index < steps.length
    ? { turn: tokens(raw.last.turn), step: tokens(raw.last.step), index: raw.last.index }
    : null
  const open = raw.open !== null && typeof raw.open === 'object'
    ? { turn: tokens(raw.open.turn), step: tokens(raw.open.step), start: tokens(raw.open.start) }
    : null
  const route = raw.route !== null && typeof raw.route === 'object'
    && typeof raw.route.model === 'string' && raw.route.model !== ''
    ? {
        provider: typeof raw.route.provider === 'string' && raw.route.provider !== ''
          ? raw.route.provider
          : 'unknown',
        model: raw.route.model,
      }
    : null
  const prompts = {}
  if (raw.prompts !== null && typeof raw.prompts === 'object') {
    for (const [key, value] of Object.entries(raw.prompts)) {
      if (value === null || typeof value !== 'object') continue
      if (typeof value.text !== 'string' || value.text === '') continue
      prompts[key] = { text: value.text, count: tokens(value.count) || 1 }
    }
  }
  const userMessages = {}
  if (raw.userMessages !== null && typeof raw.userMessages === 'object') {
    for (const [key, value] of Object.entries(raw.userMessages)) {
      if (key !== '' && Number.isInteger(value) && value >= 0) userMessages[key] = value
    }
  }
  return {
    route,
    steps,
    last,
    open,
    turn: raw.turn === null || raw.turn === undefined ? null : tokens(raw.turn),
    prompts,
    userMessages,
  }
}

/** The schema-like face the registry needs for checkpointed state. */
const stateSchema = { parse: parseState }

/** The schema-like face the registry needs for the client view. */
const viewSchema = { parse: value => value }

/** Cached wire views, keyed by the state object they were computed from. */
const views = new WeakMap()

/**
 * Publish the client view. Tokens only: the client owns currency and prices.
 * Steps are already in log order. The result is cached per state object so an
 * unchanged fold returns one stable value.
 */
function viewOf(state) {
  const cached = views.get(state)
  if (cached !== undefined) return cached
  const view = {
    requests: state.steps.length,
    steps: state.steps,
    prompts: state.prompts,
    userMessages: state.userMessages,
  }
  views.set(state, view)
  return view
}

/** The session projection unit. */
const definition = {
  key: 'apiSpend',
  stateVersion: 6,
  stateSchema,
  init,
  apply(state, event) {
    if (event.type === 'turn/start') {
      const turn = tokens(event.data !== null && typeof event.data === 'object' ? event.data.turn : undefined)
      return state.turn === turn ? state : { ...state, turn }
    }
    if (event.type === 'user/message') {
      const data = event.data
      const source = data !== null && typeof data === 'object' ? data.source : undefined
      if (source === null || typeof source !== 'object' || source.kind !== 'user') return state
      const text = promptTextOf(event)
      if (text === '') return state
      const turn = state.turn === null ? 0 : state.turn
      const previous = state.prompts[turn]
      const next = previous === undefined
        ? { text, count: 1 }
        : { text: previous.text, count: previous.count + 1 }
      const id = typeof data.id === 'string' && data.id !== '' ? data.id : undefined
      const userMessages = id === undefined || state.userMessages[id] === turn
        ? state.userMessages
        : { ...state.userMessages, [id]: turn }
      return { ...state, prompts: { ...state.prompts, [turn]: next }, userMessages }
    }
    if (event.type === 'step/start') {
      const step = stepOf(event)
      if (step === undefined) return state
      return { ...state, open: { ...step, start: tokens(event.time) } }
    }
    if (event.type === 'step/end') {
      const step = stepOf(event)
      if (step === undefined) return state
      let changed = false
      const steps = state.steps.map((entry) => {
        if (entry.turn !== step.turn || entry.step !== step.step || entry.end !== undefined) return entry
        changed = true
        return { ...entry, end: tokens(event.time) }
      })
      const open = state.open !== null && state.open.turn === step.turn && state.open.step === step.step
        ? null
        : state.open
      if (!changed && open === state.open) return state
      return { ...state, steps, open }
    }
    if (event.type === 'request/header') {
      const header = event.data !== null && typeof event.data === 'object' ? event.data.header : undefined
      const config = header !== null && typeof header === 'object' ? header.config : undefined
      const model = config !== null && typeof config === 'object' ? config.model : undefined
      const provider = config !== null && typeof config === 'object' ? config.provider : undefined
      if (typeof model !== 'string' || model === '') return state
      const route = {
        provider: typeof provider === 'string' && provider !== '' ? provider : 'unknown',
        model,
      }
      const current = state.route
      return current !== null && current.provider === route.provider && current.model === route.model
        ? state
        : { ...state, route }
    }
    if (event.type === 'llm/retry-started') {
      const last = state.last
      if (last === null) return state
      const data = event.data !== null && typeof event.data === 'object' ? event.data : {}
      return last.turn === data.turn && last.step === data.step ? { ...state, last: null } : state
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return state
    const usage = usageOf(event)
    if (usage === undefined) return state

    const data = event.data
    const turn = tokens(data.turn)
    const step = tokens(data.step)
    const provider = state.route === null ? 'unknown' : state.route.provider
    const model = state.route === null ? 'unknown' : state.route.model
    const tier = tierOf(event.time)
    const buckets = bucketsOf(usage)
    const messageId = messageIdOf(event)
    const previous = state.last !== null && state.last.turn === turn && state.last.step === step
      ? state.last
      : null
    const previousEntry = previous === null ? undefined : state.steps[previous.index]
    const start = state.open !== null && state.open.turn === turn && state.open.step === step
      ? state.open.start
      : previousEntry?.start ?? tokens(event.time)
    const next = {
      turn,
      step,
      time: tokens(event.time),
      start,
      end: previousEntry?.end,
      provider,
      model,
      tier,
      messageId,
      ...buckets,
    }

    if (previous !== null) {
      const current = state.steps[previous.index]
      if (current !== undefined
        && current.model === next.model
        && current.tier === next.tier
        && current.messageId === next.messageId
        && sameBuckets(current, next)) {
        return state
      }
      const steps = state.steps.slice()
      steps[previous.index] = next
      return { ...state, steps, last: previous }
    }

    const steps = state.steps.concat(next)
    return { ...state, steps, last: { turn, step, index: steps.length - 1 } }
  },
  wire: {
    viewSchema,
    view: viewOf,
    // The step list is large and only the open Session needs it, so it stays
    // out of session-summary checkpoints.
    summary: false,
  },
}

export const inject = ['sessionProjections']

export function apply(ctx) {
  const registration = ctx.sessionProjections.register(definition)
  const settled = registration.catch((error) => {
    console.error('[api-spend] session projection registration failed', error)
    return undefined
  })
  ctx.effect(
    () => () => {
      void settled.then(handle => handle?.dispose())
    },
    'api-spend: unregister projection',
  )
}
