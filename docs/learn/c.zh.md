# C · UPW 业绩和数据质量

[返回知识树](../../README.md#learn) · [English](c.en.md)

**主程序** [tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · **相关测试** [tests/test_wallet_owner_exception.py](../../tests/test_wallet_owner_exception.py)

- [C1 · 为什么 ID 要按文本读](#c1)
- [C2 · 两次关联怎样决定 BD](#c2)
- [C3 · 为什么榜单自营与画像待核对能同时成立](#c3)
- [C4 · 一笔退款如何改变两个看板](#c4)
- [C5 · 解析缓存究竟存什么](#c5)

<a name="c1"></a>

## C1 · 为什么 ID 要按文本读

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · 搜索 `as_text` · [English](c.en.md#c1)

用户 UID 代表人，用户卡 ID 代表卡，订单号代表一次业务记录。先确认一行代表什么，再决定去重键。注册按用户数，开卡按卡数，交易按订单处理。

**风险与边界**　按 UID 去重交易会把同一人多笔消费抹掉。导出前已损坏的长数字无法靠转文本恢复。

**验证与改进**　用一人两卡三笔交易验证三个指标分别为 1、2、3。长期应给每个来源建立字段类型和唯一性约束。

<a name="c2"></a>

## C2 · 两次关联怎样决定 BD

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · 搜索 `resolve_population` · [English](c.en.md#c2)

先按总代 UID 左连接，再按上一级 UID 左连接。左连接保留没有命中的用户。parent_bd.combine_first(master_bd) 优先取上级，空缺才取总代。最后执行归属例外，代理保留。

**风险与边界**　配置表同一个键多行会放大用户数量。load_configuration 会拒绝重复的非空上级或总代键。

**验证与改进**　给同一人配置总代 A 与上级 B，预期为 B。删除上级配置后应回到 A。未来可保存生效日期和历史负责人。

<a name="c3"></a>

## C3 · 为什么榜单自营与画像待核对能同时成立

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · 搜索 `create_backfill` · [English](c.en.md#c3)

业绩交易左连接归属后，将缺失 BD 和代理填入 UPay，保留交易总额。注册汇总使用已映射用户。画像单列未命中配置和缺少关系两类，命中配置但商务不在 BD 名单的归到 UPay。

**风险与边界**　把未识别交易全部解释为自营获客会高估自营影响。画像总人数、业绩注册数和有消费人数的分母不同。

**验证与改进**　将待核对订单按金额排序，优先修复影响大的配置。分别公布按人数和按金额计算的匹配率。

<a name="c4"></a>

## C4 · 一笔退款如何改变两个看板

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · 搜索 `net_consumption` · [English](c.en.md#c4)

交易文件按版本拼接，按订单号保留新版，再筛配置允许的状态、类型。用户卡流水取反得到业绩净消费。生命周期则只读消费类型，用 Decimal 合计 USDT。

**风险与边界**　净消费含指定取现与退款。把两张看板期末差额直接判断为丢数会误导排查。

**验证与改进**　模拟消费 −100、ATM −20、退款 +15。业绩净额 105，生命周期消费 100。先按类型解释差额再追订单。

<a name="c5"></a>

## C5 · 解析缓存究竟存什么

[tools/upw-daily-pipeline/wallet_table_cache.py](../../tools/upw-daily-pipeline/wallet_table_cache.py) · 搜索 `cache` · [English](c.en.md#c5)

缓存保存读出的原始行。UPB 的 ExcelReadCache 将源文件 SHA-256、脚本和解析依赖版本、必需列和选取列组合成键，使用压缩 JSON。UPW 有独立表缓存。快速运行仍重新关联、去重、换汇和汇总。

**风险与边界**　缓存命中只说明本地输入相同，无法感知后台未重新导出的修订。解析行仍是敏感数据。

**验证与改进**　用同一批输入跑完整与快速模式，按文件比较摘要。再只修改关系表，确认历史归属随之重算。

## 独立练习 · 归属与目标尾差

UPW 月目标在公开 BD 和 UPay 之间分配。总目标 100 分给两个 BD 和自营时，两个 BD 各 33.33，UPay 承接尾差 33.34。以下示例只复现归属优先级。

```python
import pandas as pd
users = pd.DataFrame({"uid":["001","002","003"], "parent":["p","x","y"], "master":["m","m","z"]})
parents = users["parent"].map({"p":"B"})
masters = users["master"].map({"m":"A"})
users["bd"] = parents.combine_first(masters).fillna("unassigned")
assert users["bd"].tolist() == ["B","A","unassigned"]
print(users)
```

---

[返回知识树](../../README.md#learn) · [B · UPB 的 Python 计算](b.zh.md) · [D · 生命周期、画像和运营判断](d.zh.md)
