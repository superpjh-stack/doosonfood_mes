import { test, expect, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { businessNav } from "../src/lib/business-navigation";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
}
test("잔여 56개 화면의 API·목록·권한 로딩", async ({ page }) => {
  test.setTimeout(120000);
  await login(page);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  for (const screen of businessNav) {
    await page.goto(screen.path);
    await expect(
      page.getByRole("heading", { name: screen.title, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("데이터를 불러오는 중입니다.", { exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    if (screen.business)
      await expect(
        page.getByRole("button", {
          name: screen.business === "report" ? "새 리포트 작성" : "등록",
          exact: true,
        }),
      ).toBeVisible();
  }
  expect(failures).toEqual([]);
  await page.goto("/dashboard");
  await expect(page.locator(".business-metrics").first()).toBeVisible();
  await page.screenshot({
    path: "../../.local/business-dashboard.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quality/capa");
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../.local/business-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "등록", exact: true }),
  ).toBeFocused();
});
test("문서 저장·확정·불변 개정·검색 새로고침", async ({ page }) => {
  await login(page);
  await page.goto("/document");
  const code = "DOC-" + Date.now();
  let dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await dialog.getByLabel("번호", { exact: true }).fill(code);
  await dialog.getByLabel("제목", { exact: true }).fill("합성 브라우저 문서");
  await dialog.getByLabel("문서 분류", { exact: true }).fill("시험 절차서");
  await dialog
    .getByLabel("문서 본문", { exact: true })
    .fill("합성 시험 문서 본문");
  await dialog.getByLabel("시행일", { exact: true }).fill("2026-12-11");
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByLabel("번호·제목 검색").fill(code);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: code, exact: true }) })
    .getByRole("button", { name: "확정", exact: true })
    .click();
  await dialog.getByRole("button", { name: "처리 확정" }).click();
  await expect(dialog).toContainText("합성 시험 문서 본문");
  await dialog
    .getByRole("button", { name: "닫기", exact: true })
    .last()
    .click();
  await expect(
    page.getByRole("button", { name: "수정", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "새 개정", exact: true }).click();
  await dialog.getByRole("button", { name: "처리 확정" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("번호", { exact: true })).toHaveValue(code);
  await dialog
    .getByLabel("문서 본문", { exact: true })
    .fill("합성 문서 개정 2");
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(page.getByLabel("번호·제목 검색")).toHaveValue(code);
  await expect(
    page.getByRole("cell", { name: "Rev 2", exact: true }),
  ).toBeVisible();
});
test("발주 입고와 AI 로컬 집계 저장", async ({ page }) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const site = me.sites.find((s: { code: string }) => s.code === "DS-DEMO");
  const headers = {
    "X-Site-ID": site.id,
    "X-CSRF-Token": me.csrf_token,
    Origin: "http://localhost:3000",
  };
  const get = async (url: string) =>
    (await page.request.get("/api/v1" + url, { headers })).json();
  const products = await get("/products?type=RAW&page_size=100");
  const raw = products.items[0];
  const customer = (await get("/masters/customers")).items[0];
  const warehouse = (await get("/masters/warehouses")).items[0];
  const code = "PO-" + Date.now();
  const dialog = page.getByRole("dialog");
  await page.goto("/order");
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await dialog.getByLabel("번호", { exact: true }).fill(code);
  await dialog.getByLabel("제목", { exact: true }).fill("합성 브라우저 발주");
  await dialog.getByLabel("거래처", { exact: true }).selectOption(customer.id);
  await dialog.getByLabel("품목", { exact: true }).selectOption(raw.id);
  await dialog.getByLabel("수량 (품목 기준 단위)", { exact: true }).fill("3");
  await dialog.getByLabel("예정일", { exact: true }).fill("2026-12-20");
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByLabel("번호·제목 검색").fill(code);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: code, exact: true }) })
    .getByRole("button", { name: "확정", exact: true })
    .click();
  await dialog.getByRole("button", { name: "처리 확정" }).click();
  await expect(dialog).toContainText("합성 브라우저 발주");
  await dialog
    .getByRole("button", { name: "닫기", exact: true })
    .last()
    .click();
  await page.getByRole("button", { name: "입고 처리", exact: true }).click();
  await dialog.getByLabel("신규 LOT 번호").fill(code + "-LOT");
  await dialog.getByLabel("입고 창고").selectOption(warehouse.id);
  await dialog.getByRole("button", { name: "처리 확정" }).click();
  await expect(dialog).toContainText(code + "-LOT");
  await dialog
    .getByRole("button", { name: "닫기", exact: true })
    .last()
    .click();
  const lots = await get("/operations/lots?q=" + code + "-LOT");
  expect(Number(lots.items[0].balance)).toBe(3);
  await page.goto("/ai/queries");
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await dialog.getByLabel("번호", { exact: true }).fill("Q-" + Date.now());
  await dialog.getByLabel("제목", { exact: true }).fill("합성 재고 집계");
  await dialog.getByLabel("조회 주제").selectOption("INVENTORY");
  await dialog.getByLabel("시작일", { exact: true }).fill("2026-12-01");
  await dialog.getByLabel("종료일", { exact: true }).fill("2026-12-31");
  await dialog.getByLabel("질문·분석 목적").fill("입고 재고 상태 확인");
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "집계 실행", exact: true })
    .first()
    .click();
  await dialog.getByRole("button", { name: "처리 확정" }).click();
  await expect(dialog).toContainText("로컬 집계");
  await expect(dialog).toContainText("집계 근거 건수");
});

