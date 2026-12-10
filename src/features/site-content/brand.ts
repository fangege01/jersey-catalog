export const FXF_BRAND = 'FXF';
export const FXF_FORMER_NAME = 'FXFSource';

export function publicStoreName(configured: string, saved: string | null | undefined): string {
  return configured === FXF_BRAND ? FXF_BRAND : saved ?? configured;
}

// Apply only to human-readable fields. Links, emails, inline code and filenames keep their values.
const brandText = /(?:https?:\/\/|mailto:|tel:)[^\s<>"')\]]+|\x60[^\x60\n]+\x60|(?:^|(?<=[\s(]))\/[^\s<>"')\]]+|(?<former>(?<![A-Za-z0-9_.@/\\-])fxf(?:[ \t-]+)?source(?![A-Za-z0-9_@/\\-]|\.[A-Za-z0-9]))/giu;

export function displayFxfBrand(text: string): string {
  return text.replace(brandText, (match, former: string | undefined) => former ? FXF_BRAND : match);
}
