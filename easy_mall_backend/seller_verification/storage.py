from pathlib import Path

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible

if settings.PRIVATE_VERIFICATION_STORAGE == "s3":
    try:
        from storages.backends.s3 import S3Storage as StorageBackend
    except ImportError as exc:
        raise ImproperlyConfigured(
            "Install easy_mall_backend/requirements-storage.txt to use S3 storage."
        ) from exc
elif settings.PRIVATE_VERIFICATION_STORAGE == "local":
    StorageBackend = FileSystemStorage
else:
    raise ImproperlyConfigured(
        "PRIVATE_VERIFICATION_STORAGE must be either 'local' or 's3'."
    )


@deconstructible
class PrivateVerificationStorage(StorageBackend):
    def __init__(self):
        if settings.PRIVATE_VERIFICATION_STORAGE == "s3":
            if not settings.PRIVATE_MEDIA_BUCKET:
                raise ImproperlyConfigured(
                    "PRIVATE_MEDIA_BUCKET must be set when using S3 storage."
                )
            super().__init__(
                bucket_name=settings.PRIVATE_MEDIA_BUCKET,
                location=settings.PRIVATE_MEDIA_LOCATION,
                querystring_auth=True,
                file_overwrite=False,
            )
        else:
            location = getattr(
                settings,
                "PRIVATE_MEDIA_ROOT",
                Path(settings.BASE_DIR).parent / "private_uploads",
            )
            super().__init__(
                location=location,
                file_permissions_mode=0o600,
                directory_permissions_mode=0o700,
            )

    def url(self, name):
        raise ValueError("Les documents de vérification ne sont pas publiquement accessibles.")


private_verification_storage = PrivateVerificationStorage()