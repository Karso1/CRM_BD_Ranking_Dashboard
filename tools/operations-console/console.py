#!/usr/bin/env python3
"""Local operations menu. No server, credentials or background uploads."""
from __future__ import annotations
import argparse
from datetime import datetime
import html
import hashlib
import json
from pathlib import Path
import shlex
import subprocess
import sys
import shutil

ROOT = Path(__file__).resolve().parents[2]
SYSTEM = ROOT / 'tools/daily-operations/90-系统维护'
sys.path.insert(0, str(SYSTEM))
import pipeline
sys.path.insert(0, str(ROOT / "tools/upw-daily-pipeline"))
import wallet_data_layout as wallet_layout

DESKTOP = Path.home() / 'Desktop/UPay每日数据操作台'
REPORT = ROOT / 'outputs/operations/status.html'


def read_receipt(platform: str, environment: str) -> dict:
    """A date alone is never sufficient proof of a verified publish."""
    try:
        output = pipeline.plan(platform, environment, resolve_inputs=False)['output']
        receipt = json.loads((output / 'last_success.json').read_text(encoding='utf-8'))
        if not isinstance(receipt, dict) or receipt.get('platform') != platform or receipt.get('environment') != environment:
            raise ValueError('验收记录平台或环境不匹配')
        if receipt.get('status') != 'verified' or receipt.get('mode') not in {'run', 'promote'}:
            raise ValueError('没有已验收的发布记录')
        actual = pipeline.output_hashes(output)
        field = 'wallet' if platform == 'upw' else 'business'
        if not {f'{field}_daily_metrics.csv', f'{field}_monthly_targets.csv', 'agent_profiles.json'}.issubset(actual) or actual != receipt.get('outputs'):
            raise ValueError('验收后输出发生变化，请重新测试')
        summary = pipeline.data_summary(output, platform)
        current = receipt.get('code_version') == pipeline.code_version(platform)
        return dict(state='verified' if current else 'outdated', date=summary['data_through'] or '无日期',
                    note='已通过程序验收' if current else '历史验收记录；代码已更新，需要重新测试',
                    completed=receipt.get('completed_at', receipt.get('started_at', '')))
    except FileNotFoundError:
        return dict(state='unknown', date='暂无记录', note='请先完成该环境更新')
    except (OSError, ValueError, KeyError, TypeError) as error:
        return dict(state='unknown', date='待检查', note=str(error))


def snapshot() -> dict:
    return {p: {e: read_receipt(p, e) for e in ('staging', 'production')} for p in ('upb', 'upw')}


