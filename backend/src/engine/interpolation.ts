const PLACEHOLDER_REGEX = /\{\{\s*(input|([a-zA-Z0-9_-]+)\.output)\s*\}\}/g;

/**
 * Resolves {{input}} and {{nodeId.output}} placeholders in a template string.
 */
export function interpolateString(
  template: string,
  outputs: Record<string, string>,
  directInput: string
): string {
  return template.replace(PLACEHOLDER_REGEX, (_match, expr: string, nodeId?: string) => {
    if (expr === 'input') {
      return directInput;
    }
    if (nodeId) {
      return outputs[nodeId] ?? '';
    }
    return '';
  });
}

/**
 * Recursively interpolates string fields in a node's configuration object
 * without mutating the original object.
 */
export function interpolateConfig<T>(
  value: T,
  outputs: Record<string, string>,
  directInput: string
): T {
  if (typeof value === 'string') {
    return interpolateString(value, outputs, directInput) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      interpolateConfig(item, outputs, directInput)
    ) as T;
  }

  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = interpolateConfig(entry, outputs, directInput);
    }
    return result as T;
  }

  return value;
}
