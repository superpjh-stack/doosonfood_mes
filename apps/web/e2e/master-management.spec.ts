import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("기준정보 8개 화면 요약·상태 필터·등록 폼·모바일 조회", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const screens = [
    ["/product", "품목"],
    ["/bom", "BOM"],
    ["/document", "작업표준"],
    ["/quality/inspection-standard", "품질기준"],
    ["/customer", "거래처"],
    ["/worker", "작업자"],
    ["/master-code", "공통코드"],
    ["/equipment/master", "설비"],
  ];
  for (const [index, [url, name]] of screens.entries()) {
    await page.goto(`${url}?menu=plan-${String(index + 1).padStart(2, "0")}`);
    const summary = page.getByRole("region", {
      name: `${name} 현황`,
      exact: true,
    });
    await expect(summary).toBeVisible();
    await expect(summary.locator(".master-summary")).not.toContainText("—");
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    const search = page.getByRole("textbox", {
      name:
        index < 2 || (index >= 4 && index <= 6) ? "검색어" : "번호·제목 검색",
      exact: true,
    });
    expect((await summary.boundingBox())!.y).toBeLessThan(
      (await search.boundingBox())!.y,
    );
    await summary.locator("button").nth(1).click();
    await expect(summary.locator("button").nth(1)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(summary.locator(".master-summary")).not.toContainText("—");
    await summary.locator("button").first().click();
    await expect(summary.locator(".master-summary")).not.toContainText("—");
    await page
      .getByRole("button", {
        name: name === "BOM" ? "BOM 작성" : `${name} 등록`,
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(summary).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
});
