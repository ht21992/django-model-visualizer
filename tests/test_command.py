import json
import tempfile
from pathlib import Path

from django.core.management import call_command
from django.test import SimpleTestCase


class ExportModelGraphCommandTests(SimpleTestCase):
    def test_export_command_writes_json_file(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output = Path(tmpdir) / "graph.json"

            call_command(
                "export_model_graph",
                "--output",
                str(output),
                "--app-label",
                "testapp",
            )

            self.assertTrue(output.exists())

            data = json.loads(output.read_text(encoding="utf-8"))
            self.assertIn("models", data)
            self.assertIn("edges", data)
            self.assertEqual(data["meta"]["app_label"], "testapp")
