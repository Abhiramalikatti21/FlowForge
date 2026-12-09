import {
  Braces,
  FileInput,
  GitBranch,
  Globe,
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
  }
}
