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
test("입고 → 검사 → 투입 → 생산 → 보류 차단·해제 → 출하 → 정역추적", async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page);
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const site = me.sites.find((s: { code: string }) => s.code === "DS-DEMO");
  const headers = {
    "X-Site-ID": site.id,
    "X-CSRF-Token": me.csrf_token,
    Origin: "http://localhost:3000",
  };
  async function post(url: string, data: unknown) {
    const r = await page.request.post("/api/v1" + url, { headers, data });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  }
  async function get(url: string) {
    return (await page.request.get("/api/v1" + url, { headers })).json();
  }
  const stamp = "FLOW-" + Date.now();
  const units = await get("/masters/units");
  const kg = units.items.find((r: { code: string }) => r.code === "KG");
  const raw = await post("/products", {
    code: stamp + "-R",
    name: "합성 제조검증 원료",
    type: "RAW",
    unit_id: kg.id,
  });
  const fg = await post("/products", {
    code: stamp + "-F",
    name: "합성 제조검증 완제품",
    type: "FG",
    unit_id: kg.id,
  });
  const detail = await get("/products/" + fg.id);
  const rev = detail.revisions[0];
  await post("/revisions/" + rev.id + "/publish", { version: rev.version });
  const bom = await post("/boms", {
    revision_id: rev.id,
    items: [{ material_id: raw.id, unit_id: kg.id, quantity: "2" }],
  });
  await post("/boms/" + bom.id + "/publish", { version: bom.version });
  const wh = (await get("/masters/warehouses")).items[0];
  const customer = (await get("/masters/customers")).items[0];
  const dialog = page.getByRole("dialog");
  async function confirm() {
    await dialog.getByRole("button", { name: "확정", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  async function inspect(lot: string) {
    await page.goto("/quality");
    await page.getByRole("button", { name: "검사 기록", exact: true }).click();
    await dialog
      .getByRole("combobox", { name: "LOT", exact: true })
      .selectOption(lot);
    await dialog
      .getByRole("combobox", { name: "담당자 판정", exact: true })
      .selectOption("PASS");
    await dialog
      .getByLabel("기준서·측정 결과·판정 근거")
      .fill("합성 E2E 기준: 시험용 적합 결과를 확인함");
    await confirm();
  }
  await page.goto("/inventory");
  await page
    .getByRole("button", { name: "원부재료 입고", exact: true })
    .click();
  await dialog.getByLabel("입고 LOT 번호").fill(stamp + "-RAW");
  await dialog
    .getByRole("combobox", { name: "품목", exact: true })
    .selectOption(raw.id);
  await dialog
    .getByRole("combobox", { name: "입고 창고", exact: true })
    .selectOption(wh.id);
  await dialog.getByLabel("수량 (품목 기준 단위)", { exact: true }).fill("20");
  await dialog.getByLabel("입고 문서·거래 참조").fill("합성 E2E 입고 문서");
  await confirm();
  let lots = await get("/operations/lots?q=" + stamp);
  const rawLot = lots.items.find(
    (r: { code: string }) => r.code === stamp + "-RAW",
  );
  await inspect(rawLot.id);
  await page.goto("/production");
  await page
    .getByRole("button", { name: "작업지시 발행", exact: true })
    .click();
  await dialog.getByLabel("작업지시 번호").fill(stamp + "-WO");
  await dialog
    .getByRole("combobox", { name: "발행 BOM", exact: true })
    .selectOption(bom.id);
  await dialog.getByLabel("수량 (품목 기준 단위)", { exact: true }).fill("5");
  await confirm();
  await page.getByLabel("업무 검색").fill(stamp + "-WO");
  await page.getByRole("button", { name: /^자재 투입 대기/ }).click();
  await page.getByRole("button", { name: "자재 투입", exact: true }).click();
  await expect(dialog).toContainText("10");
  await dialog
    .getByRole("combobox", { name: "투입 LOT 1", exact: true })
    .selectOption(rawLot.id);
  await dialog.getByLabel("투입 수량 1").fill("9");
  await expect(dialog).toContainText("1 부족");
  await expect(
    dialog.getByRole("button", { name: "자재 투입 확정" }),
  ).toBeDisabled();
  await dialog.getByLabel("투입 수량 1").fill("11");
  await expect(dialog).toContainText("1 초과");
  await dialog.getByLabel("투입 수량 1").fill("10");
  await expect(dialog).toContainText("소요량 일치");
  await page.screenshot({
    path: "../../.local/production-materials.png",
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "자재 투입 확정" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: /^생산 진행 중/ }).click();
  await expect(
    page.getByRole("cell", { name: "생산중", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "생산 완료", exact: true }).click();
  await dialog.getByLabel("생산 LOT 번호").fill(stamp + "-FG");
  await dialog.getByLabel("손실 수량", { exact: true }).fill("1");
  await expect(
    dialog.getByRole("button", { name: "생산 완료 확정" }),
  ).toBeDisabled();
  await dialog.getByLabel("실제 양품 수량", { exact: true }).fill("4");
  await expect(dialog).toContainText("손실이 발생한 이유를 입력해 주세요.");
  await dialog
    .getByLabel("손실 사유 (손실 발생 시 필수)")
    .fill("검증용 손실 사유");
  await expect(
    dialog.getByRole("button", { name: "생산 완료 확정" }),
  ).toBeEnabled();
  await dialog.getByLabel("실제 양품 수량", { exact: true }).fill("5");
  await dialog.getByLabel("손실 수량", { exact: true }).fill("0");
  await dialog
    .getByRole("combobox", { name: "입고 창고", exact: true })
    .selectOption(wh.id);
  await dialog.getByRole("button", { name: "생산 완료 확정" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: /^생산 완료.*건/ }).click();
  await page.getByRole("button", { name: "완료 내역", exact: true }).click();
  await expect(dialog).toContainText("산출 LOT:");
  await expect(
    dialog.getByRole("button", { name: "생산 완료 확정" }),
  ).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "닫기", exact: true })
    .last()
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "../../.local/production-status-mobile.png",
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 1000 });
  lots = await get("/operations/lots?q=" + stamp);
  const fgLot = lots.items.find(
    (r: { code: string }) => r.code === stamp + "-FG",
  );
  await inspect(fgLot.id);
  await page.getByRole("button", { name: "보류 등록", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "LOT", exact: true })
    .selectOption(rawLot.id);
  await dialog.getByLabel("보류 사유").fill(stamp + " 원료 확인 대기");
  await confirm();
  async function shipping() {
    await page.goto("/shipping");
    await page.getByRole("button", { name: "출하 확정", exact: true }).click();
    await dialog.getByLabel("출하 번호").fill(stamp + "-SHIP");
    await dialog
      .getByRole("combobox", { name: "LOT", exact: true })
      .selectOption(fgLot.id);
    await dialog
      .getByRole("combobox", { name: "거래처", exact: true })
      .selectOption(customer.id);
    await dialog.getByLabel("수량 (품목 기준 단위)", { exact: true }).fill("2");
  }
  await shipping();
  await dialog.getByRole("button", { name: "확정", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("미해결 품질 보류");
  await expect(dialog.getByLabel("출하 번호")).toHaveValue(stamp + "-SHIP");
  await dialog
    .getByRole("button", { name: "닫기", exact: true })
    .last()
    .click();
  await page.goto("/quality");
  await page.getByRole("button", { name: "보류·해제 이력" }).click();
  await page.getByLabel("업무 검색").fill(stamp);
  await page.getByRole("button", { name: "해제", exact: true }).click();
  await dialog
    .getByLabel("조치 내용·해제 근거")
    .fill("합성 시험 원료 확인 완료");
  await confirm();
  await shipping();
  await confirm();
  await page.getByLabel("업무 검색").fill(stamp);
  await expect(
    page.getByRole("cell", { name: stamp + "-SHIP", exact: true }),
  ).toBeVisible();
  await page.goto("/lot-trace");
  await page
    .getByRole("combobox", { name: "추적할 LOT", exact: true })
    .selectOption(rawLot.id);
  await expect(page.locator(".trace-grid")).toContainText(stamp + "-FG");
  await expect(page.locator("main")).toContainText(stamp + "-SHIP");
  await page.screenshot({
    path: "../../.local/manufacturing-trace.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByRole("combobox", { name: "추적할 LOT", exact: true })
    .selectOption(fgLot.id);
  await expect(page.locator(".trace-grid")).toContainText(stamp + "-RAW");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "../../.local/manufacturing-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const finalLots = await get("/operations/lots?q=" + stamp);
  expect(
    Number(
      finalLots.items.find((r: { id: string }) => r.id === rawLot.id).balance,
    ),
  ).toBe(10);
  expect(
    Number(
      finalLots.items.find((r: { id: string }) => r.id === fgLot.id).balance,
    ),
  ).toBe(3);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "LOT 정·역추적", exact: true }),
  ).toBeVisible();
});

test("원문 업무 경로·입고 이력과 모달 키보드 접근", async ({ page }) => {
  await login(page);
  for (const [url, title] of [
    ["/work-orders", "생산 작업지시"],
    ["/shipment", "출하 관리"],
    ["/quality/inspection", "품질 검사·보류"],
    ["/quality/trace", "LOT 정·역추적"],
    ["/inventory/movements", "재고·입고"],
    ["/inventory/receipts", "재고·입고"],
  ]) {
    await page.goto(url);
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  }
  await expect(
    page.getByRole("button", { name: "입고 이력", exact: true }),
  ).toHaveClass(/active/);
  await page
    .getByRole("button", { name: "원부재료 입고", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "원부재료 입고", exact: true }),
  ).toBeFocused();
});
