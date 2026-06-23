const SENSITIVE_KEY = /secret|token|password|api[_-]?key|authorization|credential|bearer|private[_-]?key/i;
const SECRET_VALUE = /\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._~+/-]+=*)\b/g;

export function redactEvent(value, key = "") {
  if (SENSITIVE_KEY.test(key)) return "<REDACTED:sensitive-key>";
  if (typeof value === "string") return value.replace(SECRET_VALUE, "<REDACTED:secret-pattern>");
  if (Array.isArray(value)) return value.map((item) => redactEvent(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([childKey, child]) => [childKey, redactEvent(child, childKey)]),
    );
  }
  return value;
}
