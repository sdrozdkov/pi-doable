// Publish and redeploy keep independent queues and validate their own payloads.
export class Confirmations<Job> {
  private jobs = new Map<string, Job & { expired: () => boolean }>()

  set(key: string, job: Job) {
    const expires = Date.now() + 600_000
    this.jobs.delete(key)
    if (this.jobs.size >= 128) this.jobs.delete(this.jobs.keys().next().value!)
    this.jobs.set(key, { ...job, expired: () => Date.now() >= expires })
  }

  get(key: string) {
    return this.jobs.get(key)
  }

  delete(key: string) {
    this.jobs.delete(key)
  }
}