def report_page(data: dict) -> str:
    cards = ''
    for platform, title, timezone in [('upb', 'UP Business', 'UTC+0'), ('upw', 'UPay Wallet', 'UTC+8')]:
        rows = ''
        for environment, label in [('staging', '测试已验收'), ('production', '正式已发布')]:
            item = data[platform][environment]
            rows += f'<div class="status"><span>{label}</span><strong>{html.escape(item["date"])}</strong><small>{html.escape(item["note"])}</small></div>'
        cards += f'<article><div class="eyebrow">{platform.upper()} · {timezone}</div><h2>{title}</h2>{rows}</article>'
    return '''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UPay 每日操作中心</title>
<style>:root{color-scheme:light dark;--bg:#f3f7f6;--panel:#fff;--ink:#173b36;--muted:#647d78;--line:#dce8e4;--accent:#008c6a}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}main{max-width:1100px;margin:60px auto;padding:0 28px}header{display:flex;align-items:center;justify-content:space-between;gap:24px}h1{font-size:34px;letter-spacing:-1px;margin:6px 0}h2{font-size:23px;margin:10px 0 28px}.eyebrow{font-size:12px;letter-spacing:2px;color:var(--accent);font-weight:700}p,small{color:var(--muted)}a{color:var(--accent);text-decoration:none;font-weight:600}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:32px 0}article,section{background:var(--panel);border:1px solid var(--line);border-radius:20px;padding:28px}.status{display:grid;grid-template-columns:1fr auto;border-top:1px solid var(--line);padding:18px 0 8px}.status small{grid-column:1/-1}.flow{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}.number{color:var(--accent);font-size:25px;font-weight:700}.flow b{display:block;margin-top:8px}.flow p{font-size:13px;margin-bottom:0}.note{padding:20px 0;font-size:13px}nav{display:flex;gap:18px;flex-wrap:wrap}footer{color:var(--muted);font-size:12px;padding:28px 0}@media(prefers-color-scheme:dark){:root{--bg:#071615;--panel:#0d2421;--ink:#e1f2ed;--muted:#91aca5;--line:#23423b;--accent:#55d7ad}}@media(max-width:700px){header{display:block}.grid{grid-template-columns:1fr}.flow{grid-template-columns:1fr 1fr}main{margin:30px auto}}</style>
<main><header><div><div class="eyebrow">UPAY OPERATIONS</div><h1>每日操作中心</h1><p>准备数据 → 更新测试 → 核对结果 → 发布正式</p></div><nav><a href="https://staging.upaydashboard.com/">打开测试站 ↗</a><a href="https://upaydashboard.com/">打开正式站 ↗</a></nav></header><div class="grid">''' + cards + '''</div><section><div class="flow"><div><div class="number">01</div><b>准备原始数据</b><p>UPB 运行自动下载；UPW 在原有 Chrome 用助手导出。</p></div><div><div class="number">02</div><b>运行测试更新</b><p>操作中心按顺序：1 下载 UPB，2 导入并快速测试 UPW，3 测试 UPB。</p></div><div><div class="number">03</div><b>核对测试网站</b><p>检查截止日、金额、卡数与归属，程序验收不能代替业务复核。</p></div><div><div class="number">04</div><b>发布正式数据</b><p>核对测试站后依次选 4 发布 UPW、5 发布 UPB，然后核对正式站。</p></div></div></section><p class="note">本页是本机验收记录快照，不能证明网站当前在线状态。打开操作中心选择“查看状态”可重新生成。原始数据统一存放在操作台「02-原始数据」。</p><footer>生成于 ''' + html.escape(datetime.now().astimezone().isoformat(timespec='seconds')) + '</footer></main></html>'


def write_report() -> Path:
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(report_page(snapshot()), encoding='utf-8')
    REPORT.chmod(0o600)
    return REPORT


def run(command: list[str]) -> None:
    result = subprocess.run(command, cwd=ROOT)
    if result.returncode:
        raise RuntimeError(f'上一步未完成（退出码 {result.returncode}），后续步骤已停止。')


def latest_manifest(folder: Path) -> Path:
    files = [p for p in folder.glob('upw-export-*.json') if p.is_file()]
    if not files:
        raise ValueError('还没有 UPW 导出清单，请先在原有 Chrome 使用助手导出。')
    return max(files, key=lambda p: (p.stat().st_mtime_ns, p.name))


def already_tested_manifest(manifest: Path) -> bool:
    """Skip only an older verified batch whose installed CSV bytes still match.

    This is not an assertion that the entire historical relationship baseline
    is complete. A later export or changed file must go through the importer.
    """
    receipt = read_receipt('upw', 'staging')
    if receipt['state'] not in {'verified', 'outdated'}:
        return False
    try:
        plan = json.loads(manifest.read_text(encoding='utf-8'))
        completed = datetime.fromisoformat(receipt['completed']).timestamp()
        if manifest.stat().st_mtime > completed or plan['as_of'] > receipt['date']:
            return False
        data = pipeline.plan('upw', 'staging', resolve_inputs=False)['formal'] / 'total data'
        pairs = [(Path(plan['cards']['path']), wallet_layout.new_cards(data))]
        entries = plan['transactions']
        if not entries or len({entry['date'] for entry in entries}) != len(entries):
            return False
        for entry in entries:
            if entry['date'] > receipt['date'] or not entry['segments']:
                return False
            for i, part in enumerate(entry['segments'], 1):
                pairs.append((Path(part['path']), wallet_layout.transaction_destination(data, entry['date'], i)))
        return all(hashlib.sha256(a.read_bytes()).digest() == hashlib.sha256(b.read_bytes()).digest() for a, b in pairs)
    except (OSError, ValueError, KeyError, TypeError):
        return False


