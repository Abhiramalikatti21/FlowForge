import * as dns from 'node:dns/promises';
import * as tls from 'node:tls';
import type {
  DnsLookupNodeData,
  SecretScanNodeData,
  SecurityHeadersNodeData,
  SslCheckNodeData,
  WebhookNotifyNodeData,
} from '@flowforge/shared';
import { env } from '../config/env.js';
import { buildCacheKey, cacheGetOrCompute } from '../redis/cache.js';
import {
  assertSafeHost,
  safeFetch,
  type DnsLookupFn,
} from '../security/ssrf.js';
import type { NodeExecutorMap } from './executor.js';

export interface SslInspectResult {
  host: string;
  port: number;
  authorized: boolean;
  authorizationError: string | null;
  subject: string;
  issuer: string;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  expired: boolean;
  protocol: string | null;
  cipher: string | null;
  fingerprint256: string | null;
}

export interface DnsResolverLike {
  resolve4(hostname: string): Promise<string[]>;
  resolve6(hostname: string): Promise<string[]>;
  resolveMx(
    hostname: string
  ): Promise<Array<{ exchange: string; priority: number }>>;
  resolveNs(hostname: string): Promise<string[]>;
  resolveTxt(hostname: string): Promise<string[][]>;
}

export interface SecurityExecutorDeps {
  inspectSsl?: (
    host: string,
    port: number,
    timeoutMs: number
  ) => Promise<SslInspectResult>;
  dnsResolver?: DnsResolverLike;
  dnsLookup?: DnsLookupFn;
}

const SECURITY_HEADER_CHECKS = [
  'strict-transport-security',
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
] as const;

interface SecretRule {
  name: string;
  severity: 'critical' | 'high' | 'medium';
  pattern: RegExp;
}

