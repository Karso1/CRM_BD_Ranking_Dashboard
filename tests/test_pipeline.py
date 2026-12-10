import sys
import io
from contextlib import nullcontext
from pathlib import Path
import tempfile
import unittest
import json
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools/daily-operations/90-系统维护"))
import pipeline


class PipelineTests(unittest.TestCase):
    def test_shared_code_and_separate_data_for_both_platforms(self):
        with tempfile.TemporaryDirectory() as temporary:
            workspace = Path(temporary)
            mapping = workspace / "tools/daily-operations/03-原始数据/UPB每日数据/BD代理关系目标"
            mapping.mkdir(parents=True)
            (mapping / "fixture.xlsx").touch()
            for platform in ("upw", "upb"):
                production = pipeline.plan(platform, "production", workspace)
                staging = pipeline.plan(platform, "staging", workspace)
                for phase in ("calculate", "sync"):
                    # Python executable, warnings, and code file must be identical.
                    self.assertEqual(production[phase][:5], staging[phase][:5])
                    self.assertIn(str(workspace / "tools"), production[phase][4])
                self.assertNotEqual(production["settings"], staging["settings"])
                self.assertNotEqual(production["output"], staging["output"])
                self.assertIn("--expected-environment", production["sync"])
                self.assertIn("production", production["sync"])
                self.assertIn("staging", staging["sync"])
                self.assertIn("ranking-staging", staging["sync"][-1])
                if platform == "upw":
                    for execution in (staging, production):
                        command = execution["calculate"]
                        self.assertEqual(command[command.index("--config") + 1], str(workspace / "tools/upw-daily-pipeline/config.json"))

    def test_recovery_plan_does_not_require_raw_mapping(self):
        with tempfile.TemporaryDirectory() as temporary:
            workspace = Path(temporary)
            with patch.object(pipeline, "upb_mapping_file", side_effect=PermissionError("raw data unavailable")) as mapping:
                execution = pipeline.plan("upb", "production", workspace, resolve_inputs=False)
                self.assertIsNone(execution["calculate"])
                self.assertIn("--daily", execution["sync"])
                mapping.assert_not_called()
                with self.assertRaises(PermissionError):
                    pipeline.plan("upb", "staging", workspace)

    def test_corrupt_or_missing_receipt_gives_recovery_instruction(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            with patch.object(pipeline, "plan", return_value={"output": output}):
                for value in (None, "{", "[]"):
                    if value is not None:
                        (output / "last_success.json").write_text(value)
                    with self.assertRaisesRegex(ValueError, "测试程序"):
                        pipeline.validated_staging("upb")

    def run_fixture(self, directory, mode="run", fail_sync=False, change_during_sync=False):
        output = directory / "output"
        output.mkdir(exist_ok=True)
        (output / "business_daily_metrics.csv").write_text("date,bd,consumption\n2026-11-08,UPay,10\n2026-11-09,UPay,20\n")
        (output / "business_monthly_targets.csv").write_text("month,bd,target\n2026-11,UPay,100\n")
        (output / "agent_profiles.json").write_text('[{"name":"Example"}]')
        settings = directory / "settings.json"
        settings.write_text("{}")
        (directory / "mapping.xlsx").write_text("fixture mapping")
        execution = {"output": output, "settings": settings, "mapping": directory / "mapping.xlsx",
            "calculate": ["calculate"], "sync": ["sync"]}
        def execute(command, _label, _log):
            if command[0] == "sync":
                if fail_sync:
                    raise RuntimeError("simulated uncertain upload")
                if change_during_sync:
                    (output / "business_daily_metrics.csv").write_text("date,bd,consumption\n2026-11-09,UPay,999\n")
        with patch.object(pipeline, "OPERATIONS", directory), patch.object(pipeline, "plan", return_value=execution), \
                patch.object(pipeline, "environment_lock", return_value=nullcontext()), \
                patch.object(pipeline, "code_version", return_value="fixture-code"), \
                patch.object(pipeline, "prepare"), patch.object(pipeline, "export_profiles"), \
                patch.object(pipeline, "execute", side_effect=execute), \
                patch.object(sys, "argv", ["pipeline", "upb", "staging", "--mode", mode]), \
                patch("sys.stdout", new_callable=io.StringIO), patch("sys.stderr", new_callable=io.StringIO):
            result = pipeline.main()
        return result, output

    def test_success_receipt_has_actual_data_date_and_no_pending_marker(self):
        with tempfile.TemporaryDirectory() as temporary:
            result, output = self.run_fixture(Path(temporary))
            self.assertEqual(result, 0)
            receipt = json.loads((output / "last_success.json").read_text())
            self.assertEqual(receipt["data_through"], "2026-11-09")
            self.assertEqual(receipt["row_count"], 2)
            self.assertIn("completed_at", receipt)
            self.assertFalse((output / "pending_sync.json").exists())

    def test_uncertain_upload_retains_pending_then_verify_recovers_it(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            result, output = self.run_fixture(directory, fail_sync=True)
            self.assertEqual(result, 1)
            self.assertTrue((output / "pending_sync.json").exists())
            self.assertFalse((output / "last_success.json").exists())
            result, output = self.run_fixture(directory, mode="verify")
            self.assertEqual(result, 0)
            receipt = json.loads((output / "last_success.json").read_text())
            self.assertEqual(receipt["mode"], "run")
            self.assertEqual(receipt["status"], "verified")
            self.assertIn("recovered_at", receipt)
            self.assertFalse((output / "pending_sync.json").exists())

    def test_output_changed_during_sync_cannot_be_certified(self):
        with tempfile.TemporaryDirectory() as temporary:
            result, output = self.run_fixture(Path(temporary), change_during_sync=True)
            self.assertEqual(result, 1)
            self.assertFalse((output / "last_success.json").exists())
            pending = json.loads((output / "pending_sync.json").read_text())
            self.assertNotEqual(pending["outputs"], pipeline.output_hashes(output))

    def test_calculation_mode_is_forwarded_to_upb_builder(self):
        for platform,choice in [('upb','fast'),('upb','full'),('upw','fast'),('upw','full')]:
            with tempfile.TemporaryDirectory() as temporary:
                directory=Path(temporary)
                output=directory/'output'; output.mkdir()
                settings=directory/'settings.json'; settings.write_text('{}')
                execution={'output':output,'settings':settings,'mapping':directory/'mapping.xlsx','calculate':['calculate'],'sync':['sync']}
                with patch.object(pipeline,'OPERATIONS',directory), patch.object(pipeline,'plan',return_value=execution), patch.object(pipeline,'environment_lock',return_value=nullcontext()), patch.object(pipeline,'prepare'), patch.object(pipeline,'export_profiles'), patch.object(pipeline,'data_summary',return_value={'data_through':'2026-11-10','row_count':1}), patch.object(pipeline,'execute') as execute, patch.object(sys,'argv',['pipeline',platform,'staging','--mode','calculate',f'--{platform}-calculation',choice]), patch('sys.stdout',new_callable=io.StringIO):
                    self.assertEqual(pipeline.main(),0)
                    self.assertEqual(execute.call_args.args[0],['calculate','--calculation-mode',choice])

    def test_lock_serializes_platforms_and_releases_after_failure(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            with self.assertRaisesRegex(RuntimeError, "simulated"):
                with pipeline.environment_lock("staging", directory):
                    with self.assertRaisesRegex(RuntimeError, "已有同步任务"):
                        with pipeline.environment_lock("staging", directory):
                            self.fail("second writer acquired the same environment")
                    with pipeline.environment_lock("production", directory):
                        pass
                    raise RuntimeError("simulated")
            with pipeline.environment_lock("staging", directory):
                pass

    def test_invalid_environment_is_rejected(self):
        with self.assertRaises(ValueError):
            pipeline.plan("upb", "prodution")

    def test_promotion_rejects_changed_code_or_changed_results(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            for name in ("business_daily_metrics.csv", "business_monthly_targets.csv"):
                (output / name).write_text("fixture")
            (output / "agent_profiles.json").write_text(json.dumps([{"name":"fixture","owner":"UPay","type":"代理商","email":"","cooperationStart":""}]))
            mapping = output / "fixture.xlsx"
            mapping.write_text("fixture mapping")
            receipt = {"environment": "staging", "mode": "run", "status": "verified", "code_version": "tested",
                "outputs": pipeline.output_hashes(output), "mapping_sha256": pipeline.hashlib.sha256(mapping.read_bytes()).hexdigest()}
            (output / "last_success.json").write_text(json.dumps(receipt))
            with patch.object(pipeline, "plan", return_value={"output": output, "formal": output}), patch.object(pipeline, "code_version", return_value="tested"), patch.object(pipeline, "upb_mapping_file", return_value=mapping):
                self.assertEqual(pipeline.validated_staging("upb")["output"], output)
                mapping.write_text("updated mapping")
                with self.assertRaisesRegex(ValueError, "配置与已验收批次不一致"):
                    pipeline.validated_staging("upb")
                (output / "business_daily_metrics.csv").write_text("changed")
                with self.assertRaisesRegex(ValueError, "输出在验收后发生变化"):
                    pipeline.validated_staging("upb")
            with patch.object(pipeline, "plan", return_value={"output": output}), patch.object(pipeline, "code_version", return_value="changed"):
                with self.assertRaisesRegex(ValueError, "代码已变化"):
                    pipeline.validated_staging("upb")

    def test_promotion_rejects_missing_or_empty_agent_roster(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            for name in ("business_daily_metrics.csv", "business_monthly_targets.csv"):
                (output / name).write_text("fixture")
            receipt = {"environment": "staging", "mode": "run", "status": "verified", "code_version": "tested",
                "outputs": pipeline.output_hashes(output)}
            (output / "last_success.json").write_text(json.dumps(receipt))
            with patch.object(pipeline, "plan", return_value={"output": output}), patch.object(pipeline, "code_version", return_value="tested"):
                with self.assertRaisesRegex(ValueError, "缺少有效代理名册"):
                    pipeline.validated_staging("upw")
                (output / "agent_profiles.json").write_text("[]")
                receipt["outputs"] = pipeline.output_hashes(output)
                (output / "last_success.json").write_text(json.dumps(receipt))
                with self.assertRaisesRegex(ValueError, "代理名册为空"):
                    pipeline.validated_staging("upw")


if __name__ == "__main__":
    unittest.main()
