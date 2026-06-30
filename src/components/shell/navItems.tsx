import {
  HomeIcon, BoxIcon, ClipboardIcon, UsersIcon, FileIcon, FinanceIcon, HeadsetIcon,
} from "./icons";

export type NavItem = {
  href: string;
  label: string;
  icon: (p: { className?: string }) => React.ReactElement;
  match: (path: string) => boolean;
};

// Everyone can view every module — editing is gated per-action inside each
// page/API route, not by hiding the module from the sidebar.
export function getNavItems(): NavItem[] {
  return [
    { href: "/", label: "Dashboard", icon: HomeIcon, match: (p) => p === "/" },
    { href: "/orders", label: "Orders", icon: ClipboardIcon, match: (p) => p.startsWith("/orders") },
    { href: "/items", label: "Items", icon: BoxIcon, match: (p) => p.startsWith("/items") },
    { href: "/customers", label: "Customers", icon: UsersIcon, match: (p) => p.startsWith("/customers") },
    { href: "/documents", label: "Documents", icon: FileIcon, match: (p) => p.startsWith("/documents") },
    { href: "/finance", label: "Finance", icon: FinanceIcon, match: (p) => p.startsWith("/finance") },
    { href: "/cx", label: "CX Queue", icon: HeadsetIcon, match: (p) => p.startsWith("/cx") },
  ];
}
