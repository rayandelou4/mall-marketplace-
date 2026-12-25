import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Camera,
  CheckCheck,
  ChevronDown,
  Crown,
  FileText,
  Handshake,
  Heart,
  HelpCircle,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Package,
  PlusCircle,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "../../features/auth/AuthContext";
import { useTheme } from "../../features/theme/ThemeContext";
import { useCart } from "../../features/cart/CartContext";
import { cx } from "../../styles/theme";
import { ProfilePhotoViewer } from "../ui/ProfilePhotoViewer";
import { fetchNotifications, fetchUnreadCount, markAllRead, markRead } from "../../features/notifications/api";

function isLinkActive(location, to) {
  if (to === "/") return location.pathname === "/";
  const [targetPath, targetQuery] = to.split("?");
  if (targetPath === "/catalogue") {
    if (location.pathname !== "/catalogue") return false;
    if (!targetQuery) return true;
    const params = new URLSearchParams(location.search);
    const wanted = new URLSearchParams(targetQuery);
    for (const [key, val] of wanted.entries()) {
      if (params.get(key) !== val) return false;
    }
    return true;
  }
  return location.pathname === targetPath || location.pathname.startsWith(`${targetPath}/`);
}

function getDesktopNavItems(isAuthenticated) {
  return [
    { label: "Accueil", to: "/", Icon: Home },
    { label: "Catalogue", to: "/catalogue", Icon: LayoutGrid },
    { label: "Assistant", to: "/assistant-achat", Icon: Sparkles },
    { label: "Vendre", to: isAuthenticated ? "/vendeur" : "/auth?mode=register", Icon: PlusCircle },
  ];
}

function getAccountMenuLinks(isStaff) {
  const links = [
    { label: "Mes commandes", to: "/mes-commandes", Icon: Package },
    { label: "Abonnements", to: "/abonnements", Icon: Crown },
    { label: "Négociations", to: "/negociations", Icon: Handshake },
    { label: "Litiges", to: "/litiges", Icon: ShieldAlert },
    { label: "Paramètres", to: "/parametres", Icon: Settings },
  ];
  if (isStaff === true) {
    links.push({ label: "Administration", to: "/admin", Icon: ShieldCheck });
  }
  links.push(
    { label: "Aide & FAQ", to: "/aide", Icon: HelpCircle },
    { label: "Conditions", to: "/conditions", Icon: FileText }
  );
  return links;
}

