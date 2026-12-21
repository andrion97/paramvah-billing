import { defaultSettings, type Settings } from "../src/lib/settings";

/** A fully filled-in business (the original Paramvah setup) used across tests. */
export function testSettings(): Settings {
  const s = defaultSettings();
  s.business = {
    legalName: "Paramvah Constructions", tradeName: "Paramvah Constructions",
    addressLine1: "1st Floor, Udupa Complex", addressLine2: "Opp. Rama Mandira, Kapikad Road",
    city: "Kinnigoli", pin: "574150", stateCode: "29", phone: "+91 95356 76939",
    email: "Paramvahconstructions24@gmail.com", website: "www.paramvahconstruction.com",
    gstin: "29AWZPN6230E1Z0", pan: "AWZPN6230E", signatoryName: "", signatoryTitle: "Authorised Signatory",
  };
  s.bank = { ...s.bank, accountName: "Paramvah Constructions" };
  s.gst = { ...s.gst, codeLabel: "SAC", defaultCode: "9954" };
  return s;
}
