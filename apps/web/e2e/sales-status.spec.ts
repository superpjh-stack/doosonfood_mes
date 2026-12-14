import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("수주 현황 상태·납기·검색·수량·연결·모바일", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const response = page.waitForResponse(
    (r) => r.url().includes("/business/reports/sales") && r.status() === 200,
  );
  await page.goto("/monitoring/sales-order");
  const real = await (await response).json();
  await expect(page.locator(".purchase-context")).toContainText(
    `전체 수주 ${real.items.length}건`,
  );
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const fixture = [
    {
      id: "late",
      번호: "SO-LATE",
      제목: "합성 지연 수주",
      품목: "시험 완제품",
      수량: "12.500000",
      단위: "KG",
      납기: "2000-01-01",
      상태: "ACTIVE",
      이행: "0",
    },
    {
      id: "done",
      번호: "SO-DONE",
      제목: "합성 출하 완료",
      품목: "시험 완제품",
      수량: "12.500000",
      단위: "KG",
      납기: "2000-01-01",
      상태: "CLOSED",
      이행: "12.500000",
    },
    {
      id: "cancel",
      번호: "SO-CANCEL",
      제목: "합성 취소",
      품목: "시험 완제품",
      수량: "1",
      단위: "KG",
      납기: "2000-01-01",
      상태: "CANCELLED",
      이행: "0",
    },
    {
      id: "today",
      번호: "SO-TODAY",
      제목: "합성 오늘 납기",
      품목: "시험 제품",
      수량: "10",
      단위: "EA",
      납기: today,
      상태: "ACTIVE",
      이행: "0",
    },
  ];
  await page.route("**/business/reports/sales", (route) =>
    route.fulfill({
      json: { items: fixture, generated_at: new Date().toISOString() },
    }),
  );
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await expect(page.locator("tbody tr").first()).toContainText("SO-LATE");
  await expect(
    page.getByRole("button", { name: "납기 지연 1건" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "납기 지연 1건" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("납기 시작일", { exact: true }).fill(today);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("오늘 납기");
  await page.getByLabel("납기 종료일", { exact: true }).fill("2000-01-01");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "납기 종료일",
  );
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("수주 검색", { exact: true }).fill("SO-DONE");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("12.5 KG");
  await expect(page.locator("tbody tr a")).toHaveAttribute(
    "href",
    "/sales-order?q=SO-DONE",
  );
  await page.getByLabel("수주 검색", { exact: true }).fill("NO-MATCH");
  await expect(
    page.getByText("검색 조건에 맞는 수주가 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/sales-status-desktop.png",
    animations: "disabled",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../.local/sales-status-mobile.png",
    animations: "disabled",
    fullPage: true,
  });
});
