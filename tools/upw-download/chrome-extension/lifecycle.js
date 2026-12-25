// Runs in the existing signed-in tab and follows the visible query controls.
const LIFECYCLE_SOURCES = {
  registrations: {
    route: "/Main/User/list", pane: "/Main/User/list", label: "用户注册",
    dateLabel: "注册时间", key: "uid",
    fields: { uid: "UID", registered_at: "注册时间", master_uid: "总代UID", parent_uid: "代理上级UID" },
    dateField: "registered_at"
  },
  applications: {
    route: "/Business/ThirdDebitCard?tab=申请记录", pane: "申请记录", label: "开卡申请",
    dateLabel: "申请时间", key: "application_id",
    fields: {
      application_id: "编号ID", uid: "用户UID", status: "状态",
      applied_at: "申请时间", updated_at: "更新时间"
    },
    dateField: "applied_at"
  }
};

function lifecyclePane(source) {
  if (source === LIFECYCLE_SOURCES.registrations)
    return location.hash === "#/Main/User/list" ? document.body : null;
  const pane = document.getElementById(`pane-${source.pane}`);
  return visible(pane) ? pane : null;
}

function lifecycleDateInputs(source, pane) {
  const group = [...(pane?.querySelectorAll(".el-form-item") || [])].filter(visible)
    .find(item => text(item.querySelector(".el-form-item__label")).startsWith(source.dateLabel));
  const selector = "input.el-range-input, input[placeholder='开始时间'], input[placeholder='结束时间']";
  const inputs = [...(group || pane)?.querySelectorAll(selector) || []].filter(visible);
  return inputs.length === 2 ? inputs : null;
}

function lifecycleRows(source, pane) {
  const header = [...pane.querySelectorAll(".el-table__header-wrapper th")].filter(visible).map(text);
  const indices = Object.entries(source.fields).map(([field, title]) => [field, header.indexOf(title)]);
  if (indices.some(([, index]) => index < 0)) throw new PageNotReadyError(`${source.label}表头不完整`);
  return [...pane.querySelectorAll(".el-table__body-wrapper .el-table__body tbody tr.el-table__row")]
    .filter(visible).map(row => {
      const cells = row.querySelectorAll("td");
      return Object.fromEntries(indices.map(([field, index]) => [field, text(cells[index])]));
    });
}

function lifecycleTotal(pane) {
  const label = [...pane.querySelectorAll(".el-pagination__total")].find(visible);
  const value = text(label).match(/共\s*([\d,]+)\s*条/)?.[1];
  return value === undefined ? null : Number(value.replaceAll(",", ""));
}

function lifecyclePage(pane) {
  const active = [...pane.querySelectorAll(".el-pager .is-active")].find(visible);
  return active ? Number(text(active)) : 1;
}

async function chooseLifecycleDay(picker, day) {
  const [year, month, number] = day.split("-").map(Number);
  const target = 12 * year + month;
  const monthNumber = calendar => {
    const parts = text(calendar.querySelector(".el-date-range-picker__header")).match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
    return parts ? 12 * Number(parts[1]) + Number(parts[2]) : null;
  };
  for (let step = 0; step < 36; step++) {
    const calendars = [...picker.querySelectorAll(".el-date-range-picker__content")];
    const matched = calendars.find(calendar => monthNumber(calendar) === target);
    if (matched) {
      const cell = [...matched.querySelectorAll("td.available:not(.prev-month):not(.next-month)")]
        .find(element => text(element) === String(number));
      if (!cell) fail(`后台日历无法选择 ${day}`);
      cell.click();
      return;
    }
    const current = monthNumber(calendars[0]);
    if (current === null) fail("无法识别后台日历月份");
    const direction = target < current ? "left" : "right";
    const prefix = Math.abs(current - target) >= 12 ? "d-arrow" : "arrow";
    const arrow = picker.querySelector(`.${prefix}-${direction}`);
    if (!arrow || arrow.disabled) fail(`后台日历无法跳转到 ${day}`);
    arrow.click();
    await waitFor(() => monthNumber(calendars[0]) !== current, "后台日历切换月份", 3000);
  }
  fail(`未能定位后台日历日期 ${day}`);
}

