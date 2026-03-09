from django.test import SimpleTestCase

from model_visualizer.services import GraphOptions, collect_model_data


class CollectModelDataTests(SimpleTestCase):
    def test_collects_models_for_testapp(self):
        payload = collect_model_data(GraphOptions(app_label="testapp"))

        model_ids = {m["id"] for m in payload["models"]}
        self.assertIn("testapp.Author", model_ids)
        self.assertIn("testapp.Book", model_ids)
        self.assertIn("testapp.Profile", model_ids)
        self.assertIn("testapp.Tag", model_ids)

    def test_collects_relationship_edges(self):
        payload = collect_model_data(GraphOptions(app_label="testapp"))

        edges = {(e["from"], e["to"], e["field"], e["type"]) for e in payload["edges"]}

        self.assertIn(
            ("testapp.Book", "testapp.Author", "author", "fk"),
            edges,
        )
        self.assertIn(
            ("testapp.Book", "testapp.Tag", "tags", "m2m"),
            edges,
        )
        self.assertIn(
            ("testapp.Profile", "testapp.Author", "author", "o2o"),
            edges,
        )

    def test_excludes_django_apps_by_default(self):
        payload = collect_model_data(GraphOptions())
        model_ids = {m["id"] for m in payload["models"]}
        self.assertNotIn("auth.User", model_ids)
