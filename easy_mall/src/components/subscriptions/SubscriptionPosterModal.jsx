import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Share2, X } from "lucide-react";
import { useTheme } from "../../features/theme/ThemeContext";
import { cx } from "../../styles/theme";

function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function SubscriptionPosterModal({ open, onClose, poster, plans = [], currency = "USD" }) {
  const { t, isDark } = useTheme();
  const canvasRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const drawPoster = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0F172A");
    bg.addColorStop(0.5, "#1E3A8A");
    bg.addColorStop(1, "#0284C7");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle decorative circles
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    ctx.arc(960, 140, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(100, 1240, 300, 0, Math.PI * 2);
    ctx.fill();

    // Header brand
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 46px system-ui, -apple-system, sans-serif";
    ctx.fillText("MALL MARKETPLACE", 72, 106);

    ctx.fillStyle = "#FCD34D";
    ctx.font = "600 28px system-ui, -apple-system, sans-serif";
    ctx.fillText((poster?.badge_label || "FORMULES D'ABONNEMENT").toUpperCase(), 72, 158);

    // Main Title
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 58px system-ui, -apple-system, sans-serif";
    const titleLines = wrapText(ctx, poster?.title || "Boostez vos ventes avec Mall Plus & Premium", W - 144).slice(0, 3);
    let y = 240;
    for (const line of titleLines) {
      ctx.fillText(line, 72, y);
      y += 70;
    }

    // Subtitle
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = "400 30px system-ui, -apple-system, sans-serif";
    const subLines = wrapText(
      ctx,
      poster?.subtitle || "Annonces, aide IA, codes promo, vitrine pro, boosts mensuels et badge Boutique Pro.",
      W - 144
    ).slice(0, 2);
    y += 10;
    for (const line of subLines) {
      ctx.fillText(line, 72, y);
      y += 42;
    }

    // Plan cards
    const activePlans = (plans.length ? plans : []).slice(0, 3);
    let cardY = y + 36;
    const cardH = 225;
    for (const plan of activePlans) {
      const isPro = plan.code === "premium";
      const isPlus = plan.code === "plus";
      ctx.fillStyle = isPro
        ? "rgba(252, 211, 77, 0.16)"
        : isPlus
          ? "rgba(56, 189, 248, 0.16)"
          : "rgba(255, 255, 255, 0.10)";
      ctx.strokeStyle = isPro ? "#FCD34D" : isPlus ? "#7DD3FC" : "rgba(255,255,255,0.25)";
      ctx.lineWidth = isPro || isPlus ? 3 : 2;
      roundRect(ctx, 72, cardY, W - 144, cardH, 26);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 40px system-ui, -apple-system, sans-serif";
      ctx.fillText(plan.name, 108, cardY + 62);

      ctx.fillStyle = isPro ? "#FDE68A" : "#BAE6FD";
      ctx.font = "600 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(plan.subtitle || "", 108, cardY + 98);

      // Price right aligned
      const priceVal = currency === "CDF" ? Number(plan.price_cdf_monthly || 0) : Number(plan.price_usd_monthly || 0);
      const priceText =
        priceVal === 0
          ? "Gratuit"
          : currency === "CDF"
            ? `${priceVal.toLocaleString("fr-FR")} CDF / mois`
            : `${priceVal.toFixed(2)} USD / mois`;
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 36px system-ui, -apple-system, sans-serif";
      const pw = ctx.measureText(priceText).width;
      ctx.fillText(priceText, W - 108 - pw, cardY + 72);

      // Top 2 highlights
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = "400 24px system-ui, -apple-system, sans-serif";
      const hl = (plan.highlights || []).slice(0, 2);
      hl.forEach((item, idx) => {
        ctx.fillText(`• ${item.slice(0, 62)}${item.length > 62 ? "…" : ""}`, 108, cardY + 148 + idx * 38);
      });

      cardY += cardH + 26;
    }

    // Footer Mobile Money banner (EXCLUSIVELY on web & shareable poster)
    const footerY = H - 150;
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    roundRect(ctx, 72, footerY, W - 144, 96, 20);
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "600 26px system-ui, -apple-system, sans-serif";
    ctx.fillText("Paiement web : M-Pesa · Orange Money · Airtel Money (USD / CDF)", 108, footerY + 42);
    ctx.fillStyle = "#BAE6FD";
    ctx.font = "500 24px system-ui, -apple-system, sans-serif";
    ctx.fillText("mall-marketplace.ai.studio/abonnements", 108, footerY + 78);
  }, [poster, plans, currency]);

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(drawPoster, 40);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [open, drawPoster]);

  if (!open) return null;

  function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `mall-abonnements-${currency.toLowerCase()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  async function handleCopyLink() {
    const url = `${window.location.origin}/abonnements`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        className={cx(
          "relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border shadow-2xl",
          t.cardBg,
          t.cardBorder
        )}
      >
        <div className={cx("flex items-center justify-between border-b px-5 py-4", t.border)}>
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-indigo-500" />
            <h3 className={cx("text-base font-bold", t.textPrimary)}>Affiche partageable</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className={cx("rounded-lg p-1.5 transition", isDark ? "hover:bg-zinc-800" : "hover:bg-zinc-100")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <p className={cx("mb-3 text-xs", t.textMuted)}>
            Version destinée au partage externe (WhatsApp, réseaux sociaux). Seules la version web et cette affiche mentionnent Mobile Money.
          </p>
          <div className="overflow-hidden rounded-xl border border-zinc-200/50 bg-slate-950 shadow-inner">
            <canvas ref={canvasRef} className="block h-auto w-full" />
          </div>
        </div>

        <div className={cx("flex flex-wrap items-center justify-end gap-2.5 border-t px-5 py-4", t.border)}>
          <button
            type="button"
            onClick={handleCopyLink}
            className={cx(
              "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition",
              t.cardBorder,
              isDark ? "text-zinc-200 hover:bg-zinc-800" : "text-zinc-700 hover:bg-zinc-100"
            )}
          >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            {copied ? "Lien copié" : "Copier le lien"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" />
            Télécharger l'affiche PNG
          </button>
        </div>
      </div>
    </div>
  );
}
