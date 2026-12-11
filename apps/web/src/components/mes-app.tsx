"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Boxes,
  LayoutDashboard,
  Package,
  Layers,
  Settings,
  Factory,
  Menu,
  LogOut,
  ChevronRight,
  PanelLeftClose,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  Leaf,
  Database,
  RefreshCw,
} from "lucide-react";
import { api, ApiError, Me, Site, PageData } from "@/lib/api";
import { nav } from "@/lib/navigation";
import { ErrorBox, Loading, Heading } from "./ui";
import { BusinessPage, ReportPage, SiteNotice } from "./business";
import { Operations } from "./operations";
import { Directory } from "./directory";
import { ProductDetail, BomDetail } from "./product-detail";
import { Profile } from "./profile";
export type Context = {
  me: Me;
  site: Site;
  can: (permission: string) => boolean;
  request: <T>(
    path: string,
    method?: string,
    data?: unknown,
    idempotencyKey?: string,
  ) => Promise<T>;
  refreshMe: () => Promise<void>;
};

export function MesApp() {
  const pathname = usePathname();
  const router = useRouter();
  const routeSearch = useSearchParams();
  const [me, setMe] = useState<Me | null>(null),
    [siteId, setSiteId] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [menu, setMenu] = useState(false);
  const refreshMe = useCallback(async () => {
    try {
      const m = await api<Me>("/auth/me");
      setMe(m);
      setSiteId((old) =>
        m.sites.some((s) => s.id === old)
          ? old
          : m.sites.find((s) => s.id === localStorage.getItem("dooson-site"))
              ?.id ||
            m.sites[0]?.id ||
            "",
      );
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setMe(null);
        router.replace("/login");
      } else setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [router]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return refreshMe();
    });
    return () => {
      cancelled = true;
    };
  }, [refreshMe]);
  const site = me?.sites.find((s) => s.id === siteId);
  const request = useCallback(
    async <T,>(
      path: string,
      method = "GET",
      data?: unknown,
      idempotencyKey?: string,
    ) => {
      try {
        return await api<T>(path, {
          method,
          data,
          site: siteId,
          csrf: me?.csrf_token,
          idempotencyKey,
        });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          setMe(null);
          router.replace("/login");
        }
        throw e;
      }
    },
    [siteId, me, router],
  );
  const ctx = useMemo<Context | null>(
    () =>
      me && site
        ? {
            me,
            site,
            can: (p) => !p || site.permissions.includes(p),
            request,
            refreshMe,
          }
        : null,
    [me, site, request, refreshMe],
  );
  if (loading)
    return (
      <div className="full-loading">
        <Loading />
      </div>
    );
  if (!me)
    return (
      <Login
        onLogin={async () => {
          await refreshMe();
          router.replace("/");
        }}
        error={error}
      />
    );
  if (!ctx)
    return (
      <div className="no-site">
        <ShieldCheck size={40} />
        <h1>접근 가능한 사업장이 없습니다.</h1>
        <p>관리자에게 사업장 권한을 요청해 주세요.</p>
        <button
          onClick={async () => {
            await request("/auth/logout", "POST");
            setMe(null);
            router.replace("/login");
          }}
        >
          로그아웃
        </button>
      </div>
    );
  const aliases: Record<string, string> = {
    "/work-orders": "/production",
    "/shipment": "/shipping",
    "/quality/inspection": "/quality",
    "/quality/trace": "/lot-trace",
    "/inventory/movements": "/inventory",
    "/inventory/receipts": "/inventory",
  };
  const active =
    nav.find((n) => n.path === (aliases[pathname] || pathname)) ||
    (pathname.startsWith("/product/")
      ? nav.find((n) => n.path === "/product")
      : pathname.startsWith("/bom/")
        ? nav.find((n) => n.path === "/bom")
        : undefined);
  const logout = async () => {
    try {
      await request("/auth/logout", "POST");
      setMe(null);
      router.replace("/login");
    } catch (e) {
      setError(e as Error);
    }
  };
  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        본문 바로가기
      </a>
      {menu && (
        <button
          className="nav-overlay"
          aria-label="메뉴 닫기"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Leaf size={23} />
          </span>
          <span>
            두손푸드<strong>Manufacturing workspace</strong>
          </span>
        </Link>
        <button
          className="mobile-close icon-button"
          aria-label="메뉴 닫기"
          onClick={() => setMenu(false)}
        >
          <PanelLeftClose size={20} />
        </button>
        <div className="workspace-tag">
          <span className="status-dot" /> NEW MES <span>제조 운영</span>
        </div>
        <nav aria-label="주 메뉴">
          {[
            "워크스페이스",
            "제조 운영",
            "모니터링",
            "자재·재고",
            "영업·물류",
            "생산",
            "품질·문서",
            "기준정보",
            "설비·보전",
            "AI 분석",
            "설정",
          ].map((group) => (
            <div className="nav-group" key={group}>
              <div className="nav-label">{group}</div>
              {nav
                .filter((n) => n.group === group && ctx.can(n.permission))
                .map((n) => {
                  const Icon =
                    n.path === "/"
                      ? LayoutDashboard
                      : n.path === "/product"
                        ? Package
                        : n.path === "/bom"
                          ? Layers
                          : n.group === "설비·보전"
                            ? Factory
                            : n.group === "설정"
                              ? Settings
                              : Boxes;
                  return (
                    <Link
                      key={n.path}
                      href={n.path}
                      onClick={() => setMenu(false)}
                      className={`nav-link ${active?.path === n.path ? "selected" : ""}`}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      {n.title}
                      {active?.path === n.path && <ChevronRight size={14} />}
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <ShieldCheck size={17} />
          <div>
            사업장 권한 적용<span>데이터는 선택한 사업장 기준입니다.</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              onClick={() => setMenu(true)}
              aria-label="메뉴 열기"
            >
              <Menu size={20} />
            </button>
            <span>두손푸드 MES</span>
            <ChevronRight size={14} />
            <strong>{active?.group || "워크스페이스"}</strong>
          </div>
          <div className="top-actions">
            {ctx.me.environment !== "production" && (
              <span className="demo-pill">
                {ctx.site.code === "DS-DEMO" ? "예시 데이터" : "개발 환경"}
              </span>
            )}
            <label className="site-select">
              <Factory size={16} />
              <select
                aria-label="사업장 선택"
                value={siteId}
                onChange={(e) => {
                  setSiteId(e.target.value);
                  localStorage.setItem("dooson-site", e.target.value);
                }}
              >
                {me.sites.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <Link
              href="/settings/profile"
              className="avatar"
              aria-label="내 프로필"
            >
              {me.name.slice(0, 1)}
            </Link>
            <button
              className="icon-button"
              onClick={logout}
              aria-label="로그아웃"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main id="main" key={siteId}>
          <SiteNotice ctx={ctx} />
          <ErrorBox error={error} />
          {active && !ctx.can(active.permission) ? (
            <div className="empty">
              <ShieldCheck />
              <h1>접근 권한이 없습니다.</h1>
            </div>
          ) : active?.business ? (
            <BusinessPage
              key={pathname + routeSearch.toString()}
              ctx={ctx}
              config={active}
            />
          ) : active?.view ? (
            <ReportPage key={pathname} ctx={ctx} config={active} />
          ) : pathname === "/settings/profile" ? (
            <Profile ctx={ctx} />
          ) : pathname.startsWith("/product/") ? (
            <ProductDetail ctx={ctx} id={pathname.split("/")[2]} />
          ) : pathname.startsWith("/bom/") ? (
            <BomDetail ctx={ctx} id={pathname.split("/")[2]} />
          ) : pathname === "/" || pathname === "/login" ? (
            <>
              <Overview ctx={ctx} />
              {ctx.can("analytics.read") && (
                <ReportPage
                  ctx={ctx}
                  config={nav.find((n) => n.path === "/dashboard")!}
                />
              )}
            </>
          ) : active?.group === "제조 운영" ? (
            <Operations
              key={pathname}
              ctx={ctx}
              config={{
                ...active,
                kind:
                  pathname === "/inventory/movements"
                    ? "movements"
                    : pathname === "/inventory/receipts"
                      ? "receipts"
                      : undefined,
              }}
            />
          ) : active ? (
            <Directory
              key={pathname + routeSearch.toString()}
              ctx={ctx}
              config={active}
            />
          ) : (
            <div className="empty">
              <h1>화면을 찾을 수 없습니다.</h1>
              <Link href="/">워크스페이스로 이동</Link>
            </div>
          )}
        </main>
        <footer className="footer">
          <span>두손푸드 MES</span>
          <span>생산 · 재고 · 품질 · LOT · 출하</span>
        </footer>
      </div>
    </div>
  );
}
function Login({
  onLogin,
  error: initial,
}: {
  onLogin: () => Promise<void>;
  error: Error | null;
}) {
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(initial);
  return (
    <div className="login-layout">
      <section className="login-story">
        <div className="brand light">
          <span className="brand-mark">
            <Leaf size={26} />
          </span>
          <span>
            두손푸드<strong>Manufacturing workspace</strong>
          </span>
        </div>
        <div>
          <span className="eyebrow">두손으로 만드는 신뢰</span>
          <h1>
            좋은 식품의 시작,
            <br />
            정확한 제조 기록.
          </h1>
          <p>
            품목과 배합의 기준부터 생산의 모든 연결까지.
            <br />
            두손푸드의 제조 운영을 한곳에서 준비합니다.
          </p>
        </div>
        <div className="login-steps">
          <span>기준정보</span>
          <ArrowRight />
          <span>생산</span>
          <ArrowRight />
          <span>품질·추적</span>
        </div>
      </section>
      <section className="login-form">
        <div className="login-card">
          <span className="brand-mark">
            <Leaf size={24} />
          </span>
          <h2>워크스페이스 로그인</h2>
          <p>발급받은 계정으로 로그인해 주세요.</p>
          <ErrorBox error={error} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await api("/auth/login", {
                  method: "POST",
                  data: { username, password },
                });
                await onLogin();
              } catch (e) {
                setError(e as Error);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              아이디
              <input
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="아이디를 입력하세요"
              />
            </label>
            <label>
              비밀번호
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호를 입력하세요"
              />
            </label>
            <button className="primary wide" disabled={busy}>
              {busy ? "로그인 중…" : "로그인"}
              <ArrowRight size={18} />
            </button>
          </form>
          <div className="login-note">
            <ShieldCheck size={16} />
            접근 가능한 사업장과 권한이 계정에 따라 적용됩니다.
          </div>
        </div>
        <small>DOOSON FOOD · MANUFACTURING EXECUTION SYSTEM</small>
      </section>
    </div>
  );
}
function Overview({ ctx }: { ctx: Context }) {
  const [stats, setStats] = useState<{
      products: number;
      units: number;
      lines: number;
      boms: number;
    } | null>(null),
    [error, setError] = useState<Error | null>(null);
  const load = useCallback(async () => {
    try {
      const get = async (path: string, permission: string) =>
        ctx.can(permission) ? await ctx.request<PageData>(path) : null;
      const [p, u, l, b] = await Promise.all([
        get("/products?page_size=1", "product.read"),
        get("/masters/units?page_size=1", "master.read"),
        get("/masters/lines?page_size=1", "master.read"),
        get("/boms", "product.read"),
      ]);
      setStats({
        products: p?.total || 0,
        units: u?.total || 0,
        lines: l?.total || 0,
        boms: b?.items.length || 0,
      });
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, [ctx]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);
  return (
    <>
      <Heading
        title="제조 운영의 기준을 한곳에서"
        description={`${ctx.me.name}님, ${ctx.site.name}의 기준정보를 확인하세요.`}
        action={
          <button className="secondary" onClick={load}>
            <RefreshCw size={16} />
            새로고침
          </button>
        }
      />
      <ErrorBox error={error} retry={load} />
      <section className="welcome-panel">
        <div>
          <span className="eyebrow">MASTER DATA WORKSPACE</span>
          <h2>
            정확한 기준이
            <br />
            일관된 생산을 만듭니다.
          </h2>
          <p>
            품목과 단위, 라인과 BOM을 정비하세요.
            <br />
            발행된 개정은 이력으로 보존됩니다.
          </p>
          {ctx.can("product.read") && (
            <Link href="/product" className="welcome-link">
              품목마스터 열기 <ArrowRight size={17} />
            </Link>
          )}
        </div>
        <div className="flow-visual">
          <div>
            <Package />
            <span>품목·개정</span>
            <small>제품의 기준</small>
          </div>
          <ArrowRight className="flow-arrow" />
          <div>
            <Layers />
            <span>BOM</span>
            <small>자재의 구성</small>
          </div>
          <ArrowRight className="flow-arrow" />
          <div>
            <ShieldCheck />
            <span>발행·이력</span>
            <small>변경의 기록</small>
          </div>
        </div>
      </section>
      <div className="metric-strip">
        {[
          {
            title: "등록 품목",
            key: "products",
            path: "/product",
            unit: "품목",
          },
          { title: "BOM 구성", key: "boms", path: "/bom", unit: "건" },
          {
            title: "생산 라인",
            key: "lines",
            path: "/factory-line",
            unit: "라인",
          },
          {
            title: "기준 단위",
            key: "units",
            path: "/unit-conversion",
            unit: "단위",
          },
        ].map((m) => (
          <Link href={m.path} className="metric" key={m.key}>
            <div>
              {m.title}
              <ArrowUpRight size={17} />
            </div>
            <strong>
              {stats ? stats[m.key as keyof typeof stats] : "—"}
              <span>{m.unit}</span>
            </strong>
            <small>선택 사업장 등록 현황</small>
          </Link>
        ))}
      </div>
      <div className="overview-columns">
        <section className="panel">
          <div className="panel-title">
            <h2>자주 사용하는 업무</h2>
            <span>바로가기</span>
          </div>
          <div className="shortcut-list">
            {[
              {
                path: "/product",
                title: "품목과 개정 관리",
                desc: "품목 등록, 개정 작성과 발행",
                icon: Package,
                perm: "product.read",
              },
              {
                path: "/bom",
                title: "BOM 구성 관리",
                desc: "품목 개정별 자재와 소요량",
                icon: Layers,
                perm: "product.read",
              },
              {
                path: "/settings/audit-log",
                title: "변경 이력 확인",
                desc: "행위자·대상·결과별 감사 기록",
                icon: ShieldCheck,
                perm: "audit.read",
              },
            ]
              .filter((x) => ctx.can(x.perm))
              .map((x) => (
                <Link href={x.path} key={x.path}>
                  <span className="shortcut-icon">
                    <x.icon size={22} />
                  </span>
                  <div>
                    <strong>{x.title}</strong>
                    <p>{x.desc}</p>
                  </div>
                  <ChevronRight size={18} />
                </Link>
              ))}
          </div>
        </section>
        <section className="panel readiness">
          <div className="panel-title">
            <h2>현재 제공 범위</h2>
            <span className="badge good">핵심 제조 흐름</span>
          </div>
          <p>기준정보부터 제조 이력과 출하까지 연결합니다.</p>
          <ul>
            <li>
              <span className="check-circle">✓</span>로그인·사업장별 권한
            </li>
            <li>
              <span className="check-circle">✓</span>품목·BOM·기준정보 등록
            </li>
            <li>
              <span className="check-circle">✓</span>개정 발행과 감사 이력
            </li>
          </ul>
          <div className="scope-note">
            <Database size={18} />
            <span>
              제조 운영 메뉴에서 입고·생산·검사·출하를 처리하세요.
              <br />
              현재 수치는 합성 기준정보이며 생산 실적이 아닙니다.
            </span>
          </div>
        </section>
      </div>
    </>
  );
}
