import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("수주 요약·납기·검색·승인·출하 전달·모바일 (모의 저장)", async ({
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
    kind: "sales",
    revision: 1,
    version: 1,
    result: {},
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    title: "모의 수주",
    data: {
      partner_id: "c1",
      product_id: "p1",
      quantity: "12.5",
      due_date: "2020-01-01",
    },
  };
  const rows = [
    { ...base, id: "draft", code: "SO-DRAFT", status: "DRAFT" },
    { ...base, id: "active", code: "SO-ACTIVE", status: "ACTIVE" },
    {
      ...base,
      id: "closed",
      code: "SO-CLOSED",
      status: "CLOSED",
      result: { shipment_code: "SHIP-DONE" },
    },
    { ...base, id: "cancel", code: "SO-CANCEL", status: "CANCELLED" },
  ];
  await page.route("**/business/records/sales?*", (route) =>
    route.fulfill({ json: { items: rows, total: rows.length } }),
  );
  for (const [source, items] of Object.entries({
    customers: [{ id: "c1", label: "C1 · 검증 거래처", active: true }],
    products: [{ id: "p1", label: "P1 · 검증 완제품", active: true }],
    lots: [{ id: "lot1", label: "LOT-TEST", active: true }],
  }))
    await page.route(`**/business/options/sales/${source}?*`, (route) =>
      route.fulfill({ json: { items, total: items.length } }),
    );
  await page.goto("/sales-order");
  const panel = page.locator(".sales-management-page");
  await expect(
    panel.getByRole("button", { name: "전체 수주 4건", exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "납기 지연 1건", exact: true }),
  ).toBeVisible();
  expect(
    (await panel.locator(".purchase-status-cards").boundingBox())!.y,
  ).toBeLessThan((await page.getByLabel("납기 시작일").boundingBox())!.y);
  await expect(panel.locator("tbody tr").first()).toContainText("SO-ACTIVE");
  await page
    .getByLabel("수주 검색", { exact: true })
    .fill("검증 거래처 검증 완제품");
  await expect(panel.locator("tbody tr")).toHaveCount(4);
  await panel
    .getByRole("button", { name: "납기 지연 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await panel.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("납기 시작일").fill("2026-12-20");
  await page.getByLabel("납기 종료일").fill("2026-12-01");
  await expect(panel.getByRole("alert")).toContainText("시작일");
  await panel.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByRole("button", { name: "새 수주 등록", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("수주 초안");
  await page.keyboard.press("Escape");
  let payload: Record<string, unknown> = {};
  await page.route("**/business/records/sales/*/actions", async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({
      json: { ...base, status: "CLOSED", id: "closed", code: "SO-DONE" },
    });
  });
  await panel
    .getByRole("row")
    .filter({ hasText: "SO-DRAFT" })
    .getByRole("button", { name: "수주 승인", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("12.5");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "처리 확정", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("SO-DONE");
  await page.keyboard.press("Escape");
  expect(payload.action).toBe("approve");
  expect(payload.version).toBe(1);
  await panel
    .getByRole("row")
    .filter({ hasText: "SO-ACTIVE" })
    .getByRole("button", { name: "출하 처리", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "부분 출하는 지원하지 않습니다",
  );
  await page
    .getByRole("dialog")
    .getByLabel("출하 LOT", { exact: true })
    .selectOption("lot1");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "처리 확정", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("SO-DONE");
  await page.keyboard.press("Escape");
  expect(payload).toEqual({ version: 1, action: "ship", lot_id: "lot1" });
  await page.screenshot({
    path: "../../.local/sales-management-desktop.png",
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
    path: "../../.local/sales-management-mobile.png",
    fullPage: true,
  });
});
