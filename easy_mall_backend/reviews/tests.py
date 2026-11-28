from types import SimpleNamespace

from django.test import TestCase

from accounts.models import User
from catalog.models import Category, Product
from orders.models import Order, OrderItem

from .serializers import ReviewCreateSerializer


class ReviewCreateValidationTests(TestCase):
	def setUp(self):
		self.buyer = User.objects.create_user(
			email="buyer@example.com",
			phone_number="+10000000001",
			username="buyer",
			password="test-password",
		)
		self.seller = User.objects.create_user(
			email="seller@example.com",
			phone_number="+10000000002",
			username="seller",
			password="test-password",
		)
		self.other_seller = User.objects.create_user(
			email="other@example.com",
			phone_number="+10000000003",
			username="other",
			password="test-password",
		)
		category = Category.objects.create(name="Test", slug="test")
		self.product = Product.objects.create(
			seller=self.seller,
			category=category,
			title="Produit acheté",
			description="Test",
			price="10.00",
			currency="USD",
			city="Kinshasa",
			country="RDC",
			stock_quantity=1,
		)
		self.other_product = Product.objects.create(
			seller=self.other_seller,
			category=category,
			title="Autre produit",
			description="Test",
			price="10.00",
			currency="USD",
			city="Kinshasa",
			country="RDC",
			stock_quantity=1,
		)
		self.order = Order.objects.create(
			buyer=self.buyer,
			status=Order.Status.DELIVERED,
		)
		OrderItem.objects.create(
			order=self.order,
			product=self.product,
			seller=self.seller,
			product_title=self.product.title,
			unit_price=self.product.price,
		)

	def serializer(self, reviewed_user, product_id=None):
		data = {
			"order_id": str(self.order.pk),
			"reviewed_username": reviewed_user.username,
			"rating": 5,
		}
		if product_id is not None:
			data["product_id"] = str(product_id)
		return ReviewCreateSerializer(
			data=data,
			context={"request": SimpleNamespace(user=self.buyer)},
		)

	def test_buyer_cannot_review_themselves_as_seller(self):
		self.order.items.update(seller=self.buyer)
		serializer = self.serializer(self.buyer)

		self.assertFalse(serializer.is_valid())
		self.assertIn("noter vous-même", str(serializer.errors))

	def test_review_product_must_belong_to_order_and_reviewed_seller(self):
		serializer = self.serializer(self.seller, self.other_product.pk)

		self.assertFalse(serializer.is_valid())
		self.assertIn("ne figure pas sur la commande", str(serializer.errors))

	def test_review_accepts_product_from_order_for_reviewed_seller(self):
		serializer = self.serializer(self.seller, self.product.pk)

		self.assertTrue(serializer.is_valid(), serializer.errors)