async function lifecycleQuery(source, fromDay, toDay) {
  location.hash = source === LIFECYCLE_SOURCES.applications ? "/Business/ThirdDebitCard" : source.route;
  if (source === LIFECYCLE_SOURCES.applications) {
    const tab = await waitFor(() => {
      const element = document.getElementById("tab-申请记录");
      return visible(element) ? element : null;
    }, "申请记录子页");
    if (tab.getAttribute("aria-selected") !== "true") tab.click();
  }
  const pane = await waitFor(() => {
    const element = lifecyclePane(source);
    return lifecycleDateInputs(source, element) && button("查询", element) && button("重置", element) && element;
  }, `${source.label}筛选栏`);
  button("重置", pane).click();
  const rangeInputs = () => lifecycleDateInputs(source, pane) || [];
  await waitFor(() => rangeInputs().length === 2 &&
    [...pane.querySelectorAll(".el-form-item input.el-input__inner")].filter(visible)
      .every(input => rangeInputs().includes(input) || !input.value.trim()), `${source.label}文本筛选清空`);
  const openPicker = () => all(".el-date-range-picker")[0];
  const [from] = lifecycleDateInputs(source, pane);
  from.focus();
  let picker;
  try {
    picker = await waitFor(openPicker, `${source.label}日期选择器`, 1500);
  } catch (error) {
    if (!(error instanceof PageNotReadyError)) throw error;
    const [current] = lifecycleDateInputs(source, pane);
    (current.closest(".el-date-editor") || current).click();
    current.focus();
    picker = await waitFor(openPicker, `${source.label}日期选择器`);
  }
  await chooseLifecycleDay(picker, fromDay);
  await chooseLifecycleDay(picker, toDay);
  const confirm = button("确定", picker);
  if (!confirm || confirm.disabled) fail(`${source.label}日期选择未完成`);
  confirm.click();
  const verifyRange = () => {
    const inputs = lifecycleDateInputs(source, pane);
    return inputs?.[0].value === `${fromDay} 00:00:00` && inputs[1].value === `${toDay} 23:59:59`;
  };
  await waitFor(verifyRange, `${source.label}确认所选日期`, 3000);
  // Prefer a supported larger page size before starting the verified query.
  const size = [...pane.querySelectorAll(".el-pagination__sizes .el-select")].find(visible);
  if (size && !/^100\s*条/.test(text(size))) {
    size.click();
    const options = await waitFor(() => all(".el-select-dropdown__item").length &&
      all(".el-select-dropdown__item"), "分页条数选项", 5000);
    const hundred = options.find(el => /^100\s*条/.test(text(el)));
    if (hundred) {
      hundred.click();
      await waitFor(() => /^100\s*条/.test(text(size)) &&
        ![...pane.querySelectorAll(".el-loading-mask")].some(visible), "切换至每页 100 条");
    } else size.click();
    await waitFor(verifyRange, "切换分页后核对时间");
  }
  const before = lifecycleTotal(pane);
  button("查询", pane).click();
  const rows = [];
  const keys = new Set();
  let total = null;
  let retried = false;
  for (let page = 1; ; page++) {
    const readPage = () => {
      const count = lifecycleTotal(pane);
      if (count === null || !verifyRange() || !visible(pane) || lifecyclePage(pane) !== page ||
          [...pane.querySelectorAll(".el-loading-mask")].some(visible)) return false;
      let current;
      try { current = lifecycleRows(source, pane); }
      catch (error) {
        if (error instanceof PageNotReadyError) return false;
        throw error;
      }
      if (!current.length && (count !== 0 || before === 0)) return false;
      if (current.some(row => {
        const date = row[source.dateField].slice(0, 10);
        return !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromDay || date > toDay ||
          !/^\d+$/.test(row.uid) || !/^\d+$/.test(row[source.key]) || keys.has(row[source.key]);
      })) return false;
      return { current, count };
    };
    let pageRows;
    try {
      pageRows = await waitFor(readPage, `${source.label}第 ${page} 页及日期校验`, page === 1 ? 8000 : 30000);
    } catch (error) {
      if (!(error instanceof PageNotReadyError) || page !== 1 || retried || !verifyRange()) throw error;
      retried = true;
      // The date editor can update its model after the first query click.
      button("查询", pane).click();
      pageRows = await waitFor(readPage, `${source.label}重新查询后的日期和条数`);
    }
    total ??= pageRows.count;
    if (pageRows.count !== total) fail(`${source.label}分页总数变化，请重跑`);
    for (const row of pageRows.current) {
      if (keys.has(row[source.key])) fail(`${source.label}存在重复记录`);
      rows.push(row);
      keys.add(row[source.key]);
    }
    if (rows.length === total) return { count: total, rows };
    const next = [...pane.querySelectorAll(".el-pagination .btn-next")].find(visible);
    if (rows.length > total || !next || next.disabled) fail(`${source.label}实际 ${rows.length} 条，后台显示 ${total} 条`);
    await progress(`${source.label}已核验 ${rows.length} / ${total} 条，第 ${page} 页`);
    next.click();
  }
}

async function collectVerifiedSource(source, start, end) {
  for (let attempt=1; ; attempt++) {
    try {
      return await lifecycleQuery(source, start, end);
    } catch (error) {
      if (cancelled || attempt >= 3 || !(error instanceof PageNotReadyError)) throw error;
      await progress(`${source.label} ${error.message}，重新查询该表（${attempt}/2）`);
      await sleep(1500 * attempt);
    }
  }
}

async function collectLifecycle(start, end) {
  if (running) return;
  running = true;
  cancelled = false;
  activeKind = null;
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
        start > end || end > dayFormat(new Date(Date.now() + 8 * 3600000 - 86400000)) || days(start, end).length > 31)
      fail("请选择已结束的 UTC+8 日期，一次最多 31 天");
    await progress(`正在采集 ${start} 至 ${end} 的注册及开卡申请…`);
    const registrations = await collectVerifiedSource(LIFECYCLE_SOURCES.registrations, start, end);
    const applications = await collectVerifiedSource(LIFECYCLE_SOURCES.applications, start, end);
    const batch = { version: 1, timezone: "Asia/Shanghai", start, end,
      collected_at: new Date().toISOString(), registrations, applications };
    const url = URL.createObjectURL(new Blob([JSON.stringify(batch)], { type: "application/json" }));
    const download = document.createElement("a");
    download.href = url;
    download.download = `upw-crm-${start}_${end}.json`;
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    await progress(`采集完成：注册 ${registrations.count} 条，开卡申请 ${applications.count} 条。请校验下载的 CRM 批次。`);
  } catch (error) {
    await progress(`CRM 采集未完成：${error.message}。本次未生成批次。`);
  } finally {
    running = false;
  }
}
