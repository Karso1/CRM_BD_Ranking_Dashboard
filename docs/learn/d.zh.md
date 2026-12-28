# D · 生命周期、画像和运营判断

[返回知识树](../../README.md#learn) · [English](d.en.md)

**主程序** [tools/upw-download/staging_crm.py](../../tools/upw-download/staging_crm.py) · **相关测试** [tests/test_upw_ranges.py](../../tests/test_upw_ranges.py)

- [D1 · SQLite 能回答哪些问题](#d1)
- [D2 · 60 天如何生成 1,830 个区间](#d2)
- [D3 · 首刷率、D7 与观察成熟度](#d3)
- [D4 · 从标签到跟进假设](#d4)
- [D5 · 如何打开真实画像又不上传 UID](#d5)

<a name="d1"></a>

## D1 · SQLite 能回答哪些问题

[tools/upw-download/lifecycle.py](../../tools/upw-download/lifecycle.py) · 搜索 `coverage` · [English](d.en.md#d1)

本机 tools/upw-download/.local/lifecycle.sqlite3 保存注册、申请及覆盖记录。coverage 以来源和日期确认可观察范围。消费计算还读取已安装交易和原始导出清单。

**风险与边界**　有一条申请记录无法证明当天申请全部到齐。交易覆盖也不能证明注册覆盖。

**验证与改进**　按来源列出已覆盖日，测试中抽掉中间一天。只让依赖该来源的指标显示缺口。下一步建立逐日补采队列。

<a name="d2"></a>

## D2 · 60 天如何生成 1,830 个区间

[tools/upw-download/staging_crm.py](../../tools/upw-download/staging_crm.py) · 搜索 `date_ranges` · [English](d.en.md#d2)

固定开始日，逐天延长结束日，用 Counter 累加每个 UID 的笔数。开始日有 60 种选择，结束日可选数量从 60 到 1，合计 60×61÷2。比较窗口取之前紧邻的等长区间。

**风险与边界**　直接相加每日人数会重复计算跨日用户。第一天之前没有历史时不应生成虚假的同比变化。

**验证与改进**　第一天 A、B 消费，第二天 B、C 消费。两天去重为 3 人，四笔。扩展到多年时先评估区间数量的平方增长。

<a name="d3"></a>

## D3 · 首刷率、D7 与观察成熟度

[tools/upw-download/staging_crm.py](../../tools/upw-download/staging_crm.py) · 搜索 `cohorts` · [English](d.en.md#d3)

按注册日分组，先判断整组是否到达观察终点。首次消费检查注册时间至 24、72 或 168 小时内是否有交易。D7 检查注册日后第七个自然日是否消费。申请成功以当前状态和更新时间近似。

**风险与边界**　第七天晚上消费可能已超过 168 小时。未满观察期的用户加入分母会压低转化率。

**验证与改进**　注册日 08:00 注册，第七天 20:00 才首刷，D7 命中但 168 小时未命中。用完整审批事件替代更新时间可改善准确度。

<a name="d4"></a>

## D4 · 从标签到跟进假设

[tools/upw-download/segments.py](../../tools/upw-download/segments.py) · 搜索 `segment_rows` · [English](d.en.md#d4)

近七天与前七天对比，识别高频中断、频次下降和金额下降。近三十天金额排名识别高消费，跨至少三十个完整空白日的近期消费识别回流。标签可重叠。

**风险与边界**　消费下降是现象。仅凭它无法区分自然波动、支付失败、假期和需求变化。

**验证与改进**　先排除数据缺口，按用户去重后抽样复核。后续在允许触达的人群中保留对照组，比较七日恢复率和投诉率。

<a name="d5"></a>

## D5 · 如何打开真实画像又不上传 UID

[tools/upw-download/user_profiles.py](../../tools/upw-download/user_profiles.py) · 搜索 `save_profiles` · [English](d.en.md#d5)

以 UID 为键合并注册、归属、卡片、标签、按日金额和申请。私有 JSON 保存在本机，快照 profiles 仅含 batch、count、matched。浏览器校验文件摘要、日期和人数，按完整 UID 或代理筛选，每页十条。

**风险与边界**　本机文件本身包含跨 BD 数据。摘要能核对批次，不能加密文件或替代访问控制。60 天内未见交易也不能推出从未交易。

**验证与改进**　用两个同日不同内容的文件验证错误批次拦截。后续增加格式版本、最小范围文件、访问审计和保留策略。

## 只读练习 · 核对本机覆盖

在仓库根目录运行。仅读取来源、日期和天数，不输出用户信息。最早和最晚日期不能证明中间完整。比较预期自然日数和实际去重日数。

```python
import sqlite3
from contextlib import closing
uri = "file:tools/upw-download/.local/lifecycle.sqlite3?mode=ro"
with closing(sqlite3.connect(uri, uri=True)) as db:
    for row in db.execute("SELECT source, MIN(day), MAX(day), COUNT(DISTINCT day) FROM coverage GROUP BY source"):
        print(row)
```

---

[返回知识树](../../README.md#learn) · [C · UPW 业绩和数据质量](c.zh.md) · [E · 从密码到登录成功](e.zh.md)
