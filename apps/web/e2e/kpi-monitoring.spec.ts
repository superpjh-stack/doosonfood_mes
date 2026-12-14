import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("KPI 3화면 목표·실적 구분·단위·기간·목표관리·모바일 (모의 조회)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const summary = [
    {
      label: "작업지시 완료율 (전체)",
      value: "75",
      unit: "%",
      basis: "전체 완료 지시 / 전체 지시",
      target: "90",
    },
    {
      label: "기간 검사 적합률",
      value: "80",
      unit: "%",
      basis: "기간 적합 검사 건 / 기간 검사 건 (재검 포함)",
    },
    {
      label: "기간 출하",
      value: "3",
      unit: "건",
      basis: "선택 기간 확정 출하 건",
    },
    {
      label: "미해결 보류",
      value: "2",
      unit: "건",
      basis: "현재 미해결 원인별 보류",
    },
  ];
  await page.route("**/business/reports/production_summary?*", (r) => {
    const u = new URL(r.request().url());
    return r.fulfill({
      json: {
        summary,
        items: [
          { id: "ea", 거래: "PRODUCTION", 수량: "20", 단위: "EA" },
          { id: "kg", 거래: "PRODUCTION", 수량: "5", 단위: "KG" },
          { id: "receipt", 거래: "RECEIPT", 수량: "999", 단위: "KG" },
        ],
        start_date: u.searchParams.get("start_date"),
        end_date: u.searchParams.get("end_date"),
        generated_at: new Date().toISOString(),
        evidence: { movement_ids: ["m1", "m2", "m3"] },
      },
    });
  });
  await page.goto("/ai/summary/production?menu=plan-35");
  await expect(
    page.getByRole("heading", { name: "생산성KPI조회", exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("tbody")).not.toContainText("999");
  await expect(
    page.getByRole("region", { name: "사업계획서 KPI 목표" }),
  ).toContainText("4,500 개/시간");
  await expect(page.locator(".kpi-actuals")).toContainText(
    "작업지시 완료율 (전체)",
  );
  expect((await page.locator(".kpi-actuals").boundingBox())!.y).toBeLessThan(
    (await page.getByLabel("집계 시작일").boundingBox())!.y,
  );
  await page.getByLabel("집계 검색").fill("KG");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("집계 시작일").fill("2026-12-20");
  await page.getByLabel("집계 종료일").fill("2026-12-01");
  await expect(
    page.locator(".kpi-report-page").getByRole("alert"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "인쇄", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "이번 달", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.route("**/business/reports/quality_summary?*", (r) =>
    r.fulfill({
      json: {
        summary,
        items: [
          { id: "PASS", 판정: "PASS", "검사 건수": "8" },
          { id: "FAIL", 판정: "FAIL", "검사 건수": "2" },
        ],
        start_date: "2026-12-01",
        end_date: "2026-12-13",
        generated_at: new Date().toISOString(),
        evidence: { inspection_ids: ["i1"] },
      },
    }),
  );
  await page.goto("/ai/summary/defect?menu=plan-36");
  await expect(page.locator(".kpi-actuals")).toContainText("80");
  await expect(page.locator(".kpi-plan")).toContainText("3.8 %");
  await expect(page.locator(".kpi-plan")).toContainText(
    "공정 투입 수량 기준 불량률과 다릅니다",
  );
  await expect(page.locator("tbody tr")).toHaveCount(2);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const base = {
    version: 1,
    revision: 1,
    title: "모의 목표",
    result: {},
    data: {
      metric: "WORK_ORDER_COMPLETION",
      target: "90",
      start_date: today,
      end_date: today,
    },
  };
  const rows = [
    { ...base, id: "active", code: "KPI-A", status: "ACTIVE" },
    {
      ...base,
      id: "draft",
      code: "KPI-D",
      status: "DRAFT",
      data: { ...base.data, metric: "HOURLY_PRODUCTION", target: "4500" },
    },
    {
      ...base,
      id: "old",
      code: "KPI-OLD",
      status: "ACTIVE",
      data: { ...base.data, start_date: "2020-01-01", end_date: "2020-12-31" },
    },
  ];
  await page.route("**/business/records/kpi?*", (r) =>
    r.fulfill({ json: { items: rows, total: 3 } }),
  );
  await page.goto("/settings/kpi-target?menu=plan-37");
  const panel = page.locator(".kpi-management-page");
  await expect(
    panel.getByRole("button", { name: "오늘 적용 기간 1건", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "기간 종료 1건", exact: true })
    .click();
  await expect(panel.locator("tbody")).toContainText("KPI-OLD");
  await page
    .getByRole("button", { name: "KPI 목표 등록", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "지표", exact: true })
    .selectOption("HOURLY_PRODUCTION");
  await expect(dialog).toContainText("개/시간");
  await expect(dialog).toContainText("실제 달성률은 아직 계산하지 않습니다");
  await page.keyboard.press("Escape");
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
    path: "../../.local/kpi-monitoring-mobile.png",
    fullPage: true,
  });
});
