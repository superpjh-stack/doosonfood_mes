import { test, expect } from "@playwright/test";
import { quantityValue, quantityText } from "../src/lib/production-quantity";
test("자재·손실 합계가 소수 6자리와 최대 수량에서도 정확하다", () => {
  expect(quantityValue("0.1")! + quantityValue("0.2")!).toBe(
    quantityValue("0.3"),
  );
  expect(
    quantityText(
      quantityValue("999999999999.999999")! -
        quantityValue("999999999999.999998")!,
    ),
  ).toBe("0.000001");
  expect(
    quantityText(quantityValue("1.000001")! + quantityValue("2.999999")!),
  ).toBe("4");
  for (const input of [
    "",
    "-1",
    "NaN",
    "Infinity",
    "0.0000001",
    "1000000000000",
  ])
    expect(quantityValue(input)).toBeNull();
});
