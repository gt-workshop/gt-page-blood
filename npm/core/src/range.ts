/** Nonempty, half-open UTF-16 range that never splits a surrogate pair. */
export function validRange(
  text: string,
  start: number,
  end: number,
  lower = 0,
  upper = text.length
): boolean {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    lower <= start &&
    start < end &&
    end <= upper &&
    (text.codePointAt(start - 1) ?? 0) <= 0xffff &&
    (text.codePointAt(end - 1) ?? 0) <= 0xffff
  );
}
