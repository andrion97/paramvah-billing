/** Money helpers. All amounts are rupees as numbers rounded to 2 decimals. */

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/** 1234567.5 -> "₹12,34,567.50" (Indian digit grouping). */
export function formatINR(n: number, withSymbol = true): string {
  const neg = Number(n) < 0;
  const fixed = Math.abs(round2(n || 0)).toFixed(2);
  let [int] = fixed.split(".");
  const dec = fixed.split(".")[1];
  if (int.length > 3) {
    const last3 = int.slice(-3);
    const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    int = rest + "," + last3;
  }
  return (neg ? "-" : "") + (withSymbol ? "₹" : "") + int + "." + dec;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const two = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""));
const three = (n: number) => {
  const h = Math.floor(n / 100), r = n % 100;
  return (h ? ONES[h] + " Hundred" + (r ? " " : "") : "") + (r ? two(r) : "");
};

function integerWords(rupees: number): string {
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000); rupees %= 10000000;
  const lakh = Math.floor(rupees / 100000); rupees %= 100000;
  const thousand = Math.floor(rupees / 1000); rupees %= 1000;
  if (crore) parts.push((crore > 999 ? integerWords(crore) : three(crore)) + " Crore");
  if (lakh) parts.push(two(lakh) + " Lakh");
  if (thousand) parts.push(two(thousand) + " Thousand");
  if (rupees) parts.push(three(rupees));
  return parts.join(" ");
}

/** 125000.5 -> "Rupees One Lakh Twenty-Five Thousand and Fifty Paise Only" */
export function amountInWords(amount: number): string {
  const total = round2(Math.abs(amount || 0));
  const rupees = Math.floor(total);
  const paise = Math.round((total - rupees) * 100);
  let words = "Rupees " + (rupees ? integerWords(rupees) : "Zero");
  if (paise) words += " and " + two(paise) + " Paise";
  return words + " Only";
}
