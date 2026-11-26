import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import pandas as pd

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('wallet_cached_test',ROOT/'tools/upw-daily-pipeline/backfill_wallet_history.py')
wallet=importlib.util.module_from_spec(spec); spec.loader.exec_module(wallet)
Cache=wallet.TableReadCache
CONFIG=json.loads((ROOT/'tools/upw-daily-pipeline/config.json').read_text())


class WalletCacheTests(unittest.TestCase):
    def fixture(self,root):
        data=root/'input';data.mkdir()
        mapping=root/'mapping.xlsx'
        pd.DataFrame([{'总代UID':'10','上一级UID':'','商务':'Victor','代理商':'Master','月份':'202601','目标':'100','BD':'Victor'},
            {'总代UID':'','上一级UID':'20','商务':'Mike','代理商':'Child','月份':'','目标':'','BD':'Mike'}]).to_excel(mapping,index=False)
        pd.DataFrame([{'用户UID':uid,'总代UID':master,'上一级UID':parent,'注册时间':'2026-01-01 10:00:00'} for uid,master,parent in [('1','10','0'),('2','10','20'),('3','99','0'),('4','10','34716037')]]).to_csv(data/'代理关系查询.csv',index=False)
        (data/'代理关系增量.jsonl').write_text(json.dumps({'用户UID':'5','总代UID':'10','上一级UID':'0','注册时间':'2026-01-02 10:00:00'},ensure_ascii=False)+'\n')
        pd.DataFrame([{'用户UID':'1','用户卡ID':'000123','站点卡ID':'虚拟卡','创建时间':'2026-01-01'},
            {'用户UID':'2','用户卡ID':'000124','站点卡ID':'实体卡','创建时间':'2026-01-02'}]).to_excel(data/'用户卡片.xlsx',index=False)
        def row(order,uid,flow,kind='消费',status='已完成'):
            return {'订单编号':order,'用户UID':uid,'用户卡ID':'000123','交易类型':kind,'状态':status,'用户卡流水':flow,'交易提交时间':'2026-01-02 12:00:00'}
        pd.DataFrame([row('0001','1','-10 USDT'),row('0002','1','3 USDT','退款'),row('0003','2','-4 USDT','ATM 取现')]).to_csv(data/'old.csv',index=False)
        pd.DataFrame([row('0001','1','-12 USDT'),row('0004','3','-7 USDT'),row('0005','4','-2 USDT'),row('0006','1','-999 USDT',status='失败'),row('0007','1','-999 USDT',kind='充值')]).to_csv(data/'new.csv',index=False)
        os.utime(data/'old.csv',(1,1));os.utime(data/'new.csv',(2,2))
        return data,mapping

    def test_uncached_full_fast_match_with_refunds_dedup_and_relationship_overlay(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); data,mapping=self.fixture(root)
            outputs=[]
            for mode in ('original','full','fast'):
                cache=None if mode=='original' else Cache(root/'cache',Path(wallet.__file__),refresh=mode=='full')
                with patch.object(wallet,'TABLE_CACHE',cache):
                    dest=wallet.create_backfill(data,mapping,root/mode,CONFIG,None,None)
                outputs.append(dest)
            files=[p.name for p in outputs[0].iterdir()]
            for file in files:
                self.assertEqual((outputs[0]/file).read_bytes(),(outputs[1]/file).read_bytes(),file)
                self.assertEqual((outputs[0]/file).read_bytes(),(outputs[2]/file).read_bytes(),file)
            daily=pd.read_csv(outputs[2]/'wallet_daily_metrics.csv')
            totals=daily.groupby('bd').consumption.sum().to_dict()
            self.assertEqual(totals,{'Mike':4.0,'UPay':9.0,'Victor':9.0})
            self.assertGreater(cache.hits,0);self.assertEqual(cache.misses,0)
            # The relationship overlay is always applied again, even with all
            # baseline files cached. Move user 1 to the explicit sub-agent.
            with (data/'代理关系增量.jsonl').open('a') as stream:
                stream.write(json.dumps({'用户UID':'1','总代UID':'10','上一级UID':'20','注册时间':'2026-01-01 10:00:00'})+'\n')
            with patch.object(wallet,'TABLE_CACHE',cache):
                wallet.create_backfill(data,mapping,root/'updated',CONFIG,None,None)
            totals=pd.read_csv(root/'updated/wallet_daily_metrics.csv').groupby('bd').consumption.sum().to_dict()
            self.assertEqual(totals['Mike'],13.0)
            with patch.object(wallet,'TABLE_CACHE',None):
                wallet.create_backfill(data,mapping,root/'updated-full',CONFIG,None,None)
            for file in files:self.assertEqual((root/'updated'/file).read_bytes(),(root/'updated-full'/file).read_bytes(),file)
            # Same-size/time historical correction must not be hidden by a hit.
            changed=data/'new.csv'; stamp=changed.stat()
            changed.write_text(changed.read_text().replace('-12 USDT','-20 USDT'))
            os.utime(changed,ns=(stamp.st_atime_ns,stamp.st_mtime_ns))
            with patch.object(wallet,'TABLE_CACHE',cache):
                wallet.create_backfill(data,mapping,root/'corrected',CONFIG,None,None)
            with patch.object(wallet,'TABLE_CACHE',None):
                wallet.create_backfill(data,mapping,root/'corrected-full',CONFIG,None,None)
            for file in files:self.assertEqual((root/'corrected'/file).read_bytes(),(root/'corrected-full'/file).read_bytes(),file)
            totals=pd.read_csv(root/'corrected/wallet_daily_metrics.csv').groupby('bd').consumption.sum().to_dict()
            self.assertEqual(totals['Mike'],21.0)
            # A changed target and mapping workbook must also take effect.
            config_frame=pd.read_excel(mapping,dtype=str).fillna('')
            config_frame.loc[0,'商务']='Mike';config_frame.loc[0,'目标']='200'
            config_frame.to_excel(mapping,index=False)
            with patch.object(wallet,'TABLE_CACHE',cache):
                wallet.create_backfill(data,mapping,root/'remapped',CONFIG,None,None)
            with patch.object(wallet,'TABLE_CACHE',None):
                wallet.create_backfill(data,mapping,root/'remapped-full',CONFIG,None,None)
            for file in files:self.assertEqual((root/'remapped'/file).read_bytes(),(root/'remapped-full'/file).read_bytes(),file)
            self.assertAlmostEqual(pd.read_csv(root/'remapped/wallet_monthly_targets.csv').target.sum(),200.0)
            # Moving identical files into categories/months must not change
            # transaction-version priority or any business output.
            import shutil
            sys.path.insert(0,str(ROOT/'tools/operations-console'))
            from organize_upw_data import organize
            shutil.copy2(mapping,data/'代理关系及月份目标.xlsx')
            organize(data,root/'layout-backup')
            with patch.object(wallet,'TABLE_CACHE',None):
                wallet.create_backfill(data,wallet.layout.mapping_workbook(data),root/'organized',CONFIG,None,None)
            for file in files:
                if file.endswith('.csv'):
                    self.assertEqual((root/'organized'/file).read_bytes(),(root/'remapped-full'/file).read_bytes(),file)



    def test_csv_and_excel_preserve_ids_missing_values_and_types(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            for suffix in ('csv','xlsx'):
                path=root/f'input.{suffix}';frame=pd.DataFrame({'id':['0001','0002'],'value':['-1.25',None]})
                if suffix=='csv':frame.to_csv(path,index=False)
                else:frame.to_excel(path,index=False)
                cache=Cache(root/'cache',Path(wallet.__file__))
                expected=cache.read(path,wallet._read_table_uncached)
                with patch.object(wallet,'_read_table_uncached',side_effect=AssertionError('must hit cache')):
                    result=cache.read(path,wallet._read_table_uncached)
                pd.testing.assert_frame_equal(expected,result);self.assertEqual(result.id.iloc[0],'0001')

    def test_content_edit_same_size_mtime_and_corruption_are_detected(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);path=root/'input.csv';path.write_text('id\n0001\n')
            cache=Cache(root/'cache',Path(wallet.__file__));cache.read(path,wallet._read_table_uncached)
            stamp=path.stat();path.write_text('id\n0002\n');os.utime(path,ns=(stamp.st_atime_ns,stamp.st_mtime_ns))
            self.assertEqual(cache.read(path,wallet._read_table_uncached).id.iloc[0],'0002')
            for entry in (root/'cache').glob('*.json.gz'):entry.write_bytes(b'broken')
            self.assertEqual(cache.read(path,wallet._read_table_uncached).id.iloc[0],'0002');self.assertEqual(cache.repairs,1)
            cache.version+=':new';cache.read(path,wallet._read_table_uncached);self.assertEqual(cache.misses,4)

    def test_full_mode_and_header_cache_are_independent(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);path=root/'input.csv';path.write_text('id\n0001\n')
            cache=Cache(root/'cache',Path(wallet.__file__))
            with patch.object(wallet,'TABLE_CACHE',cache):
                self.assertEqual(wallet.column_names(path),{'id'})
                self.assertEqual(wallet.read_table(path).id.iloc[0],'0001')
                with patch.object(wallet,'_column_names_uncached',side_effect=AssertionError('header cache expected')):
                    self.assertEqual(wallet.column_names(path),{'id'})
            full=Cache(root/'cache',Path(wallet.__file__),refresh=True)
            with patch.object(wallet,'_read_table_uncached',wraps=wallet._read_table_uncached) as read:
                full.read(path,wallet._read_table_uncached);self.assertEqual(read.call_count,1)

    def test_write_failure_and_source_change_during_read(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);path=root/'input.csv';path.write_text('id\n0001\n');blocked=root/'blocked';blocked.touch()
            self.assertEqual(Cache(blocked,Path(wallet.__file__)).read(path,wallet._read_table_uncached).id.iloc[0],'0001')
            def change(source):
                source.write_text('id\n0002\n');return pd.DataFrame({'id':['0001']})
            with self.assertRaisesRegex(RuntimeError,'源文件发生变化'):
                Cache(root/'cache',Path(wallet.__file__)).read(path,change)


if __name__=='__main__':unittest.main()