const SECRET_RULES: SecretRule[] = [
  {
    name: 'Private Key Block',
    severity: 'critical',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    name: 'AWS Access Key ID',
    severity: 'critical',
    pattern: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: 'GitHub Personal Access Token',
    severity: 'critical',
    pattern: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/,
  },
  {
    name: 'Google API Key',
    severity: 'high',
    pattern: /\bAIza[0-9A-Za-z\-_]{35}\b/,
  },
  {
    name: 'Slack Token or Webhook',
    severity: 'high',
    pattern:
      /(?:xox[baprs]-[0-9A-Za-z-]{10,}|https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+)/,
  },
  {
    name: 'JSON Web Token (JWT)',
    severity: 'medium',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  },
  {
    name: 'Hardcoded Secret Assignment',
    severity: 'high',
    pattern:
      /\b(?:api[_-]?key|secret|password|passwd|auth[_-]?token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i,
  },
];

export function normalizeHostname(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const withScheme = /^[a-z]+:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    return new URL(withScheme).hostname;
  } catch {
    return trimmed.replace(/^[a-z]+:\/\//i, '').split(/[/:]/)[0] ?? '';
  }
}

function maskSecret(match: string): string {
  if (match.length <= 10) {
    return `${match.slice(0, 3)}***`;
  }
  return `${match.slice(0, 6)}...${match.slice(-4)}`;
}

function computeSecurityGrade(score: number, total: number): string {
  const ratio = total > 0 ? score / total : 0;
  if (ratio >= 1) return 'A+';
  if (ratio >= 0.8) return 'A';
  if (ratio >= 0.65) return 'B';
  if (ratio >= 0.5) return 'C';
  if (ratio >= 0.3) return 'D';
  return 'F';
}

function defaultInspectSsl(
  host: string,
  port: number,
  timeoutMs: number
): Promise<SslInspectResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = tls.connect({
      host,
      port,
      servername: host,
      rejectUnauthorized: false,
    });

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err);
    };

    socket.setTimeout(timeoutMs, () => {
      finishError(
        new Error(`TLS handshake to ${host}:${port} timed out after ${timeoutMs}ms.`)
      );
    });

    socket.once('error', (err) => {
      finishError(
        new Error(`TLS connection to ${host}:${port} failed: ${err.message}`)
      );
    });

    socket.once('secureConnect', () => {
      if (settled) return;
      settled = true;
      try {
        const cert = socket.getPeerCertificate(false);
        const cipher = socket.getCipher();
        const protocol = socket.getProtocol();
        const validToMs = cert.valid_to ? Date.parse(cert.valid_to) : NaN;
        const daysRemaining = Number.isFinite(validToMs)
          ? Math.floor((validToMs - Date.now()) / (1000 * 60 * 60 * 24))
          : null;

        const formatCertField = (val: string | string[] | undefined): string | undefined =>
          Array.isArray(val) ? val.join(', ') : val;

        const subjectName =
          formatCertField(cert.subject?.CN) ||
          (cert.subject ? JSON.stringify(cert.subject) : host);
        const issuerName =
          formatCertField(cert.issuer?.O) ||
          formatCertField(cert.issuer?.CN) ||
          (cert.issuer ? JSON.stringify(cert.issuer) : 'Unknown');

        const result: SslInspectResult = {
          host,
          port,
          authorized: socket.authorized,
          authorizationError: socket.authorizationError
            ? String(socket.authorizationError)
            : null,
          subject: subjectName,
          issuer: issuerName,
          validFrom: cert.valid_from ?? null,
          validTo: cert.valid_to ?? null,
          daysRemaining,
          expired: daysRemaining !== null ? daysRemaining < 0 : false,
          protocol: protocol ?? null,
          cipher: cipher?.name ?? null,
          fingerprint256: cert.fingerprint256 ?? null,
        };
        socket.end();
        resolve(result);
      } catch (err) {
        socket.destroy();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

export function createSecurityNodeExecutors(
  deps: SecurityExecutorDeps = {}
): NodeExecutorMap {
  const inspectSsl = deps.inspectSsl ?? defaultInspectSsl;
  const resolver = deps.dnsResolver ?? dns;

  return {
    ssl_check: async ({ resolvedData, directInput }) => {
      const data = resolvedData as SslCheckNodeData;
      const host = normalizeHostname(data.host || directInput);
      if (!host) {
        throw new Error('SSL Check node requires a hostname or domain.');
      }

      await assertSafeHost(host, { dnsLookup: deps.dnsLookup });

      const port =
        typeof data.port === 'number' && data.port > 0 && data.port <= 65535
          ? data.port
          : 443;
      const timeoutMs =
        typeof data.timeoutMs === 'number' && data.timeoutMs > 0
          ? data.timeoutMs
          : 8_000;

      const cacheKey = buildCacheKey('ssl', [host, port]);
      const { value: result, cached } = await cacheGetOrCompute(
        cacheKey,
        env.cacheTtlSeconds,
        () => inspectSsl(host, port, timeoutMs)
      );
      return { output: JSON.stringify({ ...result, cached }, null, 2) };
    },

    security_headers: async ({ resolvedData, directInput, signal }) => {
      const data = resolvedData as SecurityHeadersNodeData;
      const rawUrl = (data.url || directInput).trim();
      if (!rawUrl) {
        throw new Error('Security Headers node requires a target URL.');
      }

      const normalized = /^[a-z]+:\/\//i.test(rawUrl)
        ? rawUrl
        : `https://${rawUrl}`;

      const timeoutMs =
        typeof data.timeoutMs === 'number' && data.timeoutMs > 0
          ? data.timeoutMs
          : 10_000;
      const combinedSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);

      const cacheKey = buildCacheKey('sec_headers', [normalized]);
      const { value: report, cached } = await cacheGetOrCompute(
        cacheKey,
        env.cacheTtlSeconds,
        async () => {
          const response = await safeFetch(
            normalized,
            {
              method: 'GET',
              headers: { 'User-Agent': 'FlowForge-SecurityAudit/0.1' },
              signal: combinedSignal,
            },
            { dnsLookup: deps.dnsLookup }
          );

          const present: Record<string, string> = {};
          const missing: string[] = [];

          for (const headerName of SECURITY_HEADER_CHECKS) {
            const val = response.headers.get(headerName);
            if (val) {
              present[headerName] = val;
            } else {
              missing.push(headerName);
            }
          }

          const score = Object.keys(present).length;
          const total = SECURITY_HEADER_CHECKS.length;
          return {
            url: response.url || normalized,
            statusCode: response.status,
            grade: computeSecurityGrade(score, total),
            score: `${score}/${total}`,
            present,
            missing,
          };
        }
      );

      return { output: JSON.stringify({ ...report, cached }, null, 2) };
    },

    dns_lookup: async ({ resolvedData, directInput }) => {
      const data = resolvedData as DnsLookupNodeData;
      const domain = normalizeHostname(data.domain || directInput);
      if (!domain) {
        throw new Error('DNS Lookup node requires a domain name.');
      }

      const checkEmailAuth = data.checkEmailAuth ?? true;
      const cacheKey = buildCacheKey('dns', [domain, checkEmailAuth]);
      const { value: result, cached } = await cacheGetOrCompute(
        cacheKey,
        env.cacheTtlSeconds,
        async () => {
          const [aRes, aaaaRes, mxRes, nsRes, txtRes, dmarcRes] =
            await Promise.allSettled([
              resolver.resolve4(domain),
              resolver.resolve6(domain),
              resolver.resolveMx(domain),
              resolver.resolveNs(domain),
              resolver.resolveTxt(domain),
              checkEmailAuth
                ? resolver.resolveTxt(`_dmarc.${domain}`)
                : Promise.resolve([] as string[][]),
            ]);

          const anySuccess = [aRes, aaaaRes, mxRes, nsRes, txtRes].some(
            (res) => res.status === 'fulfilled'
          );
          if (!anySuccess) {
            const firstReason =
              aRes.status === 'rejected'
                ? aRes.reason instanceof Error
                  ? aRes.reason.message
                  : String(aRes.reason)
                : 'DNS resolution failed';
            throw new Error(`DNS lookup failed for "${domain}": ${firstReason}`);
          }

          const txtRecords =
            txtRes.status === 'fulfilled'
              ? txtRes.value.map((chunks) => chunks.join(''))
              : [];
          const spfRecords = txtRecords.filter((rec) =>
            rec.toLowerCase().includes('v=spf1')
          );
          const dmarcRecords =
            dmarcRes.status === 'fulfilled'
              ? dmarcRes.value.map((chunks) => chunks.join(''))
              : [];

          return {
            domain,
            a: aRes.status === 'fulfilled' ? aRes.value : [],
            aaaa: aaaaRes.status === 'fulfilled' ? aaaaRes.value : [],
            mx: mxRes.status === 'fulfilled' ? mxRes.value : [],
            ns: nsRes.status === 'fulfilled' ? nsRes.value : [],
            txtCount: txtRecords.length,
            ...(checkEmailAuth
              ? {
                  emailAuth: {
                    spfFound: spfRecords.length > 0,
                    spfRecords,
                    dmarcFound: dmarcRecords.length > 0,
                    dmarcRecords,
                  },
                }
              : {}),
          };
        }
      );

      return { output: JSON.stringify({ ...result, cached }, null, 2) };
    },

    secret_scan: ({ resolvedData, directInput }) => {
      const data = resolvedData as SecretScanNodeData;
      const text = (data.targetText ?? '').trim() || directInput;
      if (!text) {
        throw new Error(
          'Secret Scanner node received empty text. Connect an upstream node or provide text to scan.'
        );
      }

      const lines = text.split(/\r?\n/);
      const findings: Array<{
        rule: string;
        severity: 'critical' | 'high' | 'medium';
        line: number;
        preview: string;
      }> = [];

      for (let idx = 0; idx < lines.length; idx++) {
        const lineText = lines[idx];
        for (const rule of SECRET_RULES) {
          const match = rule.pattern.exec(lineText);
          if (match) {
            findings.push({
              rule: rule.name,
              severity: rule.severity,
              line: idx + 1,
              preview: maskSecret(match[0]),
            });
          }
        }
      }

      const highestSeverity = findings.some((f) => f.severity === 'critical')
        ? 'CRITICAL'
        : findings.some((f) => f.severity === 'high')
          ? 'HIGH'
          : findings.some((f) => f.severity === 'medium')
            ? 'MEDIUM'
            : 'NONE';

      if (data.failOnFindings && findings.length > 0) {
        throw new Error(
          `Secret scan detected ${findings.length} potential secret(s) (highest severity: ${highestSeverity}).`
        );
      }

      return {
        output: JSON.stringify(
          {
            scannedBytes: Buffer.byteLength(text, 'utf8'),
            findingCount: findings.length,
            highestSeverity,
            findings,
          },
          null,
          2
        ),
      };
    },

    webhook_notify: async ({ resolvedData, directInput, signal }) => {
      const data = resolvedData as WebhookNotifyNodeData;
      const webhookUrl = (data.webhookUrl ?? '').trim();
      if (!webhookUrl) {
        throw new Error('Webhook Notifier node requires a webhook URL.');
      }

      const message = (data.messageTemplate ?? '').trim() || directInput;
      if (!message) {
        throw new Error('Webhook Notifier requires a non-empty message.');
      }

      const format = data.format ?? 'generic';
      const payload =
        format === 'slack'
          ? { text: message }
          : format === 'discord'
            ? { content: message.slice(0, 2000) }
            : {
                source: 'FlowForge',
                timestamp: new Date().toISOString(),
                message,
              };

      const timeoutSignal = AbortSignal.timeout(10_000);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;

      const response = await safeFetch(
        webhookUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: combinedSignal,
        },
        { dnsLookup: deps.dnsLookup }
      );

      const responseText = await response.text();
      if (!response.ok) {
        throw new Error(
          `Webhook delivery failed (${response.status} ${response.statusText}): ${responseText.slice(0, 200)}`
        );
      }

      return {
        output: JSON.stringify(
          {
            delivered: true,
            statusCode: response.status,
            format,
            webhookHost: new URL(webhookUrl).hostname,
          },
          null,
          2
        ),
      };
    },
  };
}
