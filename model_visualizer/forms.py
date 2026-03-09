from django import forms


class ModelFilterForm(forms.Form):
    app_label = forms.CharField(required=False)
    include_auto_created = forms.BooleanField(required=False, initial=False)
    include_proxy = forms.BooleanField(required=False, initial=False)
    include_django_apps = forms.BooleanField(required=False, initial=False)

    def clean(self):
        cleaned_data = super().clean()

        app_label = (cleaned_data.get("app_label") or "").strip()
        include_auto_created = cleaned_data.get("include_auto_created")
        include_proxy = cleaned_data.get("include_proxy")
        include_django_apps = cleaned_data.get("include_django_apps")

        if (
            not app_label
            and not include_auto_created
            and not include_proxy
            and not include_django_apps
        ):
            raise forms.ValidationError(
                "Select at least one option or provide an app label."
            )

        return cleaned_data
