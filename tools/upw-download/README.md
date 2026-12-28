# UPW 原始数据导入

UPW 后台目前只允许使用已经登录的 Chrome，会拒绝独立浏览器会话。因此本目录的独立浏览器下载脚本默认禁用。日常流程是：在原有 Chrome 使用扩展导出 → 双击 `02-UPW-校验并导入数据.command` → 测试环境更新与验收 → 正式发布。双击导入入口时，校验通过会自动备份、安装原始数据并同步日期清单，**无需输入“导入”**；校验失败停止。网站仍需后续更新。

导出范围按后台 UTC+8 日期：

1. 用户卡片：`卡状态 = 申请成功`，导出全量。超过 1 万条时需要分段方案，当前导入器会拒绝单文件行数不符。
2. 交易记录：`状态 = 已完成`，`交易提交时间 = 待补日期 00:00:00–23:59:59`，逐日导出；每天超过 1 万条按导出弹窗分段。
3. 用户代理关系：从最新的 `1–10000` 段开始，必要时继续下载后续段，直到与历史 UID 重叠。记录弹窗显示的总条数。

把页面条数、日期及下载文件绝对路径写入本机 JSON 清单。格式示例：

```json
{
  "as_of": "2026-10-19",
  "cards": {"path": "/Users/admin/Downloads/cards.csv", "count": 8332},
  "relationships": {
    "total": 132301,
    "segments": [{"path": "/Users/admin/Downloads/relationships-1.csv", "count": 10000}]
  },
  "transactions": [
    {"date": "2026-10-19", "count": 1747,
     "segments": [{"path": "/Users/admin/Downloads/transactions-2026-10-19.csv", "count": 1747}]}
  ]
}
```

`transactions` 必须覆盖原始数据中缺失的每一天；示例只说明格式，不能直接当作每日清单。先校验，再明确安装：

```bash
python3 tools/upw-download/import_exports.py /path/to/manifest.json
python3 tools/upw-download/import_exports.py /path/to/manifest.json --install
```

程序校验表头、页面/文件行数、成功或完成状态、每行日期、订单号及卡 ID 唯一性，并确保新关系段和历史表重叠。全部通过后，才会备份旧卡片快照并安装原始 CSV；历史关系 Excel 不改写，新增关系写入 `代理关系增量.jsonl`。`.local/backups/` 保留旧快照。若当天确实是零交易，当前导入器会停止，需要人工确认后再补充零交易日记录功能，不能悄悄跳过。

专用扩展已经提供，安装目录为 `chrome-extension/`，不要选择外层 Python 目录，否则 `__pycache__` 等文件会导致 Chrome 加载失败。当前版本 0.3.7，在页面中显示可拖动、可收起的面板；权限与版本行为见扩展 README。独立浏览器不是 UPW 的日常入口。

扩展已在现有 Chrome 重新加载并有部分真实导出验收；完整新流程仍需连续真实后台运行验证，不能仅凭单元测试宣布长期稳定。更新源码后需在 `chrome://extensions` 重新加载原扩展并刷新后台页面。

扩展的“1. 自动补齐缺少日期”使用本地 `UPW-已导入日期.json`。首次在扩展中选择桌面操作台 `01-下载数据/upwdownload/` 内的这份文件。成功用 `import_exports.py --install` 导入后，程序会同时刷新项目目录和桌面操作台中已存在的日期清单；单独运行 `python3 tools/upw-download/coverage.py` 也会同步两份。扩展每次自动补齐前会重读清单，并分别显示最新交易日期、清单生成日期、真正缺少的日期。清单生成日期不等于已导入截至日期。已安装扩展要在 Chrome 扩展管理页重新加载才能看到新版。文件选择会触发 Chrome 对单个本地 JSON 的读取授权，不增加扩展的网站权限。

导入校验时会预先生成本批日期清单；安装原始数据时一起写入并核对两份清单，然后才提示“导入完成”。清单写入异常会回退本次原始数据安装与已替换的清单，不再把清单失败作为导入成功后的普通警告。此前已导入数据但清单落后的情况可运行 `coverage.py` 修复，无须重复导入交易。

原始数据已[按类别和月份整理](../../docs/UPW_DATA_LAYOUT_CN.md)：导入会将每日交易写入 `total data/01-交易数据/每日自动下载/YYYY-MM`，卡片写入 `02-用户卡片`，关系增量写入 `03-代理关系`。程序兼容旧扁平目录，无需手动移动新文件。

## CRM 注册和开卡申请

从 0.3.8 起，在原有 Chrome 登录 UPW，打开导出助手，点「CRM 日常采集（最近 9 天）」。该入口滚动读取至昨天的九个已结束业务日，能回查在此期间提交的申请。较早的申请使用「手动指定日期范围」里的「采集 CRM 注册和开卡申请」，每次最多 31 天。程序按 UTC+8 逐页查询并核对总数、日期和记录主键。下载的 `upw-crm-*.json` 仅含 CRM 所需的 UID、归属、申请状态和时间字段。

