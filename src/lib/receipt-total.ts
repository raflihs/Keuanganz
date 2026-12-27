const totalLabels = [
  /\bgrand\s*total\b/i,
  /\btotal\s*(?:pembayaran|tagihan|bayar|belanja|amount\s*due)?\b/i,
  /\bjumlah\s*(?:pembayaran|tagihan|bayar)?\b/i,
  /\bamount\s*(?:due|payable)\b/i,
];

function parseReceiptAmount(value: string) {
  const digits = value.replace(/[^\d.,]/g, "");
  if (!digits) return null;

  const lastSeparator = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
  const decimals = lastSeparator >= 0 ? digits.length - lastSeparator - 1 : 0;
  const amount = decimals > 0 && decimals < 3
    ? Number(digits.slice(0, lastSeparator).replace(/[.,]/g, "") + "." + digits.slice(lastSeparator + 1))
    : Number(digits.replace(/[.,]/g, ""));
  return Number.isSafeInteger(Math.round(amount)) && amount > 0 ? Math.round(amount) : null;
}

export function extractReceiptTotal(text: string) {
  const candidates = text.split(/\r?\n/).flatMap((line, index) => {
    if (/\b(?:sub[\s-]?total|discount|diskon|change|kembali|cash|tunai)\b/i.test(line)) return [];
    const priority = totalLabels.findIndex((label) => label.test(line));
    if (priority < 0) return [];
    const amounts = [...line.matchAll(/(?:rp\.?\s*)?(\d[\d.,]*)/gi)];
    const value = amounts.at(-1)?.[1];
    const amount = value ? parseReceiptAmount(value) : null;
    return amount === null ? [] : [{ amount, priority, index }];
  });

  candidates.sort((left, right) => left.priority - right.priority || right.index - left.index);
  return candidates[0]?.amount ?? null;
}
