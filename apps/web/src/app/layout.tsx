import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "두손푸드 MES",
  description: "두손푸드 제조 기준정보와 생산 운영 시스템",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
