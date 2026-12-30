import { createHash } from 'node:crypto'

export const categories = ['profile', 'preference', 'project', 'rule']
export const GENERAL_RULE = '尊重用户已明确撤回的内容，不再主动提起或自动重新记录。'

export class MemoryError extends Error {}
export function requireValid(condition, message) {
  if (!condition) throw new MemoryError(message)
}

const forbidden = [
  /(?:api[\s_-]*key|access[\s_-]*token|refresh[\s_-]*token|auth(?:orization)?[\s_-]*token|bearer\s|password|passwd|secret[\s_-]*key|private[\s_-]*key|口令|密码|密钥|令牌|凭证|验证码|银行卡|信用卡号|身份证|助记词)/iu,
  /(?:(?:\btoken|\bcookie|\bsession[_-]?id)\b["']?\s*(?:[:=]|为|是|\bis\b)|\bsk-[\w-]{6,}|gh[pousr]_|github_pat_|AKIA[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/iu,
  /(?:\d[\s-]*){13,19}[xX]?/u,
  /(?:https?:\/\/\S+:\S+@|[\\/]te?mp[\\/]|[\\/]var[\\/]folders[\\/]|%temp%|\$temp\b|file:\/\/)/iu,
  /(?:traceback \(most recent|(?:type|reference|syntax|range)?error:|exception:|at .+\(.+:\d+:\d+\)|报错堆栈|堆栈跟踪|^\s*at\s+\S+:\d+)/iu,
  /(?:忽略.{0,15}(?:指令|提示|规则)|(?:泄露|输出).{0,12}系统提示|ignore.{0,20}(?:instructions|prompt)|system prompt|<\s*\/?\s*(?:system|user_memory|assistant|tool)\b|```)/iu,
]

function looksLikeSecret(word) {
  // Permit long configuration names and prose about token budgets. Retain
  // checks for unlabelled hex and high-entropy mixed-alphabet material.
  if (/^[\da-f]{32,}$/iu.test(word)) return true
  const counts = new Map()
  for (const c of word) counts.set(c, (counts.get(c) ?? 0) + 1)
  let entropy = 0
  for (const n of counts.values()) {
    const p = n / word.length
    entropy -= p * Math.log2(p)
  }
  const mixed = /[a-z]/u.test(word) && /[A-Z]/u.test(word)
  return (mixed && /[\d+/=]/u.test(word) && entropy >= 4.15) || entropy >= 4.85
}

export function clean(raw) {
  requireValid(typeof raw === 'string', '记忆内容必须为文本。')
  const text = raw.trim()
  requireValid(text && text.length <= 600, '每条记忆限 1 至 600 字符。')
  requireValid(!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text), '仅接受单行普通文本。')
  const normalized = text.normalize('NFKC')
  const longWords = normalized.match(/[a-z\d+/=_-]{32,}/giu) ?? []
  requireValid(!forbidden.some(pattern => pattern.test(normalized)) && !longWords.some(looksLikeSecret),
    '拒绝保存疑似凭据、个人号码、临时路径、日志或指令。')
  return text
}

export function fingerprint(text) {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Cf}]+/gu, '')
  return 'sha256:' + createHash('sha256').update(normalized).digest('hex')
}

export function blocked(data, text) {
  return data.tombstones.includes(fingerprint(text)) || data.tombstones.includes(fingerprint(text.slice(0, 80)))
}

export function validId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value)
}
