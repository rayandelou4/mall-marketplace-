from celery import shared_task
from django.utils import timezone

from orders.models import Order

from .models import Payment
from .services import release_order_payment


@shared_task(name="payments.release_expired_escrows")
def release_expired_escrows():
    order_ids = Payment.objects.filter(
        status=Payment.Status.HELD_ESCROW,
        escrow_release_at__lte=timezone.now(),
        order__isnull=False,
    ).values_list("order_id", flat=True).distinct()
    released_count = 0
    for order in Order.objects.filter(pk__in=order_ids).iterator():
        try:
            release_order_payment(order, only_if_due=True)
        except ValueError:
            continue
        from promotions.services import award_order_points

        order.refresh_from_db(fields=["status"])
        award_order_points(order)
        released_count += 1
    return released_count