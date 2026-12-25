import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Sun, Moon, Loader2 } from "lucide-react";
import { useAuth } from "../features/auth/AuthContext";
import { useTheme } from "../features/theme/ThemeContext";
import { API_BASE_URL } from "../lib/apiClient";
import { fetchAuthConfig, loadGoogleIdentityScript } from "../lib/googleAuth";
import { uploadToCloudinary } from "../lib/cloudinary";
import { TextField, PhoneField, PasswordField, Button, Alert } from "../components/ui/FormControls";
import { cx } from "../styles/theme";
import { ProfilePhotoViewer } from "../components/ui/ProfilePhotoViewer";
import { SHOP_CATEGORIES, SHOP_PREPARATION_TIMES } from "../features/profile/shopConstants";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function GoogleButton({ t, isDark, authConfig, loading, onGoogleCredential }) {
  const containerRef = useRef(null);
  const callbackRef = useRef(onGoogleCredential);
  const [gsiReady, setGsiReady] = useState(false);
  const [hint, setHint] = useState(null);

  useEffect(() => {
    callbackRef.current = onGoogleCredential;
  }, [onGoogleCredential]);

  const clientId = authConfig?.google_client_id || "";

  useEffect(() => {
    let active = true;
    if (!clientId || !containerRef.current) {
      setGsiReady(false);
      return;
    }

    loadGoogleIdentityScript()
      .then((google) => {
        if (!active || !containerRef.current || !google?.accounts?.id) return;
        google.accounts.id.initialize({
          client_id: clientId,
          itp_support: true,
          callback: (response) => {
            if (response?.credential) {
              callbackRef.current?.({ id_token: response.credential });
            } else {
              setHint("Connexion Google annulée ou jeton manquant.");
            }
          },
          ux_mode: "popup",
        });
        containerRef.current.replaceChildren();
        const width = Math.min(Math.max(containerRef.current.offsetWidth || 340, 220), 400);
        google.accounts.id.renderButton(containerRef.current, {
          type: "standard",
          theme: isDark ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          locale: "fr",
          width,
        });
        setGsiReady(true);
        setHint(null);
      })
      .catch(() => {
        if (active) setGsiReady(false);
      });

    return () => {
      active = false;
    };
  }, [clientId, isDark]);

  function handleFallbackClick() {
    if (!clientId) {
      setHint(
        "Ajoutez votre identifiant OAuth Google (VITE_GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_ID) dans .env pour activer ce bouton."
      );
      return;
    }
    setHint("Le service Google n'a pas pu être chargé. Vérifiez votre connexion ou bloqueur de script.");
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex w-full items-center gap-3 text-xs">
        <span className={cx("h-px flex-1", isDark ? "bg-slate-800" : "bg-slate-200")} />
        <span className={t.textMuted}>ou</span>
        <span className={cx("h-px flex-1", isDark ? "bg-slate-800" : "bg-slate-200")} />
      </div>

      {clientId && (
        <div
          ref={containerRef}
          className={cx(
            "flex min-h-[42px] w-full items-center justify-center",
            loading && "pointer-events-none opacity-60",
            !gsiReady && "hidden"
          )}
        />
      )}

      {(!clientId || !gsiReady) && (
        <button
          type="button"
          onClick={handleFallbackClick}
          disabled={loading}
          className={cx(
            "flex w-full items-center justify-center gap-2.5 rounded-full border px-5 py-2.5 text-sm font-semibold transition hover:border-indigo-400 disabled:opacity-50",
            t.border,
            t.textPrimary
          )}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
          Continuer avec Google
        </button>
      )}

      {hint && <p className="text-center text-xs text-amber-600">{hint}</p>}
    </div>
  );
}

/* -------------------------------- Forms ---------------------------------- */

