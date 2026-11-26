import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('operations_console', ROOT / 'tools/operations-console/console.py')
console = importlib.util.module_from_spec(spec)
spec.loader.exec_module(console)


class OperationsConsoleTests(unittest.TestCase):
    def test_failed_import_does_not_update_staging(self):
        with patch.object(console, 'latest_manifest', return_value=Path('/fixture.json')), patch.object(console, 'already_tested_manifest', return_value=False), patch.object(console, 'run', side_effect=RuntimeError('import failed')) as run:
            with self.assertRaisesRegex(RuntimeError, 'import failed'):
                console.update_upw()
            self.assertEqual(run.call_count, 1)
            self.assertIn('--install', run.call_args.args[0])

    def test_successful_import_is_followed_only_by_staging(self):
        with patch.object(console, 'latest_manifest', return_value=Path('/fixture.json')), patch.object(console, 'already_tested_manifest', return_value=False), patch.object(console, 'run') as run:
            console.update_upw()
            self.assertEqual(run.call_count, 2)
            self.assertEqual(run.call_args.args[0][-2:], ['upw', 'staging'])

    def test_skip_requires_matching_installed_bytes_and_older_export(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            data = root / 'total data'
            data.mkdir()
            card, tx, manifest = root / 'card.csv', root / 'tx.csv', root / 'plan.json'
            card.write_bytes(b'card'); tx.write_bytes(b'tx')
            installed_tx = data / '三方金融卡-交易记录-2026-11-10-part01.csv'
            (data / '金融卡三方 - 用户卡片最新.csv').write_bytes(b'card')
            installed_tx.write_bytes(b'tx')
            manifest.write_text(json.dumps({'as_of':'2026-11-10', 'cards':{'path':str(card)}, 'transactions':[{'date':'2026-11-10','segments':[{'path':str(tx)}]}]}))
            receipt = dict(state='verified', date='2026-11-10', completed='2099-01-01T00:00:00+00:00')
            with patch.object(console, 'read_receipt', return_value=receipt), patch.object(console.pipeline, 'plan', return_value={'formal':root}):
                self.assertTrue(console.already_tested_manifest(manifest))
                installed_tx.write_bytes(b'changed')
                self.assertFalse(console.already_tested_manifest(manifest))
                installed_tx.write_bytes(b'tx')
                receipt['completed'] = '2000-01-01T00:00:00+00:00'
                self.assertFalse(console.already_tested_manifest(manifest))

    def test_old_installed_manifest_does_not_reimport_or_upload(self):
        with patch.object(console, 'latest_manifest', return_value=Path('/fixture.json')), patch.object(console, 'already_tested_manifest', return_value=True), patch.object(console, 'read_receipt', return_value={'state':'verified'}), patch.object(console, 'run') as run:
            console.update_upw()
            run.assert_not_called()

    def test_old_import_with_changed_code_retests_without_reimport(self):
        with patch.object(console, 'latest_manifest', return_value=Path('/fixture.json')), patch.object(console, 'already_tested_manifest', return_value=True), patch.object(console, 'read_receipt', return_value={'state':'outdated'}), patch.object(console, 'run') as run:
            console.update_upw()
            run.assert_called_once()
            self.assertEqual(run.call_args.args[0][-2:], ['upw','staging'])
            self.assertNotIn('--install',run.call_args.args[0])

    def test_full_history_menu_explicitly_bypasses_read_cache_on_staging(self):
        with patch.object(console, 'run') as run:
            console.perform('12')
            self.assertEqual(run.call_args.args[0][-4:], ['upb','staging','--upb-calculation','full'])

    def test_wallet_full_history_menu_does_not_import_or_touch_business(self):
        with patch.object(console,'run') as run, patch.object(console,'update_upw') as importer:
            console.perform('13')
            self.assertEqual(run.call_args.args[0][-4:],['upw','staging','--upw-calculation','full'])
            importer.assert_not_called()

    def test_invalid_promotion_explains_how_to_retest_before_any_upload(self):
        with patch.object(console.pipeline, 'validated_staging', side_effect=ValueError('代码已变化')), patch.object(console, 'run') as run:
            with self.assertRaisesRegex(ValueError, '先选 3'):
                console.perform('5')
            run.assert_not_called()

    def test_daily_menu_follows_download_test_then_publish_order(self):
        with patch.object(console, 'run') as run, patch.object(console, 'update_upw') as upw, patch.object(console.pipeline, 'validated_staging'):
            console.perform('1')
            self.assertEqual(run.call_args.args[0][0], '/bin/zsh')
            self.assertIn('下载', run.call_args.args[0][1])
            console.perform('2')
            upw.assert_called_once()
            for choice, expected in [('3', ['upb','staging','--mode','run']), ('4', ['upw','production','--mode','promote']), ('5', ['upb','production','--mode','promote'])]:
                console.perform(choice)
                self.assertEqual(run.call_args.args[0][-4:], expected)

    def test_status_rejects_changed_output_even_with_latest_receipt_date(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            (output / 'last_success.json').write_text(json.dumps(dict(platform='upw', environment='staging', status='verified', mode='run', outputs={'old': 'hash'})))
            with patch.object(console.pipeline, 'plan', return_value={'output': output}):
                result = console.read_receipt('upw', 'staging')
            self.assertEqual(result['state'], 'unknown')
            self.assertIn('输出发生变化', result['note'])

    def test_permission_failure_is_unknown_not_no_data(self):
        with patch.object(console.pipeline, 'plan', side_effect=PermissionError('desktop denied')):
            result = console.read_receipt('upb', 'production')
            self.assertEqual(result['state'], 'unknown')
            self.assertEqual(result['note'], 'desktop denied')

    def test_report_escapes_errors_as_text(self):
        data = {p: {e: dict(date='<script>bad</script>', note='<img onerror=bad>') for e in ('staging', 'production')} for p in ('upb', 'upw')}
        report = console.report_page(data)
        self.assertNotIn('<script>', report)
        self.assertIn('&lt;script&gt;', report)

    def test_desktop_install_preserves_unmanaged_files(self):
        with tempfile.TemporaryDirectory() as temp:
            desktop = Path(temp) / 'desktop'
            desktop.mkdir()
            original = desktop / '原始业务表.xlsx'
            original.write_bytes(b'keep')
            data = {p: {e: dict(date='unknown', note='fixture') for e in ('staging', 'production')} for p in ('upb', 'upw')}
            with patch.object(console, 'snapshot', return_value=data):
                console.install_desktop(desktop)
            self.assertEqual(original.read_bytes(), b'keep')
            self.assertTrue((desktop / '00-打开操作中心.command').stat().st_mode & 0o100)


if __name__ == '__main__':
    unittest.main()
