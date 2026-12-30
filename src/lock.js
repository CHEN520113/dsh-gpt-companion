import { closeSync, lstatSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { MemoryError } from './policy.js'

const busy = () => new MemoryError('记忆库已锁定，请稍后重试。')
const manual = () => new MemoryError('锁已超过 30 秒，无法确认归属。请先退出共用记忆库的实例，再检查残留锁。')

function ownerExited(path) {
  const stats = lstatSync(path)
  if (!stats.isFile() || stats.size > 256) throw manual()
  if (Date.now() - stats.mtimeMs < 30000) throw busy()
  let owner
  try { owner = JSON.parse(readFileSync(path, 'utf8')) } catch { throw manual() }
  if (owner?.format !== 'dsh-memory-1' || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) throw manual()
  // Signal 0 only checks process existence. Access denied and PID reuse fail closed.
  try { process.kill(owner.pid, 0) } catch (error) {
    if (error.code === 'ESRCH') return true
    throw manual()
  }
  return false
}

function create(path) {
  const fd = openSync(path, 'wx', 0o600)
  try {
    writeFileSync(fd, JSON.stringify({ format: 'dsh-memory-1', pid: process.pid }), 'utf8')
    return fd
  } catch (error) {
    closeSync(fd)
    unlinkSync(path)
    throw error
  }
}

export function acquireLock(path, warn) {
  try { return create(path) } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  // Only a single reaper may inspect and remove a dead owner's lock. Another
  // writer can still win the following exclusive create, in which case it owns it.
  const guard = path + '.recover'
  let fd
  try { fd = openSync(guard, 'wx', 0o600) } catch (error) {
    if (error.code === 'EEXIST') throw new MemoryError('有锁恢复操作尚未结束，请稍后重试或检查 .lock.recover。')
    throw error
  }
  try {
    try {
      if (!ownerExited(path)) throw busy()
      warn('检测到已退出进程的残留锁，正在恢复本地记忆写入。')
      unlinkSync(path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    try { return create(path) } catch (error) {
      if (error.code === 'EEXIST') throw busy()
      throw error
    }
  } finally {
    closeSync(fd)
    unlinkSync(guard)
  }
}
