from celery import shared_task
from django.utils import timezone

from .models import Order
from .serializers import OrderCancelSerializer


@shared_task(name="orders.expire_pending_orders")
def expire_pending_orders():
    expired_orders = (
        Order.objects.filter(
            status=Order.Status.PENDING,
            pending_expires_at__lte=timezone.now(),
        )
        .exclude(items__is_shipped=True)
        .distinct()
        .order_by("pending_expires_at")
    )
    expired_count = 0
    for order in expired_orders.iterator():
        serializer = OrderCancelSerializer(data={}, context={"order": order})
        if serializer.is_valid():
            serializer.save()
            expired_count += 1
    return expired_count