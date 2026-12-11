export type Row = Record<string, unknown> & { id: string; version?: number };
export type Site = {
  id: string;
  name: string;
  code: string;
  permissions: string[];
  roles: string[];
};
export type Me = {
  id: string;
  username: string;
  name: string;
  csrf_token: string;
  environment: string;
  sites: Site[];
};
export type PageData = {
  items: Row[];
  total?: number;
  page?: number;
  page_size?: number;
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public requestId = "",
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: {
    method?: string;
    data?: unknown;
    site?: string;
    csrf?: string;
    signal?: AbortSignal;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const response = await fetch("/api/v1" + path, {
    method: options.method || "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    headers: {
      "Content-Type": "application/json",
      ...(options.idempotencyKey
        ? { "Idempotency-Key": options.idempotencyKey }
        : {}),
      ...(options.site ? { "X-Site-ID": options.site } : {}),
      ...(options.csrf ? { "X-CSRF-Token": options.csrf } : {}),
    },
    ...(options.data !== undefined
      ? { body: JSON.stringify(options.data) }
      : {}),
  });
  const body = await response.json();
  if (!response.ok) {
    const fields = body.error?.field_errors
      ?.map(
        (e: { field: string; message: string }) =>
          `${e.field.replace("body.", "")}: ${e.message}`,
      )
      .join(" · ");
    throw new ApiError(
      (body.error?.message || "요청을 처리하지 못했습니다.") +
        (fields ? " " + fields : ""),
      response.status,
      body.error?.request_id || "",
    );
  }
  return body;
}
export function text(value: unknown): string {
  return value === null || value === undefined ? "미지정" : String(value);
}
export const typeNames: Record<string, string> = {
  ACTIVE: "확정",
  CLOSED: "종결",
  CANCELLED: "취소",
  RUNNING: "가동",
  IDLE: "대기",
  STOPPED: "정지",
  FAULT: "고장",
  RETURN: "반품 입고",
  RELEASED: "발행",
  IN_PROGRESS: "생산중",
  COMPLETED: "완료",
  PENDING: "검사 대기",
  PASS: "적합",
  FAIL: "부적합",
  RECEIPT: "입고",
  ISSUE: "생산 투입",
  PRODUCTION: "생산 입고",
  SHIPMENT: "출하",
  RAW: "원재료",
  WIP: "반제품",
  FG: "완제품",
  PACK: "포장재",
  DRAFT: "작성중",
  PUBLISHED: "발행",
  RETIRED: "이전 개정",
  MASS: "질량",
  VOLUME: "부피",
  COUNT: "개수",
  TIME: "시간",
  SUCCESS: "성공",
  FAILURE: "실패",
};
export function label(value: unknown) {
  return typeNames[String(value)] || text(value);
}
export function date(value: unknown) {
  return new Date(String(value)).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
  });
}
