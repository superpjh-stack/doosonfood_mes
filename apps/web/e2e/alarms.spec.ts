import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("알람 실데이터·유형·검색·페이지·업무 연결·빈 상태·모바일", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const real = page.waitForResponse(
    (r) => r.url().includes("/business/reports/alarms") && r.status() === 200,
  );
  await page.goto("/alarms");
  const data = await (await real).json();
  await expect(page.locator(".alarm-context")).toContainText(
    `전체 알람 ${data.items.length}건`,
  );
  await expect(page.getByLabel("시작일", { exact: true })).toHaveCount(0);
  let fixture = [
    ...Array.from({ length: 11 }, (_, i) => ({
      id: `h${i}`,
      유형: "품질 보류",
      대상: `TEST-LOT-${i}`,
      내용: "합성 알람: 검사 결과 확인",
      상태: "미해결",
    })),
    {
      id: "due",
      유형: "기한 초과",
      대상: "TEST-GAUGE",
      내용: "교정 기한 확인",
      상태: "미처리",
      source_kind: "instrument",
    },
  ];
  await page.route("**/business/reports/alarms", (route) =>
    route.fulfill({
      json: { items: fixture, generated_at: new Date().toISOString() },
    }),
  );
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(page.locator(".alarm-card")).toHaveCount(10);
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.locator(".alarm-card")).toHaveCount(2);
  await page.getByRole("button", { name: "기한 초과 1건" }).click();
  await expect(page.locator(".alarm-card")).toHaveCount(1);
  await expect(page.locator(".alarm-card a")).toHaveAttribute(
    "href",
    /q=TEST-GAUGE/,
  );
  await page.getByLabel("알람 검색", { exact: true }).fill("없는-알람");
  await expect(
    page.getByText("검색 조건에 맞는 알람이 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await expect(page.locator(".alarm-card")).toHaveCount(10);
  await page.screenshot({
    path: "../../.local/alarms-desktop.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../.local/alarms-mobile.png",
    animations: "disabled",
  });
  fixture = [];
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(
    page.getByText("현재 확인이 필요한 알람이 없습니다.", { exact: true }),
  ).toBeVisible();
});
