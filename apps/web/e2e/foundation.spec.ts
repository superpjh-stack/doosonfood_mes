import { test, expect, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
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
test("로그인·워크스페이스·목록과 화면 폭", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "워크스페이스 로그인" }),
  ).toBeVisible();
  await page.screenshot({
    path: "../../.local/login.png",
    fullPage: true,
    animations: "disabled",
  });
  await login(page);
  await expect(
    page.locator(".metric").first().locator("strong"),
  ).not.toHaveText("—품목");
  await page.screenshot({
    path: "../../.local/workspace.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .locator(".nav-section > summary")
    .filter({ hasText: "기준정보" })
    .click();
  await page.getByRole("link", { name: "품목마스터", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "품목마스터", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "FG-001", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "../../.local/products.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "../../.local/products-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "메뉴 열기" }).click();
  await expect(
    page.getByRole("link", { name: "BOM 관리", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "BOM 관리", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "BOM 관리", exact: true }),
  ).toBeVisible();
});
test("품목 생성·개정 발행·BOM 구성·발행", async ({ page }) => {
  await login(page);
  await page.goto("/product");
  await page.getByRole("button", { name: "품목 등록" }).click();
  const code = "E2E-" + Date.now();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("코드").fill(code);
  await dialog.getByLabel("품목명").fill("브라우저 검증 품목");
  await dialog.getByLabel("품목 유형").selectOption("FG");
  await dialog.getByLabel("기본 단위").selectOption({ label: "EA · 개" });
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "브라우저 검증 품목", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "발행", exact: true }).click();
  await page.getByRole("button", { name: "발행 확정" }).click();
  await expect(page.getByRole("button", { name: "BOM 작성" })).toBeVisible();
  await page.getByRole("button", { name: "BOM 작성" }).click();
  await expect(page.getByRole("heading", { name: "자재 구성" })).toBeVisible();
  await page.getByRole("button", { name: "자재 추가" }).click();
  await page
    .getByLabel("자재 1", { exact: true })
    .selectOption({ label: "RM-001 · 유기농 쌀 (예시)" });
  await page.getByLabel("소요량 1").fill("0.2");
  await page.getByRole("button", { name: "구성 저장" }).click();
  await expect(page.getByText("BOM 자재 구성을 저장했습니다.")).toBeVisible();
  await page.getByRole("button", { name: "BOM 발행", exact: true }).click();
  await page.getByRole("button", { name: "발행 확정" }).click();
  await expect(page.getByText("BOM을 발행했습니다.")).toBeVisible();
  await expect(page.getByRole("button", { name: "구성 저장" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("0.200000", { exact: true })).toBeVisible();
});
test("입력 오류 후 복구·필터 새로고침 유지", async ({ page }) => {
  await login(page);
  await page.goto("/factory-line");
  await page.getByRole("button", { name: "새로 등록" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("코드").fill("LN-01");
  await d.getByLabel("이름").fill("중복 오류 확인");
  await d.getByRole("button", { name: "저장", exact: true }).click();
  await expect(d.getByRole("alert")).toBeVisible();
  await expect(d.getByLabel("이름")).toHaveValue("중복 오류 확인");
  await d.getByLabel("코드").fill("CHECK-" + Date.now());
  await d.getByRole("button", { name: "저장", exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.getByLabel("검색어").fill("중복 오류 확인");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page).toHaveURL(/q=/);
  await page.reload();
  await expect(page.getByLabel("검색어")).toHaveValue("중복 오류 확인");
  await expect(
    page.getByRole("cell", { name: "중복 오류 확인", exact: true }).first(),
  ).toBeVisible();
});
test("전체 단계 A 화면에서 API 오류 없이 로딩", async ({ page }) => {
  await login(page);
  for (const url of [
    "/master-code",
    "/unit-conversion",
    "/unit-conversion?tab=conversions",
    "/customer",
    "/warehouse",
    "/process",
    "/worker",
    "/site",
    "/settings/users",
    "/settings/permissions",
    "/settings/user-permissions",
    "/settings/audit-log",
    "/settings/profile",
  ]) {
    await page.goto(url);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "데이터를 불러오는 중" }),
    ).toHaveCount(0);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  }
});
test("키보드 모달 닫기와 로그아웃", async ({ page }) => {
  await login(page);
  await page.goto("/product");
  const button = page.getByRole("button", { name: "품목 등록" });
  await button.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button).toBeFocused();
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(
    page.getByRole("heading", { name: "워크스페이스 로그인" }),
  ).toBeVisible();
  await page.goto("/product");
  await expect(
    page.getByRole("heading", { name: "워크스페이스 로그인" }),
  ).toBeVisible();
});
test("사용자 등록과 조회 역할의 버튼·직접 쓰기 차단", async ({ page }) => {
  await login(page);
  await page.goto("/settings/users");
  await page.getByRole("button", { name: "사용자 등록" }).click();
  const d = page.getByRole("dialog");
  const username = "viewer" + Date.now();
  const password = "Viewer-" + Date.now() + "-Test";
  await d.getByRole("textbox", { name: "아이디", exact: true }).fill(username);
  await d.getByLabel("초기 비밀번호 (12자 이상)").fill(password);
  await d
    .getByRole("textbox", { name: "이름", exact: true })
    .fill("조회 검증 사용자");
  await d.getByLabel("조회 전용", { exact: true }).check();
  await d.getByRole("button", { name: "저장", exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole("button", { name: "로그아웃" }).click();
  await page.getByLabel("아이디", { exact: true }).fill(username);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.locator("main h1")).toBeVisible();
  await page.goto("/product");
  await expect(
    page.getByRole("heading", { name: "품목마스터", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "품목 등록" })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "사용자 관리", exact: true }),
  ).toHaveCount(0);
  const status = await page.evaluate(async () => {
    const me = await (await fetch("/api/v1/auth/me")).json();
    return (
      await fetch("/api/v1/products", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Site-ID": me.sites[0].id,
          "X-CSRF-Token": me.csrf_token,
        },
        body: JSON.stringify({
          code: "FORBIDDEN",
          name: "권한 검증",
          type: "RAW",
          unit_id: "invalid",
        }),
      })
    ).status;
  });
  expect(status).toBe(403);
});
