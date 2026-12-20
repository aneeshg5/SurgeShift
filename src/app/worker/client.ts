import type { Answer, Envelope, Replies, Request } from './protocol.ts'

type Waiting = { resolve: (value: never) => void; reject: (error: Error) => void }

const worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, Waiting>()
let lastId = 0

worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
  const request = waiting.get(data.id)
  if (!request) return
  waiting.delete(data.id)
  if (data.ok) request.resolve(data.value as never)
  else request.reject(new Error(data.message))
})
worker.addEventListener('error', (event) => {
  for (const { reject } of waiting.values())
    reject(new Error(event.message || 'The simulator stopped'))
  waiting.clear()
})

export function ask<R extends Request>(request: R): Promise<Replies[R['type']]> {
  return new Promise((resolve, reject) => {
    const id = ++lastId
    waiting.set(id, { resolve, reject })
    worker.postMessage({ id, request } satisfies Envelope)
  })
}
