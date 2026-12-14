import type { Nav } from "./navigation";
export const menuGroups = [
  "기준정보관리",
  "수주생산계획관리",
  "재고물류관리",
  "생산관리",
  "품질관리",
  "X-Ray검사관리",
  "시스템관리",
  "KPI모니터링",
  "설비관리",
  "POP작업",
  "Agent",
  "대시보드",
];
export function menuGroup(item: Nav): string {
  return item.planGroup || "추가 업무";
}
