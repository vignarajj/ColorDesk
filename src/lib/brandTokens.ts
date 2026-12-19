/** One color AI Extract returned: the role it plays, a name for it, and its hex. */
export interface BrandToken {
  role: string;
  name: string;
  hex: string;
}

// The roles AI Extract is asked for, and the ones Apply to Sandbox reads.
const ROLES = ["Surface", "Card", "Primary", "Accent"] as const;

const roleOf = (text: string) => ROLES.find((r) => r.toLowerCase() === text.trim().toLowerCase());

/**
 * The model sometimes writes the role into the name and a descriptive name into the role (the title
 * "Surface" over the role "Background_Dark_Primary"). When the role is not one of the four but the name
 * is, the two are swapped back.
 */
export function normalizeToken(token: BrandToken): BrandToken {
  const nameAsRole = roleOf(token.name);
  if (roleOf(token.role) || !nameAsRole) return token;
  return { ...token, role: nameAsRole, name: token.role };
}

/** The hex for a sandbox role: a token with exactly that role, else one whose role mentions it. */
export function findTokenHex(tokens: BrandToken[], role: string, fallback: string): string {
  const wanted = role.toLowerCase();
  const exact = tokens.find((t) => t.role.trim().toLowerCase() === wanted);
  return (exact ?? tokens.find((t) => t.role.toLowerCase().includes(wanted)))?.hex ?? fallback;
}
