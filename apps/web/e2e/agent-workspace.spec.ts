import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("Agent 8화면·질문 저장/수정/분석·근거·보고서·오류·모바일 (모의 API)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const result = {
    mode: "LOCAL_AGGREGATE",
    text: "검증 응답: 생산 입고 120 KG",
    notice: "로컬 집계 근거",
    evidence: {
      movement_ids: ["move-1"],
      inspection_ids: [],
      order_ids: ["wo-1"],
    },
  };
  const base = {
    kind: "query",
    version: 1,
    revision: 1,
    created_at: "2026-12-13T01:00:00Z",
    updated_at: "2026-12-13T01:00:00Z",
    data: {
      topic: "PRODUCTION",
      question: "생산량을 확인해주세요",
      start_date: "2026-12-01",
      end_date: "2026-12-13",
    },
  };
  const rows = [
    {
      ...base,
      id: "draft",
      code: "ASK-DRAFT",
      title: "검증 질문 초안",
      status: "DRAFT",
      result: {},
    },
    {
      ...base,
      id: "closed",
      code: "ASK-DONE",
      title: "검증 분석 완료",
      status: "CLOSED",
      result,
    },
    {
      ...base,
      id: "cancel",
      code: "ASK-CANCEL",
      title: "취소 기록",
      status: "CANCELLED",
      result: {},
    },
  ];
  await page.route("**/business/records/report?*", (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  let saved: Record<string, unknown> = {};
  let reportSaved: Record<string, unknown> = {};
  let failAnalysis = false;
  await page.route("**/business/records/query**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "GET")
      return route.fulfill({ json: { items: rows, total: rows.length } });
    const body = req.postDataJSON();
    if (url.pathname.endsWith("/actions")) {
      if (failAnalysis)
        return route.fulfill({
          status: 503,
          json: { error: { message: "검증용 분석 실패" } },
        });
      const row = rows.find((r) => url.pathname.includes(`/${r.id}/`))!;
      Object.assign(row, {
        status: body.action === "cancel" ? "CANCELLED" : "CLOSED",
        result: body.action === "cancel" ? {} : result,
        version: row.version + 1,
      });
      return route.fulfill({ json: row });
    }
    saved = body;
    if (req.method() === "PUT") {
      const row = rows.find((r) => url.pathname.endsWith(`/${r.id}`))!;
      Object.assign(row, body, { version: row.version + 1 });
      return route.fulfill({ json: row });
    }
    const row = { ...base, ...body, id: "new", status: "DRAFT", result: {} };
    rows.unshift(row);
    return route.fulfill({ json: row });
  });
  await page.goto("/ai/queries?menu=plan-49");
  await expect(
    page.getByRole("navigation", { name: "Agent 화면 이동" }).getByRole("link"),
  ).toHaveCount(8);
  await page.getByRole("button", { name: "품질", exact: true }).click();
  await page.getByRole("button", { name: /추천 질문 사용/ }).click();
  await expect(page.getByLabel("질문·분석 목적", { exact: true })).toHaveValue(
    /검사 적합/,
  );
  await page
    .getByRole("button", { name: "질문 저장하고 검토", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("지정된 공급자");
  expect((saved.data as Record<string, string>).topic).toBe("QUALITY");
  failAnalysis = true;
  await page.getByRole("button", { name: "분석 실행", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("검증용 분석 실패");
  failAnalysis = false;
  await page.getByRole("button", { name: "분석 실행", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("article", { name: "분석 결과 상세" }),
  ).toContainText("검증 응답");
  await page.getByRole("button", { name: /검증 질문 초안/ }).click();
  await page.getByRole("button", { name: "질문 수정", exact: true }).click();
  await page
    .getByLabel("질문·분석 목적", { exact: true })
    .fill("수정한 생산 질문");
  await page
    .getByRole("button", { name: "질문 수정하고 검토", exact: true })
    .click();
  expect(saved.version).toBe(1);
  await page.getByRole("button", { name: "나중에 실행", exact: true }).click();
  await page.getByRole("button", { name: "초안 취소", exact: true }).click();
  await page.getByLabel("취소 사유").fill("검증용 취소");
  await page.getByRole("button", { name: "취소 확정", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/ai/answers?menu=plan-50");
  await expect(page.locator(".agent-record-list>button")).toHaveCount(2);
  await page.getByLabel("질문·응답 검색").fill("검증 분석 완료");
  await expect(page.locator(".agent-record-list>button")).toHaveCount(1);
  await page.getByText("기간 재고 이동", { exact: false }).click();
  await expect(page.getByText("move-1", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "../../.local/agent-answers-desktop.png",
    fullPage: true,
  });
  const summaries = [
    {
      label: "작업지시 완료율 (전체)",
      value: "75",
      unit: "%",
      basis: "전체 완료 지시 / 전체 지시",
    },
    {
      label: "기간 검사 적합률",
      value: "80",
      unit: "%",
      basis: "기간 검사 건 기준 (재검 포함)",
    },
    { label: "기간 출하", value: "5", unit: "건", basis: "기간 확정 출하" },
    { label: "미해결 보류", value: "2", unit: "건", basis: "현재 상태" },
  ];
  await page.route("**/business/reports/*?*", (route) => {
    const u = new URL(route.request().url());
    const view = u.pathname.split("/").pop();
    return route.fulfill({
      json: {
        summary: summaries,
        items:
          view === "production_summary"
            ? [
                { id: "kg", 거래: "PRODUCTION", 수량: "120", 단위: "KG" },
                { id: "ea", 거래: "PRODUCTION", 수량: "40", 단위: "EA" },
                { id: "in", 거래: "RECEIPT", 수량: "999", 단위: "KG" },
              ]
            : view === "quality_summary"
              ? [
                  { id: "pass", 판정: "PASS", "검사 건수": "8" },
                  { id: "fail", 판정: "FAIL", "검사 건수": "2" },
                ]
              : view === "downtime_summary"
                ? [
                    {
                      id: "m1",
                      보전: "M1",
                      작업일: "2026-12-13",
                      "비가동 분": "20",
                      원인: "모의 점검",
                    },
                    {
                      id: "m2",
                      보전: "M2",
                      작업일: "2026-12-13",
                      "비가동 분": "35",
                      원인: "모의 정비",
                    },
                  ]
                : [],
        evidence: result.evidence,
        notice: "선택 사업장 집계",
        generated_at: "2026-12-13T01:00:00Z",
        start_date: u.searchParams.get("start_date"),
        end_date: u.searchParams.get("end_date"),
      },
    });
  });
  for (const [url, key] of [
    ["/ai/summary/production", "51"],
    ["/ai/summary/defect", "52"],
    ["/ai/summary/downtime", "53"],
    ["/ai/reports/daily", "54"],
    ["/ai/reports/weekly", "55"],
  ]) {
    await page.goto(`${url}?menu=plan-${key}`);
    await expect(page.locator(".agent-insights")).toBeVisible();
    expect(
      (await page.locator(".agent-insights").boundingBox())!.y,
    ).toBeLessThan(
      (await page.getByLabel("시작일", { exact: true }).boundingBox())!.y,
    );
    if (key === "51") {
      await expect(page.locator(".agent-insight-values")).toContainText("120");
      await expect(page.locator(".agent-report-paper")).not.toContainText(
        "999",
      );
    }
    if (key === "52") await expect(page.getByRole("meter")).toHaveCount(2);
    if (key === "53")
      await expect(page.locator(".agent-insight-values")).toContainText("55");
    await page.getByLabel("시작일", { exact: true }).fill("2026-12-20");
    await page.getByLabel("종료일", { exact: true }).fill("2026-12-01");
    await expect(
      page.locator(".agent-workspace").getByRole("alert"),
    ).toContainText("366일");
    await expect(page.locator(".agent-report-paper")).toHaveCount(0);
    await page
      .getByRole("button", {
        name: key === "55" ? "최근 7일" : "오늘",
        exact: true,
      })
      .click();
    await expect(page.locator(".agent-report-paper")).toBeVisible();
  }
  await page.route("**/business/records/report**", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        json: {
          items: [
            {
              ...base,
              kind: "report",
              id: "report",
              code: "REPORT-TEST",
              title: "검증 주간 리포트",
              data: reportSaved.data,
              status: "CLOSED",
              result,
            },
          ],
          total: 1,
        },
      });
    const body = route.request().postDataJSON();
    if (route.request().url().endsWith("/actions"))
      return route.fulfill({
        json: {
          ...base,
          id: "report",
          code: "REPORT-TEST",
          title: "검증 주간 리포트",
          data: reportSaved.data,
          status: "CLOSED",
          result,
        },
      });
    reportSaved = body;
    return route.fulfill({
      json: { ...base, ...body, id: "report", status: "DRAFT", result: {} },
    });
  });
  await page
    .getByRole("button", { name: "보고서 초안 저장", exact: true })
    .click();
  await page.getByRole("button", { name: "분석 실행", exact: true }).click();
  expect((reportSaved.data as Record<string, string>).period).toBe("WEEKLY");
  await expect(
    page.getByRole("article", { name: "분석 결과 상세" }),
  ).toContainText("검증 응답");
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "../../.local/agent-report-desktop.png",
    fullPage: true,
  });
  await page.goto("/ai/history?menu=plan-56");
  await expect(page.locator(".agent-history")).toBeVisible();
  await expect(
    page
      .locator(".agent-record-list")
      .getByRole("button", { name: /검증 주간 리포트/ }),
  ).toBeVisible();
  await page.getByLabel("분석 상태").selectOption("CANCELLED");
  await expect(page.locator(".agent-record-list>button")).toHaveCount(2);
  await page.goto("/ai/queries?menu=plan-49");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".sidebar")
        .evaluate((el) => el.getBoundingClientRect().right),
    )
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
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  expect(
    await page
      .locator(".agent-record-list>button")
      .evaluateAll((nodes) =>
        nodes.every((n) => n.scrollHeight <= n.clientHeight + 1),
      ),
  ).toBeTruthy();
  await page.screenshot({
    path: "../../.local/agent-query-mobile.png",
    fullPage: true,
  });
  await page.route("**/business/records/query**", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { message: "검증 조회 실패" } },
    }),
  );
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(
    page.locator(".agent-workspace").getByRole("alert"),
  ).toContainText("검증 조회 실패");
  await expect(page.locator(".agent-reader")).toHaveCount(0);
});
