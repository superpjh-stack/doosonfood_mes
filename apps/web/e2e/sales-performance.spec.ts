import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("판매 실적 기간·품목 단위별 정확 집계·검색·상세·모바일", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const real = page.waitForResponse(
    (r) =>
      r.url().includes("/business/reports/shipments?") && r.status() === 200,
  );
  await page.goto("/monitoring/sales");
  const actual = await (await real).json();
  await expect(page.locator(".business-metrics > div").first()).toContainText(
    String(actual.items.length),
  );
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const items = [
    {
      id: "s1",
      출하: "SHIP-1",
      시각: today + "T01:00:00+09:00",
      LOT: "LOT-A",
      품목코드: "FG-A",
      품목: "시험 제품 A",
      단위: "KG",
      거래처: "시험 거래처",
      수량: "0.100001",
    },
    {
      id: "s2",
      출하: "SHIP-2",
      시각: today + "T02:00:00+09:00",
      LOT: "LOT-A",
      품목코드: "FG-A",
      품목: "시험 제품 A",
      단위: "KG",
      거래처: "시험 거래처",
      수량: "0.200002",
    },
    {
      id: "s3",
      출하: "SHIP-3",
      시각: today + "T03:00:00+09:00",
      LOT: "LOT-B",
      품목코드: "FG-B",
      품목: "시험 제품 B",
      단위: "EA",
      거래처: "다른 거래처",
      수량: "10",
    },
  ];
  await page.route("**/business/reports/shipments?*", (route) => {
    const u = new URL(route.request().url());
    return route.fulfill({
      json: {
        items,
        generated_at: new Date().toISOString(),
        start_date: u.searchParams.get("start_date"),
        end_date: u.searchParams.get("end_date"),
      },
    });
  });
  await page.getByRole("button", { name: "최근 7일", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  const start = await page
    .getByLabel("조회 시작일", { exact: true })
    .inputValue();
  expect((Date.parse(today) - Date.parse(start)) / 86400000).toBe(6);
  await expect(
    page.locator("tbody tr").filter({ hasText: "FG-A" }),
  ).toContainText("0.300003");
  await expect(
    page.locator("tbody tr").filter({ hasText: "FG-B" }),
  ).toContainText("10");
  await page.getByLabel("실적 검색", { exact: true }).fill("SHIP-1");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("0.100001");
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByRole("button", { name: "출하 상세", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(page.locator("tbody tr").first()).toContainText("SHIP-3");
  await page.getByLabel("실적 검색", { exact: true }).fill("없는-결과");
  await expect(
    page.getByText("검색 조건에 맞는 판매 실적이 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/sales-performance-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByLabel("조회 시작일", { exact: true }).fill("2099-01-01");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "조회 시작일과 종료일",
  );
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/sales-performance-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
});
