/** Letterhead designs the builder can draw (kept separate so settings can validate without loading pdf-lib). */
export const DESIGNS = [
  { id: "classic", name: "Classic", desc: "Logo left, contact right, thin colour band" },
  { id: "banner", name: "Banner", desc: "Bold colour header with your name in white" },
  { id: "centered", name: "Centred", desc: "Logo and name centred, formal look" },
  { id: "sidebar", name: "Side stripe", desc: "Colour stripe down the left edge" },
  { id: "minimal", name: "Minimal", desc: "Clean lines, name in your colour" },
] as const;
export type DesignId = (typeof DESIGNS)[number]["id"];
export const isDesign = (x: unknown): x is DesignId => DESIGNS.some((d) => d.id === x);
