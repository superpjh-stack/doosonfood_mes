"use client";
import { BusinessPlan } from "./business-plan";
import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Package,
  Layers,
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
import { ScreenSearch, WorkspaceTabs } from "./workspace-navigation";
import { menuGroup } from "@/lib/menu-groups";
import { MenuNavigation, MenuGuide } from "./menu-navigation";
import { nav } from "@/lib/navigation";
import { planNav } from "@/lib/plan-navigation";
import { ErrorBox, Loading, Heading } from "./ui";
import { BusinessPage, ReportPage, SiteNotice } from "./business";
import { AlarmsPage } from "./alarms";
import { PurchaseStatusPage } from "./purchase-status";
import { HeatingStatusPage } from "./heating-status";
import { DeliveryCalendar } from "./delivery-calendar";
import { SalesStatusPage } from "./sales-status";
import { SalesPerformancePage } from "./sales-performance";
import { WorkOrderStatusPage } from "./work-order-status";
import { YieldLossPage } from "./yield-loss";
import { EquipmentLivePage } from "./equipment-live";
import { Operations } from "./operations";
import { Directory } from "./directory";
import { ProductDetail, BomDetail } from "./product-detail";
import { PopWorkspace } from "./pop-workspace";
import { PopLines } from "./pop-lines";
import { KpiReport } from "./kpi-report";
import { BackupHistory } from "./backup-history";
import { AgentWorkspace } from "./agent-workspace";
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
    [menu, setMenu] = useState(false),
    [compact, setCompact] = useState(false),
    [menuQuery, setMenuQuery] = useState("");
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
          router.replace("/dashboard");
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
  const selectedPlan = planNav.find(
    (n) => n.planKey === routeSearch.get("menu") && n.screen === pathname,
  );
  const active = selectedPlan
    ? { ...selectedPlan, path: selectedPlan.screen }
    : nav.find((n) => n.path === (aliases[pathname] || pathname)) ||
      (pathname.startsWith("/product/")
        ? nav.find((n) => n.path === "/product")
        : pathname.startsWith("/bom/")
          ? nav.find((n) => n.path === "/bom")
          : undefined);
  const navigationActive =
    selectedPlan || planNav.find((n) => n.screen === pathname) || active;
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
    <div
      className={`app-shell reference-shell ${compact ? "menu-compact" : ""}`}
    >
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
        <Link href="/dashboard" className="brand">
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
        <MenuNavigation
          ctx={ctx}
          active={navigationActive}
          close={() => {
            setMenu(false);
            setMenuQuery("");
          }}
          query={menuQuery}
          compact={compact}
          expand={() => setCompact(false)}
        />
        <button
          className="sidebar-mode"
          onClick={() => setCompact(!compact)}
          aria-label={compact ? "메뉴 펼치기" : "아이콘만 보기"}
        >
          <PanelLeftClose size={18} />
          <span>{compact ? "메뉴 펼치기" : "아이콘만 보기"}</span>
        </button>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="global-heading">
            <button
              className="desktop-menu icon-button"
              onClick={() => setCompact(!compact)}
              aria-label={compact ? "메뉴 펼치기" : "메뉴 접기"}
            >
              <Menu size={20} />
            </button>
            <button
              className="mobile-menu icon-button"
              onClick={() => {
                setMenu(!menu);
                setCompact(false);
              }}
              aria-label="메뉴 열기"
            >
              <Menu size={20} />
            </button>
            <Link href="/dashboard" className="global-brand">
              <span className="brand-mark">
                <Leaf size={22} />
              </span>
              <strong>
                두손푸드 <span>New MES 시스템</span>
              </strong>
            </Link>
          </div>
          <ScreenSearch
            ctx={ctx}
            query={menuQuery}
            setQuery={(value) => {
              setMenuQuery(value);
              if (value) setCompact(false);
            }}
          />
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
        <WorkspaceTabs
          key={ctx.me.id + siteId}
          active={navigationActive}
          ctx={ctx}
        />
        <main
          id="main"
          key={siteId}
          className={selectedPlan?.planGroup === "POP작업" ? "pop-mode" : ""}
        >
          <div className="page-location" aria-label="현재 화면 위치">
            <span>
              {selectedPlan
                ? selectedPlan.planGroup
                : active
                  ? menuGroup(navigationActive || active)
                  : "워크스페이스"}
            </span>
            <ChevronRight size={14} />
            <strong>{active?.title || "워크스페이스"}</strong>
          </div>
          <SiteNotice ctx={ctx} />
          {active && ctx.can(active.permission) && (
            <BusinessPlan path={active.path} />
          )}
          <ErrorBox error={error} />
          {selectedPlan &&
            selectedPlan.planGroup !== "Agent" &&
            ctx.can(selectedPlan.permission) && (
              <div className="notice plan-menu-context">
                <strong>
                  사업계획서 · {selectedPlan.planGroup} / {selectedPlan.title}
                </strong>
                <p>
                  {selectedPlan.planNote ||
                    "현재 구현된 업무 화면과 연결했습니다."}
                </p>
                <small>
                  24쪽 메뉴 구성도 기준 · 세부 기능은 25~27쪽과 비교
                </small>
              </div>
            )}
          {active &&
            active.path !== "/" &&
            (selectedPlan
              ? selectedPlan.planGroup !== "Agent"
              : !active.path.startsWith("/ai/") ||
                active.path === "/ai/settings") &&
            ctx.can(active.permission) && (
              <MenuGuide config={active} ctx={ctx} />
            )}
          {selectedPlan?.planGroup === "POP작업" &&
            active &&
            ctx.can(active.permission) && (
              <PopWorkspace ctx={ctx} menu={selectedPlan.planKey} />
            )}
          {active && !ctx.can(active.permission) ? (
            <div className="empty">
              <ShieldCheck />
              <h1>접근 권한이 없습니다.</h1>
            </div>
          ) : selectedPlan?.pending ? (
            <BackupHistory ctx={ctx} />
          ) : selectedPlan?.planKey === "plan-44" ? (
            <PopLines ctx={ctx} />
          ) : active?.path.startsWith("/ai/") &&
            active.path !== "/ai/settings" &&
            (!selectedPlan || selectedPlan.planGroup === "Agent") ? (
            <AgentWorkspace
              key={pathname + ctx.site.id}
              ctx={ctx}
              config={active}
            />
          ) : active?.business ? (
            <BusinessPage
              key={pathname + routeSearch.toString()}
              ctx={ctx}
              config={active}
            />
          ) : active?.path === "/c/equipment-monitoring" &&
            routeSearch.get("menu") === "plan-22" ? (
            <HeatingStatusPage key={pathname + "heating"} ctx={ctx} />
          ) : active?.path === "/c/equipment-monitoring" ? (
            <EquipmentLivePage
              key={pathname + (routeSearch.get("menu") || "")}
              ctx={ctx}
              lineView={routeSearch.get("menu") === "plan-21"}
              equipmentView={routeSearch.get("menu") === "plan-38"}
              pop={routeSearch.get("menu") === "plan-46"}
            />
          ) : active?.path === "/monitoring/yield" ? (
            <YieldLossPage ctx={ctx} />
          ) : active?.path === "/monitoring/work-orders" ? (
            <WorkOrderStatusPage
              ctx={ctx}
              pop={routeSearch.get("menu") === "plan-43"}
            />
          ) : active?.path === "/monitoring/sales" ? (
            <SalesPerformancePage ctx={ctx} />
          ) : active?.path === "/monitoring/sales-order" ? (
            <SalesStatusPage ctx={ctx} />
          ) : active?.path === "/monitoring/order" ? (
            <PurchaseStatusPage ctx={ctx} />
          ) : active?.path === "/sales-order/calendar" ? (
            <DeliveryCalendar ctx={ctx} />
          ) : active?.view === "alarms" ? (
            <AlarmsPage ctx={ctx} />
          ) : active?.view === "raw" || active?.view === "finished" ? (
            <Operations
              key={pathname}
              ctx={ctx}
              config={{
                ...active,
                endpoint: "lots",
                kind: active.view,
                subtitle:
                  active.view === "raw"
                    ? "원재료·포장재의 현재고와 사용 가능한 수량, 검사·보류 상태를 확인하세요."
                    : "완제품 LOT별 출하 가능한 수량과 품질 상태를 확인하세요.",
              }}
            />
          ) : active?.view === "production_summary" ||
            active?.view === "quality_summary" ? (
            <KpiReport
              key={pathname}
              ctx={ctx}
              quality={active.view === "quality_summary"}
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
              <Link href="/dashboard">운영 대시보드로 이동</Link>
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
              상단 수치는 선택 사업장의 기준정보 등록 현황입니다.
            </span>
          </div>
        </section>
      </div>
    </>
  );
}
