"""
Vues de l'app `payments`.
"""

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Payment, PaymentProvider, SupportedMarket, Wallet
from .provider_service import get_payment_adapter
from .services import PaymentInitializationUnavailable, process_order_payment_webhook
from .serializers import (
    PaymentInitiateSerializer,
    PaymentProviderSerializer,
    PaymentSerializer,
    SupportedMarketSerializer,
    WalletSerializer,
)


class SupportedMarketViewSet(viewsets.ReadOnlyModelViewSet):
    """Pays où Mall est disponible — le frontend s'en sert pour proposer les bons moyens de paiement."""

    queryset = SupportedMarket.objects.filter(is_active=True)
    serializer_class = SupportedMarketSerializer
    permission_classes = [permissions.AllowAny]


class PaymentProviderViewSet(viewsets.ReadOnlyModelViewSet):
    """Moyens de paiement actifs, filtrables par marché : GET /providers/?market=<id>"""

    serializer_class = PaymentProviderSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        queryset = PaymentProvider.objects.filter(is_active=True).select_related("market")
        market_id = self.request.query_params.get("market")
        if market_id:
            # Un vendeur/acheteur d'un marché donné voit ses moyens locaux
            # (Mobile Money) + les moyens globaux (Stripe/PayPal, market=null).
            from django.db.models import Q

            queryset = queryset.filter(Q(market_id=market_id) | Q(market__isnull=True))
        return queryset


class PaymentListView(generics.ListAPIView):
    """Historique des paiements de l'acheteur connecté."""

    serializer_class = PaymentSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Payment.objects.filter(order__buyer=self.request.user).select_related(
            "provider", "order"
        )


class PaymentConfigView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response({
            "mode": settings.PAYMENTS_MODE,
            "mobile_money_coming_soon": settings.PAYMENTS_MODE != "online",
        })


class PaymentInitiateView(APIView):
    """Démarre un paiement pour une commande de l'acheteur connecté."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if settings.PAYMENTS_MODE == "cash":
            return Response(
                {"detail": "Le paiement en ligne n'est pas encore disponible."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = PaymentInitiateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        adapter = get_payment_adapter(serializer.provider)
        if adapter is None:
            raise PaymentInitializationUnavailable()
        payment = serializer.save()
        result = {}
        if not payment.external_reference:
            try:
                result = adapter.initialize_payment(
                    payment=payment,
                    return_url=f"{settings.FRONTEND_URL.rstrip('/')}/orders",
                )
                if not isinstance(result, dict) or not result.get("external_reference"):
                    raise ValueError("L'adaptateur doit retourner une référence externe.")
                payment.external_reference = str(result["external_reference"])[:150]
                payment.save(update_fields=["external_reference"])
            except Exception as exc:
                payment.status = Payment.Status.FAILED
                payment.metadata = {"initialization_error": type(exc).__name__}
                payment.save(update_fields=["status", "metadata"])
                raise PaymentInitializationUnavailable() from exc

        response_data = PaymentSerializer(payment).data
        response_data.update({
            key: result[key]
            for key in ("redirect_url", "instructions", "expires_at")
            if key in result
        })
        return Response(response_data, status=status.HTTP_201_CREATED)


class PaymentConfirmView(APIView):
    """Webhook fournisseur authentifié par l'adaptateur de paiement configuré."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        if settings.PAYMENTS_MODE == "cash":
            return Response(
                {"detail": "Le paiement en ligne n'est pas encore disponible."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        provider_id = self.kwargs.get("provider_id")
        if provider_id is None:
            return Response(
                {"detail": "Un fournisseur de paiement doit être spécifié."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        provider = get_object_or_404(PaymentProvider, pk=provider_id, is_active=True)
        event, _created = process_order_payment_webhook(
            provider=provider,
            raw_body=request.body,
            headers=request.headers,
        )
        if event.status != event.Status.PROCESSED:
            return Response(
                {"detail": "La notification de paiement n'a pas pu être vérifiée."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"status": event.status})


class WalletView(APIView):
    """Portefeuille de l'utilisateur connecté — revenus du vendeur (tableau de bord)."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        wallet, _created = Wallet.objects.get_or_create(user=request.user)
        return Response(WalletSerializer(wallet).data)
