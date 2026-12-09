import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertSafeOutboundUrl,
  isPrivateOrReservedIp,
  safeFetch,
  SsrfBlockedError,
} from '../ssrf.js';

describe('SSRF & Network Safety Guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects private, loopback, link-local, metadata, and IPv4-mapped IPv6 addresses', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.24.0.8')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.5.4')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);

    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
  });

  it('blocks localhost, internal hostnames, and DNS resolutions to private IPs', async () => {
    await expect(
      assertSafeOutboundUrl('http://localhost:3001/api/workflows')
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/')
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      assertSafeOutboundUrl('http://host.docker.internal:5432')
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      assertSafeOutboundUrl('https://rebind.attacker.test/secret', {
        dnsLookup: async () => [{ address: '192.168.0.50', family: 4 }],
      })
    ).rejects.toThrow(SsrfBlockedError);
  });

  it('blocks 302 redirect hops targeting internal metadata IPs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('', {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      })
    );

    await expect(
      safeFetch(
        'https://public.example.com/start',
        {},
        {
          dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
        }
      )
    ).rejects.toThrow(SsrfBlockedError);
  });
});
