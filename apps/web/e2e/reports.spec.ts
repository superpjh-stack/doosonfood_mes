import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("정기 리포트 기간 선택·날짜 검증·초안·집계·결과·상태 조회", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  await page.goto("/monitoring/report");
  await page.getByRole("button", { name: "새 리포트 작성" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("번호", { exact: true })).toHaveValue(
    /^REPORT-/,
  );
  await dialog.getByRole("button", { name: "최근 7일", exact: true }).click();
  await expect(dialog.getByLabel("리포트 종류")).toHaveValue("WEEKLY");
  const code = await dialog.getByLabel("번호", { exact: true }).inputValue();
  const start = await dialog.getByLabel("시작일").inputValue();
  const end = await dialog.getByLabel("종료일").inputValue();
  expect((Date.parse(end) - Date.parse(start)) / 86400000).toBe(6);
  await dialog.getByLabel("종료일").fill("2000-01-01");
  await dialog.getByRole("button", { name: "초안 저장", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "시작일과 종료일을 확인",
  );
  await dialog.getByLabel("종료일").fill(end);
  await dialog.getByRole("button", { name: "초안 저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("번호·제목 검색").fill(code);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: code });
  await expect(row).toContainText("집계 대기");
  await row.getByRole("button", { name: "집계 실행", exact: true }).click();
  await dialog.getByRole("button", { name: "처리 확정", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "집계 결과", exact: true }),
  ).toBeVisible();
  await expect(dialog.locator(".business-metrics")).toBeVisible();
  await dialog
    .getByRole("button", { name: "닫기", exact: true })
    .last()
    .click();
  await page.getByRole("button", { name: "집계 완료", exact: true }).click();
  await expect(
    row.getByRole("button", { name: "결과 보기", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/status=CLOSED/);
  await expect(
    page.getByText("데이터를 불러오는 중입니다.", { exact: true }),
  ).toHaveCount(0);
  await expect(row).toContainText("집계 완료");
  await page.screenshot({
    path: "../../.local/reports-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "새 리포트 작성" }).click();
  await expect(
    dialog.getByRole("button", { name: "초안 저장", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../.local/reports-mobile.png",
    fullPage: true,
  });
});
