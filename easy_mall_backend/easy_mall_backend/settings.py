"""
Paramètres du projet Mall.

Philosophie : que `python manage.py runserver` fonctionne immédiatement en
local sans dépendance externe (Postgres, Redis) à installer d'abord — chaque
service optionnel a un repli sensé pour le développement, et bascule vers la
version "production" via une variable d'environnement. Voir `.env.example`.
"""

from datetime import timedelta
from pathlib import Path

import environ
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(DEBUG=(bool, False))

# Supporte les deux emplacements courants :
# 1) /easy_mall_backend/.env
# 2) /site internet/.env
# Cela évite que Django ignore les variables d'environnement si le .env est
# placé à la racine du workspace plutôt qu'au niveau du projet Django.
backend_env_file = BASE_DIR / ".env"
workspace_env_file = BASE_DIR.parent / ".env"

env_file_to_read = backend_env_file if backend_env_file.exists() else workspace_env_file
if env_file_to_read.exists():
    environ.Env.read_env(env_file_to_read)

DEBUG = env.bool("DEBUG", default=False)
SECRET_KEY = env("SECRET_KEY", default="")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "dev-secret-key-change-me-in-production"
    else:
        raise ImproperlyConfigured("SECRET_KEY must be set when DEBUG is False.")
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
REDIS_URL = env("REDIS_URL", default="redis://localhost:6379/0")  # partagé par Celery et Channels
PAYMENTS_MODE = env("PAYMENTS_MODE", default="cash")
SELLER_ASSISTANT_PROVIDER = env("SELLER_ASSISTANT_PROVIDER", default="")
VISUAL_SEARCH_PROVIDER = env("VISUAL_SEARCH_PROVIDER", default="")
BUYER_ASSISTANT_PROVIDER = env("BUYER_ASSISTANT_PROVIDER", default="")

# --------------------------------------------------------------------------
# Apps
# --------------------------------------------------------------------------

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "daphne",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Tiers
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",  # requis par LogoutView (blacklist du refresh token)
    "django_filters",
    "corsheaders",
    "channels",
    "cloudinary",
    "cloudinary_storage",
    # Apps du projet
    "accounts",
    "catalog",
    "orders",
    "payments",
    "messaging",  # chat temps réel via WebSocket (Channels) — voir consumers.py
    "reviews",
    "moderation",
    "analytics",
    "notifications",
    "localization",
    "seller_verification",  # système de certification des vendeurs
    "promotions",
    "seller_assistant",
    "negotiations",
    "visual_search",
    "buyer_assistant",
    "subscriptions",
]

AUTH_USER_MODEL = "accounts.User"

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "corsheaders.middleware.CorsMiddleware",  # doit précéder CommonMiddleware
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "easy_mall_backend.urls"
WSGI_APPLICATION = "easy_mall_backend.wsgi.application"
ASGI_APPLICATION = "easy_mall_backend.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,  # requis par l'admin Django
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# --------------------------------------------------------------------------
# Base de données — SQLite par défaut (zéro config pour démarrer), Postgres
# via DATABASE_URL en env (voir .env.example).
# --------------------------------------------------------------------------

DATABASES = {
    "default": env.db("DATABASE_URL", default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}"),
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --------------------------------------------------------------------------
# Internationalisation
# --------------------------------------------------------------------------

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "UTC"  # stockage en UTC ; conversion à l'affichage côté frontend
USE_I18N = True
USE_TZ = True

# --------------------------------------------------------------------------
# Fichiers statiques / médias
# --------------------------------------------------------------------------

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

PRIVATE_VERIFICATION_STORAGE = env("PRIVATE_VERIFICATION_STORAGE", default="local").lower()
PRIVATE_MEDIA_ROOT = env.path(
    "PRIVATE_MEDIA_ROOT", default=BASE_DIR.parent / "private_uploads"
)
PRIVATE_MEDIA_BUCKET = env("PRIVATE_MEDIA_BUCKET", default="")
PRIVATE_MEDIA_LOCATION = env("PRIVATE_MEDIA_LOCATION", default="verification")
AWS_S3_REGION_NAME = env("AWS_S3_REGION_NAME", default=None)
AWS_S3_ENDPOINT_URL = env("AWS_S3_ENDPOINT_URL", default=None)
AWS_S3_ADDRESSING_STYLE = env("AWS_S3_ADDRESSING_STYLE", default="auto")
VERIFICATION_DRAFT_EXPIRY_DAYS = env.int("VERIFICATION_DRAFT_EXPIRY_DAYS", default=30)
if not DEBUG and PRIVATE_VERIFICATION_STORAGE != "s3":
    raise ImproperlyConfigured(
        "Production requires PRIVATE_VERIFICATION_STORAGE=s3 and a private persistent bucket."
    )

# Cloudinary (upload direct côté frontend / stockage distant si activé plus tard)
CLOUDINARY_CLOUD_NAME = env("CLOUDINARY_CLOUD_NAME", default="")
CLOUDINARY_API_KEY = env("CLOUDINARY_API_KEY", default="")
CLOUDINARY_API_SECRET = env("CLOUDINARY_API_SECRET", default="")
CLOUDINARY_UPLOAD_PRESET = env("CLOUDINARY_UPLOAD_PRESET", default="easy_mall_unsigned")

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

CACHES = {
    "default": (
        {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "easy-mall-local"}
        if DEBUG
        else {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}
    ),
}

# --------------------------------------------------------------------------
# Django REST Framework
# --------------------------------------------------------------------------

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",  # sûr par défaut ; chaque vue précise déjà le sien
    ],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_THROTTLE_RATES": {
        "anon": "100/hour",
        "user": "1000/hour",
        # Scopes utilisés via ScopedRateThrottle dans accounts/views.py
        "register": "5/hour",
        "login": "10/hour",
        "otp": "5/hour",
        "password_reset": "5/hour",
        "password_reset_verify": "10/hour",
        "password_reset_confirm": "5/hour",
        "email_resend": "5/hour",
        "email_verify": "10/hour",
        "verification_request": "5/hour",
        "verification_upload": "10/hour",
        "message_send": "30/minute",
        "conversation_start": "5/hour",
        "visual_search": "10/hour",
        "buyer_assistant": "10/hour",
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=env.int("JWT_ACCESS_TOKEN_LIFETIME_MINUTES", default=15)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=env.int("JWT_REFRESH_TOKEN_LIFETIME_DAYS", default=30)),
    # Rotation désactivée pour l'instant : le frontend actuel ne persiste que
    # l'access token reçu au refresh, pas un éventuel nouveau refresh token.
    # Activer ROTATE_REFRESH_TOKENS supposerait de mettre à jour
    # apiClient.js (refreshAccessToken) pour stocker `data.refresh` aussi.
    "ROTATE_REFRESH_TOKENS": False,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# --------------------------------------------------------------------------
