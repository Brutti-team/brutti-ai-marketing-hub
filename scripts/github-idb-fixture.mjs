// Minimal asynchronous IndexedDB fixture for Node smoke tests. Transactions
// are serialized and changes become visible only on commit; actual browsers
// use native IndexedDB. No production fallback to localStorage is used.
export function createIndexedDBFixture() {
  const records = new Map()
  let created = false
  let tail = Promise.resolve()
  let rejectWrite = false
  const later = (fn) => setTimeout(fn, 0)
  const database = {
    objectStoreNames: { contains: () => created },
    createObjectStore: () => { created = true },
    close() {},
    transaction() {
      let key
      let staged
      let aborted = false
      let finish
      const completion = new Promise((resolve) => { finish = resolve })
      const previous = tail
      tail = previous.then(() => completion)
      const tx = {
        error: null,
        abort() {
          if (aborted) return
          aborted = true
          later(() => { tx.onabort?.(); finish() })
        },
        objectStore() {
          return {
            get(id) {
              key = id
              const request = {}
              previous.then(() => later(() => {
                if (aborted) return
                request.result = structuredClone(records.get(id))
                request.onsuccess?.()
                if (aborted) return
                later(() => {
                  if (aborted) return
                  if (staged !== undefined && rejectWrite) {
                    rejectWrite = false
                    tx.error = new Error('Simulated IndexedDB quota failure')
                    tx.abort()
                    return
                  }
                  if (staged !== undefined) records.set(key, staged)
                  tx.oncomplete?.()
                  finish()
                })
              }))
              return request
            },
            put(value) { staged = structuredClone(value); return {} },
          }
        },
      }
      return tx
    },
  }
  return {
    records,
    failNextWrite() { rejectWrite = true },
    open() {
      const request = {}
      later(() => {
        request.result = database
        if (!created) request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    },
  }
}
