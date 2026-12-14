import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("POP 6화면·라인 연결·발주 처리 안내·모바일 (조회 전용)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  await page.goto("/monitoring/work-orders?menu=plan-43");
  await expect(
    page.getByRole("heading", { name: "작업지시서목록", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "POP 작업 이동" }).getByRole("link"),
  ).toHaveCount(6);
  await page.route("**/masters/lines?*", (r) =>
    r.fulfill({
      json: {
        items: [
          { id: "l1", code: "LINE-1", name: "검증 1라인", active: true },
          { id: "l2", code: "LINE-2", name: "검증 2라인", active: false },
        ],
        total: 2,
      },
    }),
  );
  await page.route("**/business/records/plan?*", (r) =>
    r.fulfill({
      json: {
        items: [
          {
            id: "p1",
            code: "PLAN-1",
            title: "연결 계획",
            status: "CLOSED",
            data: { line_id: "l1", due_date: "2026-12-13" },
            result: { order_code: "WO-TEST" },
          },
          {
            id: "p2",
            code: "PLAN-2",
            title: "다른 라인",
            status: "DRAFT",
            data: { line_id: "l2", due_date: "2026-12-13" },
            result: {},
          },
        ],
        total: 2,
      },
    }),
  );
  await page.goto("/factory-line?menu=plan-44");
  await page
    .getByRole("button", { name: "검증 1라인 LINE-1 사용 중", exact: true })
    .click();
  await expect(page.locator(".pop-lines tbody tr")).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "WO-TEST 진행 확인" }),
  ).toHaveAttribute("href", "/production?menu=plan-45&q=WO-TEST");
  await page
    .getByRole("button", {
      name: "검증 2라인 LINE-2 사용 중지 · 이력 조회",
      exact: true,
    })
    .click();
  await expect(page.locator(".pop-lines tbody")).toContainText("PLAN-2");
  await expect(page.locator(".pop-lines tbody")).not.toContainText("PLAN-1");
  await page.goto("/production?menu=plan-45");
  await expect(page.locator(".pop-workspace")).toContainText("양품·손실 기록");
  await expect(page.locator(".pop-mode")).toBeVisible();
  await page.goto("/c/equipment-monitoring?menu=plan-46");
  await expect(
    page.getByRole("heading", { name: "설비목록", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "수집 이벤트 등록", exact: true }),
  ).toHaveCount(0);
  const base = {
    version: 1,
    revision: 1,
    title: "검증 발주",
    data: {
      partner_id: "c1",
      product_id: "p1",
      quantity: "12.5",
      due_date: "2020-01-01",
    },
    result: {},
  };
  await page.route("**/business/records/purchase?*", (r) =>
    r.fulfill({
      json: {
        items: [
          { ...base, id: "d", code: "PO-DRAFT", status: "DRAFT" },
          { ...base, id: "a", code: "PO-ACTIVE", status: "ACTIVE" },
          { ...base, id: "c", code: "PO-CLOSED", status: "CLOSED" },
        ],
        total: 3,
      },
    }),
  );
  await page.goto("/order?menu=plan-47");
  const panel = page.locator(".purchase-management-page");
  await expect(
    panel.getByRole("button", { name: "전체 발주 3건", exact: true }),
  ).toBeVisible();
  await expect(panel.locator("tbody tr").first()).toContainText("PO-ACTIVE");
  await panel
    .getByRole("button", { name: "입고 대기 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await panel.getByRole("button", { name: "입고 처리", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("LOT");
  await expect(page.getByRole("dialog")).toContainText("창고");
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("입고 예정일 시작일").fill("2026-12-20");
  await page.getByLabel("입고 예정일 종료일").fill("2026-12-01");
  await expect(panel.getByRole("alert")).toBeVisible();
  await page.goto("/sales-order?menu=plan-48");
  await expect(page.locator(".sales-management-page")).toBeVisible();
  await expect(page.locator(".pop-workspace")).toContainText("별도 출고지시서");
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
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "../../.local/pop-workspace-mobile.png",
    fullPage: true,
  });
});
