"""Config fixture checks only; never contact an ad vendor or use a real key."""
from unittest import TestCase
import struct

from verify_apk import dex_literals, verify_ad_units


class PackagedAdUnitsTest(TestCase):
    def setUp(self):
        # Syntax fixtures checked in memory, never configured as SDK units.
        self.env = {"YANDEX_BANNER_ID": "R-M-2147483643-900",
                    "YANDEX_REWARDED_ID": "R-M-2147483644-901"}
        self.required = {x.encode() for x in self.env.values()}

    def test_required_two_and_optional_third(self):
        verify_ad_units("release", self.required, self.env)
        verify_ad_units("release", self.required, {**self.env, "YANDEX_INTERSTITIAL_ID": ""})
        optional = "R-M-2147483645-902"
        with self.assertRaises(SystemExit):
            verify_ad_units("release", self.required | {optional.encode()}, self.env)
        with self.assertRaises(SystemExit):
            verify_ad_units("release", self.required, {**self.env, "YANDEX_INTERSTITIAL_ID": optional})
        verify_ad_units("release", self.required | {optional.encode()},
                        {**self.env, "YANDEX_INTERSTITIAL_ID": optional})
        with self.assertRaises(SystemExit):
            verify_ad_units("release", self.required,
                            {**self.env, "YANDEX_INTERSTITIAL_ID": self.env["YANDEX_REWARDED_ID"]})

    def test_not_prefix_or_empty_and_not_real_in_debug(self):
        altered = {self.env["YANDEX_BANNER_ID"].encode() + b"7", self.env["YANDEX_REWARDED_ID"].encode()}
        with self.assertRaises(SystemExit):
            verify_ad_units("release", altered, self.env)
        with self.assertRaises(SystemExit):
            verify_ad_units("release", self.required, {"YANDEX_BANNER_ID": self.env["YANDEX_BANNER_ID"]})
        demo = {b"demo-banner-yandex", b"demo-rewarded-yandex", b"demo-interstitial-yandex"}
        verify_ad_units("debug", demo, {})
        with self.assertRaises(SystemExit):
            verify_ad_units("releaseCheck", demo | self.required, {})

    def test_dex_strings_are_exact_even_with_long_lengths(self):
        s = b"y" * 130
        values = {b"demo-banner-yandex", s}
        dex = bytearray(0x78)
        dex[:8] = b"dex\n039\0"
        struct.pack_into("<II", dex, 0x38, len(values), 0x70)
        for i, v in enumerate(values):
            struct.pack_into("<I", dex, 0x70 + 4 * i, len(dex))
            n = len(v)
            dex.extend(bytes((n | 0x80, n >> 7)) if n > 127 else bytes((n,)))
            dex.extend(v + b"\0")
        self.assertEqual(set(dex_literals(dex)), values)
