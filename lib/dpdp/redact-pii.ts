const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const LABELED_ACCOUNT = /\b(?:bank\s*)?(?:account|acct|a\/c)(?:\s*(?:number|no\.?|#))?\s*[:=-]?\s*((?:\d[\s-]?){7,17}\d)\b/gi;
const LONG_NUMBER = /(?<![A-Z0-9])\+?(?:\d[\s().-]?){6,17}\d(?![A-Z0-9])/gi;

export type RedactionResult = { text: string; redacted: boolean };

export function redactPII(input: string): RedactionResult {
  let redacted = false;
  let text = input.replace(EMAIL, () => {
    redacted = true;
    return "[REDACTED EMAIL]";
  });
  text = text.replace(LABELED_ACCOUNT, () => {
    redacted = true;
    return "[REDACTED BANK ACCOUNT]";
  });
  text = text.replace(LONG_NUMBER, (candidate) => {
    const digits = candidate.replace(/\D/g, "");
    const formatted = /[+\s().-]/.test(candidate);
    if (digits.length < 7 || digits.length > 18 || (digits.length < 9 && !formatted)) return candidate;
    redacted = true;
    return digits.length <= 15 ? "[REDACTED PHONE]" : "[REDACTED BANK ACCOUNT]";
  });
  return { text, redacted };
}
