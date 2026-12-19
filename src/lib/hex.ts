const HEX6 = /^#[0-9A-Fa-f]{6}$/;

/** True for a full `#RRGGBB` color, the only shape the Rust color commands are sent from the UI. */
export function isHex6(value: string): boolean {
  return HEX6.test(value);
}
