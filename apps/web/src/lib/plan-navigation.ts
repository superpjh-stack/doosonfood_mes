import { nav, type Nav } from "./navigation";
import entries from "./plan-menu.json";
export type PlanNav = Nav & {
  screen: string;
  planKey: string;
  planGroup: string;
  planNote: string;
  pending: boolean;
};
const resolve = (path: string) =>
  nav.find((n) => n.path === path) ||
  (path.startsWith("/inventory/")
    ? nav.find((n) => n.path === "/inventory")
    : undefined);
export const planNav: PlanNav[] = entries.map((e) => {
  const source = resolve(e.target);
  if (!source) throw new Error(`사업계획 메뉴 연결 누락: ${e.title}`);
  return {
    ...source,
    path: `${e.target}?menu=${e.key}`,
    title: e.title,
    screen: e.target,
    planKey: e.key,
    planGroup: e.group,
    planNote: e.note,
    pending: e.pending,
  };
});
export const extraNav = nav.filter(
  (n) => !entries.some((e) => e.target === n.path),
);
export const visibleNav: Nav[] = [...planNav, ...extraNav];
export const planGroups = [...new Set(entries.map((e) => e.group))];
