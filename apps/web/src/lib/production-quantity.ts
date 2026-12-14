// PostgreSQL Numeric(18, 6)와 같은 정밀도로 입력 합계를 비교한다.
export function quantityValue(value: unknown): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(value ?? ""));
  return match
    ? BigInt(match[1]) * BigInt(1000000) +
        BigInt((match[2] || "").padEnd(6, "0"))
    : null;
}
export function quantityText(value: bigint): string {
  const negative = value < BigInt(0);
  const absolute = negative ? -value : value;
  const fraction = String(absolute % BigInt(1000000))
    .padStart(6, "0")
    .replace(/0+$/, "");
  return `${negative ? "−" : ""}${absolute / BigInt(1000000)}${fraction ? "." + fraction : ""}`;
}
