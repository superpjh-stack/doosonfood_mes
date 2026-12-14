import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("시스템 6화면 계정·역할 필터·권한 검색·로그 기간·백업 구분 (쓰기 없음)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const roles = [
    {
      id: "admin-role",
      name: "기본 관리자",
      protected: true,
      permissions: ["access.read", "access.write"],
      version: 1,
    },
    {
      id: "custom",
      name: "검증 조회 역할",
      protected: false,
      permissions: ["product.read"],
      version: 1,
    },
  ];
  const users = [
    {
      id: "u1",
      username: "test-active",
      name: "검증 사용자",
      roles: ["검증 조회 역할"],
      role_ids: ["custom"],
      permissions: ["product.read"],
      active: true,
      version: 1,
    },
    {
      id: "u2",
      username: "test-disabled",
      name: "중지 사용자",
      roles: ["검증 조회 역할"],
      role_ids: ["custom"],
      permissions: ["product.read"],
      active: false,
      version: 1,
    },
  ];
  await page.route("**/api/v1/users", (r) =>
    r.fulfill({ json: { items: users } }),
  );
  await page.route("**/api/v1/roles", (r) =>
    r.fulfill({ json: { items: roles } }),
  );
  for (const key of ["plan-29", "plan-30"]) {
    await page.goto(`/settings/users?menu=${key}`);
    await expect(
      page.getByRole("button", { name: "전체 계정 2개", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "사용 중지 1개", exact: true })
      .click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody")).toContainText("test-disabled");
    await page
      .getByRole("button", { name: "사용자 등록", exact: true })
      .click();
    await expect(
      page.getByRole("dialog").getByLabel("초기 비밀번호 (12자 이상)"),
    ).toBeVisible();
    await page.keyboard.press("Escape");
  }
  for (const key of ["plan-31", "plan-32"]) {
    await page.goto(`/settings/permissions?menu=${key}`);
    await expect(
      page.getByRole("button", { name: "전체 역할 2개", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "사용자 정의 1개", exact: true })
      .click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.locator(".system-permissions summary").click();
    await expect(page.locator("tbody")).toContainText("품목·BOM 조회");
    await page
      .getByRole("button", { name: "권한그룹 등록", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("허용 권한 검색", { exact: true })
      .fill("product.read");
    await expect(dialog.locator('input[type="checkbox"]')).toHaveCount(1);
    await dialog.locator('input[type="checkbox"]').check();
    await dialog.getByRole("button", { name: "목록 전체 보기" }).click();
    await expect(dialog).toContainText("선택 1개");
    await page.keyboard.press("Escape");
  }
  await page.goto("/settings/audit-log?menu=plan-33");
  await expect(
    page.getByRole("region", { name: "시스템 로그 안내" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "오늘 로그", exact: true }).click();
  await expect(page.getByLabel("시작일", { exact: true })).not.toHaveValue("");
  await page
    .getByRole("button", { name: "실패 기록 보기", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "결과 필터", exact: true }),
  ).toHaveValue("FAILURE");
  await page.route("**/business/records/instance?*", (r) =>
    r.fulfill({
      json: {
        items: [
          {
            id: "policy",
            code: "POLICY-TEST",
            title: "검증 백업 정책",
            status: "DRAFT",
            updated_at: new Date().toISOString(),
            data: {
              owner: "검증 담당",
              backup_policy: "예시 운영 정책. 실제 백업 실행 아님.",
            },
          },
        ],
        total: 1,
      },
    }),
  );
  await page.goto("/settings/instance?menu=plan-34");
  await expect(page.locator(".backup-history")).toContainText(
    "백업 실행 여부는 현재 화면에서 확인할 수 없습니다",
  );
  await expect(page.locator(".heating-metrics strong")).toHaveText([
    "—",
    "—",
    "—",
  ]);
  await expect(page.locator("tbody")).toContainText("검증 담당");
  await page.getByLabel("정책 검색").fill("NO-MATCH");
  await expect(page.locator(".backup-history")).toContainText(
    "조회할 운영 정책이 없습니다.",
  );
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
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
    path: "../../.local/system-management-mobile.png",
    fullPage: true,
  });
});
