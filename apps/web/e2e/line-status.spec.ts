import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("라인별 현황·미지정·지연 상태 분리·검색·모바일 (모의 조회)", async ({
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
    "장비 분류": "생산 설비",
    "공정·용도": "충진",
    "관리 항목": "카운터",
    모델: "TEST",
    "등록 상태": "확정",
    상태: "RUNNING",
    카운터: "10",
    "수집 상태": "정상 수신",
    "가동 상태": "RUNNING",
    "마지막 관측": new Date().toISOString(),
    "마지막 수신": new Date().toISOString(),
    "수집 건수": "1",
    "라인 ID": "line-a",
    "생산 라인": "생산 A라인",
  };
  const items = [
    { ...base, id: "a", 설비: "EQ-A", 이름: "검증 정상 설비" },
    {
      ...base,
      id: "b",
      설비: "EQ-B",
      이름: "검증 지연 설비",
      "수집 상태": "수집 지연",
    },
    {
      ...base,
      id: "c",
      설비: "EQ-C",
      이름: "검증 준비 설비",
      "라인 ID": "",
      "생산 라인": "라인 미지정",
      "수집 상태": "연결 준비",
      "가동 상태": "—",
      카운터: "—",
      "마지막 수신": "—",
      "마지막 관측": "—",
      "수집 건수": "0",
    },
  ];
  await page.route("**/business/reports/telemetry", (r) =>
    r.fulfill({ json: { items, generated_at: new Date().toISOString() } }),
  );
  await page.goto("/c/equipment-monitoring?menu=plan-21");
  await expect(
    page.getByRole("heading", { name: "라인가동현황조회", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "수집 이벤트 등록", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".line-status-card")).toHaveCount(2);
  const line = page
    .locator(".line-status-card")
    .filter({ hasText: "생산 A라인" });
  await expect(line).toContainText("등록 장비 2대");
  await expect(line.locator("dl div").first()).toContainText("1대");
  await expect(
    page.getByRole("button", { name: "정상 수신·가동 중 1대", exact: true }),
  ).toBeVisible();
  await line.click();
  await expect(page.locator(".equipment-card")).toHaveCount(2);
  await page
    .getByRole("button", { name: "정상 수신·가동 중 1대", exact: true })
    .click();
  await expect(page.locator(".equipment-card")).toHaveCount(1);
  await expect(page.locator(".equipment-card")).toContainText("EQ-A");
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page
    .getByRole("combobox", { name: "생산 라인", exact: true })
    .selectOption("unassigned");
  await expect(page.locator(".equipment-card")).toHaveCount(1);
  await expect(page.locator(".equipment-card")).toContainText("연결 준비");
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("설비 검색", { exact: true }).fill("생산 A라인");
  await expect(page.locator(".equipment-card")).toHaveCount(2);
  await page.getByRole("button", { name: "표로 비교", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByRole("button", { name: "상세 카드", exact: true }).click();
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
    path: "../../.local/line-status-mobile.png",
    fullPage: true,
  });
});
