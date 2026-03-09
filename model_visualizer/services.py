from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from django.apps import apps
from django.db.models import ManyToManyRel, ManyToOneRel, OneToOneRel


RELATION_TYPES = {
    "ForeignKey": "fk",
    "OneToOneField": "o2o",
    "ManyToManyField": "m2m",
}


@dataclass
class GraphOptions:
    app_label: str | None = None
    include_auto_created: bool = False
    include_proxy: bool = False
    include_django_apps: bool = False


def should_include_model(model, options: GraphOptions) -> bool:
    meta = model._meta

    if options.app_label and meta.app_label != options.app_label:
        return False

    if not options.include_proxy and meta.proxy:
        return False

    if not options.include_auto_created and meta.auto_created:
        return False

    if not options.include_django_apps and meta.app_label in {
        "admin",
        "auth",
        "contenttypes",
        "sessions",
        "messages",
        "staticfiles",
    }:
        return False

    return True


def get_field_kind(field) -> str:
    internal = getattr(field, "get_internal_type", lambda: type(field).__name__)()
    return RELATION_TYPES.get(internal, "field")


def field_to_dict(field) -> dict[str, Any]:
    relation = getattr(field, "remote_field", None)
    relation_target = None

    if relation and getattr(relation, "model", None):
        target_model = relation.model
        if hasattr(target_model, "_meta"):
            relation_target = f"{target_model._meta.app_label}.{target_model.__name__}"

    return {
        "name": field.name,
        "kind": get_field_kind(field),
        "type": getattr(field, "get_internal_type", lambda: type(field).__name__)(),
        "null": getattr(field, "null", False),
        "blank": getattr(field, "blank", False),
        "primary_key": getattr(field, "primary_key", False),
        "unique": getattr(field, "unique", False),
        "db_index": getattr(field, "db_index", False),
        "relation_target": relation_target,
    }


def collect_model_data(options: GraphOptions | None = None) -> dict[str, Any]:
    options = options or GraphOptions()

    models = []
    edges = []

    for model in apps.get_models(
        include_auto_created=options.include_auto_created,
        include_swapped=False,
    ):
        if not should_include_model(model, options):
            continue

        meta = model._meta
        model_id = f"{meta.app_label}.{model.__name__}"

        fields = []
        for field in meta.get_fields():
            # skip reverse relations from other models on main field list
            if isinstance(field, (ManyToOneRel, OneToOneRel, ManyToManyRel)):
                continue

            data = field_to_dict(field)
            fields.append(data)

            if data["relation_target"]:
                edges.append(
                    {
                        "from": model_id,
                        "to": data["relation_target"],
                        "field": data["name"],
                        "type": data["kind"],
                    }
                )

        models.append(
            {
                "id": model_id,
                "name": model.__name__,
                "app_label": meta.app_label,
                "db_table": meta.db_table,
                "verbose_name": str(meta.verbose_name),
                "fields": fields,
            }
        )

    # keep only edges that point to included models
    included_ids = {m["id"] for m in models}
    edges = [e for e in edges if e["to"] in included_ids]

    models.sort(key=lambda m: (m["app_label"], m["name"]))
    edges.sort(key=lambda e: (e["from"], e["to"], e["field"]))

    return {
        "meta": {
            "app_label": options.app_label,
            "include_auto_created": options.include_auto_created,
            "include_proxy": options.include_proxy,
            "include_django_apps": options.include_django_apps,
            "model_count": len(models),
            "edge_count": len(edges),
        },
        "models": models,
        "edges": edges,
    }