双击桌面数据操作台的 `01-下载数据/03-UPW-导入CRM批次.command`。它读取下载目录中最新的 CRM 批次，通过原有交易导出清单的后台条数对账已导入交易，汇总输出到终端。也可以直接指定批次：

```bash
python3 tools/upw-download/lifecycle.py /path/to/upw-crm-batch.json --match-installed-transactions
```

本地数据库位于 `.local/lifecycle.sqlite3`。重复导入按 UID、申请编号和订单编号更新，同一申请较旧的更新时间无法覆盖较新状态。补状态时把待核查申请的原申请日期包含在查询范围内。采集范围内缺少已对账交易日时，消费人数显示为空。开卡申请的更新时间用于观察状态回写，可靠的开卡成功时间仍需单独核实。日内观察到的消费人数与完整 7 天首刷率是不同指标。

### 本机新客复盘

先完成正常 UPW 交易导出及导入。首次可在助手手动指定最近 30 个完整业务日，点“采集 CRM 注册和开卡申请”。日常用“CRM 日常采集（最近 9 天）”，等下载完成后双击桌面 03-UPW-导入CRM批次.command。导入使用下载目录中最新的 CRM 文件，请核对终端显示的起止日。超出九天的未结申请建议每周用近 30 天批次更新一次。

报告自动打开，按本地最新注册覆盖日回看最多 30 天。展开核查区可查看申请成功且未见消费的 UID。申请成功以当前状态和更新时间近似，卡片能否实际使用仍需确认。缺少整日来源时暂停展示，按提示补采缺日后重新导入。数据库和报告位于本机 .local，含用户标识，不得上传。Chrome 下载文件也含 UID，请按内部规定保管。

0.3.9 增加“CRM 月度回查（最近 30 天）”，截止 UTC+8 昨天。优先选每页 100 条，等候页面超时重查当张表，最多两次。须在 Chrome 重新加载插件并刷新后台后使用。真实月度回查仍待验收。

桌面 03 同时独立生成本机 UPW消费活跃度.html。该报告要求截至昨天的连续 30 日交易文件与下载清单一致。若缺失则保留原报告，查看时核对报告日期。两周对比只基于成功消费，前一周至少 3 笔、后一周没有消费为待核查信号。

### UPW 用户分群（测试）

运行 03 导入时会调用 `python3 staging_crm.py`（需要 openpyxl）。以 UTC+8 昨天为截止日，逐日核对 60 天交易与导出清单。缺日、跨日重复或金额方向异常会阻止生成。仅计算已完成的消费，按提交日和用户卡流水支出统计，不抵扣退款。

- 前 7 天至少 3 笔，近 7 天为零计入高频中断，仍有消费且笔数降幅至少一半计入频次下降。
- 前 7 天金额为正，近 7 天仍有消费且金额下降至少一半计入金额下降。
- 近 30 天消费额前 10% 向上取整并包含末位并列。回流要求近 7 天消费前有至少 30 个无消费自然日，且前次消费可在 60 天内确认。
- 五组允许重叠。真实 Excel 和用于浏览器本地加载的 JSON 在 `.local/UPW用户分群`，不可上传。触达前另核退订、权限、近期联系与恢复消费情况。
- 正式站和测试站支持主账号及获授生命周期权限且可访问 UPW 的账号。单独发布 `staging-crm.json` 汇总及 `staging-segments.json` 演示数据。编号和明细为模拟数据。选择对应的本机 JSON 后由浏览器校验 SHA-256，切换页面或清除视图即卸载。下载覆盖当前组全部匹配行。生成本地快照不会自动发布。

消费活跃和留存预警共用消费起止日，比较紧邻之前的等长区间，包含首尾两日。连续 60 天共生成 1,830 个区间，仅发布汇总。区间内按 UID 去重，前期覆盖不足时隐藏对比和预警。新客转化及指定日留存共用注册日期筛选，观察终点仍为交易截止日。用户分群名单沿用原有固定窗口。

### UPW 用户 360° / User profiles

运行 03-UPW-导入CRM批次.command 后，在对应环境的用户生命周期 → 用户 360° 选择同批次的 `.local/UPW用户分群/UPW-360-YYYY-MM-DD.json`。真实文件仅在本机读取，请勿上传或提交。网页核对 SHA-256、截止日及人数，切走时清除视图。归属按当前配置，上一级 UID 优先，再查总代并应用看板例外。未匹配和缺关系均待核对。消费为截止日往前含当天 60 天，申请仅看已覆盖日期，卡片取已激活、未激活、已注销中的最高优先状态。

Run the 03 CRM import and open the matching local file under User lifecycle → User 360°. Keep it private. Publish only verified aggregates and simulated lists. The browser checks the hash, date and row count. Attribution uses the current direct-parent mapping before the master mapping and applies dashboard exceptions. Unresolved users remain unassigned. Spending spans 60 inclusive days. Application history is partial and card status prioritizes active over inactive over closed.
