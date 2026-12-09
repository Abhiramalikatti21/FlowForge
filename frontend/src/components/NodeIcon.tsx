import {
  BellRing,
  BookOpenCheck,
  Braces,
  DatabaseZap,
  FileInput,
  GitBranch,
  Globe,
  KeyRound,
  Network,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { NodeType } from '@flowforge/shared';

interface NodeIconProps {
  type: NodeType;
  className?: string;
}

export function NodeIcon({ type, className = 'h-4 w-4' }: NodeIconProps) {
  switch (type) {
    case 'input':
      return <FileInput className={className} />;
    case 'http_fetch':
      return <Globe className={className} />;
    case 'llm_generate':
      return <Sparkles className={className} />;
    case 'extractor':
      return <Braces className={className} />;
    case 'condition':
      return <GitBranch className={className} />;
    case 'output':
      return <Terminal className={className} />;
    case 'ssl_check':
      return <ShieldCheck className={className} />;
    case 'security_headers':
      return <ShieldAlert className={className} />;
    case 'dns_lookup':
      return <Network className={className} />;
    case 'secret_scan':
      return <KeyRound className={className} />;
    case 'webhook_notify':
      return <BellRing className={className} />;
    case 'rag_ingest':
      return <DatabaseZap className={className} />;
    case 'rag_retrieve':
      return <BookOpenCheck className={className} />;
  }
}
