import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("catalog", "0014_category_category_type")]

    operations = [
        migrations.AddField(
            model_name="product",
            name="pending_expiration_hours",
            field=models.PositiveIntegerField(
                default=48,
                validators=[django.core.validators.MinValueValidator(1)],
                verbose_name="durée de réservation en attente (heures)",
            ),
        ),
    ]