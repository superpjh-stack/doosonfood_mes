"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { type Nav } from "@/lib/navigation";
import { visibleNav as nav } from "@/lib/plan-navigation";
import { menuGroup } from "@/lib/menu-groups";
import type { Context } from "./mes-app";

export function ScreenSearch({
  ctx,
  query,
  setQuery,
}: {
  ctx: Context;
  query: string;
  setQuery: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const results = nav.filter(
    (n) =>
      ctx.can(n.permission) &&
      words.every((w) =>
        `${n.title} ${n.subtitle} ${menuGroup(n)}`
          .toLocaleLowerCase()
          .includes(w),
      ),
  );
  return (
    <div
      className="screen-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <Search size={17} aria-hidden="true" />
      <input
        ref={input}
        aria-label="메뉴 검색"
        placeholder="화면 검색"
        autoComplete="off"
        value={query}
        onFocus={() => setFocused(true)}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setQuery("");
            setFocused(false);
          }
          if (e.key === "Enter" && words.length && results.length) {
            router.push(results[0].path);
            setQuery("");
            setFocused(false);
            input.current?.blur();
          }
        }}
      />
      {query ? (
        <button
          className="icon-button"
          aria-label="메뉴 검색 지우기"
          onClick={() => {
            setQuery("");
            input.current?.focus();
          }}
        >
          <X size={16} />
        </button>
      ) : (
        <kbd>⌘ / Ctrl K</kbd>
      )}
      {focused && words.length > 0 && (
        <div className="screen-search-results">
          <p role="status">검색 결과 {results.length}개</p>
          {results.length ? (
            results.map((n) => (
              <Link
                key={n.path}
                href={n.path}
                onClick={() => {
                  setQuery("");
                  setFocused(false);
                }}
              >
                <span>{n.title}</span>
                <small>{menuGroup(n)}</small>
              </Link>
            ))
          ) : (
            <p>일치하는 메뉴가 없습니다.</p>
          )}
        </div>
      )}
    </div>
  );
}

type OpenScreen = { path: string; title: string };
export function WorkspaceTabs({ active, ctx }: { active?: Nav; ctx: Context }) {
  const router = useRouter();
  const storageKey = `dooson-open-screens:${ctx.me.id}:${ctx.site.id}`;
  const [opened, setOpened] = useState<OpenScreen[]>(() => {
    try {
      const saved: unknown = JSON.parse(
        sessionStorage.getItem(storageKey) || "[]",
      );
      return Array.isArray(saved)
        ? saved
            .filter(
              (s): s is OpenScreen =>
                typeof s?.path === "string" && typeof s?.title === "string",
            )
            .slice(0, 100)
        : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(opened));
    } catch {
      /* Storage is optional; navigation remains available. */
    }
  }, [opened, storageKey]);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const allowed = nav.filter((n) => ctx.can(n.permission));
  const home =
    allowed.find((n) => n.path.startsWith("/dashboard?")) || allowed[0];
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled || !active || !ctx.can(active.permission)) return;
      setOpened((old) =>
        old.some((item) => item.path === active.path)
          ? old
          : [...old, { path: active.path, title: active.title }],
      );
    });
    return () => {
      cancelled = true;
    };
  }, [active, ctx]);
  const screens = [
    ...(home ? [{ path: home.path, title: home.title }] : []),
    ...opened.filter(
      (item) =>
        item.path !== home?.path && allowed.some((n) => n.path === item.path),
    ),
  ];
  if (
    active &&
    ctx.can(active.permission) &&
    !screens.some((s) => s.path === active.path)
  )
    screens.push({ path: active.path, title: active.title });
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active?.path]);
  function close(path: string) {
    const remaining = screens.filter((s) => s.path !== path);
    setOpened((old) => old.filter((s) => s.path !== path));
    if (path === active?.path)
      router.push(remaining.at(-1)?.path || home?.path || "/settings/profile");
  }
  return (
    <nav className="workspace-tabs" aria-label="열린 화면">
      <div className="workspace-tabs-scroll">
        {screens.map((s) => (
          <div
            className={`workspace-tab ${active?.path === s.path ? "current" : ""}`}
            key={s.path}
          >
            <Link
              ref={active?.path === s.path ? activeRef : undefined}
              href={s.path}
              aria-current={active?.path === s.path ? "page" : undefined}
            >
              {s.title}
            </Link>
            {s.path !== home?.path && (
              <button
                aria-label={`${s.title} 탭 닫기`}
                onClick={() => close(s.path)}
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button
        className="tab-cleanup"
        onClick={() =>
          setOpened(active ? [{ path: active.path, title: active.title }] : [])
        }
      >
        다른 탭 닫기
      </button>
    </nav>
  );
}
