import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("X-Ray 3화면 확정 불합격 분리·재검 LOT·보류 해제창·모바일 (모의 조회)", async ({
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
    title: "모의 X-Ray",
    created_at: "2026-12-12T15:30:00Z",
    updated_at: "2026-12-12T15:30:00Z",
    data: {
      lot_id: "lot1",
      equipment_id: "eq",
      result: "PASS",
      rejected_count: "0",
      evidence: "검증 근거",
    },
    result: {},
  };
  const rows = [
    { ...base, id: "pass", code: "XR-PASS", status: "ACTIVE" },
    {
      ...base,
      id: "fail",
      code: "XR-FAIL",
      status: "ACTIVE",
      data: { ...base.data, result: "FAIL" },
    },
    {
      ...base,
      id: "count",
      code: "XR-COUNT",
      status: "ACTIVE",
      data: { ...base.data, lot_id: "lot2", rejected_count: "2" },
    },
    {
      ...base,
      id: "draft",
      code: "XR-DRAFT",
      status: "DRAFT",
      data: { ...base.data, result: "FAIL" },
    },
    {
      ...base,
      id: "cancel",
      code: "XR-CANCEL",
      status: "CANCELLED",
      data: { ...base.data, result: "FAIL" },
    },
  ];
  await page.route("**/business/records/xray?*", (r) =>
    r.fulfill({ json: { items: rows, total: rows.length } }),
  );
  for (const [source, items] of Object.entries({
    lots: [
      { id: "lot1", label: "LOT-1", active: true },
      { id: "lot2", label: "LOT-2", active: true },
    ],
    equipment: [{ id: "eq", label: "XR-EQ", active: true }],
  }))
    await page.route(`**/business/options/xray/${source}?*`, (r) =>
      r.fulfill({ json: { items, total: items.length } }),
    );
  await page.goto("/quality/xray?menu=plan-26");
  const panel = page.locator(".xray-management-page");
  await expect(
    panel.getByRole("button", { name: "불합격 확인 2건", exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "확정 대기 1건", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "확정 대기 1건", exact: true })
    .click();
  await expect(panel.locator("tbody")).toContainText("미확정");
  await panel.getByRole("button", { name: "검사 확정", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/quality/xray?menu=plan-27");
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  await expect(panel.locator("tbody")).not.toContainText("XR-DRAFT");
  await expect(panel.locator("tbody")).not.toContainText("XR-CANCEL");
  await expect(
    page.getByRole("button", { name: "X-Ray 검사 등록", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("등록 시작일").fill("2026-12-13");
  await page.getByLabel("등록 종료일").fill("2026-12-13");
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  const lots = [
    {
      id: "lot1",
      code: "LOT-1",
      product_name: "제품1",
      product_code: "P1",
      unit: "EA",
      balance: "5",
    },
    {
      id: "lot2",
      code: "LOT-2",
      product_name: "제품2",
      product_code: "P2",
      unit: "EA",
      balance: "5",
    },
    { id: "other", code: "OTHER", product_name: "기타" },
  ];
  await page.route("**/operations/lots?*", (r) =>
    r.fulfill({ json: { items: lots, total: 3 } }),
  );
  await page.route("**/operations/holds?*", (r) =>
    r.fulfill({
      json: {
        items: [
          {
            id: "h1",
            lot_id: "lot1",
            reason: "X-Ray 불합격",
            created_at: base.created_at,
            released_at: null,
          },
          {
            id: "h2",
            lot_id: "other",
            reason: "무관한 보류",
            created_at: base.created_at,
          },
        ],
        total: 2,
      },
    }),
  );
  await page.route("**/operations/inspections?*", (r) =>
    r.fulfill({
      json: {
        items: [
          {
            id: "i1",
            lot_id: "lot1",
            result: "PASS",
            evidence: "재검 근거",
            created_at: base.created_at,
          },
        ],
        total: 1,
      },
    }),
  );
  await panel
    .locator("tbody tr")
    .filter({ hasText: "XR-FAIL" })
    .getByRole("link", { name: "재검·보류 확인" })
    .click();
  const review = page.locator(".xray-reinspection-page");
  await expect(
    review.getByRole("combobox", { name: "재검 대상 LOT", exact: true }),
  ).toHaveValue("lot1");
  await expect(review).toContainText("폐기 재고 차감은 미구현");
  await expect(review.locator("tbody tr")).toHaveCount(1);
  await expect(review.locator("tbody")).not.toContainText("무관한 보류");
  await review
    .getByRole("button", { name: "선택 LOT 재검 기록", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("combobox", { name: "LOT", exact: true }),
  ).toHaveValue("lot1");
  await page.keyboard.press("Escape");
  await review
    .getByRole("button", { name: "보류 해제 검토", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByLabel("조치 내용·해제 근거", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await review.getByRole("button", { name: "검사 이력", exact: true }).click();
  await expect(review.locator("tbody")).toContainText("적합");
  await expect(review).toContainText("유지 중 보류1건");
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
    document
      .querySelectorAll(".table-scroll")
      .forEach((el) => (el.scrollLeft = 0));
  });
  await page.screenshot({
    path: "../../.local/xray-management-mobile.png",
    fullPage: true,
  });
});
