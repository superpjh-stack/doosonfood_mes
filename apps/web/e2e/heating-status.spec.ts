import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("가열조리 미수집 표시·명시적 설비 선택·지연 경고·모바일", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  await page.goto("/c/equipment-monitoring?menu=plan-22");
  await expect(
    page.getByRole("heading", { name: "가열조리가동현황조회", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".heating-metrics article")).toHaveCount(4);
  await expect(page.locator(".heating-metrics strong")).toHaveText([
    "—",
    "—",
    "—",
    "—",
  ]);
  await expect(
    page.getByRole("combobox", { name: "참고 설비", exact: true }),
  ).toHaveValue("");
  await expect(page.locator(".heating-device")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "공정기록 확인 →" }),
  ).toBeVisible();
  const device = {
    id: "test",
    설비: "TEST-COOK",
    이름: "모의 가열 설비",
    "장비 분류": "생산 설비",
    "생산 라인": "검증 라인",
    "수집 상태": "수집 지연",
    "가동 상태": "RUNNING",
    "마지막 수신": "2026-12-12T00:00:00Z",
    "마지막 관측": "2026-12-12T00:00:00Z",
    카운터: "12",
    "수집 건수": "1",
  };
  await page.route("**/business/reports/telemetry", (r) =>
    r.fulfill({
      json: {
        items: [
          device,
          { ...device, id: "network", "장비 분류": "운영·네트워크" },
        ],
        generated_at: new Date().toISOString(),
      },
    }),
  );
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(
    page
      .getByRole("combobox", { name: "참고 설비", exact: true })
      .locator("option"),
  ).toHaveCount(2);
  await page
    .getByRole("combobox", { name: "참고 설비", exact: true })
    .selectOption("test");
  await expect(page.locator(".heating-device")).toContainText(
    "현재 상태로 판단하지 마세요",
  );
  await expect(page.locator(".heating-device")).toContainText("12");
  await expect(page.locator(".heating-metrics strong")).toHaveText([
    "—",
    "—",
    "—",
    "—",
  ]);
  await expect(
    page.getByRole("link", { name: "선택 설비 정보 확인 →" }),
  ).toHaveAttribute("href", "/equipment/master?q=TEST-COOK");
  await page.getByRole("button", { name: "선택·검색 초기화" }).click();
  await page.getByLabel("설비 검색").fill("NO-MATCH");
  await expect(page.locator(".heating-reference")).toContainText(
    "검색 조건에 맞는 설비가 없습니다.",
  );
  await page.getByRole("button", { name: "선택·검색 초기화" }).click();
  await page
    .getByRole("combobox", { name: "참고 설비", exact: true })
    .selectOption("test");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const b = await page.locator(".sidebar").boundingBox();
      return b ? b.x + b.width : 0;
    })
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
    path: "../../.local/heating-status-mobile.png",
    fullPage: true,
  });
});
