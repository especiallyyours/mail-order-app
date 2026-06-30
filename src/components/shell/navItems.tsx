import type { UserRole } from "@/lib/types";
import {
  HomeIcon, BoxIcon, ClipboardIcon, UsersIcon, FileIcon, FinanceIcon, HeadsetIcon,
} from "./icons";

export type NavItem = {
  href: string;
  label: string;
  icon: (p: { className?: string }) => React.ReactElement;
  match: (path: string) => boolean;
};

export function getNavItems(role: UserRole): NavItem[] {
  const isCx = role === "cx_agent" || role === "admin";
  return [
    { href: "/", label: "Dashboard", icon: HomeIcon, match: (p) => p === "/" },
    { href: "/orders", label: "Orders", icon: ClipboardIcon, match: (p) => p.startsWith("/orders") },
    { href: "/items", label: "Items", icon: BoxIcon, match: (p) => p.startsWith("/items") },
    { href: "/customers", label: "Customers", icon: UsersIcon, match: (p) => p.startsWith("/customers") },
    { href: "/documents", label: "Documents", icon: FileIcon, match: (p) => p.startsWith("/documents") },
    { href: "/finance", label: "Finance", icon: FinanceIcon, match: (p) => p.startsWith("/finance") },
    ...(isCx ? [{ href: "/cx", label: "CX Queue", icon: HeadsetIcon, match: (p: string) => p.startsWith("/cx") }] : []),
  ];
}
