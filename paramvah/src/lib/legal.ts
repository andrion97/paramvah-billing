/** Who runs this site, shown on the legal pages. Set these in Vercel → Environment Variables. */
export const LEGAL = {
  operator: process.env.NEXT_PUBLIC_LEGAL_NAME || "[Your business name]",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS || "[Your registered address]",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "[support email]",
  grievanceOfficer: process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER || "[Name of the person who handles complaints]",
  updated: "21 December 2026",
  /** True until the operator fills in their details. */
  draft: !process.env.NEXT_PUBLIC_LEGAL_NAME,
};
