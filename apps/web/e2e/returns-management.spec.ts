import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("반품 요약·원출하 누계·기간·격리입고·모바일 (모의 저장)", async ({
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
    kind: "returns",
    revision: 1,
    version: 1,
    title: "모의 반품",
    data: {
      shipment_id: "s1",
      quantity: "3",
      warehouse_id: "w1",
      reason: "포장 확인",
    },
    created_at: "2026-12-12T15:30:00Z",
    updated_at: "2026-12-12T15:30:00Z",
    result: {},
  };
  const rows = [
    { ...base, id: "draft", code: "RT-DRAFT", status: "DRAFT" },
    { ...base, id: "active", code: "RT-ACTIVE", status: "ACTIVE" },
    {
      ...base,
      id: "closed",
      code: "RT-CLOSED",
      status: "CLOSED",
      data: { ...base.data, quantity: "2" },
      result: { lot_id: "return-lot" },
    },
    { ...base, id: "cancel", code: "RT-CANCEL", status: "CANCELLED" },
  ];
  await page.route("**/business/records/returns?*", (route) =>
    route.fulfill({ json: { items: rows, total: 4 } }),
  );
  for (const [source, items] of Object.entries({
    shipments: [{ id: "s1", label: "SHIP-TEST", quantity: "10", active: true }],
    warehouses: [{ id: "w1", label: "WH-TEST · 검증 창고", active: true }],
  }))
    await page.route(`**/business/options/returns/${source}?*`, (route) =>
      route.fulfill({ json: { items, total: items.length } }),
    );
  await page.goto("/shipment/returns");
  const panel = page.locator(".returns-management-page");
  await expect(
    panel.getByRole("button", { name: "전체 반품 4건", exact: true }),
  ).toBeVisible();
  expect(
    (await panel.locator(".purchase-status-cards").boundingBox())!.y,
  ).toBeLessThan((await page.getByLabel("접수 시작일").boundingBox())!.y);
  await expect(panel.locator("tbody tr").first()).toContainText("RT-ACTIVE");
  await expect(panel.locator("tbody tr").first()).toContainText(
    "기입고 2 · 남은 반품 가능 8",
  );
  await page.getByLabel("접수 시작일").fill("2026-12-13");
  await page.getByLabel("접수 종료일").fill("2026-12-13");
  await expect(panel.locator("tbody tr")).toHaveCount(4);
  await page.getByLabel("접수 종료일").fill("2026-12-12");
  await expect(panel.getByRole("alert")).toContainText("접수 시작일");
  await panel.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("반품 검색", { exact: true }).fill("SHIP-TEST 포장");
  await expect(panel.locator("tbody tr")).toHaveCount(4);
  await panel
    .getByRole("button", { name: "격리 입고 완료 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(
    panel.getByRole("link", { name: "반품 LOT 확인" }),
  ).toHaveAttribute("href", "/lot-trace?lot=return-lot");
  await panel.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByRole("button", { name: "새 반품 접수", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByLabel("원 출하", { exact: true })
    .selectOption("s1");
  await expect(page.getByRole("dialog")).toContainText("원 출하 수량: 10");
  await page.keyboard.press("Escape");
  let payload: unknown;
  await page.route("**/business/records/returns/*/actions", async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({
      json: {
        ...base,
        id: "result",
        code: "RT-DONE",
        status: "CLOSED",
        result: { lot_id: "return-lot" },
      },
    });
  });
  await panel
    .getByRole("row")
    .filter({ hasText: "RT-ACTIVE" })
    .getByRole("button", { name: "격리 입고", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("자동으로 품질 보류");
  await page
    .getByRole("dialog")
    .getByLabel("신규 LOT 번호", { exact: true })
    .fill("RT-LOT-NEW");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "처리 확정", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("RT-DONE");
  await page.keyboard.press("Escape");
  expect(payload).toEqual({
    version: 1,
    action: "receive",
    lot_code: "RT-LOT-NEW",
  });
  await page.screenshot({
    path: "../../.local/returns-desktop.png",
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
    path: "../../.local/returns-mobile.png",
    fullPage: true,
  });
});
