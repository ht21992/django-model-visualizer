import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from model_visualizer.services import GraphOptions, collect_model_data


class Command(BaseCommand):
    help = "Export Django model graph metadata to a JSON file."

    def add_arguments(self, parser):
        parser.add_argument("--output", required=True, help="Output JSON path")
        parser.add_argument("--app-label", default=None)
        parser.add_argument("--include-auto-created", action="store_true")
        parser.add_argument("--include-proxy", action="store_true")
        parser.add_argument("--include-django-apps", action="store_true")
        parser.add_argument("--indent", type=int, default=2)

    def handle(self, *args, **options):
        output = options["output"]
        path = Path(output)

        if path.exists() and path.is_dir():
            raise CommandError("Output path points to a directory, expected a file.")

        payload = collect_model_data(
            GraphOptions(
                app_label=options["app_label"],
                include_auto_created=options["include_auto_created"],
                include_proxy=options["include_proxy"],
                include_django_apps=options["include_django_apps"],
            )
        )

        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(payload, indent=options["indent"], ensure_ascii=False),
            encoding="utf-8",
        )

        self.stdout.write(self.style.SUCCESS(f"Graph exported to {path}"))
