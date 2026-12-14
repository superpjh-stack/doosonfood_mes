import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("재고물류 4화면 유형 분리·가용량·거래요약·기간·상세·모바일", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const base = {
    warehouse_id: "wh",
    product_name: "검증 품목",
    product_id: "product",
    unit: "KG",
    balance: "8",
    available_balance: "5",
    inspection_result: "PASS",
    held: false,
    created_at: "2026-12-12T23:30:00Z",
  };
  const lots = [
    {
      ...base,
      id: "raw",
      code: "RAW-LOT",
      product_code: "RAW",
      product_type: "RAW",
    },
    {
      ...base,
      id: "pack",
      code: "PACK-LOT",
      product_code: "PACK",
      product_type: "PACK",
      available_balance: "0",
      held: true,
    },
    {
      ...base,
      id: "fg",
      code: "FG-LOT",
      product_code: "FG",
      product_type: "FG",
      unit: "EA",
    },
    {
      ...base,
      id: "wip",
      code: "WIP-LOT",
      product_code: "WIP",
      product_type: "WIP",
    },
  ];
  const movements = [
    {
      id: "receipt",
      lot_id: "raw",
      kind: "RECEIPT",
      quantity: "10",
      reference: "RECEIPT-DOC",
      created_at: "2026-12-12T23:30:00Z",
    },
    {
      id: "issue",
      lot_id: "raw",
      kind: "ISSUE",
      quantity: "-2",
      reference: "WORK-ORDER",
      created_at: "2026-12-13T01:00:00Z",
    },
    {
      id: "production",
      lot_id: "fg",
      kind: "PRODUCTION",
      quantity: "8",
      reference: "WORK-ORDER",
      created_at: "2026-12-13T02:00:00Z",
    },
  ];
  await page.route("**/operations/lots?*", (r) =>
    r.fulfill({ json: { items: lots, total: 4 } }),
  );
  await page.route("**/operations/movements?*", (r) =>
    r.fulfill({ json: { items: movements, total: 3 } }),
  );
  await page.route("**/masters/warehouses?*", (r) =>
    r.fulfill({
      json: {
        items: [{ id: "wh", name: "검증 창고", active: true }],
        total: 1,
      },
    }),
  );
  await page.goto("/inventory/raw-material?menu=plan-14");
  const panel = page.locator(".inventory-panel");
  await expect(
    panel.getByRole("button", { name: "전체 LOT 2건", exact: true }),
  ).toBeVisible();
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  await expect(panel.locator("tbody")).not.toContainText("FG-LOT");
  await expect(panel.locator("tbody")).not.toContainText("WIP-LOT");
  await panel.getByRole("button", { name: "보류 중 1건", exact: true }).click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.locator("tbody")).toContainText("PACK-LOT");
  await panel
    .getByRole("button", { name: "전체 LOT 2건", exact: true })
    .click();
  const rawRow = panel.locator("tbody tr").filter({ hasText: "RAW-LOT" });
  await rawRow.getByRole("button", { name: "재고 상세" }).click();
  await expect(page.getByRole("dialog")).toContainText("8 KG");
  await expect(page.getByRole("dialog")).toContainText("5 KG");
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "LOT 이력 추적" }),
  ).toHaveAttribute("href", "/lot-trace?lot=raw");
  await page.getByRole("button", { name: "이 LOT 입출고 보기" }).click();
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  await page.goto("/inventory/finished?menu=plan-15");
  await expect(
    panel.getByRole("button", { name: "전체 LOT 1건", exact: true }),
  ).toBeVisible();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.locator("tbody")).toContainText("FG-LOT");
  await expect(
    panel.getByRole("button", { name: "원부재료 입고" }),
  ).toHaveCount(0);
  await expect(
    panel.getByRole("link", { name: "출하 준비 확인 →" }),
  ).toBeVisible();
  await page.goto("/inventory/movements?menu=plan-16");
  await expect(
    panel.getByRole("button", { name: "전체 거래 3건", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "자재 투입 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.locator("tbody")).toContainText("−2");
  await expect(panel.locator("tbody")).toContainText("재고 감소");
  await panel.getByRole("button", { name: "검색 초기화" }).click();
  await page.goto("/inventory/receipts?menu=plan-17");
  await expect(
    panel.getByRole("button", { name: "전체 입고 1건", exact: true }),
  ).toBeVisible();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.locator("tbody")).toContainText("10");
  expect(
    (await panel.getByLabel("거래 이력 요약").boundingBox())!.y,
  ).toBeLessThan(
    (await page.getByLabel("시작일", { exact: true }).boundingBox())!.y,
  );
  await page.getByLabel("시작일", { exact: true }).fill("2026-12-13");
  await page.getByLabel("종료일", { exact: true }).fill("2026-12-13");
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("시작일", { exact: true }).fill("2026-12-14");
  await expect(panel.getByRole("alert")).toBeVisible();
  await panel.getByRole("button", { name: "검색 초기화" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const b = await page.locator(".sidebar").boundingBox();
      return b ? b.x + b.width : 0;
    })
    .toBeLessThanOrEqual(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "../../.local/inventory-logistics-mobile.png",
    fullPage: true,
  });
});
