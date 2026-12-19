/**
 * Attributes for a field that takes a URL, a hex code or a host rather than prose. Without them the web
 * view capitalizes "http" to "Http", offers spelling suggestions and remembers earlier entries.
 */
export const plainTextField = {
  autoCapitalize: "off",
  autoComplete: "off",
  autoCorrect: "off",
  spellCheck: false,
} as const;
