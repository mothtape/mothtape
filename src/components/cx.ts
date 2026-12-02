/**
 * Joins class names for a CSS module. A name the module defines becomes its scoped class;
 * any other name passes through as a global class (wrap, btn, rv, ...). Falsy entries are skipped.
 */
export function classNames(styles: Readonly<Record<string, string>>) {
  return (...names: Array<string | false | null | undefined>): string =>
    names
      .filter((n): n is string => Boolean(n))
      .map((n) => styles[n] ?? n)
      .join(" ");
}
