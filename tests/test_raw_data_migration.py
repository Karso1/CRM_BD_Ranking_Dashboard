import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('raw_migration',ROOT/'tools/operations-console/migrate_raw_data.py')
migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)


class RawMigrationTests(unittest.TestCase):
    def fixture(self,root):
        repo=root/'repo';desktop=root/'Desktop'
        links=repo/'tools/daily-operations/03-原始数据';links.mkdir(parents=True)
        destination=desktop/'UPay每日数据操作台/02-原始数据';destination.mkdir(parents=True)
        for p in ('UPB','UPW'):
            source=desktop/'upay'/f'{p}每日数据';source.mkdir(parents=True)
            (source/'业务.xlsx').write_bytes(b'original excel bytes')
            (source/f'{p.lower()}-daily-pipeline').mkdir()
            (source/f'{p.lower()}-daily-pipeline/sync.local.json').write_text(json.dumps({'input':str(source/'业务.xlsx'),'private':'unchanged'}))
            (destination/source.name).symlink_to(source,target_is_directory=True)
            (links/source.name).symlink_to(source,target_is_directory=True)
        state=repo/'tools/upb-download/.local';state.mkdir(parents=True)
        (state/'2026-11-10.json').write_text(json.dumps({'files':{'a':{'path':str(desktop/'upay/UPB每日数据/业务.xlsx'),'sha256':'unchanged'}}}))
        return repo,desktop,destination,links

    def test_real_folders_replace_shortcuts_and_active_paths_are_remapped(self):
        with tempfile.TemporaryDirectory() as temp:
            repo,desktop,destination,links=self.fixture(Path(temp))
            old_stamp=(desktop/'upay/UPB每日数据/业务.xlsx').stat().st_mtime_ns
            result=migration.migrate(repo,desktop)
            self.assertEqual(result['status'],'verified')
            for p in ('UPB','UPW'):
                target=destination/f'{p}每日数据'
                self.assertTrue(target.is_dir());self.assertFalse(target.is_symlink())
                self.assertFalse((desktop/'upay'/target.name).exists())
                self.assertEqual((target/'业务.xlsx').read_bytes(),b'original excel bytes')
                self.assertEqual((links/target.name).resolve(),target.resolve())
                config=json.loads((target/f'{p.lower()}-daily-pipeline/sync.local.json').read_text())
                self.assertEqual(config['private'],'unchanged');self.assertEqual(config['input'],str(target/'业务.xlsx'))
            self.assertEqual((destination/'UPB每日数据/业务.xlsx').stat().st_mtime_ns,old_stamp)
            record=json.loads((repo/'tools/upb-download/.local/2026-11-10.json').read_text())
            self.assertEqual(record['files']['a']['sha256'],'unchanged')
            self.assertEqual(record['files']['a']['path'],str(destination/'UPB每日数据/业务.xlsx'))

    def test_post_move_verification_failure_rolls_back_data_links_and_records(self):
        with tempfile.TemporaryDirectory() as temp:
            repo,desktop,destination,links=self.fixture(Path(temp))
            record=repo/'tools/upb-download/.local/2026-11-10.json';original=record.read_bytes()
            inventory=migration.inventory
            def fail_after_move(root):
                if root.parent==destination:raise RuntimeError('simulated verification failure')
                return inventory(root)
            with patch.object(migration,'inventory',side_effect=fail_after_move):
                with self.assertRaisesRegex(RuntimeError,'simulated'):
                    migration.migrate(repo,desktop)
            self.assertEqual(record.read_bytes(),original)
            for p in ('UPB','UPW'):
                old=desktop/'upay'/f'{p}每日数据'
                self.assertTrue(old.is_dir());self.assertFalse(old.is_symlink())
                self.assertEqual((destination/old.name).resolve(),old.resolve())
                self.assertEqual((links/old.name).resolve(),old.resolve())
                self.assertIn(str(old),json.loads((old/f'{p.lower()}-daily-pipeline/sync.local.json').read_text())['input'])

    def test_refuses_existing_real_destination_instead_of_merging(self):
        with tempfile.TemporaryDirectory() as temp:
            repo,desktop,destination,_=self.fixture(Path(temp))
            target=destination/'UPB每日数据';target.unlink();target.mkdir()
            (target/'keep.txt').write_text('keep')
            with self.assertRaisesRegex(ValueError,'目标必须'):
                migration.migrate(repo,desktop)
            self.assertEqual((target/'keep.txt').read_text(),'keep')
            self.assertTrue((desktop/'upay/UPB每日数据').exists())


if __name__=='__main__':unittest.main()
