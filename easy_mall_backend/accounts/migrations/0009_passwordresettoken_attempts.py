from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0008_user_show_phone_on_listings"),
    ]

    operations = [
        migrations.AddField(
            model_name="passwordresettoken",
            name="attempts",
            field=models.PositiveSmallIntegerField(default=0),
        ),
    ]