import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import pandas as pd

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools/operations-console'))
import organize_upw_data as migration
import wallet_data_layout as layout
spec=importlib.util.spec_from_file_location('organized_upw_download',ROOT/'tools/upw-download/download.py')
downloader=importlib.util.module_from_spec(spec);spec.loader.exec_module(downloader)


class UpwDataLayoutTests(unittest.TestCase):
    def fixture(self,root):
        data=root/'data';data.mkdir()
        pd.DataFrame({'用户UID':['1']}).to_csv(data/'代理关系查询-底表.csv',index=False)
        pd.DataFrame({'用户UID':['1']}).to_csv(data/'用户卡片.csv',index=False)
        pd.DataFrame({'目标':['100']}).to_excel(data/'代理关系及月份目标.xlsx',index=False)
        pd.DataFrame({'交易类型':['消费','退款'],'交易提交时间':['2025-04-01','2025-06-01']}).to_csv(data/'1.csv',index=False)
        pd.DataFrame({'交易类型':['消费'],'交易提交时间':['2026-11-10']}).to_csv(data/'三方金融卡-交易记录-2026-11-10-part01.csv',index=False)
        return data

    def test_organize_preserves_bytes_times_and_coverage_while_grouping_months(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);data=self.fixture(root)
            coverage=downloader.covered_transaction_days(data)
            result=migration.organize(data,root/'backup')
            self.assertEqual(result['status'],'verified')
            self.assertEqual(coverage,downloader.covered_transaction_days(data))
            self.assertTrue((data/layout.TRANSACTIONS/'每日自动下载/2026-11/三方金融卡-交易记录-2026-11-10-part01.csv').is_file())
            self.assertTrue((data/layout.TRANSACTIONS/'历史导出/2025-04-01至2025-06-01/1.csv').is_file())
            self.assertTrue(layout.mapping_workbook(data).exists())
            for item in result['files']:
                target=Path(item['to']);self.assertEqual(migration.digest(target),item['sha256']);self.assertEqual(target.stat().st_mtime_ns,item['mtime_ns'])

    def test_failed_post_move_check_restores_original_flat_layout(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);data=self.fixture(root);digest=migration.digest
            def fail_after_move(path):
                if layout.TRANSACTIONS in path.parts:raise RuntimeError('simulated check failure')
                return digest(path)
            with patch.object(migration,'digest',side_effect=fail_after_move):
                with self.assertRaisesRegex(RuntimeError,'simulated'):
                    migration.organize(data,root/'backup')
            self.assertFalse(layout.organized(data));self.assertTrue((data/'1.csv').exists());self.assertTrue((data/'用户卡片.csv').exists())

    def test_import_installs_new_day_in_correct_month_and_replaces_category_snapshots(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);data=self.fixture(root);migration.organize(data,root/'move-backup')
            batch=root/'batch';batch.mkdir();state=root/'state'
            cards=batch/'cards.csv';cards.write_text('new cards')
            relationships=batch/'relations.jsonl';relationships.write_text('new relations')
            tx=batch/'tx.csv';tx.write_text('new tx')
            from datetime import date
            day=date(2026,12,1)
            downloader.publish(batch,data,state,cards,relationships,{day:[tx]})
            self.assertEqual(layout.transaction_destination(data,day,1).read_text(),'new tx')
            self.assertEqual(layout.new_cards(data).read_text(),'new cards')
            self.assertEqual(layout.relationship_updates(data).read_text(),'new relations')
            self.assertFalse((data/'金融卡三方 - 用户卡片最新.csv').exists())


if __name__=='__main__':unittest.main()
