import * as dns from 'node:dns/promises';
import * as net from 'node:net';
import { env } from '../config/env.js';
import { metrics } from '../services/metrics.js';

export type DnsLookupFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

export class SsrfBlockedError extends Error {
  public readonly retryable = false;

  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'host.docker.internal',
  'postgres',
  'backend',
  'frontend',
  'redis',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return null;
    }
    num = (num << 8) | octet;
  }
  return num >>> 0;
}

function isPrivateIpv4Int(num: number): boolean {
  const inRange = (cidrBase: number, maskBits: number) => {
    const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
    return (num & mask) === (cidrBase & mask);
  };

  return (
    inRange(0x00000000, 8) || // 0.0.0.0/8 (This network)
    inRange(0x0a000000, 8) || // 10.0.0.0/8 (RFC1918)
    inRange(0x64400000, 10) || // 100.64.0.0/10 (CGNAT)
    inRange(0x7f000000, 8) || // 127.0.0.0/8 (Loopback)
    inRange(0xa9fe0000, 16) || // 169.254.0.0/16 (Link-local / Cloud Metadata)
    inRange(0xac100000, 12) || // 172.16.0.0/12 (RFC1918)
    inRange(0xc0000000, 24) || // 192.0.0.0/24 (IETF Protocol)
    inRange(0xc0000200, 24) || // 192.0.2.0/24 (TEST-NET-1)
    inRange(0xc0a80000, 16) || // 192.168.0.0/16 (RFC1918)
    inRange(0xc6120000, 15) || // 198.18.0.0/15 (Benchmark)
    inRange(0xc6336400, 24) || // 198.51.100.0/24 (TEST-NET-2)
    inRange(0xcb007100, 24) || // 203.0.113.0/24 (TEST-NET-3)
    inRange(0xe0000000, 4) || // 224.0.0.0/4 (Multicast)
    inRange(0xf0000000, 4) // 240.0.0.0/4 (Reserved / Broadcast)
  );
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a loopback, private,
 * link-local, metadata, or reserved range.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const ipVersion = net.isIP(ip);

  if (ipVersion === 4) {
    const num = ipv4ToInt(ip);
    return num === null ? true : isPrivateIpv4Int(num);
  }

  if (ipVersion === 6) {
    if (ip === '::' || ip === '::1') {
      return true;
    }
    // IPv4-mapped IPv6 dotted form: ::ffff:127.0.0.1
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice('::ffff:'.length);
      if (net.isIP(tail) === 4) {
        const num = ipv4ToInt(tail);
        return num === null ? true : isPrivateIpv4Int(num);
      }
      // Hex form e.g. ::ffff:7f00:1
      const hexParts = tail.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const ipv4Num = ((hi << 16) | lo) >>> 0;
          return isPrivateIpv4Int(ipv4Num);
        }
      }
    }
    // Unique local IPv6 (fc00::/7 -> fc.. or fd..) & link-local (fe80::/10 -> fe8..feb)
    if (ip.startsWith('fc') || ip.startsWith('fd')) {
      return true;
    }
    if (/^fe[89ab]/i.test(ip)) {
      return true;
    }
    if (ip.startsWith('ff')) {
      return true;
    }
    return false;
  }

  return true;
}

export interface SsrfValidationOptions {
  allowPrivateUrls?: boolean;
  dnsLookup?: DnsLookupFn;
}

const defaultDnsLookup: DnsLookupFn = (hostname) =>
  dns.lookup(hostname, { all: true });

/**
 * Validates that a hostname is public and does not resolve to private/internal IPs.
 */
export async function assertSafeHost(
  hostnameRaw: string,
  options: SsrfValidationOptions = {}
): Promise<void> {
  const allowPrivate = options.allowPrivateUrls ?? env.allowPrivateUrls;
  if (allowPrivate) {
    return;
  }

  const hostname = hostnameRaw.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) {
    throw new SsrfBlockedError('Empty hostname is not allowed.');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    metrics.recordSsrfBlocked();
    throw new SsrfBlockedError(
      `SSRF protection blocked private/internal hostname "${hostname}".`
    );
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      metrics.recordSsrfBlocked();
      throw new SsrfBlockedError(
        `SSRF protection blocked private/reserved IP address "${hostname}".`
      );
    }
    return;
  }

  const lookup = options.dnsLookup ?? defaultDnsLookup;
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname);
  } catch (err) {
    throw new Error(
      `DNS lookup failed for "${hostname}": ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  if (records.length === 0) {
    throw new Error(`No DNS records found for "${hostname}".`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      metrics.recordSsrfBlocked();
      throw new SsrfBlockedError(
        `SSRF protection blocked "${hostname}" because it resolved to private/reserved IP "${record.address}".`
      );
    }
  }
}

export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: SsrfValidationOptions = {}
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Unsupported protocol "${parsed.protocol}". Only http:// and https:// are allowed.`
    );
  }

  await assertSafeHost(parsed.hostname, options);
  return parsed;
}

export const validateExternalUrl = assertSafeOutboundUrl;

const MAX_REDIRECTS = 5;

/**
 * Performs an HTTP fetch while validating both the initial URL and every redirect hop
 * against SSRF rules.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SsrfValidationOptions = {}
): Promise<Response> {
  let currentUrl = (await assertSafeOutboundUrl(rawUrl, options)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      if (hop === MAX_REDIRECTS) {
        throw new Error(`Too many redirects (>${MAX_REDIRECTS}) fetching URL.`);
      }
      const location = response.headers.get('location')!;
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeOutboundUrl(nextUrl, options)).toString();
      continue;
    }

    return response;
  }

  throw new Error('Unexpected redirect termination.');
}
