"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { ArrowUpRight, Bell, Check, ChevronDown, ChevronsUpDown, LogOut, Menu, Monitor, Moon, ShieldCheck, Sun, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ICONS } from "@/components/shell/icons";
import { IdleTimer } from "@/components/shell/idle-timer";
import { ThemeSwitcher, useTheme, type ThemeChoice } from "@/components/theme/theme";
import { NotificationTray } from "./notification-tray";
import type { NavSection } from "@/lib/navigation";
import { cn, initials } from "@/lib/utils";

export interface ShellContext {
  id: string;
  name: string;
  kindLabel: string;
  portal: "customer" | "provider" | "admin";
  roleLabel: string;
  href: string;
  /** Short-lived link to the organisation's logo, when it has one. */
  logoUrl?: string | null;
}

export interface AppShellProps {
  nav: NavSection[];
  user: { fullName: string; email: string };
  current: ShellContext;
  contexts: ShellContext[];
  banner?: React.ReactNode;
  /** Where the bell goes and how many notifications are unread (company portal). */
  alerts?: { href: string; unread: number; orgId?: string; base?: string };
  /** Marketplace only: switch between hiring (customer) and providing (provider). */
  roleSwitch?: RoleSwitchData;
  children: React.ReactNode;
}

export interface RoleSwitchData {
  active: "customer" | "provider";
  customerHref: string;
  /** Null until the person has applied to become a provider. */
  providerHref: string | null;
}

