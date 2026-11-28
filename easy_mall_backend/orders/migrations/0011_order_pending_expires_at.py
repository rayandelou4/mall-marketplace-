from datetime import timedelta

from django.db import migrations, models


def set_existing_pending_order_expirations(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    database = schema_editor.connection.alias
    pending_orders = Order.objects.using(database).filter(status="pending")
    for order in pending_orders.iterator():
        Order.objects.using(database).filter(pk=order.pk).update(
            pending_expires_at=order.created_at + timedelta(hours=48)
        )


class Migration(migrations.Migration):
    dependencies = [("orders", "0010_orderitem_negotiation")]

    operations = [
        migrations.AddField(
            model_name="order",
            name="pending_expires_at",
            field=models.DateTimeField(blank=True, db_index=True, null=True),
        ),
        migrations.RunPython(
            set_existing_pending_order_expirations,
            migrations.RunPython.noop,
        ),
    ]