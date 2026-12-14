import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("설비관리 5화면 상태·점검·보전·비가동 집계·모바일 (모의 조회, 쓰기 없음)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  await page.goto("/c/equipment-monitoring?menu=plan-38");
  await expect(
    page.getByRole("heading", { name: "설비가동현황조회", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "수집 이벤트 등록", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "설비 점검·조치 연결" }),
  ).toBeVisible();
  const base = {
    version: 1,
    revision: 1,
    title: "검증 기록",
    created_at: "2026-12-13T00:00:00Z",
    updated_at: "2026-12-13T00:00:00Z",
    data: {
      equipment_id: "eq",
      performed_date: "2026-12-13",
      result: "FAIL",
      checks: "점검 확인 근거",
      downtime_minutes: "15",
      cause: "모의 원인",
      work: "모의 조치",
    },
    result: {},
  };
  const rows = [
    {
      ...base,
      id: "draft",
      code: "TEST-DRAFT",
      status: "DRAFT",
      data: { ...base.data, downtime_minutes: "999" },
    },
    { ...base, id: "active", code: "TEST-ACTIVE", status: "ACTIVE" },
    {
      ...base,
      id: "closed",
      code: "TEST-CLOSED",
      status: "CLOSED",
      data: { ...base.data, result: "PASS", downtime_minutes: "25" },
    },
    {
      ...base,
      id: "cancel",
      code: "TEST-CANCEL",
      status: "CANCELLED",
      data: { ...base.data, downtime_minutes: "888" },
    },
  ];
  for (const kind of ["check", "maintenance"]) {
    await page.route(`**/business/records/${kind}?*`, (r) =>
      r.fulfill({ json: { items: rows, total: 4 } }),
    );
    await page.route(`**/business/options/${kind}/equipment?*`, (r) =>
      r.fulfill({
        json: {
          items: [{ id: "eq", label: "EQ-TEST · 모의 설비", active: true }],
          total: 1,
        },
      }),
    );
  }
  for (const [url, key] of [
    ["/equipment/check", "plan-39"],
    ["/equipment/check", "plan-40"],
    ["/maintenance", "plan-41"],
    ["/maintenance", "plan-42"],
  ]) {
    await page.goto(`${url}?menu=${key}`);
    const panel = page.locator(".equipment-maintenance-page");
    await expect(panel.locator("tbody tr")).toHaveCount(4);
    const maintenance = url === "/maintenance",
      history = ["plan-40", "plan-42"].includes(key);
    if (maintenance)
      await expect(panel.getByRole("status")).toContainText("40분");
    else
      await expect(
        panel.getByRole("button", { name: "확정 부적합 1건", exact: true }),
      ).toBeVisible();
    if (history) {
      await expect(
        panel.getByRole("button", { name: "기록 확정", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", {
          name: maintenance ? "설비 이상·보전 등록" : "설비 점검 등록",
          exact: true,
        }),
      ).toHaveCount(0);
    } else {
      await panel
        .getByRole("button", { name: "확정 대기 1건", exact: true })
        .click();
      await expect(panel.locator("tbody tr")).toHaveCount(1);
      await panel
        .getByRole("button", { name: "기록 확정", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await panel
        .getByRole("button", { name: "검색 초기화", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: maintenance ? "설비 이상·보전 등록" : "설비 점검 등록",
          exact: true,
        })
        .click();
      await expect(
        page
          .getByRole("dialog")
          .getByRole("combobox", { name: "설비", exact: true }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await page
      .getByLabel(maintenance ? "작업 시작일" : "점검 시작일")
      .fill("2026-12-14");
    await page
      .getByLabel(maintenance ? "작업 종료일" : "점검 종료일")
      .fill("2026-12-13");
    await expect(panel.getByRole("alert")).toBeVisible();
    await panel
      .getByRole("button", { name: "검색 초기화", exact: true })
      .click();
    await page.getByLabel("설비 업무 검색").fill("EQ-TEST");
    await expect(panel.locator("tbody tr")).toHaveCount(4);
  }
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
    path: "../../.local/equipment-management-mobile.png",
    fullPage: true,
  });
});
