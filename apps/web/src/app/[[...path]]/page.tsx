import { Suspense } from "react";
import { MesApp } from "@/components/mes-app";
export default function Page() {
  return (
    <Suspense
      fallback={<div className="full-loading">화면을 준비하고 있습니다.</div>}
    >
      <MesApp />
    </Suspense>
  );
}
