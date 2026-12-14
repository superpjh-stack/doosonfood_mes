import { test, expect, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { nav } from "../src/lib/navigation";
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
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/auth/login") &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "로그인", exact: true }).click(),
  ]);
  // 전체 UI 순회는 로그인 제한을 존중하고, 제한 창이 지난 뒤 한 번 재시도한다.
  if (response.status() === 429) {
    test.setTimeout(test.info().timeout + 65000);
    await page.waitForTimeout(60000);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
  }
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
}
test("메뉴 검색·빈 결과·안내·검색 초기화와 모바일 탐색", async ({ page }) => {
  await login(page);
  const search = page.getByRole("textbox", { name: "메뉴 검색", exact: true });
  await search.fill("없는메뉴-xyz");
  await expect(
    page
      .getByRole("navigation", { name: "주 메뉴" })
      .getByText("일치하는 메뉴가 없습니다."),
  ).toBeVisible();
  await search.press("Escape");
  await search.fill("품목");
  await page
    .getByRole("navigation", { name: "주 메뉴" })
    .getByRole("link", { name: "품목마스터", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "품목마스터", exact: true }),
  ).toBeVisible();
  await expect(search).toHaveValue("");
  await page.locator(".menu-guide > summary").click();
  await expect(
    page.getByText("기준 단위를 먼저 등록하세요.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "검색어", exact: true })
    .fill("NOT-EXIST-UX-TEST");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(
    page.getByText("검색 조건에 맞는 결과가 없습니다."),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "검색어", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByText("검색 조건에 맞는 결과가 없습니다."),
  ).not.toBeVisible();
  await page.goto("/order?q=NOT-EXIST-UX-TEST&status=DRAFT");
  await expect(
    page.getByText("검색 조건에 맞는 결과가 없습니다."),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "번호·제목 검색", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("combobox", { name: "업무 상태", exact: true }),
  ).toHaveValue("");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "메뉴 열기", exact: true }).click();
  await search.fill("출하 관리");
  await page
    .getByRole("navigation", { name: "주 메뉴" })
    .getByRole("link", { name: "출하 관리", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "출하 관리", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".sidebar")).not.toHaveClass(/open/);
  await page.waitForLoadState("networkidle");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "../../.local/usability-mobile.png",
    fullPage: true,
  });
});
test("모든 메뉴의 안내·본문·API 오류 확인", async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.url().includes("/api/v1/") && r.status() >= 400)
      errors.push(r.status() + " " + r.url());
  });
  for (const item of nav) {
    await page.goto(item.path);
    await page.waitForLoadState("networkidle");
    if (item.path !== "/") {
      await expect(page.locator(".menu-guide > summary")).toContainText(
        item.title,
      );
      await page.locator(".menu-guide > summary").click();
      await expect(page.locator(".menu-guide ol li")).toHaveCount(3);
    }
    await expect(page.locator("#main")).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "주 메뉴" })
        .locator('[aria-current="page"]'),
    ).toHaveText(item.title);
  }
  expect(errors).toEqual([]);
  await page.goto("/production");
  await page.locator(".menu-guide > summary").click();
  await page.screenshot({
    path: "../../.local/usability-desktop.png",
    fullPage: true,
  });
});
