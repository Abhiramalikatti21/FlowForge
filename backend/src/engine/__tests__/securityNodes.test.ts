import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkflowGraph } from '@flowforge/shared';
import { executeWorkflowGraph } from '../executor.js';
import {
  createSecurityNodeExecutors,
  normalizeHostname,
  type DnsResolverLike,
} from '../securityNodes.js';

const publicDnsLookup = async () => [{ address: '93.184.216.34', family: 4 }];

describe('Security & DevOps Nodes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes hostnames from URLs or bare domains', () => {
    expect(normalizeHostname('https://github.com/fastapi/fastapi')).toBe(
      'github.com'
    );
    expect(normalizeHostname('api.example.com')).toBe('api.example.com');
  });

  it('runs ssl_check and outputs structured certificate metadata', async () => {
    const executors = createSecurityNodeExecutors({
      dnsLookup: publicDnsLookup,
      inspectSsl: async (host, port) => ({
        host,
        port,
        authorized: true,
        authorizationError: null,
        subject: host,
        issuer: 'DigiCert Inc',
        validFrom: '2026-01-01T00:00:00Z',
        validTo: '2027-01-01T00:00:00Z',
        daysRemaining: 120,
        expired: false,
        protocol: 'TLSv1.3',
        cipher: 'TLS_AES_256_GCM_SHA384',
        fingerprint256: 'AA:BB:CC',
      }),
    });

    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'in',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Domain', value: 'https://github.com/org/repo' },
        },
        {
          id: 'ssl',
          type: 'ssl_check',
          position: { x: 200, y: 0 },
          data: { label: 'SSL', host: '{{input}}', port: 443 },
        },
      ],
      edges: [{ id: 'e1', source: 'in', target: 'ssl' }],
    };

    const result = await executeWorkflowGraph({
      runId: 'run-ssl',
      graph,
      executors,
    });

    expect(result.status).toBe('completed');
    const parsed = JSON.parse(result.outputs['ssl']);
    expect(parsed.host).toBe('github.com');
    expect(parsed.daysRemaining).toBe(120);
    expect(parsed.expired).toBe(false);
  });

  it('grades security_headers and identifies missing headers', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('', {
        status: 200,
        headers: {
          'strict-transport-security': 'max-age=31536000',
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'DENY',
        },
      })
    );

    const executors = createSecurityNodeExecutors({ dnsLookup: publicDnsLookup });
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'hdr',
          type: 'security_headers',
          position: { x: 0, y: 0 },
          data: { label: 'Headers', url: 'example.com' },
        },
      ],
      edges: [],
    };

    const result = await executeWorkflowGraph({
      runId: 'run-hdr',
      graph,
      executors,
    });

    expect(result.status).toBe('completed');
    const parsed = JSON.parse(result.outputs['hdr']);
    expect(parsed.score).toBe('3/6');
    expect(parsed.grade).toBe('C');
    expect(parsed.missing).toContain('content-security-policy');
  });

  it('resolves DNS records and checks SPF/DMARC in dns_lookup', async () => {
    const mockDns: DnsResolverLike = {
      resolve4: async () => ['140.82.121.4'],
      resolve6: async () => [],
      resolveMx: async () => [{ exchange: 'aspmx.l.google.com', priority: 1 }],
      resolveNs: async () => ['ns1.example.com'],
      resolveTxt: async (host) =>
        host.startsWith('_dmarc.')
          ? [['v=DMARC1; p=reject;']]
          : [['v=spf1 include:_spf.google.com ~all']],
    };

    const executors = createSecurityNodeExecutors({ dnsResolver: mockDns });
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'dns',
          type: 'dns_lookup',
          position: { x: 0, y: 0 },
          data: { label: 'DNS', domain: 'example.com', checkEmailAuth: true },
        },
      ],
      edges: [],
    };

    const result = await executeWorkflowGraph({
      runId: 'run-dns',
      graph,
      executors,
    });

    expect(result.status).toBe('completed');
    const parsed = JSON.parse(result.outputs['dns']);
    expect(parsed.a).toEqual(['140.82.121.4']);
    expect(parsed.emailAuth.spfFound).toBe(true);
    expect(parsed.emailAuth.dmarcFound).toBe(true);
  });

  it('detects and masks leaked credentials in secret_scan', async () => {
    const executors = createSecurityNodeExecutors({ dnsLookup: publicDnsLookup });
    const leaked = [
      'const aws = "AKIAIOSFODNN7EXAMPLE";',
      'const gh = "ghp_1234567890abcdefghij1234567890abcd";',
    ].join('\n');

    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'in',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Logs', value: leaked },
        },
        {
          id: 'scan',
          type: 'secret_scan',
          position: { x: 200, y: 0 },
          data: { label: 'Scanner', failOnFindings: false },
        },
      ],
      edges: [{ id: 'e1', source: 'in', target: 'scan' }],
    };

    const result = await executeWorkflowGraph({
      runId: 'run-scan',
      graph,
      executors,
    });

    expect(result.status).toBe('completed');
    const parsed = JSON.parse(result.outputs['scan']);
    expect(parsed.findingCount).toBe(2);
    expect(parsed.highestSeverity).toBe('CRITICAL');
    // Ensure raw secrets are masked in output
    expect(result.outputs['scan']).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(result.outputs['scan']).not.toContain('ghp_1234567890abcdefghij');
  });

  it('delivers Slack-formatted webhook notifications in webhook_notify', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('ok', { status: 200 }));

    const executors = createSecurityNodeExecutors({ dnsLookup: publicDnsLookup });
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'in',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Alert', value: 'Cert expires in 5 days' },
        },
        {
          id: 'hook',
          type: 'webhook_notify',
          position: { x: 200, y: 0 },
          data: {
            label: 'Slack',
            webhookUrl: 'https://hooks.slack.com/services/T00/B00/XXX',
            messageTemplate: 'ALERT: {{input}}',
            format: 'slack',
          },
        },
      ],
      edges: [{ id: 'e1', source: 'in', target: 'hook' }],
    };

    const result = await executeWorkflowGraph({
      runId: 'run-hook',
      graph,
      executors,
    });

    expect(result.status).toBe('completed');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      text: 'ALERT: Cert expires in 5 days',
    });
  });
});
