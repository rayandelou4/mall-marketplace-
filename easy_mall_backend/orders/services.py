from django.db.models import F

from accounts.models import User
from .models import CheckoutGroup, Order


def record_order_delivery_stats(order, *, seller_ids=None):
    seller_ids = seller_ids or order.items.values_list("seller_id", flat=True).distinct()
    User.objects.filter(pk__in=seller_ids).update(total_sales=F("total_sales") + 1)

    if order.checkout_group_id:
        checkout_group = CheckoutGroup.objects.select_for_update().get(pk=order.checkout_group_id)
        unfinished_orders = checkout_group.orders.exclude(
            status__in=[Order.Status.DELIVERED, Order.Status.CANCELLED]
        )
        has_delivered_order = checkout_group.orders.filter(status=Order.Status.DELIVERED).exists()
        if not checkout_group.buyer_purchase_counted and not unfinished_orders.exists() and has_delivered_order:
            checkout_group.buyer_purchase_counted = True
            checkout_group.save(update_fields=["buyer_purchase_counted"])
            User.objects.filter(pk=order.buyer_id).update(total_purchases=F("total_purchases") + 1)
    else:
        User.objects.filter(pk=order.buyer_id).update(total_purchases=F("total_purchases") + 1)