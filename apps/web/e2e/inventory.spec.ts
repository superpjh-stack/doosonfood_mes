import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const creds = Object.fromEntries(
  readFileSync(path.resolve("../../.local/login.txt"), "utf8")
    .trim()
    .split("\n")
    .map((x) => x.split("=")),
);
test("재고 3개 화면: 상태·창고·기간·정확한 LOT 이동과 입고/잔량 구분", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(creds.username);
  await page.getByLabel("비밀번호", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "운영 대시보드" }),
  ).toBeVisible();
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const site = me.sites.find((s: { code: string }) => s.code === "DS-DEMO");
  const headers = {
    "X-Site-ID": site.id,
    "X-CSRF-Token": me.csrf_token,
    Origin: "http://localhost:3000",
  };
  async function get(url: string) {
    const r = await page.request.get("/api/v1" + url, { headers });
    expect(r.ok()).toBeTruthy();
    return r.json();
  }
  async function post(url: string, data: unknown) {
    const r = await page.request.post("/api/v1" + url, {
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      data,
    });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  }
  const code = "INV-UX-" + Date.now();
  const unit = (await get("/masters/units")).items.find(
    (x: { code: string }) => x.code === "KG",
  );
  const wh = (await get("/masters/warehouses")).items[0];
  const raw = await post("/products", {
    code: code + "-R",
    name: code + " 원료",
    type: "RAW",
    unit_id: unit.id,
  });
  const fg = await post("/products", {
    code: code + "-F",
    name: code + " 완제품",
    type: "FG",
    unit_id: unit.id,
  });
  await post("/operations/receipts", {
    code,
    product_id: raw.id,
    warehouse_id: wh.id,
    quantity: "4.25",
    reference: code + " 문서",
  });
  await post("/operations/receipts", {
    code: code + "-ALT",
    product_id: raw.id,
    warehouse_id: wh.id,
    quantity: "2",
    reference: code + " 추가 문서",
  });
  const lot = (await get("/operations/lots?q=" + code)).items.find(
    (l: { code: string }) => l.code === code,
  );
  await post("/operations/inspections", {
    lot_id: lot.id,
    result: "PASS",
    evidence: "합성 재고 UI 검증",
  });
  const rev = (await get("/products/" + fg.id)).revisions[0];
  await post("/revisions/" + rev.id + "/publish", { version: rev.version });
  const bom = await post("/boms", {
    revision_id: rev.id,
    items: [{ material_id: raw.id, unit_id: unit.id, quantity: "1.25" }],
  });
  await post("/boms/" + bom.id + "/publish", { version: bom.version });
  const order = await post("/operations/orders", {
    code: code + "-WO",
    bom_id: bom.id,
    quantity: "1",
  });
  await post("/operations/orders/" + order.id + "/issue", {
    allocations: [{ lot_id: lot.id, quantity: "1.25" }],
  });
  await post("/operations/holds", {
    lot_id: lot.id,
    reason: "합성 UI 보류 검증",
  });
  await page.goto("/inventory");
  await page.getByLabel("업무 검색").fill(code);
  await expect(page.locator(".inventory-panel tbody tr")).toHaveCount(2);
  await page.getByLabel("창고 필터").selectOption(wh.id);
  await page.getByRole("button", { name: /^보류 중/ }).click();
  await expect(page.locator(".inventory-panel tbody tr")).toHaveCount(1);
  await expect(page.locator(".inventory-number").first()).toHaveText("3 KG");
  await expect(page.locator(".inventory-number").nth(1)).toHaveText("0 KG");
  await page.getByRole("button", { name: "재고 상세", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("품질 보류 중");
  await dialog.getByRole("button", { name: "이 LOT 입출고 보기" }).click();
  await expect(
    page.getByRole("button", { name: "입출고 원장", exact: true }),
  ).toHaveClass(/active/);
  await expect(page.locator(".inventory-panel tbody tr")).toHaveCount(2);
  await expect(page.locator(".inventory-panel tbody")).not.toContainText(
    code + "-ALT",
  );
  await page.getByLabel("거래 유형", { exact: true }).selectOption("ISSUE");
  await expect(page.locator(".inventory-panel tbody tr")).toHaveCount(1);
  await expect(page.locator(".inventory-out")).toContainText("−1.25 KG");
  await expect(page.locator(".inventory-out")).toContainText("재고 감소");
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(page.getByLabel("거래 유형", { exact: true })).toHaveValue(
    "ISSUE",
  );
  await expect(page.locator(".inventory-panel tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "입고 이력", exact: true }).click();
  await page.getByLabel("업무 검색").fill(code);
  await expect(page.locator(".inventory-panel tbody tr")).toHaveCount(2);
  await expect(page.locator(".inventory-panel tbody")).toContainText("4.25 KG");
  await expect(page.locator(".inventory-panel tbody")).not.toContainText(
    "생산 투입",
  );
  await page.getByLabel("시작일", { exact: true }).fill("2099-01-01");
  await expect(
    page.getByText("검색 조건에 맞는 결과가 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화", exact: true }).click();
  await expect(page.getByLabel("시작일", { exact: true })).toHaveValue("");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel("업무 검색").fill(code);
  await page.screenshot({
    path: "../../.local/inventory-receipts.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "입출고 원장", exact: true }).click();
  await page.getByLabel("업무 검색").fill(code);
  await page.screenshot({
    path: "../../.local/inventory-movements.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "LOT 재고", exact: true }).click();
  await page.getByLabel("업무 검색").fill(code);
  await page.screenshot({
    path: "../../.local/inventory-lots.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ["LOT 재고", "입출고 원장", "입고 이력"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByLabel("업무 검색").fill(code);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
  await page.screenshot({
    path: "../../.local/inventory-mobile.png",
    animations: "disabled",
  });
});
