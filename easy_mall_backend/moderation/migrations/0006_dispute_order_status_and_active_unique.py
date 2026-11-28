from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("moderation", "0005_dispute_resolution_center"),
    ]

    operations = [
        migrations.AddField(
            model_name="dispute",
            name="previous_order_status",
            field=models.CharField(blank=True, max_length=12),
        ),
        migrations.AddConstraint(
            model_name="dispute",
            constraint=models.UniqueConstraint(
                fields=("order",),
                condition=models.Q(
                    status__in=("open", "waiting_seller", "waiting_buyer", "under_review")
                ),
                name="unique_active_dispute_per_order",
            ),
        ),
    ]