test("설비 수집 입력과 이상 카운터 보류", async ({ page }) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const site = me.sites.find((s: { code: string }) => s.code === "DS-DEMO");
  const headers = {
    "X-Site-ID": site.id,
    "X-CSRF-Token": me.csrf_token,
    Origin: "http://localhost:3000",
  };
  const stamp = Date.now();
  async function post(url: string, data: unknown) {
    const response = await page.request.post("/api/v1/business" + url, {
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      data,
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  }
  const line = (
    await (await page.request.get("/api/v1/masters/lines", { headers })).json()
  ).items[0];
  const device = await post("/records/equipment", {
    code: "EQ-" + stamp,
    title: "합성 브라우저 설비",
    data: {
      line_id: line.id,
      model: "SIMULATED",
      serial: "S-" + stamp,
      specification: "합성 수집 검증용",
    },
  });
  await post(`/records/equipment/${device.id}/actions`, {
    version: device.version,
    action: "approve",
  });
  const gateway = await post("/records/gateway", {
    code: "GW-" + stamp,
    title: "합성 브라우저 게이트웨이",
    data: {
      address: "local-test",
      protocol: "HTTP_JSON",
      description: "합성 검증",
    },
  });
  await post(`/records/gateway/${gateway.id}/actions`, {
    version: gateway.version,
    action: "approve",
  });
  await page.goto("/equipment");
  await page.getByRole("button", { name: "수집 이벤트 등록" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("설비", { exact: true }).selectOption(device.id);
  await dialog
    .getByLabel("게이트웨이", { exact: true })
    .selectOption(gateway.id);
  await dialog.getByLabel("누적 카운터").fill("10");
  await dialog.getByLabel("장비 상태").selectOption("RUNNING");
  await dialog.getByRole("button", { name: "수집 기록 저장" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByLabel("결과 검색").fill("EQ-" + stamp);
  await expect(
    page.getByRole("cell", { name: "가동", exact: true }).first(),
  ).toBeVisible();
  await post("/equipment-events", {
    equipment_id: device.id,
    gateway_id: gateway.id,
    event_key: "RESET-" + stamp,
    observed_at: new Date().toISOString(),
    counter: 0,
    status: "RUNNING",
  });
  await page.goto("/equipment/counter-hold");
  await expect(
    page.getByRole("cell", { name: "수집 카운터 검토", exact: false }).first(),
  ).toBeVisible();
});
