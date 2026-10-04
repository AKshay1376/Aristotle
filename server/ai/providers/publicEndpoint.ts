import { lookup } from 'node:dns'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { request as httpsRequest } from 'node:https'
import { validateProviderUrl } from '../registry'

const blocked = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(address, prefix, 'ipv4')
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')
for (const [address, prefix] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]] as const)
  blocked.addSubnet(address, prefix, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  return family === 4 ? !blocked.check(address, 'ipv4') :
    family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

export function createPublicLookup(resolve = lookup): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { all: true, family: options.family }, (error, addresses) => {
      if (error) { callback(error, []); return }
      if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
        callback(new Error('Provider DNS resolved to a blocked destination.'), []); return
      }
      // The validated addresses go straight to the connection, with no second
      // DNS resolution. TLS still authenticates the original hostname.
      if (options.all) callback(null, addresses)
      else callback(null, addresses[0].address, addresses[0].family)
    })
  }
}

/** Compatible endpoints get connection-time DNS checks, no redirects, and a bounded response. */
export function fetchPublicEndpoint(url: string, headers: Record<string, string>, body: string,
  signal: AbortSignal, sendRequest = httpsRequest): Promise<Response> {
  validateProviderUrl(url)
  return new Promise((resolve, reject) => {
    const req = sendRequest(url, { method: 'POST', headers, signal, agent: false,
      lookup: createPublicLookup() }, (res) => {
      const chunks: Buffer[] = []
      let bytes = 0
      res.on('error', reject)
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > 4_000_000) { req.destroy(new Error('Provider response is too large.')); return }
        chunks.push(chunk)
      })
      res.on('end', () => {
        const status = res.statusCode ?? 502
        // Node's HTTPS transport does not follow redirects.
        if (status >= 300 && status < 400) { reject(new Error('Provider redirect rejected.')); return }
        resolve(new Response([204, 205].includes(status) ? null : Buffer.concat(chunks).toString('utf8'), { status }))
      })
    })
    req.on('error', reject)
    req.end(body)
  })
}
