const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r) parts.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : ""));
  return parts.join(" ");
}

/** 1234.5 → "One Thousand Two Hundred Thirty-Four Dollars and Fifty Cents Only" */
export function amountInWords(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100);
  let whole = Math.floor(cents / 100);
  const c = cents % 100;
  const scales = ["", "Thousand", "Million", "Billion"];
  const parts: string[] = [];
  for (let i = 0; whole > 0 && i < scales.length; i++, whole = Math.floor(whole / 1000)) {
    const chunk = whole % 1000;
    if (chunk) parts.unshift(under1000(chunk) + (scales[i] ? ` ${scales[i]}` : ""));
  }
  const dollars = parts.length ? parts.join(" ") : "Zero";
  return `${dollars} Dollar${Math.floor(cents / 100) === 1 ? "" : "s"}${c ? ` and ${under1000(c)} Cent${c === 1 ? "" : "s"}` : ""} Only`;
}
