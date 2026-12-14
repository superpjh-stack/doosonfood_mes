import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("출하 요약·기간·준비 LOT·확정 입력·모바일 (저장 요청 모의 처리)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const products = [
    {
      id: "p1",
      code: "FG-TEST",
      name: "검증용 죽",
      type: "FG",
      active: true,
      unit_id: "ea",
    },
    {
      id: "raw",
      code: "RAW",
      name: "검증 원료",
      type: "RAW",
      active: true,
      unit_id: "kg",
    },
  ];
  const lots = [
    {
      id: "ready",
      code: "FG-LOT",
      product_id: "p1",
      product_name: "검증용 죽",
      product_code: "FG-TEST",
      balance: "12",
      available_balance: "10",
      unit: "EA",
      held: false,
      inspection_result: "PASS",
    },
    {
      id: "held",
      code: "HOLD-LOT",
      product_id: "p1",
      product_name: "검증용 죽",
      balance: "5",
      available_balance: "0",
      unit: "EA",
      held: true,
      inspection_result: "PASS",
    },
    {
      id: "raw-lot",
      code: "RAW-LOT",
      product_id: "raw",
      balance: "100",
      unit: "KG",
      held: false,
      inspection_result: "PASS",
      available_balance: "100",
    },
  ];
  const shipments = [
    {
      id: "s1",
      code: "SHIP-TEST",
      lot_id: "ready",
      customer_id: "c1",
      quantity: "2",
      created_at: "2026-12-12T15:30:00Z",
    },
  ];
  const sources: Record<string, unknown[]> = {
    products: products,
    "operations/lots": lots,
    "operations/shipments": shipments,
    "masters/customers": [
      { id: "c1", code: "CUSTOMER", name: "검증 거래처", active: true },
    ],
    "masters/units": [
      { id: "ea", code: "EA" },
      { id: "kg", code: "KG" },
    ],
    "masters/warehouses": [],
  };
  for (const [url, items] of Object.entries(sources))
    await page.route(`**/api/v1/${url}?*`, (route) =>
      route.fulfill({ json: { items, total: items.length } }),
    );
  await page.goto("/shipping");
  await expect(page.locator(".shipping-summary")).toContainText(
    "출하 가능 완제품 LOT1",
  );
  const summary = await page.locator(".shipping-summary").boundingBox();
  const filter = await page.getByLabel("출하 시작일").boundingBox();
  expect(summary!.y).toBeLessThan(filter!.y);
  await page.getByLabel("출하 시작일").fill("2026-12-13");
  await page.getByLabel("출하 종료일").fill("2026-12-13");
  await expect(
    page.getByRole("cell", { name: "SHIP-TEST", exact: false }),
  ).toBeVisible();
  await expect(page.locator(".shipping-totals")).toContainText("2 EA");
  await page.getByLabel("출하 시작일").fill("2026-12-14");
  await expect(page.locator(".shipping-page").getByRole("alert")).toContainText(
    "시작일",
  );
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("업무 검색").fill("검증 거래처");
  await expect(
    page.getByRole("cell", { name: "SHIP-TEST", exact: false }),
  ).toBeVisible();
  await page.route("**/api/v1/operations/lots/ready/trace", route => route.fulfill({json:{root_id:"ready",ancestors:[],descendants:[],lots:[lots[0]],edges:[],shipments:[]}}));
  await page.getByRole("link", {name:"LOT 추적",exact:true}).click();
  await expect(page.getByRole("combobox", {name:"추적할 LOT",exact:true})).toHaveValue("ready");
  await expect(page.getByRole("heading", {name:"선택 LOT 및 파생 LOT의 출하 이력"})).toBeVisible();
  await page.goto("/shipping");
  await page
    .getByRole("button", { name: "출하 준비 LOT", exact: true })
    .click();
  await expect(page.locator(".shipping-page tbody tr")).toHaveCount(2);
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "HOLD-LOT" })
      .getByRole("button", { name: "이 LOT 출하" }),
  ).toBeDisabled();
  await page
    .getByRole("row")
    .filter({ hasText: "FG-LOT" })
    .getByRole("button", { name: "이 LOT 출하" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("combobox", { name: "LOT", exact: true }),
  ).toHaveValue("ready");
  await expect(dialog).toContainText("가용 재고 10 EA");
  await expect(
    dialog
      .getByRole("combobox", { name: "LOT", exact: true })
      .locator('option[value="raw-lot"]'),
  ).toHaveCount(0);
  await dialog.getByLabel("출하 번호").fill("SHIP-MOCK");
  await dialog
    .getByRole("combobox", { name: "거래처", exact: true })
    .selectOption("c1");
  await dialog.getByLabel("수량 (품목 기준 단위)", { exact: true }).fill("2");
  let payload: unknown;
  await page.route("**/api/v1/operations/shipments", async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({ json: { id: "mock" } });
  });
  await dialog.getByRole("button", { name: "확정", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(payload).toEqual({
    lot_id: "ready",
    code: "SHIP-MOCK",
    customer_id: "c1",
    quantity: "2",
  });
  await page.screenshot({
    path: "../../.local/shipping-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".sidebar")
        .evaluate((el) => el.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "../../.local/shipping-mobile.png",
    fullPage: true,
  });
});
