interface HoldState { key: string; held: boolean[]; canSelect: boolean; canSend: boolean }
/** Immediate selection feedback, with serialized authoritative writes and rollback. */
export function createHoldSelection(options: {
  read: () => HoldState
  send: (index: number, held: boolean) => Promise<boolean>
  changed: () => void
}) {
  let desired: boolean[] | null = null
  let key = '', pending = false, generation = 0
  function clear() { generation++; desired = null; pending = false }
  async function flush(ticket: number) {
    try {
      while (ticket === generation && desired) {
        const current = options.read()
        if (current.key !== key || !current.canSelect || !current.canSend) break
        const index = desired.findIndex((value, i) => value !== current.held[i])
        if (index < 0) break
        if (!await options.send(index, desired[index]!)) break
      }
    } catch {
      // Unexpected transport failures must also restore the authoritative state.
    } finally {
      if (ticket === generation) { clear(); options.changed() }
    }
  }
  return {
    get pending() { return pending },
    get values() { const current = options.read(); return desired && current.key === key ? desired : current.held },
    clear,
    toggle(index: number) {
      const current = options.read()
      if (!Number.isInteger(index) || index < 0 || index >= current.held.length || !current.canSelect || (!pending && !current.canSend)) return
      if (key !== current.key) clear()
      key = current.key
      desired ??= [...current.held]
      desired[index] = !desired[index]
      if (!pending) { pending = true; options.changed(); void flush(generation) }
      else options.changed()
    },
  }
}