function StackedNavLink({ to, label, icon, active, badge = 0, isDark, t, onClick }) {
  const IconComponent = icon;
  const activeClass = isDark
    ? "bg-indigo-500/15 text-indigo-300"
    : "bg-indigo-50 text-indigo-600";
  const idleClass = isDark
    ? "text-zinc-300 hover:bg-zinc-800/80 hover:text-white"
    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900";

  return (
    <Link
      to={to}
      onClick={onClick}
      className={cx(
        "relative flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 transition-colors",
        active ? activeClass : idleClass,
        !active && t.textMuted
      )}
    >
      <span className="relative flex items-center justify-center">
        <IconComponent className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.75} />
        {badge > 0 && (
          <span
            className={cx(
              "absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white ring-2",
              isDark ? "ring-zinc-950" : "ring-white"
            )}
          >
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      <span className="whitespace-nowrap text-[11px] font-medium leading-none">{label}</span>
    </Link>
  );
}

function ThemeSwitchTile({ isDark, toggleTheme }) {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      title={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      className={cx(
        "flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 transition-colors",
        isDark
          ? "text-amber-300 hover:bg-zinc-800/80"
          : "text-zinc-700 hover:bg-zinc-100 hover:text-indigo-600"
      )}
    >
      <span className="relative flex h-[18px] w-[18px] items-center justify-center">
        {isDark ? (
          <Sun className="h-[18px] w-[18px] transition-transform duration-200" strokeWidth={1.9} />
        ) : (
          <Moon className="h-[18px] w-[18px] transition-transform duration-200" strokeWidth={1.9} />
        )}
      </span>
      <span className={cx("whitespace-nowrap text-[11px] font-medium leading-none", isDark ? "text-zinc-200" : "text-zinc-700")}>
        {isDark ? "Clair" : "Sombre"}
      </span>
    </button>
  );
}

function AuthArea({ t, isDark, mobile = false, onNavigate }) {
  const { isAuthenticated, user, logout, authLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const accountLinks = getAccountMenuLinks(user?.is_staff === true);

  useEffect(() => {
    function handleOutside(event) {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, []);

  if (isAuthenticated) {
    if (mobile) {
      return (
        <div className="w-full space-y-2">
          <div className={cx("flex items-center gap-3 rounded-xl border p-3", t.cardBorder, t.surfaceAlt)}>
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt="Photo de profil" className="h-10 w-10 rounded-full object-cover" />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
                {user?.username?.charAt(0)?.toUpperCase() || "?"}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className={cx("truncate text-sm font-semibold", t.textPrimary)}>{user?.username}</p>
              <Link
                to={`/profil/${user?.username || ""}`}
                onClick={onNavigate}
                className={cx("inline-flex items-center gap-1 text-xs font-medium", isDark ? "text-indigo-400" : "text-indigo-600")}
              >
                <UserRound className="h-3.5 w-3.5" /> Voir mon profil
              </Link>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              onNavigate?.();
            }}
            disabled={authLoading}
            className={cx(
              "flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
              isDark
                ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
            )}
          >
            <LogOut className="h-4 w-4" /> Se déconnecter
          </button>
        </div>
      );
    }

    return (
      <div ref={menuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-haspopup="menu"
          className={cx(
            "flex flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 transition-colors",
            open
              ? isDark
                ? "bg-indigo-500/15 text-indigo-300"
                : "bg-indigo-50 text-indigo-600"
              : isDark
                ? "text-zinc-200 hover:bg-zinc-800/80 hover:text-white"
                : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900"
          )}
        >
          <span className="relative flex h-[18px] w-[18px] items-center justify-center">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.username}
                className={cx(
                  "h-5 w-5 rounded-full object-cover ring-1",
                  isDark ? "ring-zinc-600" : "ring-zinc-300"
                )}
              />
            ) : (
              <UserRound className="h-[18px] w-[18px]" strokeWidth={1.8} />
            )}
          </span>
          <span className="inline-flex max-w-16 items-center gap-0.5 whitespace-nowrap text-[11px] font-medium leading-none">
            <span className="truncate">Compte</span>
            <ChevronDown className={cx("h-3 w-3 shrink-0 transition-transform", open && "rotate-180")} />
          </span>
        </button>

        {open && (
          <div
            className={cx(
              "absolute right-0 top-full z-50 mt-2 box-border w-60 max-w-[calc(100vw-2rem)] rounded-2xl border p-1.5 shadow-xl",
              t.cardBorder,
              t.cardBg
            )}
            role="menu"
          >
            <div className={cx("mb-1 flex min-w-0 items-center gap-2.5 border-b px-2.5 py-2.5", t.border)}>
              {user?.avatar_url ? (
                <ProfilePhotoViewer
                  src={user.avatar_url}
                  alt={`Photo de profil de ${user.username}`}
                  title={`Photo de ${user.username}`}
                  showTriggerOverlay
                  className="h-10 w-10 shrink-0 overflow-hidden rounded-full shadow-sm ring-2 ring-white/80"
                >
                  <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
                </ProfilePhotoViewer>
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
                  {user?.username?.charAt(0)?.toUpperCase() || "?"}
                </span>
              )}
              <Link
                to={`/profil/${user?.username || ""}`}
                onClick={() => setOpen(false)}
                className="min-w-0 flex-1"
                role="menuitem"
              >
                <span className={cx("block truncate text-sm font-semibold", t.textPrimary)}>{user?.username}</span>
                <span className={cx("inline-flex items-center gap-1 text-xs font-medium", isDark ? "text-indigo-400" : "text-indigo-600")}>
                  <UserRound className="h-3 w-3" /> Mon profil
                </span>
              </Link>
            </div>

            {accountLinks.map((item) => {
              const ItemIcon = item.Icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={cx(
                    "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    t.textPrimary,
                    isDark ? "hover:bg-zinc-800 hover:text-indigo-300" : "hover:bg-indigo-50 hover:text-indigo-700"
                  )}
                >
                  <ItemIcon className={cx("h-4 w-4 shrink-0", isDark ? "text-zinc-400" : "text-zinc-500")} strokeWidth={1.8} />
                  {item.label}
                </Link>
              );
            })}

            <div className={cx("my-1 border-t", t.border)} />
            <button
              type="button"
              onClick={logout}
              disabled={authLoading}
              className={cx(
                "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors",
                isDark ? "text-rose-300 hover:bg-rose-500/15" : "text-rose-600 hover:bg-rose-50"
              )}
              role="menuitem"
            >
              <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.8} /> Se déconnecter
            </button>
          </div>
        )}
      </div>
    );
  }

  if (mobile) {
    return (
      <div className="flex w-full items-center gap-2">
        <Link
          to="/auth"
          onClick={onNavigate}
          className={cx("flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-4 py-2.5 text-sm font-medium", t.border, t.textPrimary)}
        >
          <UserRound className="h-4 w-4" /> Connexion
        </Link>
        <Link
          to="/auth?mode=register"
          onClick={onNavigate}
          className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <PlusCircle className="h-4 w-4" /> Inscription
        </Link>
      </div>
    );
  }

  return (
    <Link
      to="/auth"
      className={cx(
        "flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 transition-colors",
        isDark
          ? "text-zinc-200 hover:bg-zinc-800/80 hover:text-indigo-300"
          : "text-zinc-700 hover:bg-indigo-50 hover:text-indigo-600"
      )}
    >
      <UserRound className="h-[18px] w-[18px]" strokeWidth={1.8} />
      <span className="whitespace-nowrap text-[11px] font-medium leading-none">Compte</span>
    </Link>
  );
}

