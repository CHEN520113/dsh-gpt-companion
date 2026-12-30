import '@deepseek-ai/dsh-session/types'
import '@deepseek-ai/dsh-llm'

declare module '@deepseek-ai/dsh-session/types' {
  interface PluginRecordMap {
    'plugin:dsh-gpt-companion/steer': {
      message: string
      messageId: string
      replyNumber?: number
      alreadyAnswered?: boolean
      turn: number
      step: number
      urgent: boolean
      viaCommand?: boolean
    }
    'plugin:dsh-gpt-companion/shown': {
      message: string
      mood: 'casual' | 'aha' | 'warning' | 'done'
      acknowledgement?: boolean
      messageIds?: string[]
      kind?: 'quick' | 'progress' | 'receipt' | 'watch'
      turn: number
      step: number
    }
  }
}
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'dsh-gpt-companion-quick': { kind: 'dsh-gpt-companion-quick' }
    'user-steer': { kind: 'user-steer', form: 'notice', summary: string }
    'interject-command': { kind: 'interject-command', form: 'notice', summary: string, urgent: boolean }
    'interject-nudge': { kind: 'interject-nudge', form: 'notice', summary: string }
  }
}
