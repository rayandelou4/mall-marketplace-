from django.db import migrations, models
from django.db.models import Count
from django.db.models.functions import Lower


def normalize_user_identifiers(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    users = User.objects.using(schema_editor.connection.alias)

    duplicate_email = (
        users.annotate(normalized=Lower("email"))
        .values("normalized")
        .annotate(total=Count("pk"))
        .filter(total__gt=1)
        .exists()
    )
    duplicate_username = (
        users.annotate(normalized=Lower("username"))
        .values("normalized")
        .annotate(total=Count("pk"))
        .filter(total__gt=1)
        .exists()
    )
    if duplicate_email or duplicate_username:
        fields = []
        if duplicate_email:
            fields.append("email")
        if duplicate_username:
            fields.append("username")
        raise RuntimeError(
            "Cannot normalize duplicate case-insensitive user identifiers: "
            + ", ".join(fields)
            + ". Resolve these collisions before applying this migration."
        )

    users.update(email=Lower("email"), username=Lower("username"))


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0009_passwordresettoken_attempts"),
    ]

    operations = [
        migrations.RunPython(normalize_user_identifiers, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(Lower("email"), name="users_email_lower_uniq"),
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(Lower("username"), name="users_username_lower_uniq"),
        ),
    ]