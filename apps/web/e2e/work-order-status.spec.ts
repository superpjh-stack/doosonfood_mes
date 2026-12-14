import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("작업지시 현황 상태·실적·미기록·검색·생산 연결·모바일", async ({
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
    (r) => r.url().includes("/business/reports/orders") && r.status() === 200,
  );
  await page.goto("/monitoring/work-orders");
  const data = await (await real).json();
  await expect(page.locator(".purchase-context")).toContainText(
    `전체 작업지시 ${data.items.length}건`,
  );
  const items = [
    {
      id: "ready",
      지시: "WO-READY",
      품목코드: "FG-A",
      품목: "시험 제품",
      수량: "10.500000",
      단위: "KG",
      상태: "RELEASED",
      양품: "",
      손실: "",
      "산출 LOT": "",
    },
    {
      id: "working",
      지시: "WO-WORKING",
      품목코드: "FG-A",
      품목: "시험 제품",
      수량: "10.500000",
      단위: "KG",
      상태: "IN_PROGRESS",
      양품: "",
      손실: "",
      "산출 LOT": "",
    },
    {
      id: "done",
      지시: "WO-DONE",
      품목코드: "FG-A",
      품목: "시험 제품",
      수량: "10.500000",
      단위: "KG",
      상태: "COMPLETED",
      양품: "10.500000",
      손실: "0.000000",
      "산출 LOT": "LOT-DONE",
    },
  ];
  await page.route("**/business/reports/orders", (route) =>
    route.fulfill({ json: { items, generated_at: new Date().toISOString() } }),
  );
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(page.locator("tbody tr").first()).toContainText("WO-WORKING");
  await expect(
    page
      .locator("tbody tr")
      .filter({ hasText: "WO-READY" })
      .locator("td")
      .nth(4),
  ).toHaveText("—");
  await page.getByRole("button", { name: "완료 1건", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").locator("td").nth(5)).toHaveText(
    "0 KG",
  );
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("작업지시 검색", { exact: true }).fill("LOT-DONE");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr a")).toHaveAttribute(
    "href",
    "/production?q=WO-DONE",
  );
  await page.getByLabel("작업지시 검색", { exact: true }).fill("NOT-FOUND");
  await expect(
    page.getByText("검색 조건에 맞는 작업지시가 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "../../.local/work-order-status-desktop.png",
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
    path: "../../.local/work-order-status-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .locator("tbody tr")
    .filter({ hasText: "WO-DONE" })
    .getByRole("link", { name: "지시 확인", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "생산 작업지시", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("업무 검색", { exact: true })).toHaveValue(
    "WO-DONE",
  );
});
