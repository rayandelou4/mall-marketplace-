export const PROFILE_ACCENT_THEMES = {
  indigo: {
    id: "indigo",
    label: "Indigo Mall",
    swatch: "#4F46E5",
    heroTint: "from-indigo-600/15 via-indigo-500/5 to-transparent",
    primaryBtn: "bg-indigo-600 hover:bg-indigo-700 text-white",
    activeTab: "border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400",
    activeFilter: "bg-indigo-600 text-white border-indigo-600",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  emerald: {
    id: "emerald",
    label: "Émeraude",
    swatch: "#059669",
    heroTint: "from-emerald-600/15 via-emerald-500/5 to-transparent",
    primaryBtn: "bg-emerald-600 hover:bg-emerald-700 text-white",
    activeTab: "border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400",
    activeFilter: "bg-emerald-600 text-white border-emerald-600",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
  amber: {
    id: "amber",
    label: "Cuivre",
    swatch: "#D97706",
    heroTint: "from-amber-600/15 via-amber-500/5 to-transparent",
    primaryBtn: "bg-amber-600 hover:bg-amber-700 text-white",
    activeTab: "border-amber-600 text-amber-700 dark:border-amber-400 dark:text-amber-400",
    activeFilter: "bg-amber-600 text-white border-amber-600",
    accentText: "text-amber-600 dark:text-amber-400",
  },
  slate: {
    id: "slate",
    label: "Ardoise",
    swatch: "#334155",
    heroTint: "from-slate-600/15 via-slate-500/5 to-transparent",
    primaryBtn: "bg-slate-800 hover:bg-slate-900 dark:bg-slate-200 dark:hover:bg-white dark:text-slate-900 text-white",
    activeTab: "border-slate-800 text-slate-900 dark:border-slate-200 dark:text-slate-100",
    activeFilter: "bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200",
    accentText: "text-slate-700 dark:text-slate-300",
  },
  rose: {
    id: "rose",
    label: "Terracotta",
    swatch: "#E11D48",
    heroTint: "from-rose-600/15 via-rose-500/5 to-transparent",
    primaryBtn: "bg-rose-600 hover:bg-rose-700 text-white",
    activeTab: "border-rose-600 text-rose-600 dark:border-rose-400 dark:text-rose-400",
    activeFilter: "bg-rose-600 text-white border-rose-600",
    accentText: "text-rose-600 dark:text-rose-400",
  },
};

export const PROFILE_LAYOUT_OPTIONS = [
  { id: "grid", label: "Grille classique", description: "Présentation équilibrée à 4 colonnes" },
  { id: "editorial", label: "Éditorial", description: "Grandes cartes avec extrait de description" },
  { id: "compact", label: "Compact", description: "Vue dense idéale pour de nombreux articles" },
];

export function getProfileTheme(themeId) {
  return PROFILE_ACCENT_THEMES[themeId] || PROFILE_ACCENT_THEMES.indigo;
}

export function safeExternalHref(rawUrl) {
  const val = String(rawUrl || "").trim();
  if (!val) return null;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
