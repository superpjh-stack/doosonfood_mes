import { test, expect } from "@playwright/test";

test("기존 실시간 주소를 통합 모니터링 주소로 연결", async ({ request }) => {
  const response = await request.get("/monitoring/line-realtime", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe("/c/equipment-monitoring");
});
