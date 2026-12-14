import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
});
test("납기 월 달력·날짜 선택·상태·월 이동·모바일", async ({ page }) => {
  const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Seoul",
    }),
    month = today.slice(0, 7);
  const rows = [
    {
      id: "one",
      번호: "SO-CALENDAR",
      제목: "검증 수주",
      품목: "검증 제품",
      수량: "5",
      단위: "EA",
      납기: month + "-01",
      상태: "ACTIVE",
    },
    {
      id: "two",
      번호: "SO-DONE",
      제목: "완료 수주",
      품목: "제품",
      수량: "2",
      단위: "EA",
      납기: month + "-02",
      상태: "CLOSED",
    },
  ];
  await page.route("**/business/reports/sales", (r) =>
    r.fulfill({ json: { items: rows } }),
  );
  await page.goto("/sales-order/calendar?menu=plan-11");
  const panel = page.locator(".delivery-calendar");
  await expect(
    panel.getByRole("button", { name: "이번 달 수주 2건", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: `${month}-01 수주 1건`, exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.getByRole("link", { name: "수주 확인" })).toHaveAttribute(
    "href",
    "/sales-order?menu=plan-09&q=SO-CALENDAR",
  );
  await page.getByRole("button", { name: "월 전체 보기" }).click();
  await page
    .getByRole("button", { name: "출하 완료 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.locator("tbody")).toContainText("SO-DONE");
  await page.getByRole("button", { name: "다음 달", exact: true }).click();
  await expect(panel).toContainText("선택한 조건의 납기가 없습니다.");
  await page.getByRole("button", { name: "이번 달", exact: true }).click();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("납기 검색").fill("SO-CALENDAR");
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  await expect
    .poll(async () => {
      const box = await page.locator(".sidebar").boundingBox();
      return box ? box.x + box.width : 0;
    })
    .toBeLessThanOrEqual(0);
  await page.getByLabel("납기 검색").blur();
  await page.screenshot({
    path: "../../.local/order-calendar-mobile.png",
    fullPage: true,
  });
});
test("생산계획 요약·필터·등록창 및 수주 이력 범위", async ({ page }) => {
  await page.goto("/production-plan?menu=plan-13");
  const panel = page.locator(".plan-management-page");
  await expect(
    panel.getByRole("heading", { name: "생산계획 목록" }),
  ).toBeVisible();
  await expect(panel).toContainText(
    "생산계획은 수주와 자동 연결되지 않습니다.",
  );
  expect(
    (await panel.locator(".purchase-status-cards").boundingBox())!.y,
  ).toBeLessThan((await page.getByLabel("계획일 시작일").boundingBox())!.y);
  await page.getByLabel("계획일 시작일").fill("2026-12-20");
  await page.getByLabel("계획일 종료일").fill("2026-12-01");
  await expect(panel.getByRole("alert")).toContainText("시작일은 종료일보다");
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page
    .getByRole("button", { name: "새 생산계획 등록", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  const response = page.waitForResponse(
    (r) =>
      r.url().includes("/audit-events?") && r.url().includes("scope=sales"),
  );
  await page.goto("/settings/audit-log?menu=plan-10");
  expect((await response).status()).toBe(200);
  await expect(
    page.getByRole("region", { name: "수주 이력 안내" }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "수주번호·제목" }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "검색어", exact: true })
    .fill("NO-SUCH-SALES-TEST");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.locator("main")).toContainText(
    "검색 조건에 맞는 결과가 없습니다.",
  );
});
