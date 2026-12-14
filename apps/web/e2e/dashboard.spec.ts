import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("운영 대시보드 기간·지표 기준·검색·업무 연결·모바일", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.locator(".dashboard-metrics article")).toHaveCount(4);
  await expect(page.locator(".dashboard-context")).toContainText("한국 표준시");
  await expect(
    page.getByRole("button", { name: "오늘", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const wait = page.waitForResponse(
    (r) =>
      r.url().includes("/business/reports/dashboard?") && r.status() === 200,
  );
  await page.getByRole("button", { name: "최근 7일", exact: true }).click();
  const data = await (await wait).json();
  expect(
    (Date.parse(data.end_date) - Date.parse(data.start_date)) / 86400000,
  ).toBe(6);
  await expect(page.locator(".dashboard-context")).toContainText(
    data.start_date,
  );
  for (let i = 0; i < 4; i++)
    await expect(
      page.locator(".dashboard-metrics article > strong").nth(i),
    ).toContainText(data.summary[i].value);
  await page
    .getByLabel("결과 검색", { exact: true })
    .fill("NO-MATCH-DASHBOARD");
  await expect(
    page.getByText("검색 조건에 맞는 결과가 없습니다.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".dashboard-metrics article")).toHaveCount(4);
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await expect(page.getByLabel("결과 검색", { exact: true })).toHaveValue("");
  await page.getByText("집계 기준과 근거 건수 확인", { exact: true }).click();
  await expect(
    page.getByText("검사·출하·재고 거래는 선택 기간 기준입니다.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/dashboard-desktop.png",
    animations: "disabled",
    fullPage: true,
  });
  await page.getByLabel("시작일", { exact: true }).fill("2099-01-01");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "시작일과 종료일",
  );
  await expect(
    page.getByRole("button", { name: "새로고침", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(page.locator(".dashboard-metrics article")).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/dashboard-mobile.png",
    animations: "disabled",
    fullPage: true,
  });
  await page
    .locator(".dashboard-metrics")
    .getByRole("link", { name: "생산 작업지시", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "생산 작업지시", exact: true }),
  ).toBeVisible();
});
