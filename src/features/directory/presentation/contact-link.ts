/** Encode each address part; only the final address separator becomes a literal @. */
export function publicEmailHref(value: string): string | undefined {
  const separator = value.lastIndexOf("@");
  if (
    separator < 1 ||
    separator === value.length - 1 ||
    /[\r\n\u0000]/.test(value)
  )
    return undefined;
  try {
    return `mailto:${encodeURIComponent(value.slice(0, separator))}@${encodeURIComponent(value.slice(separator + 1))}`;
  } catch {
    return undefined;
  }
}