def update_upw() -> None:
    manifest = latest_manifest(Path.home() / 'Downloads/UPW')
    print(f'本次导出清单：{manifest}', flush=True)
    if already_tested_manifest(manifest):
        if read_receipt('upw', 'staging')['state'] == 'outdated':
            print('原始文件已导入；计算代码已变化，跳过重复导入并重新更新测试。', flush=True)
            run([sys.executable, '-u', str(SYSTEM / 'pipeline.py'), 'upw', 'staging'])
            return
        print('这份旧清单对应的卡片和交易文件已安装，且已有较新的测试验收记录；无需重复导入。')
        print('需要重算测试请选 11；需要新一天数据，请先在 Chrome 导出新清单。')
        return
    # The importer owns validation, backups, locks and installation. Never infer
    # an import from a filename or automatically mark a date as covered here.
    try:
        run([sys.executable, str(ROOT / 'tools/upw-download/import_exports.py'), str(manifest), '--install'])
    except RuntimeError as error:
        raise RuntimeError(f'UPW 导入未完成，尚未开始更新测试。步骤 1 只下载 UPB，不能修复 UPW 校验问题。{error}') from error
    run([sys.executable, '-u', str(SYSTEM / 'pipeline.py'), 'upw', 'staging'])


def perform(choice: str) -> None:
    if choice == '1':
        run(['/bin/zsh', str(ROOT / 'tools/daily-operations/01-测试更新/UPB-下载昨日数据.command')])
    elif choice == '2':
        update_upw()
    elif choice in {'3', '4', '5', '7', '8'}:
        platform, environment, mode = {
            '3': ('upb', 'staging', 'run'), '4': ('upw', 'production', 'promote'),
            '5': ('upb', 'production', 'promote'), '7': ('upw', 'staging', 'verify'),
            '8': ('upb', 'staging', 'verify')}[choice]
        if mode == 'promote':
            try:
                pipeline.validated_staging(platform)
            except (OSError, ValueError) as error:
                next_choice = '3' if platform == 'upb' else '11'
                raise ValueError(f'{error} 请先选 {next_choice} 重新更新测试，核对测试网站后再发布正式。') from error
        run([sys.executable, '-u', str(SYSTEM / 'pipeline.py'), platform, environment, '--mode', mode])
    elif choice == '6':
        run(['open', str(write_report())])
    elif choice in {'9', '10'}:
        run(['open', 'https://staging.upaydashboard.com/' if choice == '9' else 'https://upaydashboard.com/'])
    elif choice == '13':
        run([sys.executable, '-u', str(SYSTEM / 'pipeline.py'), 'upw', 'staging', '--upw-calculation', 'full'])
    elif choice == '12':
        run([sys.executable, '-u', str(SYSTEM / 'pipeline.py'), 'upb', 'staging', '--upb-calculation', 'full'])
    elif choice == '11':
        run([sys.executable, '-u', str(SYSTEM / 'pipeline.py'), 'upw', 'staging'])
    else:
        raise ValueError('请输入菜单中的数字。')


