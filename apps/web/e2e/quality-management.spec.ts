import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("품질 3화면 요약·판정 근거·이력·이슈 종결·모바일 (모의 조회)", async ({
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
    version: 1,
    revision: 1,
    created_at: "2026-12-12T15:30:00Z",
    updated_at: "2026-12-12T15:30:00Z",
    title: "모의 점검",
    data: {
      lot_id: "lot",
      order_id: "order",
      standard_id: "std",
      category: "PROCESS",
      measurement: "85",
      evidence: "수동 확인 근거",
    },
    result: {},
  };
  const logs = [
    { ...base, id: "draft", code: "Q-DRAFT", status: "DRAFT" },
    {
      ...base,
      id: "fail",
      code: "Q-FAIL",
      status: "ACTIVE",
      result: {
        inspection_result: "FAIL",
        standard_revision: 2,
        standard_snapshot: { lower: "60", upper: "80", unit: "℃" },
      },
    },
  ];
  await page.route("**/business/records/process_log?*", (r) =>
    r.fulfill({ json: { items: logs, total: 2 } }),
  );
  for (const kind of ["process_log", "ncr"])
    for (const [source, label] of Object.entries({
      lots: "LOT-TEST",
      orders: "WO-TEST",
      standard: "STD-TEST",
    }))
      await page.route(`**/business/options/${kind}/${source}?*`, (r) =>
        r.fulfill({
          json: {
            items: [
              {
                id:
                  source === "lots"
                    ? "lot"
                    : source === "orders"
                      ? "order"
                      : "std",
                label,
                active: true,
              },
            ],
            total: 1,
          },
        }),
      );
  await page.goto("/c/process-log?menu=plan-23");
  const panel = page.locator(".quality-management-page");
  await expect(
    panel.getByRole("button", { name: "전체 기록 2건", exact: true }),
  ).toBeVisible();
  await expect(panel.locator("tbody tr").first()).toContainText("Q-FAIL");
  await expect(panel.locator("tbody tr").first()).toContainText("85 ℃");
  await expect(panel.locator("tbody tr").first()).toContainText("60 ~ 80");
  await panel
    .getByRole("button", { name: "판정 대기 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await panel.getByRole("button", { name: "확정·판정", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "부적합이면 LOT 보류를 생성",
  );
  await page.keyboard.press("Escape");
  await page.goto("/c/process-log?menu=plan-24");
  await expect(panel).toContainText("실제 측정 시각이 아닙니다");
  await expect(
    panel.getByRole("button", { name: "확정·판정", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("등록 시작일").fill("2026-12-13");
  await page.getByLabel("등록 종료일").fill("2026-12-13");
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  await page.getByLabel("등록 시작일").fill("2026-12-14");
  await expect(panel.getByRole("alert")).toBeVisible();
  const issues = [
    {
      ...base,
      id: "ncr-active",
      code: "NCR-A",
      status: "ACTIVE",
      data: {
        lot_id: "lot",
        finding: "포장 파손",
        severity: "CRITICAL",
        containment: "격리 보관",
      },
      result: { hold_id: "hold" },
    },
    {
      ...base,
      id: "ncr-closed",
      code: "NCR-C",
      status: "CLOSED",
      data: {
        lot_id: "lot",
        finding: "확인 완료",
        severity: "CRITICAL",
        containment: "조치 완료",
      },
    },
  ];
  await page.route("**/business/records/ncr?*", (r) =>
    r.fulfill({ json: { items: issues, total: 2 } }),
  );
  await page.goto("/quality/nonconformance?menu=plan-25");
  await expect(
    panel.getByRole("button", { name: "미종결 심각 이슈 1건", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "미종결 심각 이슈 1건", exact: true })
    .click();
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await panel.getByRole("button", { name: "이슈 종결", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("LOT 보류는 유지");
  await expect(
    page.getByRole("dialog").getByLabel("처리 사유·검증 근거", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await page.getByLabel("품질 기록 검색").fill("포장 파손");
  await expect(panel.locator("tbody tr")).toHaveCount(1);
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
    path: "../../.local/quality-management-mobile.png",
    fullPage: true,
  });
});