function LoginForm({ t, isDark, authConfig, loading, onSubmit, onGoogleCredential, onForgot, onSwitch }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ email, password }); }} className="flex flex-col gap-4">
      <TextField label="E-mail" type="email" value={email} onChange={setEmail} placeholder="vous@exemple.com" required t={t} />
      <PasswordField label="Mot de passe" value={password} onChange={setPassword} autoComplete="current-password" t={t} />
      <button type="button" onClick={onForgot} className="self-end text-xs font-medium text-indigo-600 hover:underline">
        Mot de passe oublié ?
      </button>
      <Button type="submit" loading={loading}>Se connecter</Button>
      <GoogleButton t={t} isDark={isDark} authConfig={authConfig} loading={loading} onGoogleCredential={onGoogleCredential} />
      <p className={cx("text-center text-sm", t.textMuted)}>
        Pas encore de compte ?{" "}
        <button type="button" onClick={onSwitch} className="font-semibold text-indigo-600 hover:underline">Inscrivez-vous</button>
      </p>
    </form>
  );
}

function RegisterForm({ t, isDark, authConfig, loading, onSubmit, onGoogleCredential, onSwitch }) {
  const [form, setForm] = useState({
    username: "",
    email: "",
    phone_number: "",
    first_name: "",
    last_name: "",
    city: "",
    avatar_url: "",
    seller_type: "individual",
    shop_name: "",
    shop_category: "",
    shop_address: "",
    shop_description: "",
    shop_logo_url: "",
    profile_hours: "",
    preparation_time: "",
    reuse_phone_for_shop: true,
    password: "",
    password_confirm: "",
  });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [localError, setLocalError] = useState(null);
  const update = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));

  async function handleAvatarChange(file) {
    if (!file) return;
    setUploadingAvatar(true);
    setLocalError(null);
    try {
      update("avatar_url")(await uploadToCloudinary(file, { purpose: "signup_avatar" }));
    } catch (error) {
      setLocalError(error.message || "Le téléchargement de la photo a échoué.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleLogoChange(file) {
    if (!file) return;
    setUploadingLogo(true);
    setLocalError(null);
    try {
      update("shop_logo_url")(await uploadToCloudinary(file, { purpose: "signup_avatar" }));
    } catch (error) {
      setLocalError(error.message || "Le téléchargement du logo a échoué.");
    } finally {
      setUploadingLogo(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    const phoneDigits = String(form.phone_number || "").replace(/\D/g, "");
    if (phoneDigits.length < 6) {
      setLocalError("Veuillez saisir un numéro de téléphone valide.");
      return;
    }
    if (form.seller_type === "professional" && !form.shop_name.trim()) {
      setLocalError("Veuillez indiquer le nom commercial de votre boutique.");
      return;
    }
    if (form.password !== form.password_confirm) {
      setLocalError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setLocalError(null);
    const payload = {
      username: form.username,
      email: form.email,
      phone_number: form.phone_number,
      first_name: form.first_name,
      last_name: form.last_name,
      city: form.city,
      avatar_url: form.avatar_url,
      seller_type: form.seller_type,
      password: form.password,
      password_confirm: form.password_confirm,
      show_phone_on_listings: form.seller_type === "professional" && form.reuse_phone_for_shop,
      ...(form.seller_type === "professional"
        ? {
            shop_name: form.shop_name.trim(),
            shop_category: form.shop_category,
            shop_address: form.shop_address.trim(),
            shop_description: form.shop_description.trim(),
            shop_logo_url: form.shop_logo_url,
            profile_hours: form.profile_hours.trim(),
            shop_whatsapp: form.reuse_phone_for_shop ? form.phone_number : "",
            shop_policies: form.preparation_time
              ? { preparation_time: form.preparation_time }
              : undefined,
          }
        : {}),
    };
    onSubmit(payload);
  }

  const inputClass = cx(
    "w-full rounded-xl border px-4 py-2.5 text-sm outline-none focus:border-indigo-500",
    t.inputBg,
    t.border,
    t.textPrimary
  );

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col items-center">
        <label className="group relative cursor-pointer" aria-label="Choisir une photo de profil">
          {form.avatar_url ? (
            <img src={form.avatar_url} alt="Aperçu de la photo de profil" className="h-20 w-20 rounded-full object-cover ring-4 ring-indigo-100" />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-indigo-300 bg-indigo-50 text-center text-xs font-semibold text-indigo-600 transition group-hover:border-indigo-500">
              + Photo
            </span>
          )}
          <input
            type="file"
            accept="image/*"
            onChange={(event) => handleAvatarChange(event.target.files?.[0])}
            className="sr-only"
          />
        </label>
        <span className={cx("mt-1.5 text-xs", t.textMuted)}>
          {uploadingAvatar ? "Téléchargement…" : "Photo personnelle (optionnelle)"}
        </span>
        {form.avatar_url && (
          <ProfilePhotoViewer
            src={form.avatar_url}
            alt="Photo de profil choisie pour le compte"
            title="Votre photo de profil"
            className="mt-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-medium text-indigo-700 shadow-sm transition hover:border-indigo-400 hover:bg-indigo-50"
          >
            Voir en grand
          </ProfilePhotoViewer>
        )}
      </div>

      {/* Distinct account type cards */}
      <div>
        <span className={cx("mb-1.5 block text-sm font-medium", t.textPrimary)}>Type de compte</span>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {[
            {
              value: "individual",
              title: "Particulier",
              desc: "Acheter et vendre vos articles personnels simplement.",
            },
            {
              value: "professional",
              title: "Boutique pro",
              desc: "Vitrine complète, logo, secteur, horaires et garanties.",
            },
          ].map((opt) => {
            const active = form.seller_type === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => update("seller_type")(opt.value)}
                className={cx(
                  "rounded-xl border p-3 text-left transition",
                  active
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : cx(t.border, t.textPrimary, "hover:border-indigo-400")
                )}
              >
                <span className="block text-sm font-semibold">{opt.title}</span>
                <span className={cx("mt-0.5 block text-xs", active ? "text-indigo-100" : t.textMuted)}>
                  {opt.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField label="Prénom" value={form.first_name} onChange={update("first_name")} required t={t} />
        <TextField label="Nom" value={form.last_name} onChange={update("last_name")} required t={t} />
      </div>
      <TextField label="Nom d'utilisateur" value={form.username} onChange={update("username")} hint="Lettres, chiffres et tirets uniquement." required t={t} />
      <TextField label="E-mail" type="email" value={form.email} onChange={update("email")} required t={t} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
        <PhoneField
          label="Téléphone principal"
          value={form.phone_number}
          onChange={update("phone_number")}
          defaultCountryCode="CD"
          hint="Enregistré une seule fois pour votre compte et vos livraisons."
          required
          t={t}
        />
        <TextField label="Ville" value={form.city} onChange={update("city")} placeholder="Kinshasa" t={t} />
      </div>

      {form.seller_type === "professional" && (
        <div className={cx("flex flex-col gap-3.5 rounded-2xl border p-4", t.border)}>
          <div>
            <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Configuration de votre boutique</h2>
            <p className={cx("text-xs", t.textMuted)}>
              Ces informations créent votre vitrine professionnelle dès l&apos;ouverture du compte.
            </p>
          </div>

          <TextField
            label="Nom commercial de la boutique"
            value={form.shop_name}
            onChange={update("shop_name")}
            placeholder="Ex. Atelier Amina Kinshasa"
            required
            t={t}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Secteur d&apos;activité</span>
              <select
                value={form.shop_category}
                onChange={(e) => update("shop_category")(e.target.value)}
                className={inputClass}
              >
                <option value="">Choisir un secteur</option>
                {SHOP_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Délai d&apos;expédition</span>
              <select
                value={form.preparation_time}
                onChange={(e) => update("preparation_time")(e.target.value)}
                className={inputClass}
              >
                <option value="">Optionnel</option>
                {SHOP_PREPARATION_TIMES.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>

          <TextField
            label="Adresse du point de vente / Showroom (optionnelle)"
            value={form.shop_address}
            onChange={update("shop_address")}
            placeholder="Ex. Av. du Commerce 42, Gombe"
            t={t}
          />

          <TextField
            label="Horaires d'ouverture (optionnels)"
            value={form.profile_hours}
            onChange={update("profile_hours")}
            placeholder="Ex. Lun–Sam · 8h30–18h30"
            t={t}
          />

          <label className="block">
            <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Description de la boutique</span>
            <textarea
              value={form.shop_description}
              onChange={(e) => update("shop_description")(e.target.value)}
              rows={2}
              placeholder="Spécialité, garanties, zones desservies…"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className={cx("mb-1 block text-xs font-medium", t.textPrimary)}>Logo de la boutique (optionnel)</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => handleLogoChange(event.target.files?.[0])}
              className={cx("w-full rounded-xl border px-3 py-2 text-xs", t.border, t.inputBg, t.textPrimary)}
            />
            {uploadingLogo && <span className={cx("mt-1 block text-xs", t.textMuted)}>Envoi du logo…</span>}
          </label>

          <label className="flex items-start gap-2.5 text-xs">
            <input
              type="checkbox"
              checked={form.reuse_phone_for_shop}
              onChange={(e) => update("reuse_phone_for_shop")(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-indigo-600"
            />
            <span className={t.textSecondary}>
              Utiliser mon téléphone principal comme numéro WhatsApp de la boutique
            </span>
          </label>
        </div>
      )}

      <PasswordField label="Mot de passe" value={form.password} onChange={update("password")} autoComplete="new-password" t={t} />
      <PasswordField label="Confirmer le mot de passe" value={form.password_confirm} onChange={update("password_confirm")} autoComplete="new-password" t={t} />
      {localError && <Alert type="error">{localError}</Alert>}
      <Button type="submit" loading={loading || uploadingAvatar || uploadingLogo} disabled={uploadingAvatar || uploadingLogo}>
        {form.seller_type === "professional" ? "Créer ma boutique" : "Créer mon compte"}
      </Button>
      <GoogleButton t={t} isDark={isDark} authConfig={authConfig} loading={loading} onGoogleCredential={onGoogleCredential} />
      <p className={cx("text-center text-sm", t.textMuted)}>
        Déjà un compte ?{" "}
        <button type="button" onClick={onSwitch} className="font-semibold text-indigo-600 hover:underline">Connectez-vous</button>
      </p>
    </form>
  );
}

function ForgotPasswordForm({ t, loading, onSubmit, onSwitch, onHaveToken }) {
  const [email, setEmail] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(email); }} className="flex flex-col gap-4">
      <p className={cx("text-sm", t.textMuted)}>Entrez votre e-mail : si un compte existe, vous recevrez un code de vérification à 6 chiffres.</p>
      <TextField label="E-mail" type="email" value={email} onChange={setEmail} required t={t} />
      <Button type="submit" loading={loading}>Envoyer le code</Button>
      <div className="flex flex-col items-center gap-1 text-xs font-medium">
        <button type="button" onClick={onHaveToken} className="text-indigo-600 hover:underline">J'ai déjà reçu un code</button>
        <button type="button" onClick={onSwitch} className={cx("hover:underline", t.textMuted)}>Retour à la connexion</button>
      </div>
    </form>
  );
}

function PasswordResetCodeForm({ t, loading, onSubmit, onSwitch, initialEmail = "" }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ email, code }); }} className="flex flex-col gap-4">
      <p className={cx("text-sm", t.textMuted)}>Saisissez le code reçu par e-mail pour continuer.</p>
      <TextField label="E-mail" type="email" value={email} onChange={setEmail} required t={t} />
      <TextField
        label="Code de vérification"
        value={code}
        onChange={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
        placeholder="Code à 6 chiffres"
        maxLength={6}
        inputMode="numeric"
        required
        t={t}
      />
      <Button type="submit" loading={loading}>Vérifier le code</Button>
      <button type="button" onClick={onSwitch} className="text-center text-xs font-medium text-indigo-600 hover:underline">
        Retour à la connexion
      </button>
    </form>
  );
}

function ResetPasswordForm({ t, loading, onSubmit, onSwitch, initialEmail = "", initialCode = "" }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState(initialCode);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState(null);

  function handleSubmit(e) {
    e.preventDefault();
    if (password !== confirm) {
      setLocalError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setLocalError(null);
    onSubmit({ email, code, newPassword: password });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <TextField label="E-mail" type="email" value={email} onChange={setEmail} required t={t} />
      <TextField
        label="Code de vérification"
        value={code}
        onChange={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
        maxLength={6}
        inputMode="numeric"
        required
        t={t}
      />
      <PasswordField label="Nouveau mot de passe" value={password} onChange={setPassword} autoComplete="new-password" t={t} />
      <PasswordField label="Confirmer le mot de passe" value={confirm} onChange={setConfirm} autoComplete="new-password" t={t} />
      {localError && <Alert type="error">{localError}</Alert>}
      <Button type="submit" loading={loading}>Changer le mot de passe</Button>
      <button type="button" onClick={onSwitch} className="text-center text-xs font-medium text-indigo-600 hover:underline">
        Retour à la connexion
      </button>
    </form>
  );
}

function VerifyEmailForm({ t, loading, onSubmit, initialEmail = "", initialPassword = "", onResend, resendCooldown = 30, expirySeconds = 600 }) {
  const [code, setCode] = useState("");
  const [resendCountdown, setResendCountdown] = useState(resendCooldown);
  const [expiryCountdown, setExpiryCountdown] = useState(expirySeconds);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = window.setTimeout(() => setResendCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCountdown]);

  useEffect(() => {
    if (expiryCountdown <= 0) return;
    const timer = window.setTimeout(() => setExpiryCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [expiryCountdown]);

  const expiryText = `${String(Math.floor(expiryCountdown / 60)).padStart(2, "0")}:${String(expiryCountdown % 60).padStart(2, "0")}`;

  function handleResendClick() {
    if (!onResend || resendCountdown > 0 || loading) return;
    onResend();
    setResendCountdown(resendCooldown);
  }

  function handleSubmit(e) {
    e.preventDefault();
    onSubmit({ email: initialEmail, code, password: initialPassword });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-700">
        Code expire dans {expiryText}
      </div>

      <p className={cx("text-sm", t.textMuted)}>Entrez le code à 6 chiffres reçu par e-mail pour valider votre compte.</p>
      <TextField
        label="Code de vérification"
        type="text"
        value={code}
        onChange={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
        placeholder="Code à 6 chiffres"
        maxLength={6}
        inputMode="numeric"
        required
        t={t}
      />
      <Button type="submit" loading={loading}>Vérifier mon e-mail</Button>

      <button
        type="button"
        onClick={handleResendClick}
        disabled={resendCountdown > 0 || loading}
        className="inline-flex items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {resendCountdown > 0 ? `Renvoyer le code (${resendCountdown}s)` : "Renvoyer le code"}
      </button>
    </form>
  );
}

function RegisteredPanel({ onContinue, onVerifyEmail }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <Button type="button" onClick={onVerifyEmail}>Vérifier mon e-mail</Button>
      <Button type="button" variant="secondary" onClick={onContinue}>Accéder à Mall</Button>
    </div>
  );
}

/* -------------------------------- Shell ---------------------------------- */

function AuthShell({ t, isDark, onToggleTheme, title, subtitle, children }) {
  return (
    <div className={cx("flex min-h-screen items-center justify-center px-4 py-10 transition-colors", t.pageBg)}>
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Logo Mall"
              className="h-10 w-10 shrink-0 rounded-xl object-contain"
            />
            <span className="text-2xl font-semibold text-indigo-600">Mall</span>
          </Link>
          <button onClick={onToggleTheme} aria-label="Changer de thème" className={cx("rounded-full border p-2", t.border)}>
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
        <div className={cx("rounded-3xl border p-6 sm:p-8", t.cardBorder, t.cardBg)}>
          <h1 className={cx("text-2xl font-semibold", t.textPrimary)}>{title}</h1>
          {subtitle && <p className={cx("mt-1 text-sm", t.textMuted)}>{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        <p className={cx("mt-4 text-center text-[11px]", t.textMuted)}>API : {API_BASE_URL}</p>
      </div>
    </div>
  );
}

/* --------------------------------- Page ----------------------------------- */

const SCREENS = {
  login: { title: "Content de vous revoir", subtitle: "Connectez-vous pour acheter et vendre en toute sécurité." },
  register: { title: "Créez votre compte", subtitle: "Rejoignez des vendeurs et acheteurs à travers l'Afrique." },
  registered: { title: "Compte créé !", subtitle: "Vous pouvez dès à présent utiliser votre compte." },
  forgot: { title: "Mot de passe oublié ?", subtitle: null },
  "reset-code": { title: "Vérifier votre code", subtitle: "Un code à 6 chiffres a été envoyé par e-mail." },
  reset: { title: "Nouveau mot de passe", subtitle: "Choisissez un nouveau mot de passe." },
  "verify-email": { title: "Vérification de l'e-mail", subtitle: null },
};

export default function AuthPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isDark, toggleTheme, t } = useTheme();
  const {
    isAuthenticated, authLoading, authError, authNotice, clearAuthMessages,
    login, loginWithGoogle, register, forgotPassword, verifyPasswordResetCode, resetPassword, confirmEmail, resendEmailVerification,
  } = useAuth();

  const [mode, setMode] = useState(searchParams.get("mode") === "register" ? "register" : "login");
  const [resetEmail, setResetEmail] = useState(searchParams.get("email") || "");
  const [resetCode, setResetCode] = useState("");
  const [pendingVerification, setPendingVerification] = useState(null);
  const [authConfig, setAuthConfig] = useState(null);
  const [googleSignupPending, setGoogleSignupPending] = useState(false);

  useEffect(() => {
    fetchAuthConfig().then(setAuthConfig).catch(() => {});
  }, []);

  // Déjà connecté → retour à l'accueil. Exception : juste après l'inscription
  // (mode "registered" / googleSignupPending / verify-email).
  useEffect(() => {
    if (
      isAuthenticated &&
      !googleSignupPending &&
      mode !== "registered" &&
      !(mode === "verify-email" && pendingVerification)
    ) {
      navigate("/", { replace: true });
    }
  }, [googleSignupPending, isAuthenticated, mode, navigate, pendingVerification]);

  // Compatibilité avec l'ancien lien d'inscription : si un code est passé via un paramètre legacy,
  // on ouvre aussi l'écran de vérification, mais le flux actuel demande une saisie manuelle.
  useEffect(() => {
    if (searchParams.get("email_token")) setMode("verify-email");
  }, [searchParams]);

  function switchMode(next) {
    setMode(next);
    clearAuthMessages();
  }

  async function handleLogin(values) {
    try {
      await login(values); // redirection gérée par le useEffect une fois isAuthenticated = true
    } catch {
      /* authError déjà affiché */
    }
  }

  async function handleGoogleCredential(payload) {
    setGoogleSignupPending(true);
    try {
      const data = await loginWithGoogle(payload);
      if (data?.is_new_user) {
        navigate("/inscription/adresse", { replace: true });
      } else {
        setGoogleSignupPending(false);
      }
    } catch {
      setGoogleSignupPending(false);
      /* authError déjà affiché */
    }
  }

  async function handleRegister(form) {
    try {
      await register(form);
      setPendingVerification({ email: form.email, password: form.password });
      switchMode("verify-email");
    } catch {
      /* authError déjà affiché */
    }
  }

  async function handleResendVerification() {
    if (!pendingVerification?.email) return;
    try {
      await resendEmailVerification(pendingVerification.email);
      setPendingVerification((current) => ({
        ...current,
        resendNotice: "Nouveau code envoyé. Vérifiez votre boîte mail.",
      }));
    } catch {
      /* authError déjà affiché */
    }
  }

  async function handleForgotPassword(email) {
    try {
      await forgotPassword(email);
      setResetEmail(email);
      setMode("reset-code");
    } catch {
      /* authError déjà affiché */
    }
  }

  async function handleVerifyResetCode(values) {
    try {
      await verifyPasswordResetCode(values);
      setResetEmail(values.email);
      setResetCode(values.code);
      setMode("reset");
    } catch {
      /* authError déjà affiché */
    }
  }

  async function handleResetPassword(payload) {
    try {
      await resetPassword(payload);
      setMode("login");
    } catch {
      /* authError déjà affiché */
    }
  }

  async function handleConfirmEmail(values) {
    try {
      await confirmEmail(values);
      if (values.email && values.password) {
        navigate("/inscription/adresse", { replace: true });
      }
    } catch {
      /* authError déjà affichée */
    }
  }

  return (
    <AuthShell t={t} isDark={isDark} onToggleTheme={toggleTheme} title={SCREENS[mode].title} subtitle={SCREENS[mode].subtitle}>
      {authError && <Alert type="error">{authError}</Alert>}
      {pendingVerification?.resendNotice && !authError && (
        <Alert type="success">{pendingVerification.resendNotice}</Alert>
      )}
      {authNotice && !authError && !pendingVerification?.resendNotice && <Alert type="success">{authNotice}</Alert>}

      {mode === "login" && (
        <LoginForm
          t={t}
          isDark={isDark}
          authConfig={authConfig}
          loading={authLoading}
          onSubmit={handleLogin}
          onGoogleCredential={handleGoogleCredential}
          onForgot={() => switchMode("forgot")}
          onSwitch={() => switchMode("register")}
        />
      )}
      {mode === "register" && (
        <RegisterForm
          t={t}
          isDark={isDark}
          authConfig={authConfig}
          loading={authLoading}
          onSubmit={handleRegister}
          onGoogleCredential={handleGoogleCredential}
          onSwitch={() => switchMode("login")}
        />
      )}
      {mode === "registered" && <RegisteredPanel onContinue={() => navigate("/")} onVerifyEmail={() => switchMode("verify-email")} />}
      {mode === "forgot" && (
        <ForgotPasswordForm t={t} loading={authLoading} onSubmit={handleForgotPassword} onSwitch={() => switchMode("login")} onHaveToken={() => switchMode("reset-code")} />
      )}
      {mode === "reset-code" && (
        <PasswordResetCodeForm
          t={t}
          loading={authLoading}
          initialEmail={resetEmail}
          onSubmit={handleVerifyResetCode}
          onSwitch={() => switchMode("login")}
        />
      )}
      {mode === "reset" && (
        <ResetPasswordForm
          t={t}
          loading={authLoading}
          onSubmit={handleResetPassword}
          onSwitch={() => switchMode("login")}
          initialEmail={resetEmail}
          initialCode={resetCode}
        />
      )}
      {mode === "verify-email" && (
        <VerifyEmailForm
          t={t}
          loading={authLoading}
          initialEmail={pendingVerification?.email || ""}
          initialPassword={pendingVerification?.password || ""}
          onSubmit={handleConfirmEmail}
          onResend={handleResendVerification}
          resendCooldown={30}
        />
      )}
    </AuthShell>
  );
}
