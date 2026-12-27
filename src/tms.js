const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const base = 'https://d2fx6o52qv8n2b.cloudfront.net/v1'
export class Failure extends Error {
  constructor(status) {
    super('TMS request failed')
    this.status = status
  }
}

// One rolling window shared by reads, retries and writes for a tenant.
export class Window {
  constructor(now = Date.now, sleep = wait) {
    this.now = now
    this.sleep = sleep
    this.times = []
    this.until = 0
  }
  async take() {
    while (true) {
      const now = this.now()
      this.times = this.times.filter((t) => now - t < 60500)
      const resume = Math.max(this.until, this.times.length >= 30 ? this.times[0] + 60500 : 0)
      if (resume <= now) {
        this.times.push(now)
        return
      }
      await this.sleep(resume - now)
    }
  }
}
export class TMS {
  constructor(key, transport = fetch, window = new Window(), sleep = wait) {
    this.key = key
    this.transport = transport
    this.window = window
    this.sleep = sleep
  }
  async request(path, body, token) {
    if (body && !token) throw new Error('Missing write identity')
    for (let i = 0; i < 5; i++) {
      await this.window.take()
      let status = 503
      try {
        const res = await this.transport(base + path, {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + this.key,
            'Content-Type': 'application/json',
            ...(token ? { 'Idempotency-Key': token } : {}),
          },
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(9000),
          redirect: 'error',
        })
        if (res.ok) return res.status === 204 ? {} : JSON.parse((await res.text()) || '{}')
        status = res.status
        if (status === 429) {
          const value = res.headers.get('Retry-After') || '3'
          const delay = isNaN(+value) ? Date.parse(value) - Date.now() : +value * 1000
          this.window.until = Date.now() + Math.max(500, delay || 3000)
          await this.window.defer?.(this.window.until)
        }
        await res.body?.cancel()
      } catch {
        /* Network failure or truncated success. Replay the identical operation. */
      }
      if (i === 4 || (status < 500 && ![408, 429].includes(status))) throw new Failure(status)
      await this.sleep(250 * 2 ** i + Math.random() * 200)
    }
  }
  async event(awb) {
    const page = await this.request('/ndr?awb=' + encodeURIComponent(awb))
    const event = page.data.find((e) => e.awb === awb)
    if (!event) throw new Failure(404)
    return event
  }
  async *pages() {
    let page = 1
    while (page) {
      const result = await this.request('/ndr?status=open&per_page=50&page=' + page)
      yield result.data
      if (result.next_page && +result.next_page <= page) throw new Failure(502)
      page = result.next_page
    }
  }
  shipment(awb) {
    return this.request('/shipments/' + encodeURIComponent(awb))
  }
  async serves(pin) {
    try {
      return (await this.request('/pincodes/' + pin)).serviceable === true
    } catch (e) {
      if ([400, 404, 422].includes(e.status)) return false
      throw e
    }
  }
  write(awb, path, body, token) {
    return this.request('/shipments/' + encodeURIComponent(awb) + '/' + path, body, token)
  }
}
