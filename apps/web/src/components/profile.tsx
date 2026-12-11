"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, UserRound } from "lucide-react";
import { Context } from "./mes-app";
import { ErrorBox, Heading, Notice } from "./ui";
export function Profile({ ctx }: { ctx: Context }) {
  const router = useRouter();
  const [name, setName] = useState(ctx.me.name),
    [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [error, setError] = useState<Error | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <Heading
        title="내 프로필"
        description="기본 정보와 로그인 보안을 관리합니다."
      />
      <ErrorBox error={error} />
      {notice && <Notice>{notice}</Notice>}
      <div className="profile-grid">
        <section className="panel">
          <div className="panel-title">
            <h2>
              <UserRound size={20} />
              기본 정보
            </h2>
          </div>
          <form
            className="profile-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await ctx.request("/auth/profile", "PATCH", { name });
                await ctx.refreshMe();
                setNotice("프로필을 저장했습니다.");
              } catch (e) {
                setError(e as Error);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              아이디
              <input value={ctx.me.username} readOnly />
            </label>
            <label>
              이름
              <input
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              현재 사업장
              <input value={ctx.site.name} readOnly />
            </label>
            <div>
              <button className="primary" disabled={busy}>
                정보 저장
              </button>
            </div>
          </form>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>
              <ShieldCheck size={20} />
              비밀번호 변경
            </h2>
          </div>
          <form
            className="profile-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              if (password !== confirm) {
                setError(new Error("새 비밀번호가 일치하지 않습니다."));
                return;
              }
              setBusy(true);
              try {
                await ctx.request("/auth/password", "POST", {
                  current_password: current,
                  new_password: password,
                });
                await ctx.refreshMe();
                router.replace("/login");
              } catch (e) {
                setError(e as Error);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              현재 비밀번호
              <input
                required
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
            <label>
              새 비밀번호
              <input
                required
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label>
              새 비밀번호 확인
              <input
                required
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            <p>
              12자 이상 입력해 주세요. 변경하면 모든 로그인 세션이 종료됩니다.
            </p>
            <div>
              <button className="primary" disabled={busy}>
                비밀번호 변경
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
