from celery import shared_task
from django.core.management import call_command


@shared_task(name="seller_verification.purge_verification_documents")
def purge_verification_documents():
    call_command("purge_verification_documents")