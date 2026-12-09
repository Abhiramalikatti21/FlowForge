import type { ConditionNodeData } from '@flowforge/shared';

/**
 * Safely evaluates a Condition Router rule against upstream text without eval().
 */
export function evaluateCondition(
  inputText: string,
  data: ConditionNodeData
): boolean {
  const caseSensitive = data.caseSensitive ?? false;
  const expected = data.value ?? '';

  switch (data.operator) {
    case 'contains': {
      const haystack = caseSensitive ? inputText : inputText.toLowerCase();
      const needle = caseSensitive ? expected : expected.toLowerCase();
      return haystack.includes(needle);
    }

    case 'not_contains': {
      const haystack = caseSensitive ? inputText : inputText.toLowerCase();
      const needle = caseSensitive ? expected : expected.toLowerCase();
      return !haystack.includes(needle);
    }

    case 'equals': {
      const left = caseSensitive ? inputText.trim() : inputText.trim().toLowerCase();
      const right = caseSensitive ? expected.trim() : expected.trim().toLowerCase();
      return left === right;
    }

    case 'length_gt': {
      const threshold = Number(expected);
      if (!Number.isFinite(threshold)) {
        throw new Error(`Invalid numeric threshold for length_gt: "${expected}"`);
      }
      return inputText.length > threshold;
    }

    case 'regex': {
      try {
        const flags = caseSensitive ? '' : 'i';
        const pattern = new RegExp(expected, flags);
        return pattern.test(inputText);
      } catch (err) {
        throw new Error(
          `Invalid regular expression "${expected}": ${
            err instanceof Error ? err.message : 'Unknown error'
          }`
        );
      }
    }

    default: {
      const unknownOp: never = data.operator;
      throw new Error(`Unsupported condition operator: ${String(unknownOp)}`);
    }
  }
}
