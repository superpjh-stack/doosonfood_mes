import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { planNav, planGroups, extraNav } from "../src/lib/plan-navigation";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("계획서 12분류·57메뉴·추가업무·탭·모바일", async ({ page }) => {
  expect(planNav).toHaveLength(57);
  expect(planGroups).toHaveLength(12);
  expect(new Set(planNav.map((n) => n.path)).size).toBe(57);
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드", exact: true }),
  ).toBeVisible();
  const menu = page.getByRole("navigation", { name: "주 메뉴" });
  await expect(menu.locator("summary .nav-group-title")).toHaveText([
    ...planGroups,
    "추가 업무",
  ]);
  for (const group of planGroups) {
    const section = menu.locator("details").filter({
      has: page.locator("summary .nav-group-title", {
        hasText: new RegExp(
          "^" + group.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$",
        ),
      }),
    });
    expect(await section.locator("a").allTextContents()).toEqual(
      planNav.filter((n) => n.planGroup === group).map((n) => n.title),
    );
  }
  expect(extraNav.some((n) => n.path === "/shipment/returns")).toBe(true);
  await page
    .getByRole("textbox", { name: "메뉴 검색", exact: true })
    .fill("수주등록조회");
  await page
    .getByRole("textbox", { name: "메뉴 검색", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "수주등록조회", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "열린 화면" })
      .getByRole("link", { name: "수주등록조회", exact: true }),
  ).toBeVisible();
  const pending = planNav.find((n) => n.pending)!;
  await page.goto(pending.path);
  await expect(
    page.getByRole("heading", { name: "데이터백업이력조회", exact: true }),
  ).toBeVisible();
  await expect(page.locator("main")).toContainText("구현되지 않았습니다");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "메뉴 열기", exact: true }).click();
  await expect(menu.locator("summary")).toHaveCount(13);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator(".sidebar")).toHaveCSS(
    "transform",
    "matrix(1, 0, 0, 1, 0, 0)",
  );
  await page.screenshot({
    path: "../../.local/plan-review/plan-menu-mobile.png",
    fullPage: true,
  });
});
test("계획서 메뉴 57개 연결 조회 (업무 쓰기 없음)", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드", exact: true }),
  ).toBeVisible();
  for (const item of planNav) {
    await page.goto(item.path);
    if (item.planGroup === "Agent") {
      await expect(page.locator(".agent-header h1")).toHaveText(item.title);
      await expect(
        page.getByRole("navigation", { name: "Agent 화면 이동" }),
      ).toBeVisible();
    } else
      await expect(page.locator(".plan-menu-context")).toContainText(
        item.title,
      );
    await expect(page.locator("main h1")).toBeVisible();
    await expect(
      page
        .locator("main")
        .getByText("데이터를 불러오는 중입니다.", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText("화면을 찾을 수 없습니다.", { exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("main [role=alert]")).toHaveCount(0);
  }
});
