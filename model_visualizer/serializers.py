from .services import GraphOptions, collect_model_data


def build_graph_payload(cleaned_data: dict) -> dict:
    options = GraphOptions(
        app_label=cleaned_data.get("app_label") or None,
        include_auto_created=cleaned_data.get("include_auto_created", False),
        include_proxy=cleaned_data.get("include_proxy", False),
        include_django_apps=cleaned_data.get("include_django_apps", False),
    )
    return collect_model_data(options)