export function SiteHeader({ initialSearch = "" }) {
  const { isDark, toggleTheme, t } = useTheme();
  const { isAuthenticated, user } = useAuth();
  const { totalItems } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notificationsRef = useRef(null);

  const desktopNavItems = getDesktopNavItems(isAuthenticated);
  const accountLinks = getAccountMenuLinks(user?.is_staff === true);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }

    let active = true;
    function refreshNotifications() {
      Promise.all([fetchNotifications(), fetchUnreadCount()])
        .then(([items, count]) => {
          if (!active) return;
          setNotifications(items.slice(0, 6));
          setUnreadCount(count.unread_count || 0);
        })
        .catch(() => {});
    }

    refreshNotifications();
    const intervalId = window.setInterval(refreshNotifications, 30000);
    window.addEventListener("focus", refreshNotifications);
    window.addEventListener("mall-notifications-updated", refreshNotifications);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshNotifications);
      window.removeEventListener("mall-notifications-updated", refreshNotifications);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    function closePopovers(event) {
      if (!notificationsRef.current?.contains(event.target)) setNotificationsOpen(false);
    }
    document.addEventListener("pointerdown", closePopovers);
    return () => document.removeEventListener("pointerdown", closePopovers);
  }, []);

  function submitSearch(e) {
    e.preventDefault();
    navigate(search ? `/catalogue?search=${encodeURIComponent(search)}` : "/catalogue");
    setMobileOpen(false);
  }

  function openVisualSearch() {
    navigate("/catalogue?visual=1");
    setMobileOpen(false);
  }

  async function openNotification(notification) {
    setNotificationsOpen(false);
    if (!notification.is_read) {
      setNotifications((items) =>
        items.map((item) => (item.id === notification.id ? { ...item, is_read: true } : item))
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      markRead(notification.id).catch(() => {});
    }
    navigate(notification.link_path || "/notifications");
  }

  async function handleMarkAllNotificationsRead() {
    try {
      await markAllRead();
      setNotifications((items) => items.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
    } catch {
      /* La liste reste ouverte pour permettre une nouvelle tentative. */
    }
  }

  const mobileQuickTiles = [
    { label: "Accueil", to: "/", Icon: Home },
    { label: "Catalogue", to: "/catalogue", Icon: LayoutGrid },
    { label: "Vendre", to: isAuthenticated ? "/vendeur" : "/auth?mode=register", Icon: PlusCircle },
    { label: "Assistant", to: "/assistant-achat", Icon: Sparkles },
    { label: "Par photo", to: "/catalogue?visual=1", Icon: Camera },
    { label: "Favoris", to: isAuthenticated ? "/favoris" : "/auth", Icon: Heart },
    { label: "Messages", to: isAuthenticated ? "/messages" : "/auth", Icon: MessageCircle },
    { label: "Panier", to: "/panier", Icon: ShoppingBag, badge: totalItems },
  ];

  return (
    <header
      className={cx(
        "sticky top-0 z-40 border-b backdrop-blur shadow-[0_6px_24px_rgba(24,24,27,0.04)]",
        t.headerBg,
        t.border
      )}
    >
      <div className="mx-auto flex w-full min-w-0 max-w-[90rem] items-center gap-2.5 px-4 py-2 sm:gap-3.5 sm:px-6">
        <Link
          to="/"
          className={cx(
            "flex shrink-0 items-center gap-2 text-2xl font-bold tracking-tight",
            isDark ? "text-indigo-400" : "text-indigo-600"
          )}
        >
          <img
            src="/logo.png"
            alt="Logo Mall"
            className="h-9 w-9 shrink-0 rounded-xl object-contain"
          />
          <span>Mall</span>
        </Link>

        {/* Primary Desktop Navigation — icon above label */}
        <nav className="ml-1 hidden shrink-0 items-center gap-0.5 xl:flex" aria-label="Navigation principale">
          {desktopNavItems.map((item) => (
            <StackedNavLink
              key={item.to}
              to={item.to}
              label={item.label}
              icon={item.Icon}
              active={isLinkActive(location, item.to)}
              isDark={isDark}
              t={t}
            />
          ))}
        </nav>

        {/* Search Bar with Visual Search Camera trigger */}
        <form
          onSubmit={submitSearch}
          className={cx(
            "hidden min-w-0 flex-1 items-center gap-2 rounded-full border py-1.5 pl-3.5 pr-1.5 md:flex md:max-w-xl",
            t.border,
            isDark ? "bg-zinc-900/70" : "bg-zinc-50/90"
          )}
        >
          <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un produit, un service, une ville…"
            className={cx("w-full bg-transparent text-sm outline-none placeholder:text-zinc-400", t.textPrimary)}
          />
          <button
            type="button"
            onClick={openVisualSearch}
            aria-label="Recherche par image"
            title="Recherche par image"
            className={cx(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors",
              isDark
                ? "text-zinc-300 hover:bg-zinc-800 hover:text-indigo-400"
                : "text-zinc-600 hover:bg-indigo-50 hover:text-indigo-600"
            )}
          >
            <Camera className="h-[17px] w-[17px]" strokeWidth={1.85} />
          </button>
        </form>

        {/* Right Utility Cluster — icon above label */}
        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-0.5 sm:gap-1 md:ml-0">
          <div className="hidden xl:flex xl:items-center xl:gap-0.5">
            <StackedNavLink
              to="/catalogue?visual=1"
              label="Photo"
              icon={Camera}
              active={location.pathname === "/catalogue" && location.search.includes("visual=1")}
              isDark={isDark}
              t={t}
            />
            <StackedNavLink
              to={isAuthenticated ? "/favoris" : "/auth"}
              label="Favoris"
              icon={Heart}
              active={isLinkActive(location, "/favoris")}
              isDark={isDark}
              t={t}
            />
            {isAuthenticated && (
              <StackedNavLink
                to="/messages"
                label="Messages"
                icon={MessageCircle}
                active={isLinkActive(location, "/messages")}
                isDark={isDark}
                t={t}
              />
            )}
          </div>

          <StackedNavLink
            to="/panier"
            label="Panier"
            icon={ShoppingBag}
            active={isLinkActive(location, "/panier")}
            badge={totalItems}
            isDark={isDark}
            t={t}
          />

          {isAuthenticated && (
            <div ref={notificationsRef} className="relative">
              <button
                type="button"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} non lues` : ""}`}
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((open) => !open)}
                className={cx(
                  "relative flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 transition-colors",
                  notificationsOpen
                    ? isDark
                      ? "bg-indigo-500/15 text-indigo-300"
                      : "bg-indigo-50 text-indigo-600"
                    : isDark
                      ? "text-zinc-300 hover:bg-zinc-800/80 hover:text-white"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                )}
              >
                <span className="relative flex items-center justify-center">
                  <Bell className="h-[18px] w-[18px]" strokeWidth={notificationsOpen ? 2.2 : 1.75} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap text-[11px] font-medium leading-none">Alertes</span>
              </button>

              {notificationsOpen && (
                <div
                  className={cx(
                    "absolute right-0 top-full z-50 mt-2 w-[min(90vw,22rem)] overflow-hidden rounded-2xl border shadow-xl",
                    t.cardBorder,
                    t.cardBg
                  )}
                >
                  <div className={cx("flex items-center justify-between border-b px-4 py-3", t.border)}>
                    <span className={cx("text-sm font-semibold", t.textPrimary)}>Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllNotificationsRead}
                        className={cx(
                          "inline-flex items-center gap-1 text-xs font-semibold hover:underline",
                          isDark ? "text-indigo-400" : "text-indigo-600"
                        )}
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Tout lire
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className={cx("px-4 py-8 text-center text-sm", t.textMuted)}>
                      Aucune notification pour l’instant.
                    </p>
                  ) : (
                    <div className="max-h-96 overflow-y-auto">
                      {notifications.map((notification) => (
                        <button
                          key={notification.id}
                          type="button"
                          onClick={() => openNotification(notification)}
                          className={cx(
                            "flex w-full items-start gap-3 border-b px-4 py-3 text-left last:border-0 transition-colors",
                            t.border,
                            isDark ? "hover:bg-zinc-800" : "hover:bg-indigo-50/70",
                            !notification.is_read && (isDark ? "bg-indigo-500/10" : "bg-indigo-50/40")
                          )}
                        >
                          <span
                            className={cx(
                              "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                              notification.is_read ? "bg-transparent" : "bg-indigo-500"
                            )}
                          />
                          <span className="min-w-0 flex-1">
                            <span className={cx("block text-sm font-semibold", t.textPrimary)}>
                              {notification.title}
                            </span>
                            {notification.body && (
                              <span className={cx("mt-0.5 line-clamp-2 block text-xs", t.textMuted)}>
                                {notification.body}
                              </span>
                            )}
                            <span className={cx("mt-1 block text-[10px]", t.textMuted)}>
                              {new Date(notification.created_at).toLocaleString("fr-FR", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <Link
                    to="/notifications"
                    onClick={() => setNotificationsOpen(false)}
                    className={cx(
                      "block border-t px-4 py-3 text-center text-xs font-semibold transition-colors",
                      t.border,
                      isDark
                        ? "text-indigo-400 hover:bg-zinc-800"
                        : "text-indigo-600 hover:bg-indigo-50"
                    )}
                  >
                    Voir toutes les notifications
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Single button switching Light / Dark mode */}
          <ThemeSwitchTile isDark={isDark} toggleTheme={toggleTheme} />

          <div className="hidden min-w-0 sm:block">
            <AuthArea t={t} isDark={isDark} />
          </div>

          <button
            type="button"
            className={cx(
              "ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors xl:hidden",
              isDark
                ? "text-zinc-200 hover:bg-zinc-800"
                : "text-zinc-700 hover:bg-zinc-100"
            )}
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Menu"
            aria-expanded={mobileOpen}
            title="Ouvrir le menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Menu Drawer */}
      {mobileOpen && (
        <div className={cx("border-t px-4 py-4 xl:hidden", t.border, t.cardBg)}>
          <form
            onSubmit={submitSearch}
            className={cx(
              "mb-4 flex items-center gap-2 rounded-full border py-1.5 pl-4 pr-1.5",
              t.border,
              isDark ? "bg-zinc-900" : "bg-zinc-50"
            )}
          >
            <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher…"
              className={cx("w-full bg-transparent text-sm outline-none", t.textPrimary)}
            />
            <button
              type="button"
              onClick={openVisualSearch}
              aria-label="Recherche par image"
              className={cx(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                isDark ? "text-zinc-200 hover:bg-zinc-800" : "text-zinc-600 hover:bg-indigo-50"
              )}
            >
              <Camera className="h-4 w-4" />
            </button>
          </form>

          {/* Icon-over-label quick navigation grid */}
          <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {mobileQuickTiles.map((tile) => {
              const TileIcon = tile.Icon;
              const active = isLinkActive(location, tile.to);
              return (
                <Link
                  key={tile.label}
                  to={tile.to}
                  onClick={() => setMobileOpen(false)}
                  className={cx(
                    "relative flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors",
                    active
                      ? isDark
                        ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-300"
                        : "border-indigo-200 bg-indigo-50 text-indigo-600"
                      : isDark
                        ? "border-zinc-800 bg-zinc-900/70 text-zinc-200 hover:bg-zinc-800"
                        : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                  )}
                >
                  <span className="relative flex items-center justify-center">
                    <TileIcon className="h-5 w-5" strokeWidth={1.8} />
                    {tile.badge > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                        {tile.badge > 99 ? "99+" : tile.badge}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-medium leading-tight">{tile.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={toggleTheme}
              className={cx(
                "flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors",
                isDark
                  ? "border-zinc-800 bg-zinc-900/70 text-amber-300 hover:bg-zinc-800"
                  : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
              )}
            >
              {isDark ? <Sun className="h-5 w-5" strokeWidth={1.8} /> : <Moon className="h-5 w-5" strokeWidth={1.8} />}
              <span className={cx("text-[11px] font-medium leading-tight", t.textPrimary)}>
                {isDark ? "Clair" : "Sombre"}
              </span>
            </button>
          </div>

          <div className="mb-4 flex flex-col gap-1">
            {accountLinks.map((item) => {
              const ItemIcon = item.Icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={cx(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    t.textPrimary,
                    isDark ? "hover:bg-zinc-800" : "hover:bg-zinc-100"
                  )}
                >
                  <ItemIcon className={cx("h-4 w-4 shrink-0", isDark ? "text-zinc-400" : "text-zinc-500")} strokeWidth={1.8} />
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="w-full min-w-0">
            <AuthArea t={t} isDark={isDark} mobile onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}
    </header>
  );
}
