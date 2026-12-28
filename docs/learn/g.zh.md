# G · 从请求到可视化

[返回知识树](../../README.md#learn) · [English](g.en.md)

**主程序** [app/page.tsx](../../app/page.tsx) · **相关测试** [tests/reporting-period.test.mjs](../../tests/reporting-period.test.mjs)

- [G1 · 打开网站为什么先看到外壳](#g1)
- [G2 · 缓存、重试与旧请求覆盖](#g2)
- [G3 · 跨月目标和默认月份](#g3)
- [G4 · 柱状图、累计面积图与贡献环图](#g4)
- [G5 · 排名、代理活跃和导出](#g5)

<a name="g1"></a>

## G1 · 打开网站为什么先看到外壳

[worker.ts](../../worker.ts) · 搜索 `HTMLRewriter` · [English](g.en.md#g1)

登录后 Worker 在 HTML 写入权限提示，并预加载可访问平台的 cacheOnly 请求。React 优先读提示，缺少提示时请求权限接口。图表、账号、客户、生命周期按需加载。业务接口会独立校验身份。

**风险与边界**　外壳、权限、业务响应和图表脚本各有耗时。看到标题无法判断卡在哪里。

**验证与改进**　查看 upay:app-start、upay:permissions-ready、upay:ready 标记。下一步分冷启动和热启动记录第 95 百分位耗时。

<a name="g2"></a>

## G2 · 缓存、重试与旧请求覆盖

[app/page.tsx](../../app/page.tsx) · 搜索 `syncData` · [English](g.en.md#g2)

先读已发布快照，若返回 204 或需要刷新再读常规接口。快照与常规读取分别有 12 秒和 20 秒单次超时。可重试错误等待 350 毫秒后最多再尝试一次。切换平台通过 AbortController 和请求序号阻止旧响应覆盖。

**风险与边界**　单次超时无法代表整页最坏耗时。一个有效的旧快照也可能缺少今天的数据。

**验证与改进**　模拟慢 UPB、快 UPW，最后只显示 UPW。按权限耗时、快照命中、回源和渲染分开诊断。

<a name="g3"></a>

## G3 · 跨月目标和默认月份

[lib/reporting-period.ts](../../lib/reporting-period.ts) · 搜索 `periodTargetWeight` · [English](g.en.md#g3)

按各平台业务时区求今天。defaultReportingPeriod 优先选择有合格日报的最近月份，再由 reportingEnd 取最新合格日期。月累计使用整月目标。跨月按每月覆盖天数除以该月天数加权，首尾均计入。

**风险与边界**　只有月目标的空月份不应抢先显示。夏令时下用本地时刻相减可能把一天算成 23 小时。

**验证与改进**　四月目标 300，五月 620。4 月 30 日到 5 月 2 日的目标为 300÷30 加 620×2÷31，结果 50。再测闰年。

<a name="g4"></a>

## G4 · 柱状图、累计面积图与贡献环图

[components/dashboard-charts.tsx](../../components/dashboard-charts.tsx) · 搜索 `Trend` · [English](g.en.md#g4)

React 按筛选条件从 reports.details 汇总每日 amount。app/page.tsx 累加得到 actual，按目标乘点序号除以总天数得到 target。贡献序列按 BD 金额降序。Recharts 将日期映射到横轴，金额映射到高度，Pie 将金额映射到扇区。

**风险与边界**　字段 recharge 在展示模型里也承载 UPW 消费。缺日会让按点序号推进的目标线错位，零分母也无法定义真实占比。

**验证与改进**　拿三天 20、0、30 验证柱高和累计 20、20、50。删掉第二天再观察区别。未来补充缺日标记和按日历计算的目标线。

<a name="g5"></a>

## G5 · 排名、代理活跃和导出

[lib/agent-activity.ts](../../lib/agent-activity.ts) · 搜索 `agentActivity` · [English](g.en.md#g5)

排名在指定视图内搜索和排序。代理按负责人、类型、名称组合区分，正消费才算活跃日。近 30 天至少 3 个活跃日且近 14 天出现过才标活跃。否则覆盖不足先标观察中。导出由 createWorkbook 建工作表 XML，再打包为 XLSX。

**风险与边界**　代理更名可能切断历史。搜索后的合计与全局 KPI 范围不同。导出权限也无法限制已下载文件的流转。

**验证与改进**　用同名不同负责人测试隔离。比较相同筛选下表格与 Excel 的人数、未舍入金额和日期。后续采用稳定代理 ID。

## 独立练习 · 由每日值构建趋势

用 Node 运行。假设所选周期目标 90，三天完整覆盖。每个点只看当日及以前的数值。实际图形组件只负责展示这些点。

```js
const values = [20, 0, 30];
let running = 0;
const points = values.map((amount, i) => {
  running += amount;
  return { actual: running, target: 90 * (i + 1) / values.length };
});
console.table(points);
if (points.at(-1).actual !== 50) throw Error("Unexpected cumulative total");
```

---

[返回知识树](../../README.md#learn) · [F · 权限、日志和客户接入](f.zh.md) · [H · 发布、排错与下一阶段](h.zh.md)
