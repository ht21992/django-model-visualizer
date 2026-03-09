from django.urls import include, path

urlpatterns = [
    path("viz/", include("model_visualizer.urls")),
]
