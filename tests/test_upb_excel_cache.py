"""Cache equivalence and invalidation, including metadata-preserving edits."""
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('cached_business', ROOT/'tools/upb-daily-pipeline/build_business_history.py')
business = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = business
spec.loader.exec_module(business)


class ExcelCacheTests(unittest.TestCase):
    def test_cache_preserves_leading_zeros_missing_values_and_source_indices(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'orders.xlsx'
            pd.DataFrame([{'订单':'000123','金额':'0.10'},{'订单':None,'金额':None},{'订单':'000456','金额':None}]).to_excel(source,index=False)
            cache=business.ExcelReadCache(root/'cache')
            expected,sheet=business._read_matching_sheet_uncached(source,['订单'])
            cache.read(source,['订单'],None)
            with patch.object(business,'_read_matching_sheet_uncached',side_effect=AssertionError('must use cache')):
                actual,actual_sheet=cache.read(source,['订单'],None)
            pd.testing.assert_frame_equal(expected,actual)
            self.assertEqual(sheet,actual_sheet)
            self.assertEqual(actual.loc[0,'订单'],'000123')
            self.assertEqual(list(actual.index),[0,2])

    def test_changed_content_with_same_size_and_mtime_invalidates(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'input.xlsx'; source.write_bytes(b'old')
            stamp=source.stat(); cache=business.ExcelReadCache(root/'cache')
            with patch.object(business,'_read_matching_sheet_uncached',side_effect=[(pd.DataFrame({'x':['old']}),'s'),(pd.DataFrame({'x':['new']}),'s')]) as read:
                cache.read(source,['x'],None)
                source.write_bytes(b'new'); os.utime(source,ns=(stamp.st_atime_ns,stamp.st_mtime_ns))
                result,_=cache.read(source,['x'],None)
                self.assertEqual(result.loc[0,'x'],'new'); self.assertEqual(read.call_count,2)

    def test_full_mode_bypasses_and_repairs_corrupted_cache(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'input.xlsx'
            pd.DataFrame({'x':['ok']}).to_excel(source,index=False)
            cache=business.ExcelReadCache(root/'cache'); expected,_=cache.read(source,['x'],None)
            entry=next((root/'cache').glob('*.json.gz')); entry.write_bytes(b'bad')
            repaired,_=cache.read(source,['x'],None)
            pd.testing.assert_frame_equal(expected,repaired); self.assertEqual(cache.repairs,1)
            full=business.ExcelReadCache(root/'cache',refresh=True)
            with patch.object(business,'_read_matching_sheet_uncached',wraps=business._read_matching_sheet_uncached) as read:
                full.read(source,['x'],None); self.assertEqual(read.call_count,1)

    def test_parser_version_and_column_selection_invalidate(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'input.xlsx'; pd.DataFrame({'x':['a'],'y':['b']}).to_excel(source,index=False)
            cache=business.ExcelReadCache(root/'cache'); cache.read(source,['x'],['x'])
            result,_=cache.read(source,['x'],['x','y']); self.assertEqual(list(result.columns),['x','y'])
            cache.version += ':new'
            cache.read(source,['x'],['x']); self.assertEqual(cache.misses,3)

    def test_cache_write_failure_keeps_original_result(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'input.xlsx'; pd.DataFrame({'x':['a']}).to_excel(source,index=False)
            blocked=root/'not-a-folder'; blocked.write_text('blocked')
            result,_=business.ExcelReadCache(blocked).read(source,['x'],None)
            self.assertEqual(result.loc[0,'x'],'a')

    def test_source_change_during_parse_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'input.xlsx'; source.write_bytes(b'before')
            def parse(*args):
                source.write_bytes(b'after'); return pd.DataFrame({'x':['a']}),'s'
            with patch.object(business,'_read_matching_sheet_uncached',side_effect=parse):
                with self.assertRaisesRegex(RuntimeError,'源文件发生变化'):
                    business.ExcelReadCache(root/'cache').read(source,['x'],None)

    def test_current_mapping_is_applied_again_even_when_raw_excel_is_cached(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); folder=root/'充值数据'; folder.mkdir()
            pd.DataFrame([{'订单号':'0001','历史代理商':'Demo','充值金额':'100','创建时间':'2026-11-10','状态':'成功'}]).to_excel(folder/'input.xlsx',index=False)
            cache=business.ExcelReadCache(root/'cache')
            with patch.object(business,'EXCEL_CACHE',cache):
                old,_=business.load_recharges(root,{'demo':business.Client('Demo','代理商','Before','recharge')},[],[])
                new,_=business.load_recharges(root,{'demo':business.Client('Demo','代理商','After','shared')},[],[])
            self.assertEqual(old.bd.iloc[0],'Before'); self.assertEqual(new.bd.iloc[0],'After')
            self.assertEqual(new.total_amount.sum(),0); self.assertEqual(new.recharge_amount.sum(),100)
            self.assertEqual(cache.hits,1)


if __name__=='__main__': unittest.main()
