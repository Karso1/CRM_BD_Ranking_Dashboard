# A · 从后台到原始文件

[返回知识树](../../README.md#learn) · [English](a.en.md)

**主程序** [tools/upb-download/download.py](../../tools/upb-download/download.py) · **相关测试** [tests/test_upb_download.py](../../tests/test_upb_download.py)

- [A1 · 后台查询怎样变成文件](#a1)
- [A2 · 如何辨认自己的导出任务](#a2)
- [A3 · 分段下载与版本差异](#a3)
- [A4 · UPW 扩展和本机导入](#a4)
- [A5 · 关系底表为何停在旧日期](#a5)

<a name="a1"></a>

## A1 · 后台查询怎样变成文件

[tools/upb-download/download.py](../../tools/upb-download/download.py) · 搜索 `prepare_page` · [English](a.en.md#a1)

操作者先在 Chrome 登录。Python 用 Playwright 定位业务页，设置时间、状态和订单类型，再查询、创建导出任务，最后下载到暂存区。查询返回的条数是后面验收的参照值。

**风险与边界**　点击成功只说明浏览器接收了操作。下拉框未生效也可能导出格式正确的错表。

**验证与改进**　用测试数据把主订单与子订单混在一起，确认筛选值和导出内容都能发现偏差。

<a name="a2"></a>

## A2 · 如何辨认自己的导出任务

[tools/upb-download/download.py](../../tools/upb-download/download.py) · 搜索 `select_new_task` · [English](a.en.md#a2)

记录提交前已有的任务，再观察提交后出现的候选。对比任务集合可以区分旧任务和新任务。文件到达后仍需核对字段与日期。

**风险与边界**　两个人同时导出时，列表第一行可能属于另一位操作者。超时也可能代表后台仍在处理。

**验证与改进**　用旧任务、一个新增任务、多个候选分别做实验。未来优先保存后台返回的稳定任务 ID。

<a name="a3"></a>

## A3 · 分段下载与版本差异

[tools/upb-download/download.py](../../tools/upb-download/download.py) · 搜索 `split_window` · [English](a.en.md#a3)

超过安全行数时把一天切成更短的时间窗。读者可用 00:00:00 至 11:59:59 和 12:00:00 至 23:59:59 检查秒级边界。仓库基线的 SAFE_EXPORT_ROWS 为 18,000。

**风险与边界**　本机另有四渠道消费上限 100,000 的版本。数值代表不同版本的策略，无法据此推断后台永远允许的条数。

**验证与改进**　在目标部署版本检查 CHANNEL_SOURCES 和分段函数。核对分片行数之和、唯一订单数及边界秒。

<a name="a4"></a>

## A4 · UPW 扩展和本机导入

[tools/upw-download/import_exports.py](../../tools/upw-download/import_exports.py) · 搜索 `UPW` · [English](a.en.md#a4)

扩展使用当前登录会话导出卡片、交易及关系数据，生成清单。本机导入程序核对下载成果并备份。日期清单给下一次补下载提供依据。

**风险与边界**　只看文件名或修改时间会把失败下载当成完整日期。卡片全量快照与每日交易的更新粒度也不同。

**验证与改进**　从一日清单抽查到对应文件和导入目录。下一步在状态页分别显示导出、导入和发布水位。

<a name="a5"></a>

## A5 · 关系底表为何停在旧日期

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · 搜索 `read_relationship_with_updates` · [English](a.en.md#a5)

底表保存基线，后续用户可能在增量中。程序读取两者，再将 UID 作为文本清理、合并和去重。查新增用户时要追踪最终合并记录。

**风险与边界**　旧表最后一行无法证明断更。Excel 科学计数法和错误的数据类型可能损坏标识符。

**验证与改进**　准备一个旧 UID 的更新和一个新 UID。结果只应增加一人，旧人的信息应符合版本顺序。

## 导出故障定位

查询显示 3663 行，文件读出 3664 行。先确认是否把表头计入，再按唯一卡 ID 和成功状态核对，最后查导出时是否发生并发变化。差一条不能作为自动放行标准。

---

[返回知识树](../../README.md#learn) · [B · UPB 的 Python 计算](b.zh.md)
