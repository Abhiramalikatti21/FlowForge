import { useEffect, useRef, useState } from 'react';
import { Braces } from 'lucide-react';
import {
  GEMINI_MODEL_PRESETS,
  type ConditionNodeData,
  ConditionOperator,
  DnsLookupNodeData,
  ExtractorNodeData,
  HttpFetchNodeData,
  InputNodeData,
  LlmGenerateNodeData,
  NodeType,
  OutputNodeData,
  RagIngestNodeData,
  RagRetrieveNodeData,
  SecretScanNodeData,
  SecurityHeadersNodeData,
  SslCheckNodeData,
  WebhookNotifyNodeData,
  WorkflowNodeData,
} from '@flowforge/shared';

export interface UpstreamNodeRef {
  id: string;
  label: string;
  isDirectParent: boolean;
}

interface NodeConfigFormProps {
  nodeId: string;
  nodeType: NodeType;
  data: WorkflowNodeData;
  upstreamNodes: UpstreamNodeRef[];
  onChange: (nextData: WorkflowNodeData) => void;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500';

const LABEL_CLASS = 'block text-[11px] font-medium text-slate-300';

const PRESET_MODEL_SET = new Set<string>(GEMINI_MODEL_PRESETS);

interface ModelPickerFieldProps {
  label: string;
  value: string;
  defaultOptionLabel: string;
  onChange: (nextModel: string) => void;
}

function ModelPickerField({
  label,
  value,
  defaultOptionLabel,
  onChange,
}: ModelPickerFieldProps) {
  const [customMode, setCustomMode] = useState(
    () => value !== '' && !PRESET_MODEL_SET.has(value)
  );
  const [customDraft, setCustomDraft] = useState(value);

  useEffect(() => {
    if (value === '' || PRESET_MODEL_SET.has(value)) {
      setCustomMode(false);
    } else {
      setCustomMode(true);
      setCustomDraft(value);
    }
  }, [value]);

  return (
    <div>
      <label className={LABEL_CLASS}>{label}</label>
      <select
        value={customMode ? '__custom__' : value}
        onChange={(e) => {
          const val = e.target.value;
          if (val === '__custom__') {
            setCustomMode(true);
          } else {
            setCustomMode(false);
            onChange(val);
          }
        }}
        className={`${INPUT_CLASS} mt-1 font-mono`}
      >
        <option value="">{defaultOptionLabel}</option>
        {GEMINI_MODEL_PRESETS.map((modelId) => (
          <option key={modelId} value={modelId}>
            {modelId}
          </option>
        ))}
        <option value="__custom__">Custom model...</option>
      </select>

      {customMode && (
        <input
          type="text"
          value={customDraft}
          onChange={(e) => {
            setCustomDraft(e.target.value);
            onChange(e.target.value.trim());
          }}
          placeholder="Enter custom Gemini model ID..."
          className={`${INPUT_CLASS} mt-1.5 font-mono`}
        />
      )}
    </div>
  );
}

function VariableHintBadge({ nodeId }: { nodeId: string }) {
  return (
    <span
      title={`Supports {{input}} or {{${nodeId}.output}} from upstream nodes`}
      className="inline-flex items-center rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300"
    >
      {'{{input}}'} / {'{{id.output}}'}
    </span>
  );
}

function getDefaultTemplateField(nodeType: NodeType): string | null {
  switch (nodeType) {
    case 'http_fetch':
      return 'url';
    case 'llm_generate':
      return 'promptTemplate';
    case 'extractor':
      return 'instructions';
    case 'ssl_check':
      return 'host';
    case 'security_headers':
      return 'url';
    case 'dns_lookup':
      return 'domain';
    case 'secret_scan':
      return 'targetText';
    case 'webhook_notify':
      return 'messageTemplate';
    case 'rag_ingest':
      return 'source';
    case 'rag_retrieve':
      return 'query';
    default:
      return null;
  }
}

export function NodeConfigForm({
  nodeId,
  nodeType,
  data,
  upstreamNodes,
  onChange,
}: NodeConfigFormProps) {
  const [headersDraft, setHeadersDraft] = useState('');
  const [headersError, setHeadersError] = useState<string | null>(null);
  const focusedFieldRef = useRef<{
    fieldKey: string;
    element: HTMLInputElement | HTMLTextAreaElement;
  } | null>(null);

  useEffect(() => {
    focusedFieldRef.current = null;
    if (nodeType === 'http_fetch') {
      const headers = (data as HttpFetchNodeData).headers;
      setHeadersDraft(
        headers && Object.keys(headers).length > 0
          ? JSON.stringify(headers, null, 2)
          : ''
      );
      setHeadersError(null);
    }
  }, [nodeId, nodeType]);

  const updateField = <K extends string>(key: K, value: unknown) => {
    onChange({
      ...data,
      [key]: value,
    } as WorkflowNodeData);
  };

  const trackFocus =
    (fieldKey: string) =>
    (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      focusedFieldRef.current = {
        fieldKey,
        element: event.currentTarget,
      };
    };

  const insertVariableToken = (token: string) => {
    const active = focusedFieldRef.current;
    if (active && document.contains(active.element)) {
      const el = active.element;
      const currentVal = String(
        (data as Record<string, unknown>)[active.fieldKey] ?? ''
      );
      const start = el.selectionStart ?? currentVal.length;
      const end = el.selectionEnd ?? currentVal.length;
      const nextVal =
        currentVal.slice(0, start) + token + currentVal.slice(end);
      updateField(active.fieldKey, nextVal);
      requestAnimationFrame(() => {
        el.focus();
        const caret = start + token.length;
        el.setSelectionRange(caret, caret);
      });
      return;
    }

    const fallbackKey = getDefaultTemplateField(nodeType);
    if (!fallbackKey) return;
    const currentVal = String((data as Record<string, unknown>)[fallbackKey] ?? '');
    const spacer =
      currentVal.length > 0 && !/\s$/.test(currentVal) ? ' ' : '';
    updateField(fallbackKey, `${currentVal}${spacer}${token}`);
  };

  const handleHeadersChange = (raw: string) => {
    setHeadersDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setHeadersError(null);
      updateField('headers', undefined);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setHeadersError(
          'Headers must be a JSON object (e.g. {"Accept": "application/json"}).'
        );
        return;
      }
      const normalized: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        normalized[k] = String(v);
      }
      setHeadersError(null);
      updateField('headers', normalized);
    } catch {
      setHeadersError('Invalid JSON format.');
    }
  };

  const supportsVariables = getDefaultTemplateField(nodeType) !== null;

  return (
    <div className="space-y-3.5">
      {/* Common Label Field */}
      <div>
        <label className={LABEL_CLASS}>Node Label</label>
        <input
          type="text"
          value={data.label ?? ''}
          onChange={(e) => updateField('label', e.target.value)}
          placeholder="Step name"
          className={`${INPUT_CLASS} mt-1`}
        />
      </div>

      {/* Clickable Upstream Variable Picker */}
      {supportsVariables && upstreamNodes.length > 0 && (
        <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
            <Braces className="h-3 w-3" />
            <span>Insert Upstream Variable</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertVariableToken('{{input}}')}
              title="Insert immediate upstream node output"
              className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300 transition hover:bg-emerald-500/25"
            >
              {'{{input}}'}
            </button>
            {upstreamNodes.map((up) => (
              <button
                key={up.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertVariableToken(`{{${up.id}.output}}`)}
                title={`Insert output from "${up.label}" (${up.id})`}
                className="rounded-md border border-indigo-500/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] text-indigo-200 transition hover:bg-indigo-500/30"
              >
                {up.label}: {`{{${up.id}.output}}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {nodeType === 'input' && (
        <>
          <div>
            <label className={LABEL_CLASS}>Format</label>
            <select
              value={(data as InputNodeData).inputFormat ?? 'text'}
              onChange={(e) => updateField('inputFormat', e.target.value)}
              className={`${INPUT_CLASS} mt-1`}
            >
              <option value="text">Plain Text</option>
              <option value="url">URL</option>
              <option value="json">JSON</option>
            </select>
          </div>

          <div>
            <label className={LABEL_CLASS}>Input Value</label>
            <textarea
              rows={5}
              value={(data as InputNodeData).value ?? ''}
              onChange={(e) => updateField('value', e.target.value)}
              placeholder="Enter text, JSON payload, or URL..."
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>
        </>
      )}

      {nodeType === 'http_fetch' && (
        <>
          <div>
            <label className={LABEL_CLASS}>HTTP Method</label>
            <select
              value={(data as HttpFetchNodeData).method ?? 'GET'}
              onChange={(e) => updateField('method', e.target.value)}
              className={`${INPUT_CLASS} mt-1`}
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Target URL</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <input
              type="text"
              value={(data as HttpFetchNodeData).url ?? ''}
              onFocus={trackFocus('url')}
              onChange={(e) => updateField('url', e.target.value)}
              placeholder="https://api.example.com/data or {{input}}"
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Headers (Optional JSON)</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={3}
              value={headersDraft}
              onChange={(e) => handleHeadersChange(e.target.value)}
              placeholder='{"Authorization": "Bearer ..."}'
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
            {headersError && (
              <p className="mt-1 text-[10px] text-rose-400">{headersError}</p>
            )}
          </div>

          {(data as HttpFetchNodeData).method === 'POST' && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className={LABEL_CLASS}>Request Body (JSON)</label>
                <VariableHintBadge nodeId={nodeId} />
              </div>
              <textarea
                rows={4}
                value={(data as HttpFetchNodeData).body ?? ''}
                onFocus={trackFocus('body')}
                onChange={(e) => updateField('body', e.target.value)}
                placeholder='{"text": "{{input}}"}'
                className={`${INPUT_CLASS} mt-1 font-mono`}
              />
            </div>
          )}
        </>
      )}

      {nodeType === 'llm_generate' && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Prompt Template</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={5}
              value={(data as LlmGenerateNodeData).promptTemplate ?? ''}
              onFocus={trackFocus('promptTemplate')}
              onChange={(e) => updateField('promptTemplate', e.target.value)}
              placeholder="Summarize the following content:\n\n{{input}}"
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>System Instruction</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={3}
              value={(data as LlmGenerateNodeData).systemInstruction ?? ''}
              onFocus={trackFocus('systemInstruction')}
              onChange={(e) =>
                updateField('systemInstruction', e.target.value)
              }
              placeholder="Optional role or tone guidance..."
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className={LABEL_CLASS}>Temperature</label>
              <span className="font-mono text-[11px] text-indigo-300">
                {((data as LlmGenerateNodeData).temperature ?? 0.4).toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.1"
              value={(data as LlmGenerateNodeData).temperature ?? 0.4}
              onChange={(e) =>
                updateField('temperature', parseFloat(e.target.value))
              }
              className="mt-1.5 w-full accent-indigo-500"
            />
          </div>

          <ModelPickerField
            label="Model Override"
            value={(data as LlmGenerateNodeData).model ?? ''}
            defaultOptionLabel="Default (Run / Env)"
            onChange={(nextModel) => updateField('model', nextModel)}
          />

          <ModelPickerField
            label="Fallback Model (on 429/503/404)"
            value={(data as LlmGenerateNodeData).fallbackModel ?? ''}
            defaultOptionLabel="Global Env Fallback Chain"
            onChange={(nextModel) => updateField('fallbackModel', nextModel)}
          />
        </>
      )}

      {nodeType === 'extractor' && (
        <>
          <div>
            <label className={LABEL_CLASS}>Extraction Mode</label>
            <select
              value={(data as ExtractorNodeData).mode ?? 'json'}
              onChange={(e) => updateField('mode', e.target.value)}
              className={`${INPUT_CLASS} mt-1`}
            >
              <option value="json">Structured JSON</option>
              <option value="bullets">Concise Bullet Points</option>
            </select>
          </div>

          <div>
            <label className={LABEL_CLASS}>Target Fields / Topics</label>
            <input
              type="text"
              value={(data as ExtractorNodeData).fields ?? ''}
              onChange={(e) => updateField('fields', e.target.value)}
              placeholder="title, summary, action_items, sentiment"
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Additional Instructions</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={3}
              value={(data as ExtractorNodeData).instructions ?? ''}
              onFocus={trackFocus('instructions')}
              onChange={(e) => updateField('instructions', e.target.value)}
              placeholder="Optional extraction rules or formatting hints..."
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>

          <ModelPickerField
            label="Model Override"
            value={(data as ExtractorNodeData).model ?? ''}
            defaultOptionLabel="Default (Run / Env)"
            onChange={(nextModel) => updateField('model', nextModel)}
          />

          <ModelPickerField
            label="Fallback Model (on 429/503/404)"
            value={(data as ExtractorNodeData).fallbackModel ?? ''}
            defaultOptionLabel="Global Env Fallback Chain"
            onChange={(nextModel) => updateField('fallbackModel', nextModel)}
          />
        </>
      )}

      {nodeType === 'condition' && (
        <>
          <div>
            <label className={LABEL_CLASS}>Operator</label>
            <select
              value={(data as ConditionNodeData).operator ?? 'contains'}
              onChange={(e) =>
                updateField('operator', e.target.value as ConditionOperator)
              }
              className={`${INPUT_CLASS} mt-1`}
            >
              <option value="contains">Contains</option>
              <option value="not_contains">Does Not Contain</option>
              <option value="equals">Equals</option>
              <option value="length_gt">Length Greater Than</option>
              <option value="regex">Matches Regex</option>
            </select>
          </div>

          <div>
            <label className={LABEL_CLASS}>Comparison Value</label>
            <input
              type="text"
              value={(data as ConditionNodeData).value ?? ''}
              onChange={(e) => updateField('value', e.target.value)}
              placeholder={
                (data as ConditionNodeData).operator === 'length_gt'
                  ? '100'
                  : (data as ConditionNodeData).operator === 'regex'
                    ? '(bug|error)'
                    : 'bug'
              }
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={(data as ConditionNodeData).caseSensitive ?? false}
              onChange={(e) => updateField('caseSensitive', e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border bg-canvas accent-indigo-500"
            />
            <span>Case-sensitive match</span>
          </label>
        </>
      )}

      {nodeType === 'output' && (
        <div>
          <label className={LABEL_CLASS}>Display Format</label>
          <select
            value={(data as OutputNodeData).format ?? 'markdown'}
            onChange={(e) => updateField('format', e.target.value)}
            className={`${INPUT_CLASS} mt-1`}
          >
            <option value="markdown">Markdown / Rich Text</option>
            <option value="text">Plain Text</option>
            <option value="json">Formatted JSON</option>
          </select>
        </div>
      )}

      {nodeType === 'ssl_check' && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Hostname or Domain</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <input
              type="text"
              value={(data as SslCheckNodeData).host ?? ''}
              onFocus={trackFocus('host')}
              onChange={(e) => updateField('host', e.target.value)}
              placeholder="github.com or {{input}}"
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <div>
            <label className={LABEL_CLASS}>TLS Port</label>
            <input
              type="number"
              min={1}
              max={65535}
              value={(data as SslCheckNodeData).port ?? 443}
              onChange={(e) =>
                updateField('port', parseInt(e.target.value, 10) || 443)
              }
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>
        </>
      )}

      {nodeType === 'security_headers' && (
        <div>
          <div className="flex items-center justify-between gap-2">
            <label className={LABEL_CLASS}>Target URL</label>
            <VariableHintBadge nodeId={nodeId} />
          </div>
          <input
            type="text"
            value={(data as SecurityHeadersNodeData).url ?? ''}
            onFocus={trackFocus('url')}
            onChange={(e) => updateField('url', e.target.value)}
            placeholder="https://example.com or https://{{input}}"
            className={`${INPUT_CLASS} mt-1 font-mono`}
          />
        </div>
      )}

      {nodeType === 'dns_lookup' && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Domain Name</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <input
              type="text"
              value={(data as DnsLookupNodeData).domain ?? ''}
              onFocus={trackFocus('domain')}
              onChange={(e) => updateField('domain', e.target.value)}
              placeholder="github.com or {{input}}"
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={(data as DnsLookupNodeData).checkEmailAuth ?? true}
              onChange={(e) => updateField('checkEmailAuth', e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border bg-canvas accent-indigo-500"
            />
            <span>Verify SPF &amp; DMARC records</span>
          </label>
        </>
      )}

      {nodeType === 'secret_scan' && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>
                Text to Scan (Leave blank for {'{{input}}'})
              </label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={4}
              value={(data as SecretScanNodeData).targetText ?? ''}
              onFocus={trackFocus('targetText')}
              onChange={(e) => updateField('targetText', e.target.value)}
              placeholder="Optional override; otherwise scans upstream {{input}}..."
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={(data as SecretScanNodeData).failOnFindings ?? false}
              onChange={(e) => updateField('failOnFindings', e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border bg-canvas accent-rose-500"
            />
            <span>Fail workflow node if secrets are found</span>
          </label>
        </>
      )}

      {nodeType === 'webhook_notify' && (
        <>
          <div>
            <label className={LABEL_CLASS}>Payload Format</label>
            <select
              value={(data as WebhookNotifyNodeData).format ?? 'generic'}
              onChange={(e) => updateField('format', e.target.value)}
              className={`${INPUT_CLASS} mt-1`}
            >
              <option value="generic">Generic JSON</option>
              <option value="slack">Slack Incoming Webhook</option>
              <option value="discord">Discord Webhook</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Webhook URL</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <input
              type="text"
              value={(data as WebhookNotifyNodeData).webhookUrl ?? ''}
              onFocus={trackFocus('webhookUrl')}
              onChange={(e) => updateField('webhookUrl', e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Message Template</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={4}
              value={(data as WebhookNotifyNodeData).messageTemplate ?? ''}
              onFocus={trackFocus('messageTemplate')}
              onChange={(e) => updateField('messageTemplate', e.target.value)}
              placeholder="Alert: {{input}}"
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>
        </>
      )}

      {nodeType === 'rag_ingest' && (
        <>
          <div>
            <label className={LABEL_CLASS}>Collection Name</label>
            <input
              type="text"
              value={(data as RagIngestNodeData).collection ?? ''}
              onChange={(e) => updateField('collection', e.target.value)}
              placeholder="security-runbooks"
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>Source Label</label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <input
              type="text"
              value={(data as RagIngestNodeData).source ?? ''}
              onFocus={trackFocus('source')}
              onChange={(e) => updateField('source', e.target.value)}
              placeholder="incident-runbook.md"
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL_CLASS}>Chunk Size</label>
              <input
                type="number"
                min={100}
                max={4000}
                value={(data as RagIngestNodeData).chunkSize ?? 500}
                onChange={(e) =>
                  updateField('chunkSize', parseInt(e.target.value, 10) || 500)
                }
                className={`${INPUT_CLASS} mt-1 font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Overlap</label>
              <input
                type="number"
                min={0}
                max={1000}
                value={(data as RagIngestNodeData).chunkOverlap ?? 100}
                onChange={(e) =>
                  updateField(
                    'chunkOverlap',
                    parseInt(e.target.value, 10) || 100
                  )
                }
                className={`${INPUT_CLASS} mt-1 font-mono`}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={(data as RagIngestNodeData).replaceCollection ?? false}
              onChange={(e) =>
                updateField('replaceCollection', e.target.checked)
              }
              className="h-3.5 w-3.5 rounded border-border bg-canvas accent-purple-500"
            />
            <span>Replace existing chunks in collection</span>
          </label>
        </>
      )}

      {nodeType === 'rag_retrieve' && (
        <>
          <div>
            <label className={LABEL_CLASS}>Collection Name</label>
            <input
              type="text"
              value={(data as RagRetrieveNodeData).collection ?? ''}
              onChange={(e) => updateField('collection', e.target.value)}
              placeholder="security-runbooks"
              className={`${INPUT_CLASS} mt-1 font-mono`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={LABEL_CLASS}>
                Query Override (Leave blank for {'{{input}}'})
              </label>
              <VariableHintBadge nodeId={nodeId} />
            </div>
            <textarea
              rows={3}
              value={(data as RagRetrieveNodeData).query ?? ''}
              onFocus={trackFocus('query')}
              onChange={(e) => updateField('query', e.target.value)}
              placeholder="Optional override; otherwise uses upstream {{input}}..."
              className={`${INPUT_CLASS} mt-1`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL_CLASS}>Top K Chunks</label>
              <input
                type="number"
                min={1}
                max={20}
                value={(data as RagRetrieveNodeData).topK ?? 4}
                onChange={(e) =>
                  updateField('topK', parseInt(e.target.value, 10) || 4)
                }
                className={`${INPUT_CLASS} mt-1 font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Min Similarity (0–1)</label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={(data as RagRetrieveNodeData).minScore ?? 0.45}
                onChange={(e) =>
                  updateField('minScore', parseFloat(e.target.value) || 0.45)
                }
                className={`${INPUT_CLASS} mt-1 font-mono`}
              />
            </div>
          </div>
        </>
      )}

      {nodeType !== 'input' &&
        nodeType !== 'output' &&
        nodeType !== 'condition' && (
          <div className="border-t border-border/70 pt-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Execution Resilience
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={LABEL_CLASS}>Retries (0–5)</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={
                    data.retryCount ??
                    (nodeType === 'http_fetch' || nodeType === 'llm_generate'
                      ? 2
                      : 0)
                  }
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    updateField(
                      'retryCount',
                      Number.isNaN(parsed)
                        ? 0
                        : Math.min(5, Math.max(0, parsed))
                    );
                  }}
                  className={`${INPUT_CLASS} mt-1 font-mono`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Backoff (ms)</label>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  step={100}
                  value={data.retryDelayMs ?? 500}
                  onChange={(e) =>
                    updateField(
                      'retryDelayMs',
                      Math.min(
                        10000,
                        Math.max(100, parseInt(e.target.value, 10) || 500)
                      )
                    )
                  }
                  className={`${INPUT_CLASS} mt-1 font-mono`}
                />
              </div>
            </div>

            {(nodeType === 'http_fetch' ||
              nodeType === 'llm_generate' ||
              nodeType === 'extractor') && (
              <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={data.skipCache ?? false}
                  onChange={(e) => updateField('skipCache', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-border bg-canvas accent-cyan-500"
                />
                <span>Skip cache (always run live)</span>
              </label>
            )}
          </div>
        )}
    </div>
  );
}
