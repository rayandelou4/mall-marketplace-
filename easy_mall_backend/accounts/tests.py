from unittest.mock import patch
from datetime import timedelta
from types import SimpleNamespace

from django.contrib import admin
from django.test import RequestFactory
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

from .models import EmailVerificationToken, PasswordResetToken, User
from .serializers import RegisterSerializer


class UserAdminPermissionsTests(TestCase):
    def test_staff_cannot_edit_privilege_fields(self):
        model_admin = admin.site._registry[User]
        request = RequestFactory().get("/admin/accounts/user/")
        request.user = SimpleNamespace(is_superuser=False)

        form_fields = model_admin.get_form(request).base_fields

        for field in ("is_superuser", "is_staff", "groups", "user_permissions"):
            self.assertNotIn(field, form_fields)

    def test_superuser_can_edit_privilege_fields(self):
        model_admin = admin.site._registry[User]
        request = RequestFactory().get("/admin/accounts/user/")
        request.user = SimpleNamespace(is_superuser=True)

        form_fields = model_admin.get_form(request).base_fields

        for field in ("is_superuser", "is_staff", "groups", "user_permissions"):
            self.assertIn(field, form_fields)


class RegisterSerializerEmailTests(TestCase):
    def test_registration_normalizes_email_and_username(self):
        payload = {
            "email": "Mixed.Case@EXAMPLE.com",
            "phone_number": "+33606070813",
            "username": "Mixed-User",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
        }

        with patch("accounts.serializers.send_verification_email_task.run"):
            serializer = RegisterSerializer(data=payload)
            self.assertTrue(serializer.is_valid(), serializer.errors)
            user = serializer.save()

        self.assertEqual(user.email, "mixed.case@example.com")
        self.assertEqual(user.username, "mixed-user")

    def test_registration_rejects_case_insensitive_email_and_username_duplicates(self):
        User.objects.create_user(
            email="existing@example.com",
            phone_number="+33606070814",
            username="existing-user",
            password="StrongPass123!",
        )
        serializer = RegisterSerializer(
            data={
                "email": "EXISTING@Example.com",
                "phone_number": "+33606070815",
                "username": "Existing-User",
                "password": "StrongPass123!",
                "password_confirm": "StrongPass123!",
            }
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn("email", serializer.errors)
        self.assertIn("username", serializer.errors)

    def test_registration_saves_avatar_url(self):
        payload = {
            "email": "avatar@example.com",
            "phone_number": "+33606070810",
            "username": "avatar-user",
            "first_name": "Avatar",
            "last_name": "User",
            "avatar_url": "https://res.cloudinary.com/demo/image/upload/avatar.jpg",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
            "seller_type": "individual",
        }

        with patch("accounts.serializers.send_verification_email_task.run"):
            serializer = RegisterSerializer(data=payload)
            self.assertTrue(serializer.is_valid(), serializer.errors)
            user = serializer.save()

        self.assertEqual(user.avatar_url, payload["avatar_url"])
        self.assertEqual(user.seller_type, "individual")

    def test_registration_rejects_invalid_seller_type(self):
        payload = {
            "email": "seller-type@example.com",
            "phone_number": "+33606070811",
            "username": "seller-type",
            "first_name": "Seller",
            "last_name": "Type",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
            "seller_type": "admin",
        }

        with patch("accounts.serializers.send_verification_email_task.run"):
            serializer = RegisterSerializer(data=payload)
            self.assertFalse(serializer.is_valid())
            self.assertIn("seller_type", serializer.errors)

    def test_registration_fails_when_verification_email_cannot_be_sent(self):
        payload = {
            "email": "alice@example.com",
            "phone_number": "+33601020304",
            "username": "alice",
            "first_name": "Alice",
            "last_name": "Dupont",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
        }

        with patch("accounts.tasks.send_mail", side_effect=Exception("SMTP failed")):
            serializer = RegisterSerializer(data=payload)
            with self.assertRaises(serializers.ValidationError):
                serializer.is_valid(raise_exception=True)
                serializer.save()

        self.assertFalse(User.objects.filter(email="alice@example.com").exists())

    def test_registration_creates_six_digit_verification_code(self):
        payload = {
            "email": "bob@example.com",
            "phone_number": "+33606070809",
            "username": "bob",
            "first_name": "Bob",
            "last_name": "Martin",
            "password": "StrongPass123!",
            "password_confirm": "StrongPass123!",
            "seller_type": "professional",
        }

        with patch("accounts.serializers.send_verification_email_task.run") as send_email:
            serializer = RegisterSerializer(data=payload)
            self.assertTrue(serializer.is_valid(), serializer.errors)
            user = serializer.save()

        token = EmailVerificationToken.objects.get(user=user)
        self.assertEqual(len(token.code), 6)
        self.assertTrue(token.code.isdigit())
        self.assertIn(token.code, str(send_email.call_args[0][-1]))


class SellerPublicProfileTests(APITestCase):
    def test_public_profile_does_not_expose_private_fields(self):
        user = User.objects.create_user(
            email="public@example.com",
            phone_number="+243812345678",
            username="public-user",
            password="StrongPass123!",
            is_email_verified=True,
            is_active=True,
            seller_type="individual",
        )

        response = self.client.get(reverse("accounts:public-profile", kwargs={"username": user.username}))

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("phone_number", response.data)
        self.assertNotIn("email", response.data)
        self.assertNotIn("first_name", response.data)
        self.assertNotIn("last_name", response.data)
        self.assertNotIn("full_name", response.data)
        self.assertNotIn("bio", response.data)
        self.assertNotIn("total_purchases", response.data)
        self.assertEqual(response.data["seller_type"], "individual")

    def test_owner_can_update_phone_without_exposing_it_publicly(self):
        user = User.objects.create_user(
            email="phone-update@example.com",
            phone_number="+243812345678",
            username="phone-update",
            password="StrongPass123!",
            is_email_verified=True,
            is_phone_verified=True,
            is_active=True,
        )
        self.client.force_authenticate(user=user)

        response = self.client.patch(
            reverse("accounts:me"),
            {"phone_number": "+1 202 555 0100"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["phone_number"], "+1 202 555 0100")
        user.refresh_from_db()
        self.assertEqual(user.phone_number, "+1 202 555 0100")
        self.assertFalse(user.is_phone_verified)

        public_response = self.client.get(
            reverse("accounts:public-profile", kwargs={"username": user.username})
        )
        self.assertNotIn("phone_number", public_response.data)


class PasswordResetSecurityTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="reset@example.com",
            phone_number="+33606070812",
            username="reset-user",
            password="OriginalStrong123!",
        )

    def create_reset_token(self, code):
        return PasswordResetToken.objects.create(
            user=self.user,
            code=code,
            expires_at=timezone.now() + timedelta(hours=1),
        )

    def test_password_reset_code_uses_secrets(self):
        with patch("accounts.models.secrets.choice", return_value="7") as choose:
            token = self.create_reset_token("")

        self.assertEqual(token.code, "777777")
        self.assertEqual(choose.call_count, 6)

    def test_new_request_invalidates_previous_codes(self):
        previous = self.create_reset_token("111111")

        with patch("accounts.serializers.send_password_reset_email_task.run"):
            response = self.client.post(
                reverse("accounts:password-reset-request"),
                {"email": self.user.email},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        previous.refresh_from_db()
        self.assertTrue(previous.is_used)
        current = PasswordResetToken.objects.filter(user=self.user).latest("created_at")
        old_code_response = self.client.post(
            reverse("accounts:password-reset-verify"),
            {"email": self.user.email, "code": "111111"},
            format="json",
        )
        current_code_response = self.client.post(
            reverse("accounts:password-reset-verify"),
            {"email": self.user.email, "code": current.code},
            format="json",
        )

        self.assertEqual(old_code_response.status_code, 400)
        self.assertEqual(current_code_response.status_code, 200)

    def test_five_wrong_codes_lock_the_reset_token(self):
        token = self.create_reset_token("123456")
        url = reverse("accounts:password-reset-verify")

        for _ in range(PasswordResetToken.MAX_ATTEMPTS):
            response = self.client.post(
                url,
                {"email": self.user.email, "code": "000000"},
                format="json",
            )
            self.assertEqual(response.status_code, 400)

        token.refresh_from_db()
        self.assertEqual(token.attempts, PasswordResetToken.MAX_ATTEMPTS)
        correct_code_response = self.client.post(
            url,
            {"email": self.user.email, "code": token.code},
            format="json",
        )
        self.assertEqual(correct_code_response.status_code, 400)

    def test_password_reset_blacklists_existing_refresh_tokens(self):
        token = self.create_reset_token("123456")
        refresh = RefreshToken.for_user(self.user)

        response = self.client.post(
            reverse("accounts:password-reset-confirm"),
            {
                "email": self.user.email,
                "code": token.code,
                "new_password": "ChangedStrongPass456!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            BlacklistedToken.objects.filter(token__jti=refresh["jti"]).exists()
        )
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("ChangedStrongPass456!"))

        refresh_response = self.client.post(
            reverse("accounts:login-refresh"),
            {"refresh": str(refresh)},
            format="json",
        )
        self.assertEqual(refresh_response.status_code, 401)
