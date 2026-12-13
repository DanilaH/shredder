"""Safety guards for the single negative tap; no device needed."""
from unittest import TestCase
from check_minified import refusal, game, PACKAGE


class CheckSmokeTest(TestCase):
    button = {"package": PACKAGE, "resource-id": "android:id/button2",
              "clickable": "true", "enabled": "true", "text": "БЕЗ СЕРВИСОВ",
              "bounds": "[10,20][110,60]"}

    def test_refusal_only(self):
        self.assertEqual(refusal([self.button]), (60, 40))
        self.assertIsNone(refusal([]))
        self.assertIsNone(refusal([self.button, self.button]))
        for replacement in [{"package": PACKAGE + ".other"}, {"text": "Сохранить"},
                            {"text": "Без сервисов?"}, {"bounds": "[5,4][2,9]"},
                            {"bounds": "[2,9][2,9]"}, {"resource-id": "android:id/button1"},
                            {"enabled": "false"}, {"clickable": "false"}]:
            self.assertIsNone(refusal([{**self.button, **replacement}]))

    def test_webview_not_hidden_by_a_dialog(self):
        view = {"package": PACKAGE, "class": "android.webkit.WebView"}
        self.assertTrue(game([view]))
        self.assertFalse(game([view, self.button]))
        self.assertFalse(game([]))