/** Marketplace header switch (decided 2 Dec 2026): the address stays the same, only the dashboard changes. */
function RoleSwitch({ d }: { d: RoleSwitchData }) {
  if (!d.providerHref) {
    return (
      <Link href="/onboarding?as=provider" className="hidden rounded-full border border-stroke px-3 py-1.5 text-[13px] font-semibold text-ink hover:border-brand sm:inline-flex">
        Become a provider
      </Link>
    );
  }
  const tabs = [
    { key: "customer", label: "Marketplace", href: d.customerHref },
    { key: "provider", label: "Provider", href: d.providerHref },
  ] as const;
  return (
    <nav aria-label="Switch dashboard" className="flex rounded-full bg-surface-muted p-0.5 text-[13px] font-semibold">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={d.active === t.key ? "page" : undefined}
          className={cn("rounded-full px-3 py-1.5 transition-colors", d.active === t.key ? "bg-surface text-ink shadow-sm" : "text-ink-subtle hover:text-ink")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

// Which menu groups are open, oldest first (this browser only; a convenience).
// All start collapsed; at most three stay open (opening a fourth closes the oldest).
const NAV_KEY = "hvems.nav.open";
const NAV_MAX_OPEN = 3;
const NAV_EVENT = "hvems-nav-groups";
function subscribeNavGroups(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(NAV_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(NAV_EVENT, onChange);
  };
}
function readNavGroups(): string {
  try {
    return window.localStorage.getItem(NAV_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/admin" && pathname.startsWith(href + "/"));
}

function NavLinks({ nav, onNavigate }: { nav: NavSection[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const raw = React.useSyncExternalStore(subscribeNavGroups, readNavGroups, () => "[]");
  const openList = React.useMemo<string[]>(() => {
    try {
      const v = JSON.parse(raw) as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  }, [raw]);
  const save = React.useCallback((list: string[]) => {
    try {
      window.localStorage.setItem(NAV_KEY, JSON.stringify(list.slice(-NAV_MAX_OPEN)));
    } catch {
      // Storage blocked: the menu just won't remember.
    }
    window.dispatchEvent(new Event(NAV_EVENT));
  }, []);
  // The group holding the current page opens (and counts towards the three).
  const activeTitle = nav.find((s) => s.title && s.items.some((i) => isActive(pathname, i.href)))?.title;
  React.useEffect(() => {
    if (activeTitle && !openList.includes(activeTitle)) save([...openList, activeTitle]);
    // Only when the page changes, so closing the current group sticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTitle, pathname]);
  const isOpen = (s: NavSection) => !s.title || openList.includes(s.title);
  const toggle = (title: string, open: boolean) => save(open ? openList.filter((t) => t !== title) : [...openList.filter((t) => t !== title), title]);
  return (
    <nav aria-label="Main" className="flex flex-col gap-1.5">
      {nav.map((section, i) => {
        const open = isOpen(section);
        const id = `nav-group-${i}`;
        return (
          <div key={i} className={cn(i > 0 && !section.title && "mt-1 border-t border-white/10 pt-2.5")}>
            {section.title ? (
              <button
                type="button"
                onClick={() => toggle(section.title!, open)}
                aria-expanded={open}
                aria-controls={id}
                className="flex w-full items-center justify-between rounded-[6px] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45 hover:bg-white/5 hover:text-white/70"
              >
                {section.title}
                <ChevronDown className={cn("size-3.5 transition-transform", open ? "rotate-0" : "-rotate-90")} aria-hidden />
              </button>
            ) : null}
            <ul id={id} hidden={!open} className="flex flex-col gap-0.5">
              {section.items.map((item) => {
                const Icon = ICONS[item.icon];
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      title={item.increment ? `${item.label} — delivered in increment ${item.increment}` : undefined}
                      className={cn(
                        "group flex items-center gap-2.5 rounded-[7px] px-3 py-[7px] text-[12.5px] font-medium transition-colors",
                        active
                          ? "bg-brand text-white shadow-sm"
                          : item.increment
                            ? "text-white/45 hover:bg-nav-hover hover:text-white/80"
                            : "text-white/90 hover:bg-nav-hover hover:text-white",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.increment ? <span className="sr-only">(coming in increment {item.increment})</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function ContextSwitcher({ current, contexts }: { current: ShellContext; contexts: ShellContext[] }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex w-full items-center gap-2.5 rounded-[10px] border border-white/25 px-2.5 py-2.5 text-left text-white hover:border-white/50"
        aria-label="Switch organisation or portal"
      >
        {current.logoUrl ? (
          <span className="flex h-8 w-12 shrink-0 items-center justify-center rounded-[6px] bg-white p-0.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from private storage */}
            <img src={current.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        ) : (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-bold text-shade">
            {initials(current.name)}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-semibold">{current.name}</span>
          <span className="block truncate text-[11px] text-white/60">{current.roleLabel}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-white/60" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={8} className="z-50 w-72 rounded-[10px] border border-stroke bg-surface-raised p-1.5 shadow-pop">
          <DropdownMenu.Label className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
            Switch organisation or portal
          </DropdownMenu.Label>
          {contexts.map((c) => (
            <DropdownMenu.Item key={c.portal + c.id} asChild>
              {/* Handoff links issue a single-use sign-in token, so they must never be prefetched. */}
              <Link
                href={c.href}
                prefetch={c.href.startsWith("/auth/handoff") ? false : undefined}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-[13px] outline-none data-[highlighted]:bg-surface-muted"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-[11px] font-bold text-ink-muted">
                  {initials(c.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{c.name}</span>
                  <span className="block truncate text-[11.5px] text-ink-subtle">
                    {c.kindLabel.startsWith(c.roleLabel) ? c.kindLabel : `${c.kindLabel} · ${c.roleLabel}`}
                  </span>
                </span>
                {c.id === current.id && c.portal === current.portal ? (
                  <Check className="size-4 text-brand-ink" aria-label="Current" />
                ) : c.href.startsWith("/auth/handoff") ? (
                  <ArrowUpRight className="size-4 text-ink-subtle" aria-label="Opens another portal" />
                ) : null}
              </Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-stroke" />
          <DropdownMenu.Item asChild>
            <Link href="/onboarding" className="block rounded-md px-2 py-2 text-[13px] text-link outline-none data-[highlighted]:bg-surface-muted">
              Create another account in this portal
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const APPEARANCE: { value: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

function UserMenu({ user }: { user: AppShellProps["user"] }) {
  const { choice, setChoice } = useTheme();
  // The sign-out form lives outside the menu: the menu closes (and leaves the page)
  // as soon as an item is chosen, which would cancel a form inside it.
  const signOutForm = React.useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={signOutForm} action="/auth/sign-out" method="post" className="hidden" />
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          className="flex size-10 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-surface ring-offset-2 ring-offset-canvas hover:ring-2 hover:ring-brand/50 focus-visible:ring-2 focus-visible:ring-brand"
          aria-label="Account menu"
        >
          {initials(user.fullName || user.email)}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} className="z-50 w-64 rounded-[10px] border border-stroke bg-surface-raised p-1.5 shadow-pop">
            <div className="px-2 py-2">
              <p className="truncate text-[13.5px] font-semibold text-ink">{user.fullName || "Your account"}</p>
              <p className="truncate text-[12.5px] text-ink-subtle">{user.email}</p>
            </div>
            <DropdownMenu.Separator className="my-1 h-px bg-stroke" />
            <DropdownMenu.Item asChild>
              <Link
                href="/account/security"
                className="flex items-center gap-2 rounded-md px-2 py-2 text-[13px] text-ink outline-none data-[highlighted]:bg-surface-muted"
              >
                <ShieldCheck className="size-4 text-ink-muted" /> Account security
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild>
              <Link
                href="/account/notifications"
                className="flex items-center gap-2 rounded-md px-2 py-2 text-[13px] text-ink outline-none data-[highlighted]:bg-surface-muted"
              >
                <Bell className="size-4 text-ink-muted" /> Email preferences
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1 h-px bg-stroke" />
            <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">Appearance</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={choice} onValueChange={(v) => setChoice(v as ThemeChoice)}>
              {APPEARANCE.map(({ value, label, Icon }) => (
                <DropdownMenu.RadioItem
                  key={value}
                  value={value}
                  onSelect={(e) => e.preventDefault()}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-ink outline-none data-[highlighted]:bg-surface-muted"
                >
                  <Icon className="size-4 text-ink-muted" aria-hidden />
                  <span className="flex-1">{label}</span>
                  <DropdownMenu.ItemIndicator>
                    <Check className="size-4 text-brand-ink" aria-hidden />
                  </DropdownMenu.ItemIndicator>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
            <DropdownMenu.Separator className="my-1 h-px bg-stroke" />
            <DropdownMenu.Item
              onSelect={() => signOutForm.current?.requestSubmit()}
              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left text-[13px] text-ink outline-none data-[highlighted]:bg-surface-muted"
            >
              <LogOut className="size-4 text-ink-muted" /> Sign out
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}

function SidebarBody({ nav, current, contexts, onNavigate }: Pick<AppShellProps, "nav" | "current" | "contexts"> & { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-4 px-2.5 pt-5 pb-4">
      <Link href={current.href} className="block px-3 pt-1" aria-label="HVEMS home">
        <Logo variant="horizontal" onDark priority className="w-[124px]" />
      </Link>
      <div className="-mx-1 flex-1 overflow-y-auto px-1">
        <NavLinks nav={nav} onNavigate={onNavigate} />
      </div>
      <ContextSwitcher current={current} contexts={contexts} />
      <p className="px-1 text-center text-[10.5px] font-medium text-white/55">© {new Date().getFullYear()} HVEMS. All rights reserved.</p>
    </div>
  );
}

export function AppShell({ nav, user, current, contexts, banner, alerts, roleSwitch, children }: AppShellProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="min-h-dvh bg-canvas">
      <IdleTimer />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-width)] bg-nav lg:block">
        <SidebarBody nav={nav} current={current} contexts={contexts} />
      </aside>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button className="absolute inset-0 bg-overlay" aria-label="Close navigation" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[280px] bg-nav shadow-2xl">
            <button className="absolute top-3 right-3 rounded p-1 text-white/70 hover:text-white" onClick={() => setOpen(false)} aria-label="Close navigation">
              <X className="size-5" />
            </button>
            <SidebarBody nav={nav} current={current} contexts={contexts} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="lg:pl-[var(--sidebar-width)]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-stroke/60 bg-canvas/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <button className="rounded-md p-2 text-ink hover:bg-surface-muted" onClick={() => setOpen(true)} aria-label="Open navigation">
              <Menu className="size-5" />
            </button>
            <div className="w-24">
              <Logo variant="horizontal" />
            </div>
          </div>
          <p className="hidden truncate text-[13px] font-medium text-ink-muted lg:block">
            {current.name} <span className="text-ink-subtle">· {current.kindLabel}</span>
          </p>
          <div className="flex items-center gap-2 sm:gap-3">
            {roleSwitch ? <RoleSwitch d={roleSwitch} /> : null}
            <ThemeSwitcher compact />
            {alerts?.orgId ? (
              <NotificationTray orgId={alerts.orgId} href={alerts.href} unread={alerts.unread} base={alerts.base} />
            ) : (
            <Link
              href={alerts?.href ?? current.href.replace(/\/dashboard$/, "") + "/module/notifications"}
              className="relative rounded-full p-2 text-ink hover:bg-surface-muted"
              aria-label={alerts?.unread ? `Notifications: ${alerts.unread} unread` : "Notifications"}
            >
              <Bell className="size-[22px]" />
              {alerts?.unread ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">
                  {alerts.unread > 99 ? "99+" : alerts.unread}
                </span>
              ) : null}
            </Link>
            )}
            <UserMenu user={user} />
          </div>
        </header>
        {banner}
        <main id="main" className="px-4 py-5 sm:px-6 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
