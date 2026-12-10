#!/usr/bin/env python3
"""One local execution path for both platforms and deployment environments."""
from __future__ import annotations

import argparse
from contextlib import contextmanager, ExitStack
from datetime import date, datetime
import csv
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

from prepare_staging import prepare, mapping_workbook
from agent_profiles import export_profiles

WORKSPACE = Path(__file__).resolve().parents[3]
OPERATIONS = WORKSPACE / "tools" / "daily-operations"
SYSTEM_FILES = OPERATIONS / "90-系统维护"


def code_version(platform: str) -> str:
    sources = sorted((WORKSPACE / "tools" / f"{platform}-daily-pipeline").glob("*.py"))
    sources += sorted(SYSTEM_FILES.glob("*.py"))
    if platform == "upw":
        sources.append(WORKSPACE / "tools/upw-daily-pipeline/config.json")
    digest = hashlib.sha256()
    for path in sources:
        digest.update(str(path.relative_to(WORKSPACE)).encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()


def output_hashes(output: Path) -> dict:
    return {file.name: hashlib.sha256(file.read_bytes()).hexdigest()
        for pattern in ("*_daily_metrics.csv", "*_monthly_targets.csv", "agent_profiles.json") for file in output.glob(pattern)}


def write_json_atomic(path: Path, value: dict) -> None:
    """Never leave a half-written success receipt after an interrupted process."""
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(value, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def data_summary(output: Path, platform: str) -> dict:
    """Dates describe the actual calculated file, never the run's calendar date."""
    field = "wallet" if platform == "upw" else "business"
    dates = []
    with (output / f"{field}_daily_metrics.csv").open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            dates.append(date.fromisoformat(row["date"]).isoformat())
    return {"data_through": max(dates) if dates else None, "row_count": len(dates)}


def upb_mapping_file(formal: Path) -> Path:
    folder = formal / "BD代理关系目标"
    # glob silently hides OS permission errors, incorrectly reporting "0 files".
    candidates = sorted(path for path in folder.iterdir()
        if path.suffix.lower() == ".xlsx" and path.is_file() and not path.name.startswith(("~$", ".")))
    if len(candidates) != 1:
        raise ValueError(f"{folder} 必须恰好有一份正式 BD 配置表，当前找到 {len(candidates)} 份；请勿使用 Excel 临时文件。")
    return candidates[0]


def validated_staging(platform: str) -> dict:
    staging = plan(platform, "staging", resolve_inputs=False)
    try:
        receipt = json.loads((staging["output"] / "last_success.json").read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        raise ValueError("测试环境尚无有效验收记录，请先运行测试程序。") from None
    if not isinstance(receipt, dict):
        raise ValueError("测试环境验收记录格式不正确，请重新运行测试程序。")
    if receipt.get("environment") != "staging" or receipt.get("mode") != "run" or receipt.get("status") != "verified":
        raise ValueError("测试环境尚无完整运行并验收通过的批次，请先运行测试程序。")
    if receipt.get("code_version") != code_version(platform):
        raise ValueError("计算/同步代码已变化，请重新运行测试程序后再发布。")
    hashes = output_hashes(staging["output"])
    profile_path = staging["output"] / "agent_profiles.json"
    try:
        profiles = json.loads(profile_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        raise ValueError("测试输出缺少有效代理名册，已阻止发布；请重新运行测试程序。") from None
    if not isinstance(profiles, list) or not profiles:
        raise ValueError("测试代理名册为空，已阻止发布；请检查原始关系表后重新运行测试程序。")
    field = "wallet" if platform == "upw" else "business"
    required = {f"{field}_daily_metrics.csv", f"{field}_monthly_targets.csv", "agent_profiles.json"}
    if not required.issubset(hashes) or hashes != receipt.get("outputs"):
        raise ValueError("测试输出在验收后发生变化，请重新运行测试程序。")
    formal = staging["formal"]
    mapping = mapping_workbook(formal / "total data") if platform == "upw" else upb_mapping_file(formal)
    if receipt.get("mapping_sha256") != hashlib.sha256(mapping.read_bytes()).hexdigest():
        raise ValueError("BD／代理关系配置与已验收批次不一致，请重新运行测试更新；仅重新核验不会读取新表。")
    return staging


def plan(platform: str, environment: str, workspace: Path = WORKSPACE, *, resolve_inputs: bool = True) -> dict:
    if platform not in {"upw", "upb"} or environment not in {"production", "staging"}:
        raise ValueError("必须明确指定 UPW/UPB 和 production/staging。")
    code = workspace / "tools" / f"{platform}-daily-pipeline"
    formal = (workspace / "tools/daily-operations/03-原始数据" / f"{platform.upper()}每日数据").resolve()
    production = formal / f"{platform}-daily-pipeline"
    staging = environment == "staging"
    inputs = code / "staging-inputs" if staging else formal
    output = code / "outputs/staging" if staging else production / "outputs/history"
    settings = code / "sync.staging.local.json" if staging else production / "sync.local.json"
    field = "wallet" if platform == "upw" else "business"
    host = "upay-bd-ranking-staging" if staging else "upay-bd-ranking"
    python = [sys.executable, "-u", "-W", "ignore:Workbook contains no default style:UserWarning:openpyxl.styles.stylesheet"]
    if platform == "upw":
        mapping = inputs / "代理关系及月份目标.xlsx" if staging else mapping_workbook(inputs / "total data")
        calculate = python + [str(code / "backfill_wallet_history.py"), "--input-dir", str(inputs / "total data"),
            "--mapping-workbook", str(mapping), "--config", str(code / "config.json"), "--output-dir", str(output)]
        sync = python + [str(code / "sync_wallet_dashboard.py"), "--csv", str(output / "wallet_daily_metrics.csv")]
    else:
        # Verify uses existing output. Promotion validates the original mapping separately.
        formal_mapping = upb_mapping_file(formal) if resolve_inputs else None
        mapping = inputs / "BD代理关系目标" / formal_mapping.name if formal_mapping else None
        cache = code / "cache/staging/fred_usd_hkd_daily.csv" if staging else production / "cache/fred_usd_hkd_daily.csv"
        calculate = python + [str(code / "build_business_history.py"), "--input-dir", str(inputs),
            "--config", str(mapping), "--output-dir", str(output), "--fx-cache", str(cache)] if mapping else None
        sync = python + [str(code / "sync_business_dashboard.py"), "--daily", str(output / "business_daily_metrics.csv")]
    sync += ["--targets", str(output / f"{field}_monthly_targets.csv"), "--settings", str(settings),
        "--expected-environment", environment, "--dashboard-url", f"https://{host}.karsol.workers.dev/api/dashboard?platform={field}&refresh=1"]
    return {"calculate": calculate, "sync": sync, "settings": settings, "output": output, "formal": formal, "mapping": mapping}


@contextmanager
def environment_lock(environment: str, operations: Path = OPERATIONS):
    # Both platforms write to the same Apps Script project. Serialize per
    # environment; flock is released by the OS even after a terminal crashes.
    with (operations / f".{environment}.lock").open("a") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError(f"{environment} 已有同步任务运行，请等该任务结束。") from None
        try:
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def execute(command: list[str], label: str, log) -> None:
    started = time.monotonic()
    message = f"\n{label}…"
    print(message, flush=True)
    log.write(message + "\n")
    with subprocess.Popen(command, cwd=WORKSPACE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as child:
        try:
            for line in child.stdout:
                print(line, end="", flush=True)
                log.write(line)
                log.flush()
            result = child.wait()
        except BaseException:
            child.terminate()
            child.wait()
            raise
    if result:
        raise RuntimeError(f"{label}未完成（退出码 {result}）。请按日志中的失败阶段处理。")
    message = f"{label}完成，用时 {time.monotonic() - started:.1f} 秒。"
    print(message, flush=True)
    log.write(message + "\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=("upw", "upb"))
    parser.add_argument("environment", choices=("staging", "production"))
    parser.add_argument("--mode", choices=("run", "verify", "calculate", "promote"), default="run")
    parser.add_argument("--upb-calculation", choices=("fast", "full"), default="fast", help="UPB：fast 日常缓存更新；full 历史完整重算。")
    parser.add_argument("--upw-calculation", choices=("fast", "full"), default="fast", help="UPW：fast 日常缓存更新；full 历史完整重算。")
    parser.add_argument("--dry-run", action="store_true", help="仅检查路径和计划，不计算、不访问网络、不上传。")
    args = parser.parse_args()
    if args.upw_calculation == "full" and (args.platform != "upw" or args.mode not in {"run", "calculate"}):
        parser.error("UPW 历史重算只适用于 UPW 的 run/calculate。")
    if args.upb_calculation == "full" and (args.platform != "upb" or args.mode not in {"run", "calculate"}):
        parser.error("历史重算只适用于 UPB 的 run/calculate。")
    if args.mode == "promote" and args.environment != "production":
        parser.error("发布测试结果只能选择 production。")
    if args.dry_run:
        try:
            execution = plan(args.platform, args.environment, resolve_inputs=args.mode in {"run", "calculate"})
            if args.platform == "upb" and execution["calculate"] is not None:
                execution["calculate"] += ["--calculation-mode", args.upb_calculation]
            if args.platform == "upw" and execution["calculate"] is not None:
                execution["calculate"] += ["--calculation-mode", args.upw_calculation]
            print(json.dumps(execution, ensure_ascii=False, indent=2, default=str))
            return 0
        except (OSError, ValueError) as error:
            print(f"计划检查未完成：{error}", file=sys.stderr)
            return 1
    os.umask(0o077)
    logs = OPERATIONS / "04-出错时再看" / "运行记录"
    logs.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    path = logs / f"{stamp}-{args.platform}-{args.environment}"
    summary = {"platform": args.platform, "environment": args.environment, "mode": args.mode,
        "started_at": datetime.now().astimezone().isoformat(), "status": "running", "code_version": code_version(args.platform),
        "calculation_mode": args.upb_calculation if args.platform == "upb" else args.upw_calculation}
    started = time.monotonic()
    try:
        with ExitStack() as stack:
            stack.enter_context(environment_lock(args.environment))
            if args.mode == "promote":
                stack.enter_context(environment_lock("staging"))
            log = stack.enter_context(path.with_suffix(".log").open("w", encoding="utf-8"))
            print(f"平台：{args.platform.upper()} | 环境：{args.environment} | 操作：{args.mode}\n日志：{path.with_suffix('.log')}", flush=True)
            execution = plan(args.platform, args.environment, resolve_inputs=args.mode in {"run", "calculate"})
            if args.platform == "upb" and execution["calculate"] is not None:
                execution["calculate"] += ["--calculation-mode", args.upb_calculation]
            if args.platform == "upw" and execution["calculate"] is not None:
                execution["calculate"] += ["--calculation-mode", args.upw_calculation]
            if args.mode != "calculate" and not execution["settings"].is_file():
                raise RuntimeError(f"缺少同步配置：{execution['settings']}")
            staged = validated_staging(args.platform) if args.mode == "promote" else None
            if args.mode in {"run", "calculate"}:
                if args.environment == "staging":
                    # Owner has authorized staging updates with real aggregate data.
                    print("[1/3] 更新测试输入副本…", flush=True)
                    prepare(args.platform, confirm_public_real_data=True)
                if args.mode == "run" and args.environment == "staging":
                    summary["mapping_sha256"] = hashlib.sha256(execution["mapping"].read_bytes()).hexdigest()
                execute(execution["calculate"], "[2/3] 计算数据", log)
                export_profiles(execution["mapping"], args.platform, execution["output"])
            if summary["code_version"] != code_version(args.platform):
                raise RuntimeError("运行期间代码发生变化，请重新运行测试程序。")
            if staged:
                # Keep the exact attempted data locally so verify-only can
                # recover an uncertain response without sending another POST.
                execution["output"].mkdir(parents=True, exist_ok=True)
                backup = execution["output"].parent / "published-backups" / stamp
                backup.mkdir(parents=True)
                for previous in execution["output"].iterdir():
                    if previous.is_file() and previous.suffix in {".csv", ".json"}:
                        shutil.copy2(previous, backup / previous.name)
                for source in staged["output"].iterdir():
                    if source.is_file() and source.suffix in {".csv", ".json"} and source.name not in {"last_success.json", "pending_sync.json"}:
                        shutil.copy2(source, execution["output"] / source.name)
            summary["outputs"] = output_hashes(execution["output"])
            summary.update(data_summary(execution["output"], args.platform))
            if args.mode != "calculate":
                if args.mode in {"run", "promote"}:
                    write_json_atomic(execution["output"] / "pending_sync.json", summary)
                command = execution["sync"] + (["--verify-only"] if args.mode == "verify" else [])
                execute(command, "[3/3] 核验云端和网站" if args.mode == "verify" else "[3/3] 同步并核验云端和网站", log)
            if summary["code_version"] != code_version(args.platform):
                raise RuntimeError("运行期间代码发生变化，验收记录未发布；请重新运行测试程序。")
            if summary["outputs"] != output_hashes(execution["output"]):
                raise RuntimeError("同步期间本地输出发生变化，不能将未核验文件标记为已验收；请重新运行测试程序。")
            summary["status"] = "calculated" if args.mode == "calculate" else "verified"
            summary["completed_at"] = datetime.now().astimezone().isoformat()
            if args.mode in {"run", "promote"}:
                write_json_atomic(execution["output"] / "last_success.json", summary)
                (execution["output"] / "pending_sync.json").unlink(missing_ok=True)
            elif args.mode == "verify":
                pending_path = execution["output"] / "pending_sync.json"
                if pending_path.is_file():
                    pending = json.loads(pending_path.read_text(encoding="utf-8"))
                    if (isinstance(pending, dict) and pending.get("environment") == args.environment and pending.get("code_version") == summary["code_version"]
                            and pending.get("outputs") == summary["outputs"] and pending.get("mode") in {"run", "promote"}):
                        pending.update(status="verified", recovered_at=summary["completed_at"],
                            completed_at=summary["completed_at"], data_through=summary["data_through"], row_count=summary["row_count"])
                        write_json_atomic(execution["output"] / "last_success.json", pending)
                        pending_path.unlink()
            print("完成：本地计算已完成，尚未上传。" if args.mode == "calculate" else "完成：云端和网站数据均已通过验收。", flush=True)
        return 0
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError, KeyboardInterrupt) as error:
        summary.update(status="failed", error=str(error) or "用户中断")
        print(f"未完成：{summary['error']}\n日志：{path.with_suffix('.log')}", file=sys.stderr)
        return 1
    finally:
        summary["duration_seconds"] = round(time.monotonic() - started, 1)
        write_json_atomic(path.with_suffix(".json"), summary)


if __name__ == "__main__":
    raise SystemExit(main())
