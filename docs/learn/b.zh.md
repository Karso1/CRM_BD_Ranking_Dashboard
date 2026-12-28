# B · UPB 的 Python 计算

[返回知识树](../../README.md#learn) · [English](b.en.md)

**主程序** [tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · **相关测试** [tests/test_business_card_dedup.py](../../tests/test_business_card_dedup.py)

- [B1 · 从 Excel 到 DataFrame](#b1)
- [B2 · 开卡为何先去重再筛成功](#b2)
- [B3 · 充值、共享与重复计费](#b3)
- [B4 · 消费、退款、汇率和光子易](#b4)
- [B5 · 如何把三张表汇总成日报](#b5)

<a name="b1"></a>

## B1 · 从 Excel 到 DataFrame

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · 搜索 `read_matching_sheet` · [English](b.en.md#b1)

程序在工作簿中找含必需列的表，再取需要的列。DataFrame 可以理解为带列名的一张表。choose 兼容不同导出版本的列名，日期和金额分别转换类型。

**风险与边界**　同名列可能换含义，数值转换失败也可能在筛选时消失。

**验证与改进**　按来源记录原始行、通过行、拒绝原因和异常样例。练习把交易时间列删掉，观察该来源是否被跳过。

<a name="b2"></a>

## B2 · 开卡为何先去重再筛成功

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · 搜索 `load_card_data` · [English](b.en.md#b2)

同一工作簿按申请时间及原行号保留最早申请。跨文件按来源期间、修改时间等取新版，之后筛有效日期、卡类型、开卡成功、费用大于零，再用透视表拆分实卡和虚卡。手动卡按用户卡片 ID 补映射。

**风险与边界**　先删失败记录会让旧版成功记录重新出现。渠道卡 ID 可能重复使用。

**验证与改进**　同单旧版成功、新版失败应计 0。免费成功卡可测试映射路径，但不增加收费开卡数。

<a name="b3"></a>

## B3 · 充值、共享与重复计费

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · 搜索 `load_recharges` · [English](b.en.md#b3)

成功充值按创建时间取充值金额，在候选行中按订单号留一条。映射客户模式后保存充值明细指标，仅充值模式计入总金额。共享模式从消费表贡献净额。

**风险与边界**　同一笔资金先充值再消费，直接相加会双算。充值先筛成功再去重，后续变更为失败时需特别复核。

**验证与改进**　客户甲充值 100、消费 60，客户乙充值 200、消费 150。若甲为充值模式、乙为共享模式，总金额应为 250。

<a name="b4"></a>

## B4 · 消费、退款、汇率和光子易

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · 搜索 `load_transactions` · [English](b.en.md#b4)

仓库基线识别 Passto、Reap、StraitsX。Passto 和 Reap 按更新时间下载，StraitsX 按交易时间下载，计算按交易日。渠道、交易 ID、收支方向组成键。结算优先于已完成，再到成功或预授权成功。收入方向抵减。Passto 金额除以交易日可用的 DEXHKUS 汇率，休市沿用最近公布值。

**风险与边界**　本机 PhotonPay 分支按更新日筛主订单、结算、消费，使用 USD 交易金额和主 ID。仅拉取基线代码不能复现该分支，四渠道数据必须核对实际版本。

**验证与改进**　用假设汇率 7.8 测算 780 HKD 支出与 78 HKD 退款，净额应为 90 USD。检查同方向重复行与相反方向的退款能否区分。

<a name="b5"></a>

## B5 · 如何把三张表汇总成日报

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · 搜索 `combine_metrics` · [English](b.en.md#b5)

消费先查已配置的历史代理，再用卡 ID 补归属。开卡、充值、消费分别聚合后按日期、BD、代理、类别对齐。groupby 将相同维度的行分组，sum 汇总各指标，再按月份和负责人聚合。

**风险与边界**　若直接按 UID 连接两笔充值和三笔交易，会得到六行，金额随之放大。

**验证与改进**　提交前对账到日、代理、月三个层级。下一步为每个归属来源显示金额占比和无法匹配的金额。

## 独立练习 · 用 pandas 复算模式金额

以下是微型实验，输入已通过状态与重复校验。修改第二行模式再运行，解释金额为什么变化。

```python
import pandas as pd
df = pd.DataFrame([
    ("A", "recharge", 100, 60),
    ("B", "shared", 200, 150),
], columns=["bd", "mode", "funded", "spent"])
assert df["mode"].isin(["recharge", "shared"]).all()
df["amount"] = df["funded"].where(df["mode"].eq("recharge"), df["spent"])
totals = df.groupby("bd")["amount"].sum()
assert totals.to_dict() == {"A": 100, "B": 150}
print(totals.sum())  # 250
```

---

[返回知识树](../../README.md#learn) · [A · 从后台到原始文件](a.zh.md) · [C · UPW 业绩和数据质量](c.zh.md)
