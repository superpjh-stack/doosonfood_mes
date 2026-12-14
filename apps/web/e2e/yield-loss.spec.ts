import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("수율 로스 집계·미등록 구분·검색·생산 연결·모바일", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const real = page.waitForResponse(
    (r) => r.url().includes("/business/reports/yield") && r.status() === 200,
  );
  await page.goto("/monitoring/yield");
  const actual = await (await real).json();
  await expect(page.locator(".purchase-context")).toContainText(
    `전체 완료 지시 ${actual.items.length}건`,
  );
  const base = {
    품목코드: "FG-A",
    품목: "시험 제품",
    계획량: "5.000000",
    산출량: "4.000000",
    단위: "KG",
    손실: "1.000000",
    사유: "시험 손실",
    실적구분: "입력 실적",
    "지시 대비 양품률 (%)": "80.00",
    "지시 대비 손실률 (%)": "20.00",
  };
  const items = [
    { ...base, id: "loss", 지시: "WO-LOSS" },
    {
      ...base,
      id: "zero",
      지시: "WO-ZERO",
      산출량: "5",
      손실: "0",
      사유: "—",
      "지시 대비 양품률 (%)": "100",
      "지시 대비 손실률 (%)": "0",
    },
    {
      ...base,
      id: "legacy",
      지시: "WO-LEGACY",
      산출량: "5",
      손실: "미등록",
      사유: "—",
      실적구분: "이전 전량 완료 기록",
      "지시 대비 양품률 (%)": "이전 전량 완료 기록",
      "지시 대비 손실률 (%)": "미등록",
    },
  ];
  await page.route("**/business/reports/yield", (route) =>
    route.fulfill({ json: { items, generated_at: new Date().toISOString() } }),
  );
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await page
    .getByRole("button", { name: "손실 발생 1건", exact: true })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("80.00%");
  await expect(page.locator("tbody tr")).toContainText("20.00%");
  await page
    .getByRole("button", { name: "손실 미등록 1건", exact: true })
    .click();
  await expect(page.locator("tbody tr")).toContainText("이전 전량 완료 기록");
  await expect(page.locator("tbody tr").locator("td").nth(5)).toHaveText("—");
  await page
    .getByRole("button", { name: "손실 없음 1건", exact: true })
    .click();
  await expect(page.locator("tbody tr").locator("td").nth(4)).toHaveText(
    "0 KG",
  );
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("수율·로스 검색", { exact: true }).fill("시험 손실");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("수율·로스 검색", { exact: true }).fill("NONE-FOUND");
  await expect(
    page.getByText("검색 조건에 맞는 생산 실적이 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/yield-loss-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../.local/yield-loss-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .locator("tbody tr")
    .filter({ hasText: "WO-LOSS" })
    .getByRole("link", { name: "지시 확인", exact: true })
    .click();
  await expect(page.getByLabel("업무 검색", { exact: true })).toHaveValue(
    "WO-LOSS",
  );
});
