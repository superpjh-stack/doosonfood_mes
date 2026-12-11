"use client";
import { useEffect, useRef } from "react";
import {
  X,
  AlertCircle,
  LoaderCircle,
  CheckCircle2,
  PackageOpen,
} from "lucide-react";
import { ApiError, label } from "@/lib/api";
export function Badge({ value }: { value: unknown }) {
  const v = String(value);
  return (
    <span
      className={`badge ${["PUBLISHED", "true", "SUCCESS"].includes(v) ? "good" : ["false", "FAILURE"].includes(v) ? "bad" : v === "DRAFT" ? "warn" : "neutral"}`}
    >
      {v === "true" ? "사용중" : v === "false" ? "사용 중지" : label(value)}
    </span>
  );
}
export function ErrorBox({
  error,
  retry,
}: {
  error: Error | null;
  retry?: () => void;
}) {
  return error ? (
    <div className="notice error" role="alert">
      <AlertCircle size={18} />
      <div>
        <strong>{error.message}</strong>
        {error instanceof ApiError && error.requestId && (
          <small>요청 번호 {error.requestId}</small>
        )}
        {retry && (
          <button className="text-button" onClick={retry}>
            다시 불러오기
          </button>
        )}
      </div>
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="empty" role="status">
      <LoaderCircle className="spin" size={26} />
      <span>데이터를 불러오는 중입니다.</span>
    </div>
  );
}
export function Empty({
  message = "조건에 맞는 데이터가 없습니다.",
}: {
  message?: string;
}) {
  return (
    <div className="empty">
      <PackageOpen size={36} strokeWidth={1.25} />
      <strong>{message}</strong>
      <span>검색 조건을 바꾸거나 새 데이터를 등록하세요.</span>
    </div>
  );
}
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice success" role="status">
      <CheckCircle2 size={18} />
      {children}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  returnFocus,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  returnFocus?: HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    const previous =
      returnFocus || (document.activeElement as HTMLElement | null);
    node?.showModal();
    return () => {
      node?.close();
      previous?.focus();
    };
  }, [returnFocus]);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-label={title}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="닫기"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
