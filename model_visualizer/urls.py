from django.urls import path
from .views import ModelGraphAPIView, ModelGraphPageView

app_name = "model_visualizer"

urlpatterns = [
    path("", ModelGraphPageView.as_view(), name="index"),
    path("api/graph/", ModelGraphAPIView.as_view(), name="graph-api"),
]
