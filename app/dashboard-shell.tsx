"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Activity,
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  Menu,
  ScanSearch,
  Sparkles,
  Users,
  X,
} from "lucide-react";

type DashboardPage = "dashboard" | "content-planner" | "caption-generator" | "followers" | "profile-analyzer" | "analyze" | "upload";
type SidebarItem = { key: string; label: string; icon: typeof Activity };

type DashboardShellProps = {
  activePage: DashboardPage;
  title: string;
  description: string;
  accountName?: string;
  actions?: ReactNode;
  summaryItems?: SidebarItem[];
  activeSummaryItem?: string;
  onSummaryItemClick?: (key: string) => void;
  followerItems?: SidebarItem[];
  activeFollowerItem?: string;
  onFollowerItemClick?: (key: string) => void;
  children: ReactNode;
};

export default function DashboardShell({
  activePage,
  title,
  description,
  accountName = "Akun Instagram",
  actions,
  summaryItems = [],
  activeSummaryItem,
  onSummaryItemClick,
  followerItems = [],
  activeFollowerItem,
  onFollowerItemClick,
  children,
}: DashboardShellProps) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expandedMenu, setExpandedMenu] = useState<
    "summary" | "content-planner" | "followers" | null
  >(
    activePage === "dashboard"
      ? "summary"
      : activePage === "followers"
        ? "followers"
        : activePage === "content-planner" || activePage === "caption-generator"
          ? "content-planner"
          : null,
  );

  function openMenu(menu: "summary" | "content-planner" | "followers", href: string) {
    const isCurrentPage =
      (menu === "summary" && activePage === "dashboard") ||
      (menu === "content-planner" &&
        (activePage === "content-planner" || activePage === "caption-generator")) ||
      (menu === "followers" && activePage === "followers");

    if (isCurrentPage) {
      setExpandedMenu((current) => current === menu ? null : menu);
      return;
    }

    setSidebarOpen(false);
    setExpandedMenu(menu);
    router.push(href);
  }

  return (
    <div className="ig-dashboard ig-route-shell">
      {sidebarOpen && (
        <button
          className="ig-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-label="Tutup menu"
        />
      )}

      <aside className={`ig-sidebar ${sidebarOpen ? "ig-sidebar-open" : ""}`}>
        <div className="ig-brand">
          <div className="ig-brand-icon">
            <Activity size={23} />
          </div>
          <div>
            <h2>IG Intelligence</h2>
            <span>Dasbor Pertumbuhan</span>
          </div>
          <button
            className="ig-close-menu"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="ig-menu-label">MENU UTAMA</div>
        <nav className="ig-menu" aria-label="Menu dashboard">
          <button
            type="button"
            className={`ig-menu-item ${activePage === "dashboard" ? "aktif" : ""}`}
            aria-expanded={expandedMenu === "summary"}
            onClick={() => openMenu("summary", "/dashboard")}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
            <ChevronDown className={expandedMenu === "summary" ? "ig-menu-chevron terbuka" : "ig-menu-chevron"} size={15} />
          </button>
          {expandedMenu === "summary" && (
            <div className="ig-submenu">
              {summaryItems.map(({ key, label, icon: Icon }) => (
                <button
                  type="button"
                  key={key}
                  className={`ig-submenu-item ${activeSummaryItem === key ? "aktif" : ""}`}
                  aria-pressed={activeSummaryItem === key}
                  onClick={() => {
                    onSummaryItemClick?.(key);
                    setSidebarOpen(false);
                  }}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className={`ig-menu-item ${
              activePage === "content-planner" || activePage === "caption-generator" ? "aktif" : ""
            }`}
            aria-expanded={expandedMenu === "content-planner"}
            onClick={() => openMenu("content-planner", "/content-planner")}
          >
            <CalendarDays size={18} />
            <span>Content Planner</span>
            <ChevronDown
              className={expandedMenu === "content-planner" ? "ig-menu-chevron terbuka" : "ig-menu-chevron"}
              size={15}
            />
          </button>
          {expandedMenu === "content-planner" && (
            <div className="ig-submenu">
              <Link
                href="/content-planner"
                className={`ig-submenu-item ${activePage === "content-planner" ? "aktif" : ""}`}
                aria-current={activePage === "content-planner" ? "page" : undefined}
                onClick={() => setSidebarOpen(false)}
              >
                <CalendarDays size={16} />
                <span>Content Planner</span>
              </Link>
              <Link
                href="/content-planner/caption-generator"
                className={`ig-submenu-item ${activePage === "caption-generator" ? "aktif" : ""}`}
                aria-current={activePage === "caption-generator" ? "page" : undefined}
                onClick={() => setSidebarOpen(false)}
              >
                <Sparkles size={16} />
                <span>Caption & Hashtag Generator</span>
              </Link>
            </div>
          )}

          <button
            type="button"
            className={`ig-menu-item ${activePage === "followers" ? "aktif" : ""}`}
            aria-expanded={expandedMenu === "followers"}
            onClick={() => openMenu("followers", "/followers")}
          >
            <Users size={18} />
            <span>Follower Intelligence</span>
            <ChevronDown className={expandedMenu === "followers" ? "ig-menu-chevron terbuka" : "ig-menu-chevron"} size={15} />
          </button>
          {expandedMenu === "followers" && (
            <div className="ig-submenu">
              {followerItems.map(({ key, label, icon: Icon }) => (
                <button
                  type="button"
                  key={key}
                  className={`ig-submenu-item ${activeFollowerItem === key ? "aktif" : ""}`}
                  aria-pressed={activeFollowerItem === key}
                  onClick={() => {
                    onFollowerItemClick?.(key);
                    setSidebarOpen(false);
                  }}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}

          <Link
            href="/profile-analyzer"
            className={`ig-menu-item ${activePage === "profile-analyzer" ? "aktif" : ""}`}
            aria-current={activePage === "profile-analyzer" ? "page" : undefined}
            onClick={() => setSidebarOpen(false)}
          >
            <ScanSearch size={18} />
            <span>Profile Analyzer</span>
          </Link>

        </nav>

        <div className="ig-sidebar-account">
          <div className="ig-avatar">FS</div>
          <div>
            <strong>Akun Instagram</strong>
            <span>{accountName}</span>
          </div>
        </div>
      </aside>

      <section className="ig-main">
        <header className="ig-topbar">
          <div className="ig-heading">
            <button
              className="ig-mobile-menu"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka menu"
              aria-expanded={sidebarOpen}
            >
              <Menu size={22} />
            </button>
            <div>
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
          </div>
          <div className="ig-topbar-right">
            {actions}
            <Image
              src="/profile-photo.jpg"
              alt="Foto profil"
              width={36}
              height={36}
              className="ig-avatar ig-avatar-photo"
            />
          </div>
        </header>
        {children}
      </section>
    </div>
  );
}
