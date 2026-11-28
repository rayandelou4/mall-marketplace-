"""
Déblocage des fonds retenus en escrow (§8 du document d'architecture).

Déclenché par la confirmation de réception de l'acheteur (`Order.confirm_receipt`,
app `orders`). Une tâche planifiée pourrait plus tard appeler la même fonction
pour les commandes dont `escrow_release_at` est dépassé sans action de l'acheteur.
"""

import hashlib
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from orders.models import Order
from orders.services import record_order_delivery_stats

from .models import Commission, Payment, PaymentWebhookEvent, Wallet
from .provider_service import get_payment_adapter

COMMISSION_RATE = Decimal("5.00")  # % — fixe pour l'instant, configurable par marché/catégorie plus tard


class PaymentInitializationUnavailable(APIException):
    status_code = 503
    default_detail = "Aucun adaptateur de paiement actif n'est configuré."
    default_code = "payment_provider_unavailable"


def _reject_payment_webhook(provider, raw_body, code):
    digest = hashlib.sha256(raw_body).hexdigest()
    PaymentWebhookEvent.objects.get_or_create(
        provider=provider,
        external_event_id=f"invalid-{digest}"[:150],
        defaults={
            "payload_sha256": digest,
            "status": PaymentWebhookEvent.Status.REJECTED,
            "error_code": code[:80],
            "processed_at": timezone.now(),
        },
    )
    raise ValidationError({"detail": "La notification de paiement n'a pas pu être vérifiée."})


def process_order_payment_webhook(*, provider, raw_body, headers):
    adapter = get_payment_adapter(provider)
    if adapter is None:
        raise PaymentInitializationUnavailable()
    if not adapter.verify_webhook(raw_body=raw_body, headers=headers):
        _reject_payment_webhook(provider, raw_body, "invalid_signature")

    try:
        event = adapter.parse_webhook(raw_body=raw_body, headers=headers)
        event_id = str(event["event_id"])
        external_reference = str(event["external_reference"])
        transaction_reference = str(event["transaction_reference"])
        event_type = str(event.get("event_type", ""))[:80]
    except (KeyError, TypeError, ValueError):
        _reject_payment_webhook(provider, raw_body, "invalid_payload")
    if not event_id or not external_reference or not transaction_reference:
        _reject_payment_webhook(provider, raw_body, "invalid_payload")

    digest = hashlib.sha256(raw_body).hexdigest()
    try:
        webhook_event, created = PaymentWebhookEvent.objects.get_or_create(
            provider=provider,
            external_event_id=event_id[:150],
            defaults={"event_type": event_type, "payload_sha256": digest},
        )
    except IntegrityError:
        webhook_event = PaymentWebhookEvent.objects.get(
            provider=provider, external_event_id=event_id[:150]
        )
        created = False
    if not created:
        return webhook_event, False

    payment = Payment.objects.filter(
        provider=provider,
        external_reference=external_reference,
        transaction_reference=transaction_reference,
        order__isnull=False,
    ).select_related("order").first()
    if payment is None:
        webhook_event.status = PaymentWebhookEvent.Status.REJECTED
        webhook_event.error_code = "payment_not_found"
        webhook_event.processed_at = timezone.now()
        webhook_event.save(update_fields=["status", "error_code", "processed_at"])
        return webhook_event, True

    try:
        verified = adapter.verify_transaction(external_reference=external_reference)
        verified_amount = Decimal(str(verified["amount"]))
        is_matching = (
            str(verified["external_reference"]) == payment.external_reference
            and str(verified["transaction_reference"]) == payment.transaction_reference
            and verified_amount == payment.amount
            and str(verified["currency"]).upper() == payment.currency
        )
        is_successful = verified.get("status") == "successful"
    except (KeyError, TypeError, ValueError, ArithmeticError):
        is_matching = False
        is_successful = False

    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=payment.order_id)
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        webhook_event = PaymentWebhookEvent.objects.select_for_update().get(pk=webhook_event.pk)
        if not is_matching:
            webhook_event.status = PaymentWebhookEvent.Status.REJECTED
            webhook_event.error_code = "transaction_mismatch"
        elif payment.status != Payment.Status.PENDING or order.status != Order.Status.PENDING:
            webhook_event.status = PaymentWebhookEvent.Status.REJECTED
            webhook_event.error_code = "invalid_transition"
        else:
            if is_successful:
                payment.mark_held_escrow()
                order.status = Order.Status.PAID
                order.save(update_fields=["status"])
            else:
                payment.status = Payment.Status.FAILED
                payment.save(update_fields=["status"])
            webhook_event.payment = payment
            webhook_event.status = PaymentWebhookEvent.Status.PROCESSED
        webhook_event.processed_at = timezone.now()
        webhook_event.save(update_fields=["payment", "status", "error_code", "processed_at"])
    return webhook_event, True


@transaction.atomic
def release_order_payment(order, *, only_if_due=False):
    """
    Débloque tous les paiements en escrow d'une commande : crédite chaque
    vendeur impliqué (net de commission), enregistre la commission prélevée,
    et clôt la commande.
    """
    order = Order.objects.select_for_update().get(pk=order.pk)
    payments = order.payments.select_for_update().filter(status=Payment.Status.HELD_ESCROW)
    if not payments.exists():
        raise ValueError("Aucun paiement en attente de déblocage pour cette commande.")
    if only_if_due and payments.exclude(escrow_release_at__lte=timezone.now()).exists():
        raise ValueError("La période de rétention de l'escrow n'est pas terminée.")

    for item in order.items.select_related("seller", "product"):
        seller_amount = item.subtotal
        commission_amount = (seller_amount * COMMISSION_RATE / Decimal("100")).quantize(Decimal("0.01"))
        net_amount = seller_amount - commission_amount

        wallet, _ = Wallet.objects.get_or_create(user=item.seller, defaults={"currency": order.currency})
        wallet.credit(net_amount)

        Commission.objects.create(order=order, rate=COMMISSION_RATE, amount=commission_amount)

    payments.update(status=Payment.Status.COMPLETED)

    if order.status != Order.Status.DELIVERED:
        order.status = Order.Status.DELIVERED
        order.save(update_fields=["status"])
        record_order_delivery_stats(order)
