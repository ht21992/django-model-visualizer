from django.http import JsonResponse
from django.shortcuts import render
from django.views import View

from .forms import ModelFilterForm
from .serializers import build_graph_payload


class ModelGraphPageView(View):
    template_name = "model_visualizer/index.html"

    def get(self, request, *args, **kwargs):
        form = ModelFilterForm(request.GET or None)
        form.is_valid()
        payload = build_graph_payload(form.cleaned_data if form.is_bound else {})
        return render(
            request,
            self.template_name,
            {
                "form": form,
                "graph_meta": payload["meta"],
            },
        )


class ModelGraphAPIView(View):
    def get(self, request, *args, **kwargs):
        form = ModelFilterForm(request.GET or None)
        if not form.is_valid():
            return JsonResponse(
                {
                    "message": "Invalid filter input.",
                    "errors": form.errors.get_json_data(),
                },
                status=400,
            )

        payload = build_graph_payload(form.cleaned_data)
        return JsonResponse(payload)
