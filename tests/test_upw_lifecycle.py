from contextlib import closing
from datetime import date, timedelta
import importlib.util
from pathlib import Path
import sqlite3
import unittest
import json
from unittest.mock import patch
from tempfile import TemporaryDirectory


SPEC = importlib.util.spec_from_file_location(
    "lifecycle",
    Path(__file__).resolve().parents[1] / "tools/upw-download/lifecycle.py",
)
lifecycle = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(lifecycle)


class LifecycleTests(unittest.TestCase):
    def test_card_snapshot_requires_verified_file_and_uses_latest_available_card_state(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'UPW').mkdir()
            cards = root / '02-用户卡片'
            cards.mkdir()
            original = root / '金融卡三方 - 用户卡片测试.csv'
            original.write_text("用户UID,用户卡ID,卡状态,是否激活,销卡状态,创建时间\n"
                                "1,11,申请成功,是,已注销,2026-12-08 10:00:00\n"
                                "1,12,申请成功,否,未注销,2026-12-09 10:00:00\n"
                                "1,13,申请成功,是,未注销,2026-12-11 10:00:00\n")
            installed = cards / '金融卡三方 - 用户卡片最新.csv'
            installed.write_bytes(original.read_bytes())
            end = date(2026,12,10)
            manifest = root / 'UPW' / f'upw-export-{end}.json'
            manifest.write_text(json.dumps({'as_of': str(end),'cards':{'path':str(original),'count':3}}))
            with patch.object(lifecycle, 'WALLET_FILES', root / 'transactions'):
                self.assertEqual(lifecycle.card_snapshot(end, root), {'1':2})
                original.write_text('changed')
                self.assertIsNone(lifecycle.card_snapshot(end, root))

    def test_review_excludes_consumers_and_blocks_when_missing(self):
        with closing(sqlite3.connect(":memory:")) as db, TemporaryDirectory() as tmp:
            db.executescript(lifecycle.SCHEMA)
            path = Path(tmp) / "report.html"
            for source in ("registrations", "applications", "transactions"):
                db.execute("INSERT INTO coverage VALUES (?, '2026-12-10')", (source,))
            for uid in ("12345678", "23456789"):
                db.execute("INSERT INTO registrations VALUES (?, '2026-12-10 01:00:00','0','0')", (uid,))
                db.execute("""INSERT INTO applications VALUES (?, ?, '申请成功', '2026-12-10 02:00:00',
                              '2026-12-10 03:00:00', '2026-12-11')""", (uid,uid))
            db.execute("INSERT INTO completed_transactions VALUES ('1','23456789','2026-12-10 04:00:00','消费')")
            lifecycle.local_review(db, path)
            self.assertIn("12345678", path.read_text())
            self.assertNotIn("23456789", path.read_text())
            self.assertIn("观察中", path.read_text())
            db.execute("DELETE FROM coverage WHERE source='transactions'")
            lifecycle.local_review(db, path)
            self.assertNotIn("12345678", path.read_text())
            self.assertIn("交易　2026-12-10", path.read_text())

    def test_seven_day_conversion_requires_full_coverage_and_qualifying_purchase(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript(lifecycle.SCHEMA)
            db.executemany("INSERT INTO registrations VALUES (?, ?, ?, ?)", [
                ("1", "2026-12-08 10:00:00", "1", "0"),
                ("2", "2026-12-08 10:00:00", "2", "0"),
                ("3", "2026-12-08 10:00:00", "3", "0"),
            ])
            db.executemany("INSERT INTO completed_transactions VALUES (?, ?, ?, ?)", [
                ("purchase", "1", "2026-12-15 10:00:00", "消费"),
                ("late", "2", "2026-12-15 10:00:01", "消费"),
                ("non_purchase", "3", "2026-12-08 12:00:00", "开卡/快递"),
            ])
            start, end = date(2026, 12, 8), date(2026, 12, 15)
            db.executemany("INSERT INTO coverage VALUES ('transactions', ?)", [
                ((start + timedelta(days=offset)).isoformat(),) for offset in range(7)
            ])
            incomplete = lifecycle.activation_report(db, start, end)
            self.assertIsNone(incomplete[0]["seven_day_first_spend_rate"])
            db.execute("INSERT INTO coverage VALUES ('transactions', '2026-12-15')")
            complete = lifecycle.activation_report(db, start, end)
            self.assertEqual(complete[0]["seven_day_first_spend_users"], 1)
            self.assertEqual(complete[0]["seven_day_first_spend_rate"], 1 / 3)
            self.assertIsNone(complete[1]["seven_day_first_spend_rate"])


if __name__ == "__main__":
    unittest.main()
