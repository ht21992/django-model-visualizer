from django.test import Client, TestCase
from django.urls import reverse


class ModelGraphViewTests(TestCase):
    def setUp(self):
        self.client = Client()

    def test_html_page_loads(self):
        response = self.client.get(reverse("model_visualizer:index"), follow=True)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Django Model Visualizer")

    def test_api_returns_json(self):
        response = self.client.get(
            reverse("model_visualizer:graph-api"),
            {"app_label": "testapp"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertIn("models", data)
        self.assertIn("edges", data)
        self.assertEqual(data["meta"]["app_label"], "testapp")

    def test_api_filters_models_by_app_label(self):
        response = self.client.get(
            reverse("model_visualizer:graph-api"),
            {"app_label": "testapp"},
        )
        data = response.json()

        model_ids = {m["id"] for m in data["models"]}
        self.assertEqual(
            model_ids,
            {"testapp.Author", "testapp.Book", "testapp.Profile", "testapp.Tag"},
        )