# CORS — autoriser le frontend Vite à appeler cette API
# --------------------------------------------------------------------------

CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=["http://localhost:5173", "http://127.0.0.1:5173"],
)

# --------------------------------------------------------------------------
# Celery — en mode "eager" par défaut en dev : les tâches (envoi d'e-mail/SMS)
# s'exécutent en synchrone dans le process, sans worker Celery ni Redis à
# lancer. Mettre CELERY_TASK_ALWAYS_EAGER=False en production.
# --------------------------------------------------------------------------

CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_TASK_ALWAYS_EAGER = env.bool("CELERY_TASK_ALWAYS_EAGER", default=DEBUG)
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_TIMEZONE = TIME_ZONE
CELERY_BEAT_SCHEDULE = {
    "expire-price-negotiations": {
        "task": "negotiations.expire_stale_negotiations",
        "schedule": 60.0,
    },
    "expire-pending-orders": {
        "task": "orders.expire_pending_orders",
        "schedule": 60.0,
    },
    "release-expired-escrows": {
        "task": "payments.release_expired_escrows",
        "schedule": 900.0,
    },
    "purge-verification-documents": {
        "task": "seller_verification.purge_verification_documents",
        "schedule": 3600.0,
    },
}

NEGOTIATION_MAX_PROPOSALS = env.int("NEGOTIATION_MAX_PROPOSALS", default=5)
NEGOTIATION_OFFER_TTL_HOURS = env.int("NEGOTIATION_OFFER_TTL_HOURS", default=48)
NEGOTIATION_RESERVATION_MINUTES = env.int("NEGOTIATION_RESERVATION_MINUTES", default=30)

# --------------------------------------------------------------------------
# Channels — chat temps réel (apps.messaging). En dev, channel layer en
# mémoire (aucune dépendance externe) ; en production, Redis est nécessaire
# pour que plusieurs process/workers partagent les mêmes groupes de diffusion.
# --------------------------------------------------------------------------

CHANNEL_LAYERS = {
    "default": (
        {"BACKEND": "channels.layers.InMemoryChannelLayer"}
        if DEBUG
        else {"BACKEND": "channels_redis.core.RedisChannelLayer", "CONFIG": {"hosts": [REDIS_URL]}}
    )
}

# --------------------------------------------------------------------------
# E-mail — console en dev (les e-mails s'affichent dans le terminal au lieu
# d'être envoyés). Remplacer par un vrai fournisseur (SendGrid, SES...) avant
# la mise en production — voir tasks.py dans l'app accounts.
# --------------------------------------------------------------------------

EMAIL_BACKEND = env(
    "EMAIL_BACKEND",
    default="django.core.mail.backends.console.EmailBackend" if DEBUG else "django.core.mail.backends.smtp.EmailBackend",
)
# Utilisés seulement si EMAIL_BACKEND=...smtp.EmailBackend (voir .env.example
# pour un exemple de configuration avec un vrai fournisseur).
EMAIL_HOST = env("EMAIL_HOST", default="localhost")
EMAIL_PORT = env.int("EMAIL_PORT", default=587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="no-reply@mall.local")

# URL du frontend, utilisée par les tâches d'e-mail (accounts/tasks.py) pour
# construire les liens de vérification/réinitialisation (ex. .../auth?token=...).
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:5173")

