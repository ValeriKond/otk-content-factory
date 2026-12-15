import unittest
from export import classify, utc, MSK


class FactoryMetrics(unittest.TestCase):
    def test_repeated_checks_follow_scene_across_versions(self):
        events = [
            dict(
                message="Сцена 1: проверка кадров",
                data='{"sheet":"scene-%s.jpg"}' % sheet,
            )
            for sheet in ("7-v1-r0", "7-v2-r0", "8-v1-r0")
        ]
        self.assertEqual([k for _, k in classify(events)], ["first", "again", "first"])

    def test_failed_patch_and_repeat_synthesis(self):
        events = [
            dict(message="Сцена 2: " + action, stage="voiceover")
            for action in ("озвучено", "озвучено", "точечная правка не применилась")
        ]
        self.assertEqual([k for _, k in classify(events)], ["other", "voice", "visual"])

    def test_month_boundary(self):
        self.assertEqual(utc("2026-11-30 21:00:00").astimezone(MSK).month, 12)


if __name__ == "__main__":
    unittest.main()