def menu() -> None:
    while True:
        print('\n' + '━' * 48 + '\n  UPay 每日操作中心 · 顺序版\n' + '━' * 48)
        for p, environments in snapshot().items():
            print(f'  {p.upper()}  测试：{environments["staging"]["date"]}  正式：{environments["production"]["date"]}')
            if environments['staging']['state'] != 'verified':
                print('       ' + environments['staging']['note'])
        print('''
  开始前：先在原有 Chrome 用助手导出 UPW 数据
  按 1 → 2 → 3 顺序，每步完成后再继续
   1  UPB：自动下载 / 补齐日期
   2  UPW：导入最新下载 → 日常快速更新测试（失败即停止）
   3  UPB：日常快速更新测试（复用未变化 Excel）
  —— 现在核对测试网站，确认无误后继续 4 → 5 ——
   4  UPW：发布已验收结果到正式
   5  UPB：发布已验收结果到正式
  查看与恢复
   6  查看图形状态页           9  打开测试站
   7  UPW 测试仅重新核验      10  打开正式站
   8  UPB 测试仅重新核验      11  UPW 已导入：日常快速更新测试
  12  UPB 历史完整重算 → 更新测试（定期使用）
  13  UPW 历史完整重算 → 更新测试（定期使用）
   0  退出
''')
        choice = input('请选择：').strip()
        if choice == '0':
            return
        try:
            perform(choice)
        except (OSError, ValueError, RuntimeError) as error:
            print(f'\n未完成：{error}\n请按上方原因处理。代码变化需重新测试；只有同步响应超时才先“仅重新核验”。')
        input('\n按 Enter 返回操作中心…')


def install_desktop(destination: Path) -> None:
    """Install only managed entries; preserve all original data and shortcuts."""
    destination.mkdir(parents=True, exist_ok=True)
    contents = {
        '00-打开操作中心.command': '#!/bin/zsh\nset -u\n' + f'python3 -u {shlex.quote(str(Path(__file__).resolve()))}\n' + 'result=$?\nif (( result != 0 )); then read -r "?程序未完成，按 Enter 关闭…"; fi\nexit $result\n',
        '00-先看这里.txt': 'UPay 每日操作台\n\n双击「00-打开操作中心.command」开始。\n\n开始前先在原有 Chrome 用导出助手下载 UPW。\n然后按 1 → 2 → 3 顺序：\n1. 下载 UPB 数据\n2. 自动导入 UPW 并快速更新测试\n3. 日常快速更新 UPB 测试（复用未变化 Excel）\n若已经导入成功，选 11 快速更新测试。\n核对测试网站日期、金额、卡数、归属后继续：\n4. 发布 UPW 正式数据\n5. 发布 UPB 正式数据\n选 6 查看图形状态页；7/8 仅重新核验测试，不重复上传。\n定期选 12：UPB 历史完整重算并更新测试，核对后再选 5 发布。\n定期选 13：UPW 历史完整重算并更新测试，核对后再选 4 发布。\n\n原有 01–07 文件夹入口继续有效。02-原始数据内的 UPB、UPW 是实际文件夹，原 upay 位置已迁移。\n07-API客户更新只更新测试站，正式站没有这个模块。\n\n程序报错后先停止，保留提示；不要直接运行正式发布。\nUPW total data 已按交易月份、卡片、代理关系、关系与目标分类，新导入自动归档。\n更新数据无需推送 GitHub 或部署网站代码。\n',
    }
    backup = ROOT / 'outputs/operations/desktop-backups' / datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    for name, content in contents.items():
        target = destination / name
        if target.is_symlink():
            raise ValueError(f'入口是符号链接，未覆盖：{target}')
        if target.exists():
            backup.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, backup / name)
        target.write_text(content, encoding='utf-8')
        target.chmod(0o700 if name.endswith('.command') else 0o600)
    guide = destination / '00-操作流程.html'
    if guide.is_symlink():
        raise ValueError('操作流程页是符号链接，未覆盖。')
    if guide.exists():
        backup.mkdir(parents=True, exist_ok=True)
        shutil.copy2(guide, backup / guide.name)
    guide.write_text(report_page(snapshot()), encoding='utf-8')
    guide.chmod(0o600)
    print(f'已安装操作中心：{destination}\n旧入口备份：{backup}')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--status', action='store_true')
    parser.add_argument('--report', action='store_true')
    parser.add_argument('--install-desktop', type=Path)
    args = parser.parse_args()
    if args.status:
        print(json.dumps(snapshot(), ensure_ascii=False, indent=2))
    elif args.report:
        print(write_report())
    elif args.install_desktop:
        install_desktop(args.install_desktop)
    else:
        menu()


if __name__ == '__main__':
    try:
        main()
    except (EOFError, KeyboardInterrupt):
        print('\n已退出。')
